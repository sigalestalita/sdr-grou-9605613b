/*
 * Por qual número responder (21/12/2026, caso Flávio/Biscoitê): a conversa é
 * uma só por lead, mas o lead pode ter escrito em outro número — a campanha
 * sai pelo número da Grou quando o modelo não está aprovado no número da SDR.
 * O WhatsApp só deixa responder livre no número em que a pessoa escreveu nas
 * últimas 24h; pelo número da conversa dava "Re-engagement message".
 */

/** Ordem de tentativa: o número da última resposta do lead, o da conversa e o padrão. */
export function ordemDasContas(d: {
  daUltimaResposta: string | null;
  daConversa: string | null;
  padrao: string | null;
  janelaAberta: boolean;
}): string[] {
  const lista = d.janelaAberta
    ? [d.daUltimaResposta, d.daConversa, d.padrao]
    : [d.daConversa ?? d.padrao];
  return [...new Set(lista.filter((x): x is string => !!x))];
}

/** Erro da Meta de janela de 24h fechada nesse número (131047). */
export function ehErroDeJanela(erro: string | null | undefined): boolean {
  return /re-?engagement|131047|24 ?h/i.test(erro ?? "");
}
