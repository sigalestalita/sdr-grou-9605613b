import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getRdTokenInfo } from "@/lib/rd-token.server";
import {
  arquivoDaPagina,
  caminhoPermitido,
  cursorDaResposta,
  eventosAPedir,
  itensDaResposta,
  type ContatoDaBase,
  type FonteRd,
} from "./copia-bruta";
import { rdGet } from "./rd-api.server";
import { rdmGet } from "./marketing-api.server";

export const BUCKET_COPIA_RD = "rd-backup";
/** Segmentação "Todos os contatos da base de Leads", já copiada página a página. */
const PASTA_BASE_MKT = "mkt/platform/segmentations/18549907/contacts";
const DESTINO_EVENTOS = "mkt/eventos";

/**
 * Lê páginas de uma coleção do RD (CRM ou Marketing) e guarda a resposta
 * inteira, sem interpretar, no bucket privado. Só GET. O token não vai para o
 * arquivo. Repetir a mesma página troca o arquivo, não duplica.
 */
export async function copiarPaginasBrutas(pedido: {
  fonte: FonteRd;
  caminho: string;
  params?: Record<string, string>;
  pagina?: number;
  paginas?: number;
  /** false: um recurso só (sem page/limit). */
  paginado?: boolean;
  cursor?: string | null;
}) {
  const { fonte, caminho } = pedido;
  if (!caminhoPermitido(fonte, caminho)) throw new Error("Caminho não permitido");
  const params = { ...(pedido.params ?? {}) };
  delete params.token;
  const paginado = pedido.paginado !== false;
  let pagina = Math.max(1, pedido.pagina ?? 1);
  const ate = pagina + Math.max(1, Math.min(25, pedido.paginas ?? 1)) - 1;
  const { token } = fonte === "crm" ? await getRdTokenInfo() : { token: null };
  if (fonte === "crm" && !token) throw new Error("RD Station não conectado.");

  let itens = 0;
  let total: number | null = null;
  let chave: string | null = null;
  let chaves: string[] = [];
  let acabou = false;
  let erro: string | null = null;
  let cursor = pedido.cursor ?? null;
  for (; pagina <= ate; pagina++) {
    let json: unknown;
    try {
      if (fonte === "crm") {
        const pag: Record<string, string> = !paginado
          ? {}
          : cursor
            ? { next_page: cursor, limit: "200" }
            : { page: String(pagina), limit: "200" };
        json = await rdGet(caminho, { ...params, ...pag }, token!);
      } else {
        const qs = new URLSearchParams({
          ...params,
          ...(paginado ? { page: String(pagina), page_size: params.page_size ?? "125" } : {}),
        }).toString();
        json = await rdmGet(`${caminho}${qs ? `?${qs}` : ""}`);
      }
    } catch (e) {
      erro = e instanceof Error ? e.message.slice(0, 300) : String(e);
      break;
    }
    if (json == null) {
      erro = "RD 404";
      break;
    }
    const lista = itensDaResposta(json);
    chave = lista.chave;
    const obj = (Array.isArray(json) ? {} : json) as Record<string, unknown>;
    chaves = Object.keys(obj).slice(0, 40);
    const t = Number(obj.total ?? obj.total_count);
    if (Number.isFinite(t)) total = t;
    if (!paginado || lista.itens.length > 0) {
      const { error } = await supabaseAdmin.storage
        .from(BUCKET_COPIA_RD)
        .upload(
          arquivoDaPagina(fonte, caminho, params, pagina),
          new Blob([JSON.stringify(json)], { type: "application/json" }),
          { upsert: true, contentType: "application/json" },
        );
      if (error) {
        erro = `Gravação: ${error.message}`;
        break;
      }
    }
    itens += lista.itens.length;
    cursor = cursorDaResposta(obj.next_page);
    if (!paginado || lista.itens.length === 0 || obj.has_more === false) {
      acabou = true;
      pagina++;
      break;
    }
  }
  return { caminho, itens, total, chave, chaves, proximaPagina: pagina, cursor, acabou, erro };
}

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function gravarJson(nome: string, conteudo: unknown) {
  const { error } = await supabaseAdmin.storage
    .from(BUCKET_COPIA_RD)
    .upload(nome, new Blob([JSON.stringify(conteudo)], { type: "application/json" }), {
      upsert: true,
      contentType: "application/json",
    });
  if (error) throw new Error(`Gravação de ${nome}: ${error.message}`);
}

