/*
 * Reconversão: a pessoa que já tinha card converte de novo (formulário,
 * anúncio). O card não é recriado, o envio vai para
 * form_payload.reconversoes. A abertura de primeiro contato só olhava o card
 * novo, então quem reconvertia nunca recebia mensagem (reunião CS 04/12/2026:
 * "o WhatsApp do SDR só chama na primeira conversão"; em 04/12 havia 20 cards
 * em Novo lead reconvertidos sem conversa nenhuma).
 */

/** Etapas em que a reconversão reabre o contato (nada de agendado, no-show ou desqualificado). */
export const ETAPAS_QUE_REABREM = ["novo", "qualificacao", "em_contato", "aguardando"] as const;

/** Sem mensagem nenhuma (de qualquer lado) neste tempo = conversa parada. */
export const DIAS_DE_CONVERSA_PARADA = 30;

/** Instante (ISO) da reconversão mais recente dentro da janela, ou null. */
export function reconversaoNaJanela(
  formPayload: unknown,
  desde: number,
  ate: number,
): string | null {
  const lista = (formPayload as { reconversoes?: unknown } | null)?.reconversoes;
  if (!Array.isArray(lista)) return null;
  let melhor: string | null = null;
  for (const r of lista) {
    const em = (r as { em?: unknown } | null)?.em;
    if (typeof em !== "string") continue;
    const t = Date.parse(em);
    if (!Number.isFinite(t) || t < desde || t > ate) continue;
    if (!melhor || t > Date.parse(melhor)) melhor = new Date(t).toISOString();
  }
  return melhor;
}
