import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Conversas com mensagens não lidas do lead (minhas + sem responsável).
 * Usado pelo aviso visual/sonoro do inbox.
 */
export const getInboxNotificationPulse = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data, error }, { data: papeis }, { data: contas }] = await Promise.all([
      supabase
        .from("whatsapp_conversations")
        .select(
          "id, lead_id, account_id, assigned_user_id, assumed_by_user_id, unread_count, last_preview, last_message_at, status, leads:lead_id(name, company_name)",
        )
        .gt("unread_count", 0)
        .or(
          `assigned_user_id.eq.${userId},assigned_user_id.is.null,assumed_by_user_id.eq.${userId}`,
        )
        .order("last_message_at", { ascending: false, nullsFirst: false })
        .limit(50),
      supabase.from("user_roles").select("role").eq("user_id", userId),
      supabase.from("whatsapp_accounts").select("id").eq("owner_user_id", userId),
    ]);
    if (error) throw new Error(error.message);
    /*
     * Gestão (super admin / gestão) é avisada só do que é dela: conversa
     * atribuída a ela, assumida por ela ou, sem responsável, num número dela.
     * As conversas sem responsável dos outros números ficam para o time.
     */
    const gestao = (papeis ?? []).some((p) => p.role === "super_admin" || p.role === "gestao");
    const minhasContas = new Set((contas ?? []).map((c) => c.id as string));
    const daPessoa = (r: {
      assigned_user_id: string | null;
      assumed_by_user_id?: string | null;
      account_id: string | null;
    }) =>
      r.assigned_user_id === userId ||
      r.assumed_by_user_id === userId ||
      (!r.assigned_user_id && !!r.account_id && minhasContas.has(r.account_id));
    const rows = (data ?? [])
      .filter((r) => !gestao || daPessoa(r))
      .map((r) => {
        const lead = r.leads as { name?: string | null; company_name?: string | null } | null;
        return {
          id: r.id,
          leadId: r.lead_id,
          mine: r.assigned_user_id === userId,
          unread: r.unread_count ?? 0,
          preview: r.last_preview ?? null,
          lastMessageAt: r.last_message_at,
          leadName: lead?.name ?? "Lead",
          company: lead?.company_name ?? null,
        };
      });
    return {
      conversations: rows,
      totalUnread: rows.reduce((acc, r) => acc + r.unread, 0),
      mineUnread: rows.filter((r) => r.mine).reduce((acc, r) => acc + r.unread, 0),
    };
  });