async function lerJson(nome: string): Promise<unknown | null> {
  const { data, error } = await supabaseAdmin.storage.from(BUCKET_COPIA_RD).download(nome);
  if (error || !data) return null;
  return JSON.parse(await data.text());
}

async function listarArquivos(pasta: string): Promise<string[]> {
  const nomes: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabaseAdmin.storage
      .from(BUCKET_COPIA_RD)
      .list(pasta, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(error.message);
    for (const o of data ?? []) if (o.id) nomes.push(`${pasta}/${o.name}`);
    if ((data ?? []).length < 1000) return nomes;
  }
}

/** GET no RD que espera e tenta de novo quando o limite de velocidade estoura. */
async function lerDoMarketing(caminho: string): Promise<unknown> {
  for (let t = 0; ; t++) {
    try {
      return await rdmGet(caminho);
    } catch (e) {
      if (t >= 2) throw e;
      await pausa(4000 * (t + 1));
    }
  }
}

/**
 * Detalhe de cada item de uma lista já copiada do Marketing (e-mails, fluxos,
 * landing pages, segmentações, contatos). Um arquivo por página da lista.
 */
export async function copiarDetalhesDoMarketing(pedido: {
  /** pasta da lista no bucket, ex.: mkt/platform/emails */
  pasta: string;
  /** caminho do detalhe, com {id} */
  modelo: string;
  arquivo: number;
  arquivos: number;
  destino: string;
}) {
  const inicio = Date.now();
  const lista = (await listarArquivos(pedido.pasta)).filter((n) => /p\d{4}\.json$/.test(n));
  let feitos = 0;
  const erros: string[] = [];
  let i = pedido.arquivo;
  for (; i < Math.min(lista.length, pedido.arquivo + pedido.arquivos); i++) {
    if (Date.now() - inicio > 200_000) break;
    const nome = `${pedido.destino}/${lista[i].split("/").pop()}`;
    const { itens } = itensDaResposta(await lerJson(lista[i]));
    const ids = (itens as Array<{ id?: string | number; uuid?: string }>)
      .map((x) => String(x.uuid ?? x.id ?? ""))
      .filter(Boolean);
    const saida: Array<{ id: string; dados: unknown; erro?: string }> = [];
    for (let k = 0; k < ids.length; k += 5) {
      saida.push(
        ...(await Promise.all(
          ids.slice(k, k + 5).map(async (id) => {
            const caminho = pedido.modelo.replace("{id}", encodeURIComponent(id));
            if (!caminhoPermitido("mkt", caminho)) return { id, dados: null, erro: "caminho" };
            try {
              return { id, dados: await lerDoMarketing(caminho) };
            } catch (e) {
              const erro = (e instanceof Error ? e.message : String(e)).slice(0, 200);
              erros.push(`${id}: ${erro}`);
              return { id, dados: null, erro };
            }
          }),
        )),
      );
    }
    await gravarJson(nome, { itens: saida });
    feitos += saida.filter((s) => s.dados != null).length;
  }
  return {
    arquivos: lista.length,
    proximo: i,
    acabou: i >= lista.length,
    feitos,
    falhas: erros.length,
    erros: erros.slice(0, 3),
  };
}

/**
 * Eventos inteiros do RD Marketing (com as respostas do formulário e a origem
 * do tráfego, que lead_conversoes não guarda). Alcança quem converteu a partir
 * de `desde` e todo contato que não virou lead no Compass. Arquivo já copiado
 * é pulado; arquivo com falha não é gravado, para a próxima passada refazer.
 */
