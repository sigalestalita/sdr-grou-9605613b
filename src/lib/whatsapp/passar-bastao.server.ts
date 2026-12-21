/*
 * Passar o bastão para uma pessoa.
 *
 * Existiam dois caminhos até aqui — a decisão de handoff e a resposta que
 * promete alguém — e só o primeiro transferia de verdade. Era assim que a IA
 * avisava "a pessoa especialista vai te chamar" sem que ninguém assumisse, e
 * na mensagem seguinte avisava de novo.
 *
 * Com a transferência num lugar só, prometer e cumprir andam juntos.
 */

export async function passarBastaoParaHumano({
  admin,
  conversaId,
  leadId,
  donoDoBastao,
  motivo,
  preview,
  unreadCount,
  origem,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any;
  conversaId: string;
  leadId: string;
  donoDoBastao: string;
  motivo: string;
  preview: string;
  /*
   * O webhook já incrementou as não lidas ao gravar a mensagem. Passar o
   * número de novo aqui sobrescrevia com a leitura velha e apagava o aviso.
   * Quem não veio desse caminho ainda pode mandar o valor absoluto.
   */
  unreadCount?: number;
  origem: string;
}): Promise<void> {
  const agora = new Date().toISOString();

  await admin
    .from("whatsapp_conversations")
    .update({
      assigned_user_id: donoDoBastao,
      status: "pending",
      last_message_at: agora,
      last_preview: preview.slice(0, 200),
      ...(unreadCount !== undefined ? { unread_count: unreadCount } : {}),
    })
    .eq("id", conversaId);

  await admin
    .from("leads")
    .update({ assigned_to: donoDoBastao, last_action_at: agora })
    .eq("id", leadId);

  // Passar o bastão não muda a etapa (quem move é a SDR, 21/12/2026); o card
  // mostra "Bastão para a SDR" até alguém assumir.

  await admin.from("lead_interactions").insert({
    lead_id: leadId,
    author_id: null,
    type: "routing",
    content: "Lead transferido automaticamente da IA para atendimento humano.",
    metadata: { assignee_user_id: donoDoBastao, source: origem, reason: motivo },
  });
}
