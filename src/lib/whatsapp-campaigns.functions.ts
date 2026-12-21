import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { renderTemplate } from "./whatsapp-templates.functions";
import { makeExclusionMatcher } from "./campaign-exclusions";

const AudienceFilters = z
  .object({
    stageIds: z.array(z.string().uuid()).optional(),
    priorities: z.array(z.enum(["alta", "media", "baixa"])).optional(),
    demoFree: z.enum(["any", "yes", "no"]).optional(),
    assignedToMe: z.boolean().optional(),
    leadType: z.array(z.string()).optional(),
    companySizes: z.array(z.string()).optional(),
    emailDomains: z.array(z.string()).optional(),
    /** Motivos de desqualificação (use "__nd" para "sem motivo informado"). */
    lostReasons: z.array(z.string().max(200)).max(200).optional(),
    /** Carteira do executivo: leads das empresas dele (carteira de CS, dono no RD). */
    carteiras: z.array(z.string().uuid()).max(20).optional(),
    /** Data de entrada do lead (created_at) — formato YYYY-MM-DD. */
    createdFrom: z.string().optional(),
    createdTo: z.string().optional(),
  })
  .default({});
type AudienceFiltersT = z.infer<typeof AudienceFilters>;
export type CampaignAudienceFilters = AudienceFiltersT;

const PhoneEntry = z.object({
  phone: z.string().min(6).max(40),
  name: z.string().max(160).optional(),
  company: z.string().max(160).optional(),
  email: z.string().max(200).optional(),
});
export type CampaignPhoneEntry = z.infer<typeof PhoneEntry>;

const Exclusions = z
  .object({
    phones: z.array(z.string().max(40)).max(5000).optional(),
    names: z.array(z.string().max(160)).max(5000).optional(),
  })
  .optional();

const Audience = z
  .object({
    source: z.enum(["filters", "phones"]).default("filters"),
    filters: AudienceFilters.optional(),
    phones: z.array(PhoneEntry).max(5000).optional(),
    exclusions: Exclusions,
    /*
     * Lista de evento: a pessoa só vira card quando responder.
     *
     * O lead nasce oculto (some do kanban como os do RD ainda não migrados) e
     * marcado para ser ativado na resposta — aí entra na roleta das SDRs, a
     * SDR é avisada e a IA fica de fora, como em toda resposta de campanha.
     * Quem não responde não suja o pipeline.
     */
    leadSoAoResponder: z.boolean().optional(),
    /*
     * O que fazer com quem está na lista e não está na base:
     *   - "nao": não vira lead. Fica um registro oculto só para guardar a
     *     conversa, que segue com quem criou a campanha, mesmo se responder;
     *   - "ao_responder": vira card na etapa Novo quando responder (padrão);
     *   - "sim": vira card já no disparo e entra na roleta das SDRs.
     * Em nenhum caso a automação de primeiro contato manda a abertura da IA.
     */
    criarLead: z.enum(["nao", "ao_responder", "sim"]).optional(),
    /** Origem gravada no lead criado pela lista (ex.: "Sales Sprint (QR code)"). */
    origem: z.string().max(120).optional(),
  })
  .default({ source: "filters" });
export type CampaignAudience = z.infer<typeof Audience>;

/** Parser tolerante: aceita o formato antigo (filtros diretos) e o novo (com source). */
function parseAudience(raw: unknown): CampaignAudience {
  if (raw && typeof raw === "object" && "source" in (raw as Record<string, unknown>)) {
    return Audience.parse(raw);
  }
  return Audience.parse({ source: "filters", filters: AudienceFilters.parse(raw ?? {}) });
}

function normPhone(raw: string): string {
  return normPhoneImpl(raw);
}

/** Aplica filtro de motivos de desqualificação a uma query PostgREST. */
function lostReasonOr(reasons: string[]): string {
  const ors: string[] = [];
  for (const r of reasons) {
    if (r === "__nd") continue;
    ors.push(`lost_reason.eq."${r.replace(/"/g, "")}"`);
  }
  if (reasons.includes("__nd")) {
    ors.push("lost_reason.is.null", 'lost_reason.eq.""');
  }
  return ors.join(",");
}

