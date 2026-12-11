import { filtroDoResponsavel } from "@/lib/comercial/responsavel";

/*
 * Listagem do kanban comercial.
 *
 * O PostgREST devolve no máximo 1.000 linhas por pedido, sem erro. Um
 * .limit(600) (ou 3.000) ainda cortava os abertos mais antigos e a soma das
 * etapas mentia. Aqui os abertos do funil escolhido vêm página a página até
 * acabar. Fechados, quando a tela pede, param num teto alto e a tela avisa —
 * aberto nunca entra nesse teto.
 */

/** Tamanho de cada pedido. Igual ao max_rows do PostgREST, para a página não vir cortada no meio. */
export const PAGINA = 1000;

/**
 * Teto só dos fechados (ganhos e perdidos). O funil comercial tem histórico
 * grande; os abertos não usam este número.
 */
export const TETO_FECHADOS = 5_000;

/** Primeira leva de cards por coluna (ou por tipo de venda, dentro da coluna). */
export const CARDS_POR_LEVA = 20;

const MAX_PAGINAS_ABERTAS = 400;

export type FiltroNegocios = {
  pipelineIds: string[];
  semResponsavel: boolean;
  executivoId: string | null;
  /** open = só abertos; fechado = ganho, perdido e qualquer outro status. */
  status: "open" | "fechado";
  /** created_at inclusive, em ISO. */
  criadoDesde?: string | null;
  /** created_at exclusivo, em ISO. */
  criadoAntes?: string | null;
  /** closed_at inclusive/exclusivo, em ISO: data da venda (ou da perda). Só nos fechados. */
  fechadoDesde?: string | null;
  fechadoAntes?: string | null;
};

export type Pagina = { data: unknown[] | null; error: { message: string } | null };

/** O pedaço do construtor do Supabase que a listagem usa. Sem .limit(): o corte era silencioso. */
export type PedidoDeals = {
  select: (cols: string) => PedidoDeals;
  order: (col: string, opts: { ascending: boolean }) => PedidoDeals;
  in: (col: string, vals: readonly string[]) => PedidoDeals;
  eq: (col: string, val: string) => PedidoDeals;
  neq: (col: string, val: string) => PedidoDeals;
  is: (col: string, val: null) => PedidoDeals;
  or: (expr: string) => PedidoDeals;
  gte: (col: string, val: string) => PedidoDeals;
  lt: (col: string, val: string) => PedidoDeals;
  range: (de: number, ate: number) => PromiseLike<Pagina>;
};

export function consultarPagina(
  criar: () => PedidoDeals,
  filtro: FiltroNegocios,
  cols: string,
  de: number,
  ate: number,
) {
  let q = criar()
    .select(cols)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: true })
    .in("pipeline_id", filtro.pipelineIds);
  if (filtro.semResponsavel) q = q.is("executivo_user_id", null).is("owner_user_id", null);
  else if (filtro.executivoId) q = q.or(filtroDoResponsavel(filtro.executivoId));
  q = filtro.status === "open" ? q.eq("status", "open") : q.neq("status", "open");
  // Negócio arquivado numa mescla não volta para o funil.
  q = q.is("absorvido_por", null);
  if (filtro.criadoDesde) q = q.gte("created_at", filtro.criadoDesde);
  if (filtro.criadoAntes) q = q.lt("created_at", filtro.criadoAntes);
  if (filtro.status === "fechado") {
    if (filtro.fechadoDesde) q = q.gte("closed_at", filtro.fechadoDesde);
    if (filtro.fechadoAntes) q = q.lt("closed_at", filtro.fechadoAntes);
  }
  return q.range(de, ate);
}

