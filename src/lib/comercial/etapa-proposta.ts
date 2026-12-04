/*
 * Proposta enviada → o negócio vai sozinho para a etapa de envio de proposta.
 *
 * Só avança: negócio que já está em tomada de decisão, emissão de OC/contrato
 * ou fechado fica onde está. A etapa continua mudando à mão (erro, volta atrás).
 * A ordem das etapas não é confiável em todos os funis (veio do RD), então o
 * "depois do envio" é dito pelo nome da etapa, não pela ordem.
 */

export type EtapaDoFunil = { id: string; slug: string; nome: string; kind: string };

const ENVIO = /(^|-)envio-(de-)?proposta$|^proposta(-enviada)?$/;
const DEPOIS_DO_ENVIO = /tomada-(de-)?decisao|emissao-(de-)?oc/;

/** A etapa para onde o negócio vai ao enviar a proposta, ou null se não deve mudar. */
export function etapaAoEnviarProposta(
  etapas: EtapaDoFunil[],
  atualId: string | null,
): string | null {
  const alvo = etapas.find((e) => e.kind === "open" && ENVIO.test(e.slug));
  if (!alvo || alvo.id === atualId) return null;
  const atual = etapas.find((e) => e.id === atualId);
  if (atual && (atual.kind !== "open" || DEPOIS_DO_ENVIO.test(atual.slug))) return null;
  return alvo.id;
}