function normPhoneImpl(raw: string): string {
  const digits = raw.replace(/\D+/g, "").replace(/^0+/, "");
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) {
    return `55${digits}`;
  }
  return digits;
}

function normDomain(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, "");
}

/** Converte YYYY-MM-DD em limites ISO (início do dia / fim do dia). */
function dayStartIso(d: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00.000Z` : null;
}
function dayEndIso(d: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T23:59:59.999Z` : null;
}

/** Lista campanhas com contagem de mensagens. */
/**
 * Leads da audiência por filtros (com telefone). Com "carteira do executivo",
 * os ids vêm de leads_da_carteira (empresas do executivo na carteira de CS ou
 * como dono no RD) e os outros filtros valem em cima deles, em lotes.
 */
async function leadsDaAudiencia(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  f: AudienceFiltersT,
  userId: string | null,
  colunas: string,
  limite: number,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any[]> {
  const filtrar = () => {
    let q = supabase.from("leads").select(colunas);
    if (f.stageIds?.length) q = q.in("stage_id", f.stageIds);
    if (f.priorities?.length) q = q.in("priority", f.priorities);
    if (f.demoFree === "yes") q = q.eq("demo_free", true);
    if (f.demoFree === "no") q = q.eq("demo_free", false);
    if (f.assignedToMe && userId) q = q.eq("assigned_to", userId);
    if (f.leadType?.length) q = q.in("lead_type", f.leadType);
    if (f.companySizes?.length) q = q.in("company_size", f.companySizes);
    if (f.emailDomains?.length) {
      const ors = f.emailDomains.map((d) => `email.ilike.%@${normDomain(d)}`).join(",");
      q = q.or(ors);
    }
    if (f.lostReasons?.length) {
      const ors = lostReasonOr(f.lostReasons);
      if (ors) q = q.or(ors);
    }
    if (f.createdFrom) {
      const iso = dayStartIso(f.createdFrom);
      if (iso) q = q.gte("created_at", iso);
    }
    if (f.createdTo) {
      const iso = dayEndIso(f.createdTo);
      if (iso) q = q.lte("created_at", iso);
    }
    return q.not("phone", "is", null);
  };

  if (!f.carteiras?.length) {
    const { data, error } = await filtrar().limit(limite);
    if (error) throw new Error(error.message);
    return data ?? [];
  }
  const { data: ids, error } = await supabase.rpc("leads_da_carteira", { _execs: f.carteiras });
  if (error) throw new Error(error.message);
  const todos = ((ids as string[] | null) ?? []).slice(0, 20_000);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out: any[] = [];
  for (let i = 0; i < todos.length && out.length < limite; i += 300) {
    const { data, error: e } = await filtrar().in("id", todos.slice(i, i + 300));
    if (e) throw new Error(e.message);
    out.push(...(data ?? []));
  }
  return out.slice(0, limite);
}

export const listCampaigns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("whatsapp_campaigns")
      .select("*, whatsapp_templates:template_id(name)")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return { campaigns: data ?? [] };
  });

/** Detalhe da campanha + métricas de envio. */
export const getCampaign = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: campaign, error: cErr } = await supabase
      .from("whatsapp_campaigns")
      .select("*, whatsapp_templates:template_id(*)")
      .eq("id", data.id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!campaign) throw new Error("Campanha não encontrada");

    const { data: msgs } = await supabase
      .from("whatsapp_campaign_messages")
      .select("*, leads:lead_id(id,name,company_name,phone)")
      .eq("campaign_id", data.id)
      .order("created_at", { ascending: false })
      .limit(500);

    const list = msgs ?? [];
    const stats = {
      total: list.length,
      sent: list.filter(
        (m) => m.status === "sent" || m.status === "delivered" || m.status === "read",
      ).length,
      delivered: list.filter((m) => m.status === "delivered" || m.status === "read").length,
      read: list.filter((m) => m.status === "read").length,
      failed: list.filter((m) => m.status === "failed").length,
      pending: list.filter((m) => m.status === "pending").length,
    };

    return { campaign, messages: list, stats };
  });