async function lerPagina<T>(
  consulta: (de: number, ate: number) => PromiseLike<Pagina>,
  de: number,
  ate: number,
) {
  const { data, error } = await consulta(de, ate);
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

/** Lê enquanto a página voltar cheia. Se o volume passar do segurança, erra — não devolve a lista pela metade. */
export async function todasAsPaginasAbertas<T>(
  consulta: (de: number, ate: number) => PromiseLike<Pagina>,
  maxPaginas = MAX_PAGINAS_ABERTAS,
): Promise<T[]> {
  const out: T[] = [];
  for (let pagina = 0; pagina < maxPaginas; pagina++) {
    const de = pagina * PAGINA;
    const linhas = await lerPagina<T>(consulta, de, de + PAGINA - 1);
    out.push(...linhas);
    if (linhas.length < PAGINA) return out;
  }
  throw new Error(
    "A lista de negócios abertos não coube na leitura página a página. Nada foi cortado em silêncio: recarregue ou avise a equipe.",
  );
}

/** Para no teto. Se a página seguinte ainda tiver linha, `limitado` avisa a tela. */
export async function paginasAteOTeto<T>(
  consulta: (de: number, ate: number) => PromiseLike<Pagina>,
  teto: number,
): Promise<{ linhas: T[]; limitado: boolean }> {
  const out: T[] = [];
  for (let de = 0; de < teto; de += PAGINA) {
    const tamanho = Math.min(PAGINA, teto - de);
    const linhas = await lerPagina<T>(consulta, de, de + tamanho - 1);
    out.push(...linhas);
    if (linhas.length < tamanho) return { linhas: out, limitado: false };
  }
  const extra = await lerPagina<T>(consulta, teto, teto);
  return { linhas: out, limitado: extra.length > 0 };
}

function porAtualizacao(a: unknown, b: unknown): number {
  const au = String((a as { updated_at?: string | null }).updated_at ?? "");
  const bu = String((b as { updated_at?: string | null }).updated_at ?? "");
  if (au !== bu) return au < bu ? 1 : -1;
  const ai = String((a as { id?: string | null }).id ?? "");
  const bi = String((b as { id?: string | null }).id ?? "");
  if (ai !== bi) return ai < bi ? -1 : 1;
  return 0;
}

export async function carregarNegociosDoFunil<T>(
  criar: () => PedidoDeals,
  opts: {
    cols: string;
    pipelineIds: string[];
    semResponsavel: boolean;
    executivoId: string | null;
    incluirFechados: boolean;
    criadoDesde?: string | null;
    criadoAntes?: string | null;
    fechadoDesde?: string | null;
    fechadoAntes?: string | null;
    tetoFechados?: number;
    maxPaginasAbertas?: number;
  },
): Promise<{ negocios: T[]; fechadosLimitados: boolean; fechadosCarregados: number }> {
  if (opts.pipelineIds.length === 0) {
    return { negocios: [], fechadosLimitados: false, fechadosCarregados: 0 };
  }
  const base = {
    pipelineIds: opts.pipelineIds,
    semResponsavel: opts.semResponsavel,
    executivoId: opts.executivoId,
    criadoDesde: opts.criadoDesde,
    criadoAntes: opts.criadoAntes,
    fechadoDesde: opts.fechadoDesde,
    fechadoAntes: opts.fechadoAntes,
  };
  const abertos = await todasAsPaginasAbertas<T>(
    (de, ate) => consultarPagina(criar, { ...base, status: "open" }, opts.cols, de, ate),
    opts.maxPaginasAbertas,
  );
  if (!opts.incluirFechados) {
    return { negocios: abertos, fechadosLimitados: false, fechadosCarregados: 0 };
  }
  const fechados = await paginasAteOTeto<T>(
    (de, ate) => consultarPagina(criar, { ...base, status: "fechado" }, opts.cols, de, ate),
    opts.tetoFechados ?? TETO_FECHADOS,
  );
  return {
    negocios: [...abertos, ...fechados.linhas].sort(porAtualizacao),
    fechadosLimitados: fechados.limitado,
    fechadosCarregados: fechados.linhas.length,
  };
}

export type FunilLista = { id: string; nome: string; slug: string };

/** Quebra os cards da coluna pelo funil (tipo de venda), na ordem dos funis. */
export function gruposPorTipo<T extends { pipeline_id?: string | null }>(
  deals: readonly T[],
  funis: readonly FunilLista[],
): { funil: FunilLista; deals: T[] }[] {
  const ordem = new Map(funis.map((f, i) => [f.id, i]));
  const porId = new Map<string, T[]>();
  for (const d of deals) {
    const id = d.pipeline_id ?? "";
    const lista = porId.get(id);
    if (lista) lista.push(d);
    else porId.set(id, [d]);
  }
  return [...porId.entries()]
    .map(([id, lista]) => ({
      funil: funis.find((f) => f.id === id) ?? { id, nome: "Outro funil", slug: "" },
      deals: lista,
    }))
    .sort(
      (a, b) =>
        (ordem.get(a.funil.id) ?? 999) - (ordem.get(b.funil.id) ?? 999) ||
        a.funil.nome.localeCompare(b.funil.nome, "pt"),
    );
}

/** O que a coluna desenha agora. O restante continua na conta e no valor, só não vira card ainda. */
export function recortarCards<T>(
  items: readonly T[],
  quantos: number,
): { visiveis: T[]; restantes: number } {
  const n = Math.min(items.length, Math.max(0, quantos));
  return { visiveis: items.slice(0, n), restantes: items.length - n };
}

function ptNumero(n: number): string {
  return Math.trunc(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Subtítulo do kanban. `onde` é "em Novos Negócios", "nos funis de Vendas" ou "neste funil". */
export function textoDaListagem(opts: {
  quantidade: number;
  fechados: boolean;
  onde: string;
}): string {
  const oQue = opts.fechados ? "negócios" : "negócios abertos";
  return `${ptNumero(opts.quantidade)} ${oQue} ${opts.onde}`;
}
