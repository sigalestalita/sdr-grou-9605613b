import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { conversaAvisa } from "@/lib/whatsapp/aviso-do-inbox";
import { nomeDaConversa } from "@/lib/whatsapp/nome-da-conversa";

/**
 * Conversas com mensagens não lidas do lead que são da pessoa (regra em
 * whatsapp/aviso-do-inbox.ts). Usado pelo aviso visual/sonoro do inbox.
 */
export const getInboxNotificationPulse = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data, error }, { data: papeis }, { data: contas }] = await Promise.all([
      supabase
        .from("whatsapp_conversations")
        .select(
          "id, lead_id, account_id, assigned_user_id, assumed_by_user_id, unread_count, last_preview, last_message_at, status, leads:lead_id(name, company_name, assigned_to), contato:contact_id(name, phone)",
        )
        .gt("unread_count", 0)
        .or(
          `assigned_user_id.eq.${userId},assigned_user_id.is.null,assumed_by_user_id.eq.${userId}`,
        )
        .order("last_message_at", { ascending: false, nullsFirst: false })
        .limit(50),
      supabase.from("user_roles").select("role").eq("user_id", userId),
      supabase.from("whatsapp_accounts").select("id, owner_user_id, espelhada"),
    ]);
    if (error) throw new Error(error.message);
    /*
     * Cada pessoa é avisada só do que é dela (conversaAvisa). As conversas sem
     * responsável dos outros números ficam na caixa do WhatsApp, sem aviso.
     */
    const gestao = (papeis ?? []).some((p) => p.role === "super_admin" || p.role === "gestao");
    const listaDeContas = (contas ?? []) as Array<{
      id: string;
      owner_user_id: string | null;
      espelhada: boolean | null;
    }>;
    const quem = {
      userId,
      gestao,
      minhasContas: new Set(
        listaDeContas.filter((c) => c.owner_user_id === userId).map((c) => c.id),
      ),
      espelhadas: new Set(listaDeContas.filter((c) => c.espelhada).map((c) => c.id)),
    };
    const rows = (data ?? [])
      .filter((r) =>
        conversaAvisa(
          {
            assigned_user_id: r.assigned_user_id,
            assumed_by_user_id: r.assumed_by_user_id,
            account_id: r.account_id,
            dono_do_lead: (r.leads as { assigned_to?: string | null } | null)?.assigned_to ?? null,
          },
          quem,
        ),
      )
      .map((r) => {
        const lead = r.leads as { name?: string | null; company_name?: string | null } | null;
        const contato = (r as { contato?: { name?: string | null; phone?: string | null } | null })
          .contato;
        return {
          id: r.id,
          leadId: r.lead_id,
          mine: r.assigned_user_id === userId,
          unread: r.unread_count ?? 0,
          preview: r.last_preview ?? null,
          lastMessageAt: r.last_message_at,
          leadName: nomeDaConversa(lead, contato),
          company: lead?.company_name ?? null,
        };
      });
    return {
      conversations: rows,
      totalUnread: rows.reduce((acc, r) => acc + r.unread, 0),
      mineUnread: rows.filter((r) => r.mine).reduce((acc, r) => acc + r.unread, 0),
    };
  });