/** Respostas recebidas dos leads da campanha (mensagens inbound após o disparo). */
export const listCampaignReplies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    const { data: sends, error: sErr } = await supabase
      .from("whatsapp_campaign_messages")
      .select("lead_id, sent_at, created_at")
      .eq("campaign_id", data.id)
      .limit(2000);
    if (sErr) throw new Error(sErr.message);

    const sentAtByLead = new Map<string, string>();
    for (const s of sends ?? []) {
      if (!s.lead_id) continue;
      const at = s.sent_at ?? s.created_at;
      const prev = sentAtByLead.get(s.lead_id);
      if (!prev || (at && at < prev)) sentAtByLead.set(s.lead_id, at as string);
    }
    const leadIds = [...sentAtByLead.keys()];
    if (leadIds.length === 0) return { replies: [] };

    const { data: msgs, error: mErr } = await supabase
      .from("whatsapp_messages")
      .select("id, lead_id, body, message_type, created_at, sent_at, conversation_id")
      .in("lead_id", leadIds)
      .eq("sender_type", "lead")
      .order("created_at", { ascending: false })
      .limit(1000);
    if (mErr) throw new Error(mErr.message);

    const relevant = (msgs ?? []).filter((m) => {
      const ref = sentAtByLead.get(m.lead_id!);
      const at = m.sent_at ?? m.created_at;
      return !!ref && !!at && at >= ref;
    });
    if (relevant.length === 0) return { replies: [] };

    const { data: leads } = await supabase
      .from("leads")
      .select("id, name, company_name, phone, assigned_to, priority")
      .in("id", [...new Set(relevant.map((m) => m.lead_id!))]);

    const ownerIds = [
      ...new Set((leads ?? []).map((l) => l.assigned_to).filter((v): v is string => !!v)),
    ];
    const { data: owners } = ownerIds.length
      ? await supabase.from("profiles").select("id, full_name, email").in("id", ownerIds)
      : { data: [] as Array<{ id: string; full_name: string | null; email: string | null }> };

    const leadById = new Map((leads ?? []).map((l) => [l.id, l]));
    const ownerById = new Map((owners ?? []).map((o) => [o.id, o]));

    const replies = relevant.map((m) => {
      const lead = leadById.get(m.lead_id!);
      const owner = lead?.assigned_to ? ownerById.get(lead.assigned_to) : null;
      return {
        id: m.id,
        lead_id: m.lead_id!,
        lead_name: lead?.name ?? null,
        company_name: lead?.company_name ?? null,
        phone: lead?.phone ?? null,
        priority: lead?.priority ?? null,
        message_type: m.message_type,
        body: m.body,
        received_at: (m.sent_at ?? m.created_at) as string,
        sdr_name: owner?.full_name ?? owner?.email ?? null,
      };
    });

    const firstByLead = new Map<string, string>();
    for (const r of [...replies].sort((a, b) => a.received_at.localeCompare(b.received_at))) {
      if (!firstByLead.has(r.lead_id)) firstByLead.set(r.lead_id, r.id);
    }

    return {
      replies: replies.map((r) => ({ ...r, is_first: firstByLead.get(r.lead_id) === r.id })),
    };
  });

/** Preview de audiência: conta e amostra de leads. */
export const previewAudience = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        // legado
        filters: AudienceFilters.optional(),
        // novo
        audience: Audience.optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const audience = data.audience ?? parseAudience(data.filters ?? {});

    if (audience.source === "phones") {
      const isExcluded = makeExclusionMatcher(audience.exclusions);
      const phones = (audience.phones ?? [])
        .map((p) => ({ ...p, phone: normPhone(p.phone) }))
        .filter((p) => p.phone)
        .filter(
          (p) =>
            !isExcluded({ name: p.name ?? null, company_name: p.company ?? null, phone: p.phone }),
        );
      return {
        count: phones.length,
        sample: phones.slice(0, 20).map((p, i) => ({
          id: `phone-${i}`,
          name: p.name ?? null,
          company_name: p.company ?? null,
          phone: p.phone,
          priority: null,
          stage_id: null,
        })),
      };
    }

    const f = audience.filters ?? {};
    const rows = await leadsDaAudiencia(
      supabase,
      f,
      userId,
      "id, name, company_name, phone, priority, stage_id",
      5000,
    );
    const isExcluded = makeExclusionMatcher(audience.exclusions);
    const all = rows ?? [];
    const kept = all.filter((r) => !isExcluded(r));
    return { count: kept.length, sample: kept.slice(0, 20), excluded: all.length - kept.length };
  });

