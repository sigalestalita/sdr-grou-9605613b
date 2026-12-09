import type { SupabaseClient } from "@supabase/supabase-js";

/*
 * Agenda marcada no RD também marca o lead da SDR (regra da Talita,
 * 09/12/2026).
 *
 * Enquanto a SDR agenda pelo RD, o card do "[C] Vendas" na etapa
 * Agendamento chega ao Compass como negócio na fase Agenda, mas o lead dela
 * ficava sem data, sem executivo e sem vínculo: a meta de agendas marcadas
 * (que conta pelo lead) contava a menos, e a temperatura que o executivo
 * registra não chegava a ela.
 *
 * Aqui, para cada agenda aberta com SDR, acha o lead (ligado ao negócio, do
 * mesmo contato, do mesmo e-mail ou da mesma empresa com a mesma SDR) e
 * preenche só o que está vazio: negócio, executivo, data da reunião, data em
 * que foi marcada (a do RD, não a de hoje) e a etapa Agendado.
 */

export type AgendaParaLead = {
  id: string;
  company_id: string | null;
  contact_id: string | null;
  sdr_user_id: string | null;
  executivo_user_id: string | null;
  owner_user_id: string | null;
  reuniao_em: string | null;
  agendado_em: string | null;
  created_at: string;
};

export type LeadParaAgenda = {
  id: string;
  deal_id: string | null;
  executivo_id: string | null;
  meeting_at: string | null;
  meeting_booked_at: string | null;
  stage_slug: string | null;
};

/** Etapas do SDR de onde o lead pode ir para Agendado (não sai de Desqualificado). */
const ANTES_DE_AGENDADO = new Set(["novo", "qualificacao", "em_contato", "aguardando", "no_show"]);

/** O que mudar no lead para a agenda (só campos vazios). */
export function patchDoLead(
  agenda: AgendaParaLead,
  lead: LeadParaAgenda,
): { campos: Record<string, unknown>; marcadaEm: string | null; irParaAgendado: boolean } {
  const campos: Record<string, unknown> = {};
  if (!lead.deal_id) campos.deal_id = agenda.id;
  const exec = agenda.executivo_user_id ?? agenda.owner_user_id;
  if (!lead.executivo_id && exec) campos.executivo_id = exec;
  if (!lead.meeting_at && agenda.reuniao_em) campos.meeting_at = agenda.reuniao_em;
  // A data da marcação é a do RD. Também quando a data da reunião entra agora,
  // porque o gatilho do banco carimbaria "hoje".
  const marcadaEm =
    !lead.meeting_booked_at || campos.meeting_at ? (agenda.agendado_em ?? agenda.created_at) : null;
  const irParaAgendado = ANTES_DE_AGENDADO.has(lead.stage_slug ?? "");
  return { campos, marcadaEm, irParaAgendado };
}

type Db = SupabaseClient;

async function acharLead(db: Db, a: AgendaParaLead): Promise<LeadParaAgenda | null> {
  const cols = "id, deal_id, executivo_id, meeting_at, meeting_booked_at, stages:stage_id(slug)";
  const ler = (x: unknown) => {
    const r = ((x ?? []) as Array<Record<string, unknown>>)[0];
    if (!r) return null;
    return {
      id: String(r.id),
      deal_id: (r.deal_id as string | null) ?? null,
      executivo_id: (r.executivo_id as string | null) ?? null,
      meeting_at: (r.meeting_at as string | null) ?? null,
      meeting_booked_at: (r.meeting_booked_at as string | null) ?? null,
      stage_slug: ((r.stages as { slug?: string } | null)?.slug as string | undefined) ?? null,
    } satisfies LeadParaAgenda;
  };
  const tentativas: Array<() => PromiseLike<{ data: unknown }>> = [
    () => db.from("leads").select(cols).eq("deal_id", a.id).limit(1),
  ];
  if (a.contact_id) {
    tentativas.push(() =>
      db
        .from("leads")
        .select(cols)
        .eq("contact_id", a.contact_id!)
        .order("created_at", { ascending: false })
        .limit(1),
    );
  }
  if (a.company_id && a.sdr_user_id) {
    const desde = new Date(new Date(a.created_at).getTime() - 180 * 86400000).toISOString();
    tentativas.push(() =>
      db
        .from("leads")
        .select(cols)
        .eq("company_id", a.company_id!)
        .eq("assigned_to", a.sdr_user_id!)
        .gte("created_at", desde)
        .order("created_at", { ascending: false })
        .limit(1),
    );
  }
  for (const t of tentativas) {
    const l = ler((await t()).data);
    if (l && (!l.deal_id || l.deal_id === a.id)) return l;
  }
  return null;
}

export async function marcarLeadsDasAgendas(
  db: Db,
  opts: { desde?: string; dryRun?: boolean } = {},
): Promise<{ agendas: number; leads: number; semLead: number; comData: number }> {
  const { data: etapas } = await db.from("pipeline_stages").select("id").eq("slug", "agendamento");
  const ids = ((etapas ?? []) as Array<{ id: string }>).map((e) => e.id);
  if (!ids.length) return { agendas: 0, leads: 0, semLead: 0, comData: 0 };
  let q = db
    .from("deals")
    .select(
      "id, company_id, contact_id, sdr_user_id, executivo_user_id, owner_user_id, reuniao_em, agendado_em, created_at",
    )
    .eq("status", "open")
    .in("stage_id", ids)
    .not("sdr_user_id", "is", null)
    .is("absorvido_por", null)
    .limit(1000);
  if (opts.desde) q = q.gte("created_at", opts.desde);
  const { data: agendas } = await q;
  const { data: agendado } = await db
    .from("stages")
    .select("id")
    .eq("slug", "agendado")
    .maybeSingle();
  const agendadoId = (agendado as { id: string } | null)?.id ?? null;

  let leads = 0;
  let semLead = 0;
  let comData = 0;
  for (const a of (agendas ?? []) as AgendaParaLead[]) {
    const lead = await acharLead(db, a);
    if (!lead) {
      semLead++;
      continue;
    }
    const { campos, marcadaEm, irParaAgendado } = patchDoLead(a, lead);
    if (irParaAgendado && agendadoId) campos.stage_id = agendadoId;
    if (!Object.keys(campos).length && !marcadaEm) continue;
    leads++;
    if (campos.meeting_at || lead.meeting_at) comData++;
    if (opts.dryRun) continue;
    if (Object.keys(campos).length)
      await db
        .from("leads")
        .update(campos as never)
        .eq("id", lead.id);
    // Depois da data da reunião (o gatilho carimba "agora"), a data real da marcação.
    if (marcadaEm)
      await db
        .from("leads")
        .update({ meeting_booked_at: marcadaEm } as never)
        .eq("id", lead.id);
  }
  return { agendas: (agendas ?? []).length, leads, semLead, comData };
}
