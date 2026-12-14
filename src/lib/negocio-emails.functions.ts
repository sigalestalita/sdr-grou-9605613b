import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/*
 * E-mails da negociação (14/12/2026): as cópias das caixas (cs_emails)
 * trocadas com os contatos do negócio ou com a empresa dele, desde duas
 * semanas antes de o negócio nascer. Leitura com a sessão: a RLS de
 * cs_emails decide o que a pessoa vê.
 */
export type EmailDoNegocio = {
  id: string;
  enviado: boolean;
  de: string;
  para: string[];
  assunto: string;
  trecho: string;
  em: string;
  caixa: string | null;
  doContato: boolean;
};

export const emailsDoNegocio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dealId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ emails: EmailDoNegocio[] }> => {
    const sb = context.supabase as unknown as import("@supabase/supabase-js").SupabaseClient;
    const [{ data: deal }, { data: dc }] = await Promise.all([
      sb
        .from("deals")
        .select("company_id, contact_id, created_at")
        .eq("id", data.dealId)
        .maybeSingle(),
      sb.from("deal_contacts").select("contact_id").eq("deal_id", data.dealId),
    ]);
    const d = deal as {
      company_id: string | null;
      contact_id: string | null;
      created_at: string;
    } | null;
    if (!d) return { emails: [] };
    const contatos = [
      ...new Set(
        [
          d.contact_id,
          ...((dc ?? []) as Array<{ contact_id: string | null }>).map((x) => x.contact_id),
        ].filter((x): x is string => !!x),
      ),
    ];
    const filtros = [
      d.company_id ? `company_id.eq.${d.company_id}` : null,
      contatos.length ? `contact_id.in.(${contatos.join(",")})` : null,
    ].filter(Boolean);
    if (!filtros.length) return { emails: [] };
    const desde = new Date(Date.parse(d.created_at) - 14 * 86400000).toISOString();
    const { data: linhas, error } = await sb
      .from("cs_emails")
      .select(
        "id, direction, from_email, from_name, to_emails, subject, snippet, received_at, mailbox, contact_id",
      )
      .or(filtros.join(","))
      .gte("received_at", desde)
      .order("received_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return {
      emails: (
        (linhas ?? []) as Array<{
          id: string;
          direction: string;
          from_email: string | null;
          from_name: string | null;
          to_emails: string[] | null;
          subject: string | null;
          snippet: string | null;
          received_at: string;
          mailbox: string | null;
          contact_id: string | null;
        }>
      ).map((m) => ({
        id: m.id,
        enviado: m.direction === "outbound",
        de: m.from_name || m.from_email || "—",
        para: m.to_emails ?? [],
        assunto: (m.subject ?? "").trim() || "(sem assunto)",
        trecho: (m.snippet ?? "").trim().slice(0, 240),
        em: m.received_at,
        caixa: m.mailbox,
        doContato: !!m.contact_id && contatos.includes(m.contact_id),
      })),
    };
  });