/** Cria campanha em rascunho. */
export const createCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        name: z.string().min(1).max(160),
        templateId: z.string().uuid(),
        accountId: z.string().uuid().nullable().optional(),
        filters: AudienceFilters.optional(),
        audience: Audience.optional(),
        scheduledAt: z.string().datetime().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const audience = data.audience ?? parseAudience(data.filters ?? {});
    const { data: row, error } = await supabase
      .from("whatsapp_campaigns")
      .insert({
        name: data.name,
        template_id: data.templateId,
        account_id: data.accountId ?? null,
        audience_filters: audience,
        status: "draft",
        scheduled_at: data.scheduledAt ?? null,
        created_by: userId,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return { campaign: row };
  });

/**
 * Envia a campanha, até `limit` mensagens por rodada. Usado pelo botão
 * "Disparar" e pela rotina que dispara as campanhas agendadas.
 *
 * Lista grande não cabe numa rodada só: a requisição cai no meio e a
 * campanha fica presa em "enviando". Então cada rodada manda um lote, pula
 * quem já recebeu e, se sobrou gente, devolve a campanha para "agendada" —
 * a rotina de cada minuto continua de onde parou.
 */
export async function executarCampanha(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  campaignId: string,
  limit: number,
  actorUserId: string | null,
) {
  const { data: campaign, error: cErr } = await supabase
    .from("whatsapp_campaigns")
    .select("*, whatsapp_templates:template_id(*)")
    .eq("id", campaignId)
    .maybeSingle();
  if (cErr) throw new Error(cErr.message);
  if (!campaign) throw new Error("Campanha não encontrada");
  const tmpl = (campaign as { whatsapp_templates: { body: string } | null }).whatsapp_templates;
  if (!tmpl?.body) throw new Error("Template inválido");
  const tmplFull = (
    campaign as {
      whatsapp_templates: {
        body: string;
        provider_template_name: string | null;
        language: string | null;
        variables: unknown;
        header_media_url?: string | null;
      } | null;
    }
  ).whatsapp_templates!;
  const useHsm = !!tmplFull.provider_template_name;
  const tmplVarNames = Array.isArray(tmplFull.variables)
    ? (tmplFull.variables as unknown[]).map((v) => String(v))
    : [];

  const audience = parseAudience(campaign.audience_filters ?? {});

  // imports server-only
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { getProvider } = await import("./whatsapp/provider-registry.server");

  type Target = {
    id: string;
    name: string | null;
    company_name: string | null;
    phone: string | null;
    assigned_to: string | null;
  };
  let targets: Target[] = [];

  /*
   * Quem já passou por uma rodada anterior não entra de novo — nem quem
   * falhou, senão o mesmo número inválido seria tentado a cada minuto.
   */
  const { data: jaEnviadas } = await supabaseAdmin
    .from("whatsapp_campaign_messages")
    .select("lead_id")
    .eq("campaign_id", campaignId);
  const jaPassou = new Set(
    ((jaEnviadas ?? []) as Array<{ lead_id: string | null }>).flatMap((m) =>
      m.lead_id ? [m.lead_id] : [],
    ),
  );
  let sobrou = false;

  if (audience.source === "phones") {
    const isExcludedEntry = makeExclusionMatcher(audience.exclusions);
    const entries = (audience.phones ?? []).filter(
      (e) =>
        !isExcludedEntry({
          name: e.name ?? null,
          company_name: e.company ?? null,
          phone: e.phone,
        }),
    );
    const { acharLeadPorTelefone } = await import("@/lib/whatsapp/lead-match.server");
    const criarLead = audience.criarLead ?? "ao_responder";
    const camposDoLeadNovo =
      criarLead === "sim"
        ? // Empresa: entra na roleta entre as SDRs.
          { lead_type: "empresa", form_payload: { campanha_id: campaignId } }
        : criarLead === "ao_responder"
          ? {
              // Empresa: na resposta, entra na roleta entre as SDRs.
              lead_type: "empresa",
              oculto_sdr: true,
              form_payload: { ativar_ao_responder: true, campanha_id: campaignId },
            }
          : {
              /*
               * Sem tipo e com dono, a resposta não aciona a roleta: a conversa
               * fica com quem criou a campanha.
               */
              assigned_to: actorUserId,
              oculto_sdr: true,
              form_payload: { campanha_id: campaignId },
            };
    for (const e of entries) {
      if (targets.length >= limit) {
        sobrou = true;
        break;
      }
      const phone = normPhone(e.phone);
      if (!phone) continue;
      // tenta achar lead existente pelo número, em qualquer formato
      const match = await acharLeadPorTelefone(
        supabaseAdmin,
        phone,
        "id, name, company_name, phone, assigned_to",
      );
      if (match) {
        if (!jaPassou.has((match as Target).id)) targets.push(match as Target);
        continue;
      }
      /*
       * Quem não está na base nasce conforme a escolha da campanha.
       *
       * Lista subida à mão costuma ser de evento ou remarketing: essas pessoas
       * não pediram contato. Em 29/10, como leads visíveis, 184 delas entraram
       * no kanban das SDRs e receberam a abertura da IA ("vi que você buscou
       * nossas soluções…"). Por isso o padrão é o lead oculto, que vira card
       * só se a pessoa responder.
       */
      const ins = await supabaseAdmin
        .from("leads")
        .insert({
          name: e.name?.trim() || `+${phone}`,
          phone,
          email: e.email?.trim().toLowerCase() || null,
          company_name: e.company?.trim() || null,
          source: audience.origem?.trim() || "campaign_upload",
          campaign: (campaign as { name?: string | null }).name ?? null,
          ...camposDoLeadNovo,
        } as never)
        .select("id, name, company_name, phone, assigned_to")
        .single();
      if (!ins.data) continue;
      const novo = ins.data as Target;
      if (criarLead === "sim") {
        try {
          const { ensureLeadRouted } = await import("@/lib/lead-routing.server");
          novo.assigned_to =
            (await ensureLeadRouted({ supabase: supabaseAdmin, leadId: novo.id })) ?? null;
        } catch {
          /* distribuir é melhor-esforço: sem dona, a conversa fica com quem disparou */
        }
      }
      targets.push(novo);
    }
  } else {
    const f = audience.filters ?? {};
    const leads = await leadsDaAudiencia(
      supabase,
      f,
      actorUserId,
      "id, name, company_name, phone, assigned_to",
      Math.min(5000, limit + 2000),
    );
    const isExcludedLead = makeExclusionMatcher(audience.exclusions);
    const pendentes = ((leads ?? []) as Target[]).filter(
      (l) => !isExcludedLead(l) && !jaPassou.has(l.id),
    );
    sobrou = pendentes.length > limit;
    targets = pendentes.slice(0, limit);
  }

  if (targets.length === 0) {
    await supabase
      .from("whatsapp_campaigns")
      .update({
        status: "completed",
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      })
      .eq("id", campaignId);
    return { ok: true, queued: 0, sent: 0, failed: 0 };
  }

  await supabase
    .from("whatsapp_campaigns")
    .update({ status: "sending", started_at: new Date().toISOString() })
    .eq("id", campaignId);

  const accountQuery = campaign.account_id
    ? supabaseAdmin
        .from("whatsapp_accounts")
        .select("*")
        .eq("id", campaign.account_id)
        .maybeSingle()
    : supabaseAdmin.from("whatsapp_accounts").select("*").eq("is_default", true).maybeSingle();
  const { data: account } = await accountQuery;
  if (!account) throw new Error("Nenhuma conta de WhatsApp configurada");

  let sent = 0;
  let failed = 0;

  /*
   * Cada lead recebe do número em que a conversa dele já está; sem conversa,
   * do número da SDR dona dele, quando ela tem um conectado. Quem não tem
   * nenhum dos dois recebe pela conta da campanha. Template de HSM só sai
   * pelo número da SDR se já estiver aprovado no WABA dela.
   */
  const { contaParaOLead } = await import("./whatsapp/conta-da-dona.server");
  const { templateNaConta } = await import("./whatsapp/templates-por-waba.server");

  // Falha registrada conta como "já passou": a próxima rodada não tenta de novo.
  const registrarFalha = (leadId: string, error: string) =>
    supabaseAdmin.from("whatsapp_campaign_messages").insert({
      campaign_id: campaignId,
      lead_id: leadId,
      status: "failed",
      error,
    });

  for (const lead of targets) {
    const phone = normPhone(lead.phone ?? "");
    if (!phone) {
      await registrarFalha(lead.id, "Telefone inválido");
      failed++;
      continue;
    }
    const body = renderTemplate(tmpl.body, {
      nome: lead.name ?? "",
      primeiro_nome: (lead.name ?? "").split(" ")[0] ?? "",
      empresa: lead.company_name ?? "",
    });
    const leadCtx: Record<string, string> = {
      nome: lead.name ?? "",
      primeiro_nome: (lead.name ?? "").split(" ")[0] ?? "",
      empresa: lead.company_name ?? "",
    };
    const templateParams = tmplVarNames.map((n) => leadCtx[n] ?? "");

    const doLead = await contaParaOLead(supabaseAdmin, lead.id, lead.assigned_to ?? null);
    const remetente =
      doLead &&
      (!useHsm ||
        (await templateNaConta(supabaseAdmin, doLead, {
          provider_template_name: tmplFull.provider_template_name,
          language: tmplFull.language,
          meta_template_id: null,
        })))
        ? doLead
        : account;

    // garante conversa
    let convId: string | null = null;
    const { data: existing } = await supabaseAdmin
      .from("whatsapp_conversations")
      .select("id")
      .eq("lead_id", lead.id)
      .maybeSingle();
    if (existing) {
      convId = existing.id;
    } else {
      const { data: created } = await supabaseAdmin
        .from("whatsapp_conversations")
        .insert({
          lead_id: lead.id,
          account_id: remetente.id,
          assigned_user_id: lead.assigned_to ?? actorUserId,
          status: "open",
        })
        .select("id")
        .single();
      convId = created?.id ?? null;
    }
    if (!convId) {
      await registrarFalha(lead.id, "Falha criando conversa");
      failed++;
      continue;
    }

    const { data: msg } = await supabaseAdmin
      .from("whatsapp_messages")
      .insert({
        conversation_id: convId,
        lead_id: lead.id,
        sender_type: "sdr",
        sender_user_id: actorUserId,
        message_type: "text",
        body,
        status: "sending",
        metadata: { account_id: remetente.id } as never,
      })
      .select("id")
      .single();

    try {
      const result = await getProvider(remetente.provider).sendMessage({
        account: {
          id: remetente.id,
          phone_number: remetente.phone_number,
          provider: remetente.provider,
          provider_instance_id: remetente.provider_instance_id,
          provider_base_url: remetente.provider_base_url,
          access_token: remetente.access_token,
          webhook_secret: remetente.webhook_secret,
        },
        to: phone,
        ...(useHsm
          ? {
              type: "template" as const,
              templateName: tmplFull.provider_template_name!,
              templateLanguage: tmplFull.language ?? "pt_BR",
              templateParams,
              // Template com imagem no topo precisa da arte em cada envio (#132012).
              ...(tmplFull.header_media_url?.trim()
                ? {
                    templateHeaderMedia: {
                      format: "IMAGE" as const,
                      link: tmplFull.header_media_url.trim(),
                    },
                  }
                : {}),
              // o body renderizado é salvo no chat só para histórico
              body,
            }
          : { type: "text" as const, body }),
      });

      if (msg?.id) {
        await supabaseAdmin
          .from("whatsapp_messages")
          .update({
            provider_message_id: result.providerMessageId,
            status: result.status === "failed" ? "failed" : "sent",
            error: result.error ?? null,
            sent_at: new Date().toISOString(),
          })
          .eq("id", msg.id);
      }

      await supabaseAdmin
        .from("whatsapp_conversations")
        .update({
          last_message_at: new Date().toISOString(),
          last_preview: body.slice(0, 200),
          status: "open",
        })
        .eq("id", convId);

      await supabaseAdmin.from("whatsapp_campaign_messages").insert({
        campaign_id: campaignId,
        lead_id: lead.id,
        message_id: msg?.id ?? null,
        status: result.status === "failed" ? "failed" : "sent",
        error: result.error ?? null,
        sent_at: new Date().toISOString(),
      });

      if (result.status === "failed") failed++;
      else sent++;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Falha";
      if (msg?.id) {
        await supabaseAdmin
          .from("whatsapp_messages")
          .update({ status: "failed", error: message })
          .eq("id", msg.id);
      }
      await supabaseAdmin.from("whatsapp_campaign_messages").insert({
        campaign_id: campaignId,
        lead_id: lead.id,
        message_id: msg?.id ?? null,
        status: "failed",
        error: message,
      });
      failed++;
    }
  }

  await supabaseAdmin
    .from("whatsapp_campaigns")
    .update(
      sobrou
        ? // a rotina de cada minuto pega o próximo lote
          { status: "scheduled", scheduled_at: new Date().toISOString() }
        : { status: "completed", completed_at: new Date().toISOString() },
    )
    .eq("id", campaignId);

  return { ok: true, queued: targets.length, sent, failed, sobrou };
}

