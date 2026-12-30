/*
 * Abertura com hora marcada (30/12/2026): quem converteu entre 23 e 29/12
 * ficou numa aba da planilha que o Compass não lia. Ao entrarem de uma vez,
 * uma parte receberia a 1ª mensagem no meio da noite e o resto (mais de 24h)
 * não receberia nunca. Com `app_settings.abertura_programada` = { de, ate, em },
 * quem converteu entre `de` e `ate` espera e recebe a abertura em `em`.
 */

export const CHAVE_ABERTURA_PROGRAMADA = "abertura_programada";

/** Envios por rodada: a rodada (a cada 2 min) não pode ficar longa demais. */
export const PROGRAMADOS_POR_RODADA = 8;

/** Depois deste tempo sem conseguir enviar, a mensagem perdeu o sentido. */
const VALIDADE_MS = 24 * 3600 * 1000;

export type AberturaProgramada = { de: number; ate: number; em: number };

export function lerAberturaProgramada(valor: unknown): AberturaProgramada | null {
  const v = (valor ?? {}) as Record<string, unknown>;
  const ms = (x: unknown) => (typeof x === "string" ? Date.parse(x) : NaN);
  const p = { de: ms(v.de), ate: ms(v.ate), em: ms(v.em) };
  if (![p.de, p.ate, p.em].every(Number.isFinite) || p.de >= p.ate) return null;
  return p;
}

/** Converteu no período programado: fica fora do envio imediato. */
export function ehDoPeriodo(p: AberturaProgramada | null, conversao: string): boolean {
  if (!p) return false;
  const t = Date.parse(conversao);
  return t >= p.de && t < p.ate;
}

export function estaNaHora(p: AberturaProgramada | null, agora: number): boolean {
  return !!p && agora >= p.em && agora < p.em + VALIDADE_MS;
}
