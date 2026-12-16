/*
 * Quem é avisado de uma resposta no WhatsApp (sino, som e balão "respondeu").
 *
 * Cada pessoa é avisada só do que é dela: conversa atribuída a ela, assumida
 * por ela ou, sem responsável, num número dela ou de um lead dela. Antes isso
 * valia só para a gestão; quem não era gestão recebia toda conversa sem
 * responsável que conseguia ver, inclusive do celular pessoal de um colega
 * (16/12/2026: a Taís deixou de ser super admin e passou a receber os avisos
 * das conversas do número da Mariana).
 */

export type ConversaParaAviso = {
  assigned_user_id: string | null;
  assumed_by_user_id?: string | null;
  account_id: string | null;
  /** Dono do lead da conversa (quem atende esse lead). */
  dono_do_lead?: string | null;
};

export type QuemEstaOlhando = {
  userId: string;
  /** Super admin ou gestão. */
  gestao: boolean;
  /** Números (contas) cujo dono é a pessoa. */
  minhasContas: Set<string>;
  /** Números pessoais espelhados (o celular de alguém). */
  espelhadas: Set<string>;
};

export function conversaAvisa(r: ConversaParaAviso, q: QuemEstaOlhando): boolean {
  const meuNumero = !!r.account_id && q.minhasContas.has(r.account_id);
  const pessoal = !!r.account_id && q.espelhadas.has(r.account_id);
  const semResponsavel = !r.assigned_user_id;
  const minha =
    r.assigned_user_id === q.userId ||
    r.assumed_by_user_id === q.userId ||
    (semResponsavel && meuNumero) ||
    // Lead meu sem responsável na conversa; no celular pessoal de outra pessoa não.
    (semResponsavel && r.dono_do_lead === q.userId && (!pessoal || meuNumero));
  if (!minha) return false;
  // Gestão não é avisada do próprio número pessoal: o celular já avisa.
  if (q.gestao && pessoal) return false;
  return true;
}

export type EstadoDaConversa = { id: string; unread: number };

/**
 * Conversas com mensagem nova do cliente desde a última olhada: entrou na
 * lista ou o número de não lidas subiu. Mensagem enviada (pela IA ou por
 * alguém do time) muda a hora da conversa mas não as não lidas, e não avisa
 * mais — antes aparecia como "fulano respondeu" com o texto da própria Grou.
 */
export function conversasComNovidade<T extends EstadoDaConversa>(
  antes: Map<string, number>,
  agora: T[],
): T[] {
  return agora.filter((c) => c.unread > (antes.get(c.id) ?? 0));
}
