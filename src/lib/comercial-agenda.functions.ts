import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { eventoVeioDaApi, ocultarOcupadoNaAgenda } from "@/lib/cs/agenda-fonte";

/*
 * Agenda do executivo comercial.
 *
 * Vale a mesma ligação que o CS já usa: cada pessoa cola o endereço iCal
 * privado da própria Google Agenda e os eventos caem em cs_calendly_events.
 * A diferença aqui é o que a agenda precisa mostrar, que não é só o Google:
 *
 *  - o que veio do Google (reuniões que o executivo marcou por fora);
 *  - o que o SDR agendou no CRM (leads.meeting_at), que é o motivo de a
 *    integração existir — o convite sai por e-mail, mas a reunião tem que
 *    aparecer no sistema mesmo antes de o Google sincronizar, e continua
 *    aparecendo se a pessoa ainda nem ligou a agenda;
 *  - as reuniões de negócios da carteira (deals.reuniao_em);
 *  - as reuniões com cliente marcadas no Compass (cs_meetings), inclusive
 *    os horários oferecidos que aguardam a escolha do cliente.
 *
 * A gestão comercial vê todos os executivos na mesma tela; o executivo vê a
 * própria agenda.
 */

export type AgendaEvento = {
  id: string;
  executivoId: string;
  titulo: string;
  inicio: string;
  fim: string | null;
  origem: "google" | "sdr" | "negocio" | "cliente";
  /** Horário oferecido ao cliente que ainda espera a escolha dele. */
  reservado?: boolean;
  meetUrl: string | null;
  local: string | null;
  empresa: string | null;
  convidado: string | null;
  leadId: string | null;
  dealId: string | null;
  cancelado: boolean;
  /** Resultado da reunião que o SDR marcou, quando o executivo já registrou. */
  resultado?: string | null;
  temperatura?: string | null;
};

/** Quem é executivo comercial: o papel derivado dos vínculos de time. */
async function executivosComerciais(): Promise<
  Array<{ userId: string; name: string; email: string | null }>
