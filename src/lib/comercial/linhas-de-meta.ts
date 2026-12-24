/*
 * Linhas de meta — parte pura, sem banco (regra da Talita, 23/12/2026).
 *
 * Uma pessoa pode ter mais de uma meta no mês, e cada venda conta em uma só
 * delas: a Mariana tem Empresas e Consultorias; a do Sicredi é do Maicon,
 * separada da geral dele. "Novos clientes" é do time inteiro (sem dono): a
 * venda para cliente novo conta na meta de quem vendeu E nesta, mas entra uma
 * vez só no total da empresa.
 */

export const ESCOPOS_DE_META = [
  "ambos",
  "novos",
  "carteira",
  "empresas",
  "consultorias",
  "sicredi",
  "novos_time",
] as const;
export type EscopoDeMeta = (typeof ESCOPOS_DE_META)[number];

export const ESCOPO_LABEL: Record<EscopoDeMeta, string> = {
  ambos: "Geral (novos + carteira)",
  novos: "Novos negócios",
  carteira: "Carteira / renovação",
  empresas: "Empresas",
  consultorias: "Consultorias",
  sicredi: "Sicredi",
  novos_time: "Novos clientes (time todo)",
};

/** A meta do time não tem dono. */
export const META_DO_TIME: EscopoDeMeta = "novos_time";

export type LinhaDeMeta = "geral" | "empresas" | "consultorias" | "sicredi";
export const LINHA_LABEL: Record<LinhaDeMeta, string> = {
  geral: "Geral",
  empresas: "Empresas",
  consultorias: "Consultorias",
  sicredi: "Sicredi",
};
const ORDEM: LinhaDeMeta[] = ["geral", "empresas", "consultorias", "sicredi"];

export type VendaParaMeta = { consultoria: boolean; sicredi: boolean };

/** Novos, carteira e ambos são a mesma linha; a do time não é de ninguém. */
export function linhaDoEscopo(escopo: string): LinhaDeMeta | null {
  if (escopo === META_DO_TIME) return null;
  if (escopo === "empresas" || escopo === "consultorias" || escopo === "sicredi") return escopo;
  return "geral";
}

/** Linhas de meta de uma pessoa no mês. Sem meta nenhuma, vale a geral. */
export function linhasDaPessoa(escopos: string[]): LinhaDeMeta[] {
  const tem = new Set(escopos.map(linhaDoEscopo));
  const linhas = ORDEM.filter((l) => tem.has(l));
  return linhas.length ? linhas : ["geral"];
}

/** Em qual das metas da pessoa a venda conta. null = em nenhuma. */
export function linhaDaVenda(v: VendaParaMeta, linhas: LinhaDeMeta[]): LinhaDeMeta | null {
  if (v.sicredi && linhas.includes("sicredi")) return "sicredi";
  if (v.consultoria && linhas.includes("consultorias")) return "consultorias";
  if (!v.consultoria && linhas.includes("empresas")) return "empresas";
  return linhas.includes("geral") ? "geral" : null;
}

export const ehSicredi = (nome: string | null | undefined) => /sicredi/i.test(nome ?? "");

export type ConfigDaMeta = {
  meta_faturamento_mensal?: number | null;
  meta_faturamento_por_ano?: Record<string, number> | null;
};

/**
 * Meta mensal da empresa no ano. Sem número próprio, vale o do último ano
 * anterior cadastrado e, por fim, o valor único antigo.
 */
export function metaDaEmpresaNoAno(
  conf: ConfigDaMeta,
  ano: number | string,
  padrao: number,
): number {
  const porAno = conf.meta_faturamento_por_ano ?? {};
  const melhor = Object.keys(porAno)
    .filter((a) => Number(a) <= Number(ano))
    .sort((a, b) => Number(b) - Number(a))[0];
  if (melhor) return Number(porAno[melhor]) || 0;
  return Number(conf.meta_faturamento_mensal ?? padrao);
}

/** Configuração com a meta do ano trocada; os outros anos ficam como estão. */
export function comMetaDoAno<T extends ConfigDaMeta>(conf: T, ano: number, valor: number): T {
  return {
    ...conf,
    meta_faturamento_por_ano: { ...(conf.meta_faturamento_por_ano ?? {}), [String(ano)]: valor },
  };
}
