import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getRdTokenInfo } from "@/lib/rd-token.server";
import { arquivoDaPagina, caminhoPermitido, itensDaResposta, type FonteRd } from "./copia-bruta";
import { rdGet } from "./rd-api.server";
import { rdmGet } from "./marketing-api.server";

export const BUCKET_COPIA_RD = "rd-backup";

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
    cursor = (obj.next_page as string | null | undefined) ?? null;
    if (!paginado || lista.itens.length === 0 || obj.has_more === false) {
      acabou = true;
      pagina++;
      break;
    }
  }
  return { caminho, itens, total, chave, chaves, proximaPagina: pagina, cursor, acabou, erro };
}
