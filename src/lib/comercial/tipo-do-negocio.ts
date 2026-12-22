/*
 * Tipo de negócio no pipeline comercial: novo cliente ou carteira (up-sell,
 * cross-sell). Cada comercial filtra o próprio pipeline por isso.
 *
 * O funil é a fonte principal (Novos Negócios / Indicação = novo; UP SELL –
 * Recompra = up-sell; CROSS SELL – Cliente = cross-sell). Dentro de Novos
 * Negócios, o tipo de venda do negócio corrige o caso de quem já é cliente
 * ("Recompra", "upsell", "cross_sell"), que é carteira mesmo estando lá.
 */

/*
 * Regra da Talita (22/12/2026), pelo "[C] Tipo de venda" do RD: Novos
 * Negócios, Novos Consultoria, Indicação e Self Guru = novo; Up Sell e Cross
 * Sell = carteira; sem tipo de venda = carteira também ("sem_tipo": os ganhos
 * antigos do RD de antes de o campo existir, todos no funil Novos Negócios).
 */
export type TipoDoNegocio = "novo" | "upsell" | "cross_sell" | "sem_tipo";
export type FiltroDeTipo = "todos" | "novo" | "carteira" | "upsell" | "cross_sell";

export const FILTROS_DE_TIPO: Array<{ id: FiltroDeTipo; rotulo: string; dica: string }> = [
  { id: "todos", rotulo: "Todos", dica: "Novos e carteira" },
  { id: "novo", rotulo: "Novos", dica: "Cliente novo (Novos Negócios, Indicação)" },
  {
    id: "carteira",
    rotulo: "Carteira",
    dica: "Up-sell, cross-sell e negócio sem tipo de venda",
  },
  { id: "upsell", rotulo: "Up-sell", dica: "Recompra, mais do mesmo produto" },
  { id: "cross_sell", rotulo: "Cross-sell", dica: "Outro produto para quem já é cliente" },
];

const norm = (t: string | null | undefined) =>
  (t ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

export function tipoDoNegocio(d: {
  tipoVenda?: string | null;
  slugDoFunil?: string | null;
}): TipoDoNegocio {
  const funil = norm(d.slugDoFunil);
  if (funil.startsWith("up_sell") || funil.includes("recompra")) return "upsell";
  if (funil.startsWith("cross_sell")) return "cross_sell";
  const tipo = norm(d.tipoVenda);
  if (tipo.startsWith("cross")) return "cross_sell";
  if (tipo === "upsell" || tipo === "up_sell" || tipo === "recompra") return "upsell";
  if (!tipo) return "sem_tipo";
  return "novo";
}

export function passaNoFiltroDeTipo(tipo: TipoDoNegocio, filtro: FiltroDeTipo): boolean {
  if (filtro === "todos") return true;
  if (filtro === "carteira") return tipo !== "novo";
  return tipo === filtro;
}
