/*
 * Conversas de WhatsApp de uma pessoa como atendente humana (filtro da caixa
 * de entrada, pedido da gestão em 07/12/2026: "quantas estão aguardando a
 * Lisiane ou passaram por ela como humana").
 *
 *  - aguardando: o bastão foi passado (status pending) e a conversa é dela —
 *    atribuída a ela ou, sem atribuição, o lead é dela.
 *  - passou: ela escreveu como gente na conversa (sender_user_id), assumiu a
 *    conversa, ou é mensagem humana sem autor no número dela (coexistência:
 *    o que ela manda pelo celular chega sem autor).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Cliente = { from: (tabela: string) => any };

export type ModoHumano = "aguardando" | "passou" | "ambos";

const REMETENTES_HUMANOS = ["sdr", "agent", "human"];
const PAGINA = 1000;

async function paginas<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  max = 20,
): Promise<T[]> {
  const out: T[] = [];
  for (let p = 0; p < max; p++) {
    const { data, error } = await consulta(p * PAGINA, p * PAGINA + PAGINA - 1);
    if (error) break;
    const linhas = data ?? [];
    out.push(...linhas);
    if (linhas.length < PAGINA) break;
  }
  return out;
}

export async function conversasDaPessoa(
  db: Cliente,
  pessoaId: string,
  modo: ModoHumano,
): Promise<Set<string>> {
  const ids = new Set<string>();

  if (modo === "aguardando" || modo === "ambos") {
    const pendentes = await paginas<{
      id: string;
      assigned_user_id: string | null;
      leads: { assigned_to: string | null } | null;
    }>((de, ate) =>
      db
        .from("whatsapp_conversations")
        .select("id, assigned_user_id, leads:lead_id(assigned_to)")
        .eq("status", "pending")
        .range(de, ate),
    );
    for (const c of pendentes) {
      const dono = c.assigned_user_id ?? c.leads?.assigned_to ?? null;
      if (dono === pessoaId) ids.add(c.id);
    }
  }

  if (modo === "passou" || modo === "ambos") {
    const [escreveu, assumiu, contas] = await Promise.all([
      paginas<{ conversation_id: string | null }>((de, ate) =>
        db
          .from("whatsapp_messages")
          .select("conversation_id")
          .eq("sender_user_id", pessoaId)
          .in("sender_type", REMETENTES_HUMANOS)
          .range(de, ate),
      ),
      paginas<{ id: string }>((de, ate) =>
        db
          .from("whatsapp_conversations")
          .select("id")
          .eq("assumed_by_user_id", pessoaId)
          .range(de, ate),
      ),
      db.from("whatsapp_accounts").select("id").eq("owner_user_id", pessoaId),
    ]);
    for (const m of escreveu) if (m.conversation_id) ids.add(m.conversation_id);
    for (const c of assumiu) ids.add(c.id);

    const minhasContas = new Set(((contas?.data ?? []) as Array<{ id: string }>).map((c) => c.id));
    if (minhasContas.size > 0) {
      const semAutor = await paginas<{
        conversation_id: string | null;
        whatsapp_conversations: { account_id: string | null } | null;
      }>((de, ate) =>
        db
          .from("whatsapp_messages")
          .select("conversation_id, whatsapp_conversations:conversation_id(account_id)")
          .is("sender_user_id", null)
          .in("sender_type", REMETENTES_HUMANOS)
          .range(de, ate),
      );
      for (const m of semAutor) {
        const conta = m.whatsapp_conversations?.account_id ?? null;
        if (m.conversation_id && conta && minhasContas.has(conta)) ids.add(m.conversation_id);
      }
    }
  }
  return ids;
}