export async function copiarEventosBrutos(pedido: {
  arquivo: number;
  arquivos: number;
  desde: string;
}) {
  const inicio = Date.now();
  const lista = (await listarArquivos(PASTA_BASE_MKT)).filter((n) => /p\d{4}\.json$/.test(n));
  const prontos = new Set((await listarArquivos(DESTINO_EVENTOS)).map((n) => n.split("/").pop()));
  let contatos = 0;
  let eventos = 0;
  const erros: string[] = [];
  let i = pedido.arquivo;
  for (; i < Math.min(lista.length, pedido.arquivo + pedido.arquivos); i++) {
    if (Date.now() - inicio > 45_000) break;
    const nome = String(lista[i].split("/").pop());
    if (prontos.has(nome)) continue;
    const conteudo = await lerJson(lista[i]);
    if (conteudo == null) throw new Error(`Não consegui ler ${lista[i]}`);
    const base = itensDaResposta(conteudo).itens as ContatoDaBase[];
    const { data, error } = await supabaseAdmin
      .from("leads")
      .select("rd_marketing_id")
      .in(
        "rd_marketing_id",
        base.map((c) => c.uuid),
      );
    if (error) throw new Error(error.message);
    const pedidos = eventosAPedir(
      base,
      (data ?? []).map((l) => l.rd_marketing_id),
      pedido.desde,
    );
    const saida: Array<{ uuid: string; tipo: string; eventos: unknown }> = [];
    let falhas = 0;
    for (let k = 0; k < pedidos.length; k += 8) {
      await Promise.all(
        pedidos.slice(k, k + 8).map(async ({ uuid, tipo }) => {
          try {
            const r = await lerDoMarketing(
              `/platform/contacts/${encodeURIComponent(uuid)}/events?event_type=${tipo}`,
            );
            saida.push({ uuid, tipo, eventos: r });
            eventos += Array.isArray(r) ? r.length : 0;
          } catch (e) {
            falhas++;
            erros.push(`${uuid}: ${(e instanceof Error ? e.message : String(e)).slice(0, 120)}`);
          }
        }),
      );
    }
    if (falhas) continue;
    await gravarJson(`${DESTINO_EVENTOS}/${nome}`, { itens: saida });
    contatos += new Set(saida.map((x) => x.uuid)).size;
  }
  return {
    arquivos: lista.length,
    proximo: i,
    acabou: i >= lista.length,
    contatos,
    eventos,
    falhas: erros.length,
    erros: erros.slice(0, 3),
  };
}

const TABELAS = ["rd_deals", "rd_contacts", "rd_organizations", "lead_conversoes"] as const;

/** Tabela com a cópia do RD que já está no Compass → arquivos de mil linhas. */
export async function exportarTabela(pedido: { tabela: string; pagina: number; paginas: number }) {
  const tabela = TABELAS.find((t) => t === pedido.tabela);
  if (!tabela) throw new Error("Tabela não permitida");
  const chave = tabela === "lead_conversoes" ? "id" : "rd_id";
  let linhas = 0;
  let pagina = pedido.pagina;
  for (; pagina < pedido.pagina + pedido.paginas; pagina++) {
    const { data, error } = await supabaseAdmin
      .from(tabela as never)
      .select("*")
      .order(chave as never, { ascending: true })
      .range((pagina - 1) * 1000, pagina * 1000 - 1);
    if (error) throw new Error(error.message);
    const lote = (data ?? []) as unknown[];
    if (!lote.length) return { linhas, proximaPagina: pagina, acabou: true };
    await gravarJson(`compass/${tabela}/p${String(pagina).padStart(4, "0")}.json`, lote);
    linhas += lote.length;
  }
  return { linhas, proximaPagina: pagina, acabou: false };
}

/** Lista temporária (1 h) para baixar as pastas pedidas do bucket. */
export async function listaDeDownload(pastas: string[]) {
  const nomes = (await Promise.all(pastas.map(listarArquivos))).flat();
  const links: Array<{ nome: string; url: string }> = [];
  for (let i = 0; i < nomes.length; i += 500) {
    const lote = nomes.slice(i, i + 500);
    const { data, error } = await supabaseAdmin.storage
      .from(BUCKET_COPIA_RD)
      .createSignedUrls(lote, 3600);
    if (error) throw new Error(error.message);
    for (const l of data ?? [])
      if (l.path && l.signedUrl) links.push({ nome: l.path, url: l.signedUrl });
  }
  const manifesto = "manifesto/lista.json";
  await gravarJson(manifesto, links);
  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET_COPIA_RD)
    .createSignedUrl(manifesto, 3600);
  if (error) throw new Error(error.message);
  return { arquivos: links.length, url: data.signedUrl };
}