> {
  const [{ data: roles }, { data: profiles }] = await Promise.all([
    supabaseAdmin.from("user_roles").select("user_id").eq("role", "executivo"),
    supabaseAdmin.from("profiles").select("id, full_name, email"),
  ]);
  const ids = new Set((roles ?? []).map((r) => r.user_id as string));
  return (profiles ?? [])
    .filter((p) => ids.has(p.id as string))
    .map((p) => ({
      userId: p.id as string,
      name: (p.full_name || p.email || p.id) as string,
      email: (p.email as string | null) ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export const getComercialAgenda = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        from: z.string(),
        to: z.string(),
        executivoId: z.string().uuid().optional(),
        // Vários executivos de uma vez (filtro da gestão). Vazio = todos.
        executivoIds: z.array(z.string().uuid()).max(100).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { assertCsAccess, listIntegrationStatus } = await import("@/lib/cs/integrations.server");
    // assertCsAccess já deixa o executivo comercial entrar: é ele quem liga a
    // própria agenda para receber os convites do SDR.
    const access = await assertCsAccess(context.userId);

    const executivos = await executivosComerciais();
    const souExecutivo = executivos.some((e) => e.userId === context.userId);
    // Gestão vê o time; executivo vê a si mesmo. Quem não é nem um nem outro
    // (um SDR curioso) cai na própria agenda, que estará vazia.
    const escolhidos = [
      ...new Set([...(data.executivoIds ?? []), ...(data.executivoId ? [data.executivoId] : [])]),
    ];
    const alvos = access.isManager
      ? escolhidos.length > 0
        ? escolhidos
        : executivos.map((e) => e.userId)
      : [context.userId];

    const [{ data: gcal }, { data: leads }, { data: negocios }, integracoes, { data: comCliente }] =
      await Promise.all([
        supabaseAdmin
          .from("cs_calendly_events")
          .select(
            "id, user_id, name, status, start_time, end_time, location, meeting_url, invitee_name, invitee_email, raw, client_uid, contact_id, company_id, crm_contact_id",
          )
          .in("user_id", alvos)
          .gte("start_time", data.from)
          .lte("start_time", data.to)
          .order("start_time"),
        supabaseAdmin
          .from("leads")
          .select(
            "id, name, company_name, executivo_id, meeting_at, meeting_duration_min, meeting_invite_sent_at, deal_id",
          )
          .in("executivo_id", alvos)
          .gte("meeting_at", data.from)
          .lte("meeting_at", data.to),
        supabaseAdmin
          .from("deals")
          .select("id, nome, executivo_user_id, reuniao_em, companies:company_id(nome)")
          .is("absorvido_por", null)
          .in("executivo_user_id", alvos)
          .gte("reuniao_em", data.from)
          .lte("reuniao_em", data.to),
        listIntegrationStatus(executivos.map((e) => e.userId)),
        supabaseAdmin
          .from("cs_meetings")
          .select(
            "id, owner_user_id, title, occurred_at, duration_minutes, status, meeting_url, google_event_id, cs_clients:client_uid(nome_empresa), cs_contacts:contact_id(nome)",
          )
          .in("owner_user_id", alvos)
          .in("status", ["agendada", "reservada"])
          .gte("occurred_at", data.from)
          .lte("occurred_at", data.to),
      ]);

    const eventos: AgendaEvento[] = [];

    // A reunião que o Compass criou no Google volta pelo iCal: mostra só a do Compass.
    const doCompass = new Set(
      ((comCliente ?? []) as unknown as Array<{ google_event_id?: string | null }>)
        .map((m) => m.google_event_id)
        .filter((x): x is string => !!x),
    );
    const comOauth = new Set(integracoes.filter((i) => i.gcalOauth).map((i) => i.userId));
    const comApi = new Set(
      (gcal ?? [])
        .filter((e) => eventoVeioDaApi((e as { raw?: unknown }).raw))
        .map((e) => e.user_id as string),
    );
    for (const e of gcal ?? []) {
      const row = e as {
        user_id: string;
        name: string | null;
        raw?: unknown;
        client_uid?: string | null;
        contact_id?: string | null;
        company_id?: string | null;
        crm_contact_id?: string | null;
      };
      const uid = String((row.raw as { uid?: string } | undefined)?.uid ?? "").split("@")[0];
      if (uid && doCompass.has(uid)) continue;
      if (ocultarOcupadoNaAgenda(row, comOauth.has(row.user_id) || comApi.has(row.user_id)))
        continue;
      eventos.push({
        id: `g:${e.id}`,
        executivoId: e.user_id as string,
        titulo: (e.name as string | null) ?? "Compromisso",
        inicio: e.start_time as string,
        fim: (e.end_time as string | null) ?? null,
        origem: "google",
        meetUrl: (e.meeting_url as string | null) ?? null,
        local: (e.location as string | null) ?? null,
        empresa: null,
        convidado: (e.invitee_name as string | null) ?? (e.invitee_email as string | null) ?? null,
        leadId: null,
        dealId: null,
        cancelado: e.status === "canceled",
      });
    }

    const qualificacao = new Map<
      string,
      { resultado: string | null; temperatura: string | null }
    >();
    const idsLead = (leads ?? []).map((l) => l.id as string);
    if (idsLead.length) {
      const extra = await (
        supabaseAdmin.from("leads") as unknown as {
          select: (c: string) => {
            in: (
              col: string,
              ids: string[],
            ) => Promise<{
              data: Array<{
                id: string;
                meeting_resultado: string | null;
                meeting_temperatura: string | null;
              }> | null;
              error: { message: string } | null;
            }>;
          };
        }
      )
        .select("id, meeting_resultado, meeting_temperatura")
        .in("id", idsLead);
      if (!extra.error) {
        for (const r of extra.data ?? []) {
          qualificacao.set(r.id, {
            resultado: r.meeting_resultado,
            temperatura: r.meeting_temperatura,
          });
        }
      }
    }

    for (const l of leads ?? []) {
      if (!l.meeting_at) continue;
      const inicio = new Date(l.meeting_at as string);
      const min = (l.meeting_duration_min as number | null) ?? 60;
      const q = qualificacao.get(l.id as string);
      eventos.push({
        id: `l:${l.id}`,
        executivoId: l.executivo_id as string,
        titulo: `Reunião com ${(l.company_name as string | null) ?? (l.name as string | null) ?? "lead"}`,
        inicio: inicio.toISOString(),
        fim: new Date(inicio.getTime() + min * 60000).toISOString(),
        origem: "sdr",
        meetUrl: null,
        local: null,
        empresa: (l.company_name as string | null) ?? null,
        convidado: (l.name as string | null) ?? null,
        leadId: l.id as string,
        dealId: (l.deal_id as string | null) ?? null,
        cancelado: false,
        resultado: q?.resultado ?? null,
        temperatura: q?.temperatura ?? null,
      });
    }

    // O negócio que nasceu da reunião do SDR repete a mesma reunião: mostra uma vez.
    const jaNaAgenda = new Set(
      (leads ?? []).map((l) => l.deal_id as string | null).filter((x): x is string => !!x),
    );

    for (const n of negocios ?? []) {
      if (!n.reuniao_em || jaNaAgenda.has(n.id as string)) continue;
      const inicio = new Date(n.reuniao_em as string);
      const empresa = (n.companies as { nome?: string | null } | null)?.nome ?? null;
      eventos.push({
        id: `d:${n.id}`,
        executivoId: n.executivo_user_id as string,
        titulo: (n.nome as string | null) ?? "Reunião de negócio",
        inicio: inicio.toISOString(),
        fim: new Date(inicio.getTime() + 3600000).toISOString(),
        origem: "negocio",
        meetUrl: null,
        local: null,
        empresa,
        convidado: null,
        leadId: null,
        dealId: n.id as string,
        cancelado: false,
      });
    }

    for (const m of (comCliente ?? []) as unknown as Array<Record<string, unknown>>) {
      const inicio = new Date(m.occurred_at as string);
      const min = (m.duration_minutes as number | null) ?? 60;
      eventos.push({
        id: `c:${m.id}`,
        executivoId: m.owner_user_id as string,
        titulo: (m.title as string | null) ?? "Reunião com cliente",
        inicio: inicio.toISOString(),
        fim: new Date(inicio.getTime() + min * 60000).toISOString(),
        origem: "cliente",
        reservado: m.status === "reservada",
        meetUrl: (m.meeting_url as string | null) ?? null,
        local: null,
        empresa: (m.cs_clients as { nome_empresa?: string | null } | null)?.nome_empresa ?? null,
        convidado: (m.cs_contacts as { nome?: string | null } | null)?.nome ?? null,
        leadId: null,
        dealId: null,
        cancelado: false,
      });
    }

    eventos.sort((a, b) => a.inicio.localeCompare(b.inicio));

    const statusPorId = new Map(integracoes.map((i) => [i.userId, i]));
    return {
      isManager: access.isManager,
      souExecutivo,
      meuId: context.userId,
      eventos,
      executivos: executivos.map((e) => {
        const i = statusPorId.get(e.userId);
        return {
          ...e,
          conectado: !!i?.gcalConnected,
          ultimaSync: i?.gcalLastSyncAt ?? null,
          erro: i?.gcalLastError ?? null,
          meetingUrl: i?.meetingUrl ?? null,
        };
      }),
      minhaIntegracao: statusPorId.get(context.userId) ?? null,
    };
  });