/** Dispara a campanha agora (envia até `limit` mensagens). */
export const launchCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      // Um lote por clique; o resto sai pela rotina de cada minuto.
      .object({ id: z.string().uuid(), limit: z.number().int().min(1).max(25).default(25) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // checa permissão (manager)
    const { data: isMgr } = await supabase.rpc("is_manager", { _user_id: userId });
    if (!isMgr) throw new Error("Apenas gestão/admin podem disparar campanhas");

    return executarCampanha(supabase, data.id, data.limit, userId);
  });

/** Lista estágios e tipos de lead (para o builder de filtros). */
export const getCampaignFilterMeta = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const [{ data: stages }, { data: types }, { data: sizes }, { data: lost }] = await Promise.all([
      supabase.from("stages").select("id, name, position").order("position"),

      supabase.from("leads").select("lead_type").not("lead_type", "is", null).limit(2000),
      supabase.from("leads").select("company_size").not("company_size", "is", null).limit(2000),
      supabase.from("leads").select("lost_reason").not("lost_reason", "is", null).limit(5000),
    ]);
    const leadTypes = Array.from(
      new Set(
        (types ?? [])
          .map((r) => (r as { lead_type: string | null }).lead_type)
          .filter(Boolean) as string[],
      ),
    );
    const companySizes = Array.from(
      new Set(
        (sizes ?? [])
          .map((r) => (r as { company_size: string | null }).company_size)
          .filter(Boolean) as string[],
      ),
    ).sort();
    const lostCounts = new Map<string, number>();
    for (const row of (lost ?? []) as { lost_reason: string | null }[]) {
      const r = (row.lost_reason ?? "").trim();
      if (!r) continue;
      lostCounts.set(r, (lostCounts.get(r) ?? 0) + 1);
    }
    const lostReasons = Array.from(lostCounts.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
    const { data: comercial } = await supabase
      .from("user_teams")
      .select("user_id")
      .eq("team", "comercial");
    const idsComercial = [
      ...new Set(((comercial ?? []) as Array<{ user_id: string }>).map((r) => r.user_id)),
    ];
    const { data: pessoas } = idsComercial.length
      ? await supabase.from("profiles").select("id, full_name, email").in("id", idsComercial)
      : { data: [] };
    const executivos = (
      (pessoas ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>
    )
      .map((p) => ({ id: p.id, nome: p.full_name || p.email || p.id }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
    return { stages: stages ?? [], leadTypes, companySizes, lostReasons, executivos };
  });
