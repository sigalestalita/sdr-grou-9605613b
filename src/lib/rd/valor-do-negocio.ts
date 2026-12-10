/**
 * Valor do negócio que vem do RD.
 *
 * Vale só o valor único (`amount_unique`). Zero é zero: não cai no total
 * (que soma a recorrência), nem em item, nem no valor do ADM, nem no
 * [backup] Valor. O backup perdeu a vírgula na migração do HubSpot e era
 * reserva — a Talita decidiu que o Compass acompanha o único do RD.
 */

export type FonteDoValor = "unico" | "nenhum";

/** Número do valor único. Ausente ou inválido vira 0, nunca outro campo. */
export function valorUnicoRd(raw: unknown): number {
  if (raw == null || raw === "") return 0;
  const n = typeof raw === "number" ? raw : Number(String(raw).trim().replace(/\s/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/** Alguém do Compass fixou o valor. A releitura e o importador não trocam. */
export function amountEhManual(provenance: unknown): boolean {
  if (!provenance || typeof provenance !== "object") return false;
  return (provenance as Record<string, unknown>).amount === "manual";
}

export function valorDoNegocioRd(opts: {
  /** `amount_unique`. Zero conta. null = o RD não mandou o campo. */
  unico: number | null;
}): { amount: number; fonte: FonteDoValor } {
  if (opts.unico == null || !Number.isFinite(opts.unico)) return { amount: 0, fonte: "nenhum" };
  return { amount: opts.unico, fonte: "unico" };
}
