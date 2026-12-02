import type { Gatilho } from "./modelo";
export function colunaDoEngajamento(g: Gatilho) {
  return g.tipo === "email_clicado"
    ? "clicado_em"
    : g.min_aberturas === 2
      ? "ultima_abertura_em"
      : "aberto_em";
}
export function negocioInterrompeNutricao(status: string, ganhoEm: string | null, desde: string) {
  return status === "open" || (status === "won" && ganhoEm !== null && ganhoEm >= desde);
}
