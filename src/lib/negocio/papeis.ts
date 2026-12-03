/** O papel de cada pessoa na negociação. */
export const PAPEIS_NO_NEGOCIO = [
  "Decisor",
  "Influenciador",
  "Usuário",
  "Financeiro / compras",
  "Indicou",
  "Outro",
] as const;

export type PapelNoNegocio = (typeof PAPEIS_NO_NEGOCIO)[number];

/** Só os dígitos, com DDI 55 quando o número é brasileiro sem DDI — para o link do WhatsApp. */
export function linkDoWhatsapp(telefone: string | null | undefined): string | null {
  const d = (telefone ?? "").replace(/\D/g, "");
  if (d.length < 10) return null;
  const comDdi = d.length <= 11 ? `55${d}` : d;
  return `https://wa.me/${comDdi}`;
}
