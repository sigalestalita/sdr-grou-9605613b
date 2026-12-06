/**
 * De onde sai o valor do negócio na releitura do RD.
 *
 * O campo `[backup] Valor` (slug `grou-valor`) perdeu a vírgula na migração
 * do HubSpot: 3.274,80 virou o inteiro 32748, e os valores desse campo são
 * inteiros. Ele não pode vencer itens de linha nem o valor que o ADM lançou.
 * Sem essas fontes, e com o valor nativo do RD em zero, o backup ainda entra
 * — é o único número que sobrou.
 */

export type FonteDoValor = "nativo" | "itens" | "adm_bruto" | "adm_liquido" | "backup" | "nenhum";

export function valorDoNegocioRd(opts: {
  /** amount_total / amount_unique. Zero ou ausente não conta. */
  nativo: number | null;
  /** null = o negócio não tem item. Zero = tem item e a soma é zero. */
  totalItens: number | null;
  /** null = campo vazio. Zero conta como valor lançado. */
  admBruto: number | null;
  admLiquido: number | null;
  backup: number | null;
}): { amount: number; fonte: FonteDoValor } {
  if (opts.nativo != null && opts.nativo > 0) return { amount: opts.nativo, fonte: "nativo" };
  if (opts.totalItens != null) return { amount: positivo(opts.totalItens), fonte: "itens" };
  if (opts.admBruto != null) return { amount: positivo(opts.admBruto), fonte: "adm_bruto" };
  if (opts.admLiquido != null) return { amount: positivo(opts.admLiquido), fonte: "adm_liquido" };
  if (opts.backup != null && opts.backup > 0) return { amount: opts.backup, fonte: "backup" };
  return { amount: 0, fonte: "nenhum" };
}

const positivo = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
