import { ordemDasContas } from "./conta-de-resposta";

type Db = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Contas para tentar a resposta livre, na ordem (ver ordemDasContas). */
export async function contasParaResponder(
  admin: Db,
  conv: { id: string; account_id: string | null },
): Promise<Array<Record<string, unknown> & { id: string; provider: string }>> {
  const desde = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [{ data: ultima }, { data: padrao }] = await Promise.all([
    admin
      .from("whatsapp_messages")
      .select("created_at, metadata")
      .eq("conversation_id", conv.id)
      .eq("sender_type", "lead")
      .gte("created_at", desde)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin.from("whatsapp_accounts").select("id").eq("is_default", true).maybeSingle(),
  ]);
  const ids = ordemDasContas({
    daUltimaResposta:
      ((ultima?.metadata as Record<string, unknown> | null)?.account_id as string | undefined) ??
      null,
    daConversa: conv.account_id,
    padrao: (padrao?.id as string | undefined) ?? null,
    janelaAberta: !!ultima,
  });
  if (!ids.length) return [];
  const { data: contas } = await admin.from("whatsapp_accounts").select("*").in("id", ids);
  const porId = new Map(
    ((contas ?? []) as Array<Record<string, unknown> & { id: string; provider: string }>).map(
      (c) => [c.id, c],
    ),
  );
  return ids.map((id) => porId.get(id)).filter((c): c is NonNullable<typeof c> => !!c);
}
