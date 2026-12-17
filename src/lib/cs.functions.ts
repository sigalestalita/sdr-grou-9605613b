import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { CtxNucleo } from "@/lib/nucleo";
import { valoresDoContrato } from "@/lib/empresa/valores-do-contrato";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  CS_AGENDA_TYPES,
  CS_CLIENT_TYPES,
  CS_CONTACT_MODULES,
  CS_CONTACT_ORIGINS,
  CS_CONTACT_TYPES,
  CS_ORIGINS,
  CS_SERVICE_TYPES,
  CS_STAGES,
  CS_TAG_USO,
} from "@/lib/cs-types";

/** Carteira completa de CS + snapshots das últimas 8 semanas + alertas abertos. */
export const listCsBoard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { lastNWeeks, DEFAULT_STAGE_SLA } = await import("@/lib/cs-types");
    const {
      getStageSla,
      getHealthWeights,
      getHealthSignalPoints,
      getHealthOptions,
      getDailyTarget,
      getRouting,
      getEvidenceConfig,
      getEscalationConfig,
      getMasterclassConfig,
      getJourneyConfigDb,
      fetchAllRows,
    } = await import("@/lib/cs/cs-core.server");
    const weeks = lastNWeeks(8);

    const [
      clients,
      snapshots,
      alerts,
      tags,
      profilesRes,
      sla,
      weights,
      routing,
      signalPoints,
      options,
      dailyTarget,
      evidence,
      escalation,
      masterclass,
      journey,
    ] = await Promise.all([
      // Consultoria não entra aqui: ela só é acompanhada na aba própria, onde
      // o que importa é a renovação, não a sinaleira.
      fetchAllRows((f, t) =>
        supabase
          .from("cs_clients")
          .select("*")
          .neq("tipo_lead", "consultoria")
          .order("nome_empresa")
          .range(f, t),
      ),
      fetchAllRows((f, t) =>
        supabase
          .from("cs_signal_snapshots")
          .select("client_uid, week_start, signal, consumo_pct, metadata")
          .gte("week_start", weeks[0])
          .order("week_start")
          .range(f, t),
      ),
      fetchAllRows((f, t) =>
        supabase.from("cs_alerts").select("*").eq("status", "open").range(f, t),
      ),
      fetchAllRows((f, t) =>
        supabase.from("cs_client_tags").select("client_uid, tag, data_criacao").range(f, t),
      ),
      supabase.from("profiles").select("id, full_name, email"),
      getStageSla(supabase),
      getHealthWeights(supabase),
      getRouting(supabase),
      getHealthSignalPoints(supabase),
      getHealthOptions(supabase),
      getDailyTarget(supabase),
      getEvidenceConfig(supabase),
      getEscalationConfig(supabase),
      getMasterclassConfig(supabase),
      getJourneyConfigDb(supabase),
    ]);

    // Ciclo de vida da empresa de cada ficha (filtro "Ciclo de vida" da tela
    // de Empresas, pedido da Marcela em 17/12/2026).
    const companyIds = [
      ...new Set(
        (clients as Array<{ company_id?: string | null }>)
          .map((c) => c.company_id)
          .filter((v): v is string => !!v),
      ),
    ];
    const cicloDaEmpresa = new Map<string, string>();
    const tipoDaEmpresa = new Map<string, string>();
    for (let i = 0; i < companyIds.length; i += 200) {
      const { data: emp } = await supabase
        .from("companies")
        .select("id, lifecycle, tipo_lead")
        .in("id", companyIds.slice(i, i + 200));
      for (const e of (emp ?? []) as Array<{
        id: string;
        lifecycle: string | null;
        tipo_lead: string | null;
      }>) {
        if (e.lifecycle) cicloDaEmpresa.set(e.id, e.lifecycle);
        if (e.tipo_lead) tipoDaEmpresa.set(e.id, e.tipo_lead);
      }
    }

    /*
     * Tipo efetivo (17/12/2026, pedido da Marcela): muitas fichas dizem
     * "empresa" mas a empresa é consultoria ou pessoa física (560 só na
     * carteira da Mariana). Vale o da empresa nesses dois casos, como no
     * Kanban (tipoEfetivo em cs-cadence.functions.ts). Consultoria sai daqui:
     * é acompanhada na tela Consultorias.
     */
    const comTipo = clients.map((c) => {
      const id = (c as { company_id?: string | null }).company_id;
      const daEmpresa = id ? tipoDaEmpresa.get(id) : undefined;
      const daFicha = (c as { tipo_lead?: string | null }).tipo_lead ?? "empresa";
      const tipo_efetivo =
        daEmpresa === "consultoria" || daEmpresa === "pessoa_fisica" ? daEmpresa : daFicha;
      return { ...c, ciclo_vida: (id && cicloDaEmpresa.get(id)) || null, tipo_efetivo };
    });

    return {
      clients: comTipo.filter((c) => c.tipo_efetivo !== "consultoria"),
      snapshots,
      alerts,
      tags,
      profiles: profilesRes.data ?? [],
      weeks,
      sla: sla ?? DEFAULT_STAGE_SLA,
      weights,
      routing,
      signalPoints,
      options,
      dailyTarget,
      evidence,
      escalation,
      masterclass,
      journey,
    };
  });

const mondayOfDate = (d: Date) => {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = x.getUTCDay();
  x.setUTCDate(x.getUTCDate() + (dow === 0 ? -6 : 1 - dow));
  return x.toISOString().slice(0, 10);
};

/**
 * Pessoas da empresa e o lead de cada uma (pelo contato ou pelo e-mail).
 * Lê com a chave do servidor: muitos leads estão fora do kanban (base do RD)
 * e a regra de acesso os esconde, mas o link para o histórico tem que existir.
 */
async function pessoasDaEmpresa(
  companyId: string | null,
  contatosCs: Array<{ contact_id?: string | null; email?: string | null }>,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient;
  type Pessoa = { id: string; nome: string; cargo: string | null; email: string | null };
  const { data: daEmpresa } = companyId
    ? await db
        .from("contacts")
        .select("id, nome, cargo, email")
        .eq("company_id", companyId)
        .order("nome")
        .limit(300)
    : { data: [] };
  const pessoas = (daEmpresa ?? []) as Pessoa[];
  const contatoIds = [
    ...new Set(
      [...contatosCs.map((c) => c.contact_id), ...pessoas.map((p) => p.id)].filter(
        (x): x is string => !!x,
      ),
    ),
  ];
  const emails = [
    ...new Set(
      [...contatosCs.map((c) => c.email), ...pessoas.map((p) => p.email)]
        .filter((x): x is string => !!x)
        .flatMap((e) => [e.trim(), e.trim().toLowerCase()]),
    ),
  ];
  const leadPorContato = new Map<string, string>();
  const leadPorEmail = new Map<string, string>();
  for (let i = 0; i < contatoIds.length; i += 150) {
    const { data } = await db
      .from("leads")
      .select("id, contact_id")
      .in("contact_id", contatoIds.slice(i, i + 150));
    for (const l of (data ?? []) as Array<{ id: string; contact_id: string }>)
      if (!leadPorContato.has(l.contact_id)) leadPorContato.set(l.contact_id, l.id);
  }
  for (let i = 0; i < emails.length; i += 150) {
    const { data } = await db
      .from("leads")
      .select("id, email")
      .in("email", emails.slice(i, i + 150));
    for (const l of (data ?? []) as Array<{ id: string; email: string }>) {
      const k = l.email.toLowerCase().trim();
      if (!leadPorEmail.has(k)) leadPorEmail.set(k, l.id);
    }
  }
  const jaNoCs = new Set(contatosCs.map((c) => c.contact_id).filter(Boolean));
  const emailsNoCs = new Set(contatosCs.map((c) => c.email?.toLowerCase().trim()).filter(Boolean));
  const outras = pessoas
    .filter((p) => !jaNoCs.has(p.id) && !(p.email && emailsNoCs.has(p.email.toLowerCase().trim())))
    .map((p) => ({
      ...p,
      leadId:
        leadPorContato.get(p.id) ??
        (p.email ? leadPorEmail.get(p.email.toLowerCase().trim()) : undefined) ??
        null,
    }));
  return { leadPorContato, leadPorEmail, outras };
}

const temEmail = (c: { email?: string | null }) => !!c.email && c.email.trim().includes("@");

/** Detalhe completo do cliente para o card (abas). */
export const getCsClient = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ clientUid: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { lastNWeeks } = await import("@/lib/cs-types");
    const agora = new Date();
    const weeks = lastNWeeks(8, agora);
    // A semana anterior à primeira bolinha entra só para o delta de créditos.
    const desde = lastNWeeks(9, agora)[0];
    const [client, contacts, tags, snaps, records, timeline, alerts, children, profiles] =
      await Promise.all([
        supabase.from("cs_clients").select("*").eq("client_uid", data.clientUid).maybeSingle(),
        supabase.from("cs_contacts").select("*").eq("client_uid", data.clientUid).order("nome"),
        supabase
          .from("cs_client_tags")
          .select("*")
          .eq("client_uid", data.clientUid)
          .order("data_criacao", { ascending: false }),
        supabase
          .from("cs_signal_snapshots")
          .select("client_uid, week_start, signal, consumo_pct, health_score, source, metadata")
          .eq("client_uid", data.clientUid)
          .gte("week_start", desde)
          .order("week_start"),
        supabase
          .from("cs_records")
          .select("*")
          .eq("client_uid", data.clientUid)
          .order("created_at", { ascending: false }),
        supabase
          .from("cs_timeline_events")
          .select("*")
          .eq("client_uid", data.clientUid)
          .order("occurred_at", { ascending: false })
          .limit(200),
        supabase
          .from("cs_alerts")
          .select("*")
          .eq("client_uid", data.clientUid)
          .order("created_at", { ascending: false }),
        supabase
          .from("cs_clients")
          .select("client_uid, nome_empresa, current_signal, health_score")
          .eq("parent_client_uid", data.clientUid),
        supabase.from("profiles").select("id, full_name, email"),
      ]);
    if (!client.data) throw new Error("Cliente não encontrado");

    // Canais de atendimento: e-mails redirecionados, agenda (Calendly) e WhatsApp.
    // E-mail ligado à empresa do cliente (pelo contato do CRM ou pelo domínio)
    // também entra, não só o ligado pelo contato do CS (14/12/2026).
    const companyIdDoCliente =
      ((client.data as { company_id?: string | null }).company_id ?? null) ||
      ((
        await supabase
          .from("companies")
          .select("id")
          .eq("uid", data.clientUid)
          .is("absorvido_por", null)
          .limit(1)
          .maybeSingle()
      ).data?.id as string | undefined) ||
      null;

    const [emailsRes, agendaRes] = await Promise.all([
      supabase
        .from("cs_emails")
        .select(
          "id, direction, from_email, from_name, to_emails, cc_emails, subject, snippet, body_text, received_at, owner_user_id",
        )
        .or(
          companyIdDoCliente
            ? `client_uid.eq.${data.clientUid},company_id.eq.${companyIdDoCliente}`
            : `client_uid.eq.${data.clientUid}`,
        )
        .order("received_at", { ascending: false })
        .limit(200),
      supabase
        .from("cs_calendly_events")
        .select(
          "id, name, status, start_time, end_time, invitee_name, invitee_email, meeting_url, user_id",
        )
        .eq("client_uid", data.clientUid)
        .order("start_time", { ascending: false })
        .limit(200),
    ]);

    /*
     * WhatsApp da empresa: as mesmas conversas da aba "WhatsApp" da ficha
     * (src/lib/empresa/conversas-da-empresa.ts) — ligadas ao cliente, com
     * leads da empresa ou com o telefone de qualquer contato dela, em todos
     * os números da Grou. Antes só entrava quem tinha o telefone exato no
     * contato do CS e conversa com lead.
     */
    let waMessages: {
      id: string;
      body: string | null;
      sender_type: string;
      sender_user_id: string | null;
      message_type: string;
      created_at: string;
      lead_id: string | null;
      phone?: string | null;
      contact_name?: string | null;
    }[] = [];
    {
      const { conversasDaEmpresa } = await import("@/lib/empresa/conversas-da-empresa");
      const { phoneKey } = await import("@/lib/whatsapp/phone");
      const { ids, pessoaPorChave } = await conversasDaEmpresa(supabase, {
        clientUid: data.clientUid,
      });
      if (ids.length > 0) {
        const { data: convs } = await supabase
          .from("whatsapp_conversations")
          .select("id, contato:contact_id(name, phone), leads:lead_id(name)")
          .in("id", ids.slice(0, 200));
        const quem = new Map(
          (
            (convs ?? []) as unknown as Array<{
              id: string;
              contato: { name: string | null; phone: string | null } | null;
              leads: { name: string | null } | null;
            }>
          ).map((c) => [
            c.id,
            {
              phone: c.contato?.phone ?? null,
              nome:
                pessoaPorChave.get(phoneKey(c.contato?.phone) ?? "")?.nome ??
                c.leads?.name ??
                c.contato?.name ??
                null,
            },
          ]),
        );
        const { data: msgs } = await supabase
          .from("whatsapp_messages")
          .select(
            "id, body, sender_type, sender_user_id, message_type, created_at, lead_id, conversation_id, metadata",
          )
          .in("conversation_id", ids.slice(0, 200))
          .order("created_at", { ascending: false })
          .limit(400);
        waMessages = (msgs ?? [])
          .filter(
            (m) =>
              (m as { metadata?: { oculta_no_crm?: boolean } }).metadata?.oculta_no_crm !== true,
          )
          .map((m) => {
            const info = quem.get(m.conversation_id);
            return {
              id: m.id,
              body: m.body,
              sender_type: m.sender_type,
              sender_user_id: m.sender_user_id,
              message_type: m.message_type,
              created_at: m.created_at,
              lead_id: m.lead_id,
              phone: info?.phone ?? null,
              contact_name: info?.nome ?? null,
            };
          });
      }
    }

    /*
     * Anotações e tarefas dos negócios da empresa, inclusive as que vieram do
     * RD, entram na mesma linha do tempo: no RD elas só existiam dentro de cada
     * negociação, e a empresa é onde se procura "o que já aconteceu aqui".
     */
    const notasDosNegocios = await (async () => {
      const { data: empresa } = await supabase
        .from("companies")
        .select("id")
        .eq("uid", data.clientUid)
        .maybeSingle();
      if (!empresa) return [];
      const { data: negocios } = await supabase
        .from("deals")
        .select("id, nome")
        .eq("company_id", empresa.id)
        .limit(500);
      const nomeDoNegocio = new Map((negocios ?? []).map((n) => [n.id, n.nome]));
      // Anotações e tarefas de cards do RD que não viraram negócio (CS,
      // parceiros, carteira): ficam na própria empresa.
      const { data: daEmpresa } = await (
        supabase as unknown as import("@supabase/supabase-js").SupabaseClient
      )
        .from("company_activities")
        .select(
          "id, tipo, descricao, occurred_at, author_id, rd_autor, rd_funil, rd_activity_id, created_at",
        )
        .eq("company_id", empresa.id)
        .order("occurred_at", { ascending: false })
        .limit(200);
      const daPropriaEmpresa = (
        (daEmpresa ?? []) as Array<{
          id: string;
          tipo: string;
          descricao: string | null;
          occurred_at: string;
          author_id: string | null;
          rd_autor: string | null;
          rd_funil: string | null;
          rd_activity_id: string | null;
          created_at: string;
        }>
      ).map((a) => ({
        id: a.id,
        client_uid: data.clientUid,
        author_id: a.author_id,
        event_type: "empresa_atividade",
        channel: a.tipo,
        title: a.rd_funil
          ? `RD · ${a.rd_funil}`
          : a.rd_activity_id
            ? "RD"
            : a.descricao?.startsWith("Reunião analisada no Sales Coach") ||
                a.descricao?.startsWith("Próximo passo combinado na reunião (Sales Coach)")
              ? "Sales Coach"
              : "Empresa",
        description:
          a.author_id || !a.rd_autor ? a.descricao : `${a.descricao ?? ""}\n— ${a.rd_autor} (RD)`,
        metadata: {},
        occurred_at: a.occurred_at,
        created_at: a.created_at,
      }));
      if (nomeDoNegocio.size === 0) return daPropriaEmpresa;
      const { data: atividades } = await supabase
        .from("deal_activities")
        .select("id, deal_id, tipo, descricao, occurred_at, author_id, rd_autor, created_at")
        .in("deal_id", [...nomeDoNegocio.keys()])
        .neq("tipo", "etapa")
        .order("occurred_at", { ascending: false })
        .limit(200);
      return [
        ...daPropriaEmpresa,
        ...(atividades ?? []).map((a) => ({
          id: a.id,
          client_uid: data.clientUid,
          author_id: a.author_id,
          event_type: "negocio_atividade",
          channel: a.tipo,
          title: `Negócio: ${nomeDoNegocio.get(a.deal_id) ?? "—"}`,
          description:
            a.author_id || !a.rd_autor ? a.descricao : `${a.descricao ?? ""}\n— ${a.rd_autor} (RD)`,
          metadata: { deal_id: a.deal_id },
          occurred_at: a.occurred_at,
          created_at: a.created_at,
        })),
      ];
    })();

    const companyId = (client.data as { company_id?: string | null } | null)?.company_id ?? null;
    const { getEvidenceConfig: getEvidence, fetchAllRows } =
      await import("@/lib/cs/cs-core.server");
    // Todos os negócios da empresa, sem o limite da lista da ficha: o card
    // Contrato soma o valor, e uma conta antiga passa de 50 negócios.
    const [{ data: isManager }, evidenceCfg, pessoas, negocios] = await Promise.all([
      supabase.rpc("is_manager", { _user_id: context.userId }),
      getEvidence(supabase),
      pessoasDaEmpresa(
        companyId,
        (contacts.data ?? []) as Array<{ contact_id?: string | null; email?: string | null }>,
      ),
      companyId
        ? fetchAllRows<{
            status: string;
            amount: number | string | null;
            exemplo: boolean | null;
            arquivado_em: string | null;
          }>((from, to) =>
            supabase
              .from("deals")
              .select("status, amount, exemplo, arquivado_em")
              .eq("company_id", companyId)
              .order("id", { ascending: true })
              .range(from, to),
          )
        : Promise.resolve(
            [] as Array<{
              status: string;
              amount: number | string | null;
              exemplo: boolean | null;
              arquivado_em: string | null;
            }>,
          ),
    ]);

    return {
      isManager: Boolean(isManager),
      evidenceChannels: evidenceCfg.exigir_evidencia ? evidenceCfg.canais : [],
      client: client.data,
      // Cada contato com o lead dele, para abrir o histórico da pessoa. A ficha
      // mostra só quem tem e-mail (os sem e-mail ficam guardados, só ocultos).
      contacts: (contacts.data ?? []).filter(temEmail).map((c) => ({
        ...c,
        leadId:
          (c.contact_id ? pessoas.leadPorContato.get(c.contact_id) : null) ??
          (c.email ? pessoas.leadPorEmail.get(c.email.toLowerCase().trim()) : null) ??
          null,
      })),
      /** Pessoas da empresa (vindas do RD/negócios) que não estão nos contatos de CS. */
      outrasPessoas: pessoas.outras.filter(temEmail),
      /** Contatos e pessoas sem e-mail, ocultos na ficha. */
      semEmailOcultos:
        (contacts.data ?? []).filter((c) => !temEmail(c)).length +
        pessoas.outras.filter((p) => !temEmail(p)).length,
      tags: tags.data ?? [],
      snapshots: snaps.data ?? [],
      records: records.data ?? [],
      // Bloco 7: "se houve mudança de cor na semana seguinte" ao contato
      timeline: [...(timeline.data ?? []), ...notasDosNegocios]
        .sort((x, y) => y.occurred_at.localeCompare(x.occurred_at))
        .map((ev) => {
          const meta = (ev.metadata ?? {}) as Record<string, unknown>;
          const st = meta["sinaleira"] as Record<string, unknown> | undefined;
          if (!st) return ev;
          const evWeek = mondayOfDate(new Date(ev.occurred_at));
          const next = (snaps.data ?? []).find((s) => s.week_start > evWeek);
          return {
            ...ev,
            metadata: { ...meta, sinaleira: { ...st, semana_seguinte: next?.signal ?? null } },
          };
        }),
      alerts: alerts.data ?? [],
      children: children.data ?? [],
      profiles: profiles.data ?? [],
      emails: emailsRes.data ?? [],
      agenda: agendaRes.data ?? [],
      whatsapp: waMessages,
      weeks,
      valoresContrato: valoresDoContrato(
        negocios.map((n) => ({
          status: n.status,
          valor: n.amount,
          exemplo: n.exemplo,
          arquivado: n.arquivado_em,
        })),
      ),
    };
  });

/** Cria/edita cliente. Na criação, aplica roteamento automático quando não informado. */
export const saveCsClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clientUid: z.string().optional(),
        nome_empresa: z.string().min(1),
        cnpj: z.string().nullish(),
        parent_client_uid: z.string().nullish(),
        tipo_lead: z.enum(CS_CLIENT_TYPES),
        origem: z.enum(CS_ORIGINS),
        aporte_valor: z.number().min(0).default(0),
        cs_responsavel_id: z.string().uuid().nullish(),
        comercial_responsavel_id: z.string().uuid().nullish(),
        data_inicio_contrato: z.string().nullish(),
        data_renovacao: z.string().nullish(),
        login_pda: z.string().nullish(),
        linkedin_url: z.string().nullish(),
        site_url: z.string().nullish(),
        setor: z.string().nullish(),
        dg_ativo: z.boolean().default(false),
        journey_stage: z.enum(CS_STAGES).default("onboarding"),
        ativo: z.boolean().default(true),
        tipo_servico: z.enum(CS_SERVICE_TYPES).nullish(),
        tag_uso: z.enum(CS_TAG_USO).nullish(),
        diagnostico_causa: z
          .enum(["analista_novo", "falta_projeto", "nao_ve_valor", "outro"])
          .nullish(),
        pessoas_mapeadas: z.number().int().min(0).nullish(),
        porte: z.string().max(40).nullish(),
        num_funcionarios: z.number().int().min(0).nullish(),
        produtos_ativos: z.array(z.string()).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { resolveCsRouting, logTimeline } = await import("@/lib/cs/cs-core.server");
    const { clientUid, ...fields } = data;

    if (clientUid) {
      const { data: updated, error } = await supabase
        .from("cs_clients")
        .update(fields as never)
        .eq("client_uid", clientUid)
        .select("client_uid")
        .maybeSingle();
      if (error) throw new Error(error.message);
      await logTimeline(supabase, {
        client_uid: clientUid,
        author_id: userId,
        event_type: "cliente_atualizado",
        title: "Dados do cliente atualizados",
      });
      return { client_uid: updated?.client_uid ?? clientUid };
    }

    let cs = fields.cs_responsavel_id ?? null;
    let comercial = fields.comercial_responsavel_id ?? null;
    if (!cs || !comercial) {
      const routed = await resolveCsRouting(supabase, {
        tipo_lead: fields.tipo_lead,
        origem: fields.origem,
        porte: fields.porte ?? null,
        num_funcionarios: fields.num_funcionarios ?? null,
        comercial_fechou: comercial,
      });
      cs = cs ?? routed.cs_responsavel_id;
      comercial = comercial ?? routed.comercial_responsavel_id;
    }

    // Cliente do CS também é empresa da base: sem isso o negócio e a proposta
    // não acham a empresa. Usa a que já existe (CNPJ ou nome) ou cria.
    let companyId: string | null = null;
    try {
      const { empresaNaBase } = await import("@/lib/empresa-unificada.functions");
      const e = await empresaNaBase(supabase as never, userId, {
        nome: fields.nome_empresa,
        cnpj: fields.cnpj ?? null,
        tipoLead: fields.tipo_lead,
        executivoId: comercial,
        provenance: { origem: "cliente_cs_manual" },
        porte: fields.porte ?? null,
        numFuncionarios: fields.num_funcionarios ?? null,
        segmento: fields.setor ?? null,
        siteUrl: fields.site_url ?? null,
        linkedinUrl: fields.linkedin_url ?? null,
      });
      companyId = e.id;
    } catch {
      companyId = null;
    }

    const { data: created, error } = await supabase
      .from("cs_clients")
      .insert({
        ...fields,
        company_id: companyId,
        cs_responsavel_id: cs,
        comercial_responsavel_id: comercial,
        created_by: userId,
      } as never)
      .select("client_uid")
      .single();
    if (error) throw new Error(error.message);
    await logTimeline(supabase, {
      client_uid: created.client_uid,
      author_id: userId,
      event_type: "card_criado",
      title: `Cliente cadastrado (${created.client_uid})`,
      metadata: { cs_responsavel_id: cs, comercial_responsavel_id: comercial },
    });
    return { client_uid: created.client_uid };
  });

/** Move o cliente entre etapas da jornada, registrando na timeline. */
export const moveCsStageSchema = z.object({
  clientUid: z.string().min(1),
  stage: z.enum(CS_STAGES),
});

/** Núcleo de moveCsStage: a mesma regra para a tela e para a assistente. */
export async function moveCsStageNucleo(
  context: CtxNucleo,
  data: z.infer<typeof moveCsStageSchema>,
) {
  const { supabase, userId } = context;
  const { logTimeline } = await import("@/lib/cs/cs-core.server");
  const { CS_STAGE_LABEL } = await import("@/lib/cs-types");
  const { error } = await supabase
    .from("cs_clients")
    .update({ journey_stage: data.stage, stage_entered_at: new Date().toISOString() })
    .eq("client_uid", data.clientUid);
  if (error) throw new Error(error.message);
  await logTimeline(supabase, {
    client_uid: data.clientUid,
    author_id: userId,
    event_type: "etapa_alterada",
    title: `Etapa alterada para ${CS_STAGE_LABEL[data.stage]}`,
  });
  return { ok: true };
}

export const moveCsStage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => moveCsStageSchema.parse(d))
  .handler(async ({ data, context }) => moveCsStageNucleo(context, data));

export const setCsOwnerSchema = z.object({
  clientUid: z.string().min(1),
  field: z.enum(["cs_responsavel_id", "comercial_responsavel_id"]),
  userId: z.string().uuid().nullable(),
});

/** Núcleo de setCsOwner: a mesma regra para a tela e para a assistente. */
export async function setCsOwnerNucleo(context: CtxNucleo, data: z.infer<typeof setCsOwnerSchema>) {
  const { supabase, userId } = context;
  const { logTimeline } = await import("@/lib/cs/cs-core.server");
  const { trocarResponsavelNucleo } = await import("@/lib/empresa/trocar-responsavel.functions");
  // Marca provenance.<campo> = 'manual' e grava o histórico. O nome no RD não muda.
  await trocarResponsavelNucleo(supabase, {
    entidade: "cliente",
    ids: [data.clientUid],
    campo: data.field,
    destino: data.userId,
  });
  await logTimeline(supabase, {
    client_uid: data.clientUid,
    author_id: userId,
    event_type: "responsavel_alterado",
    title:
      data.field === "cs_responsavel_id"
        ? "Responsável de CS alterado"
        : "Responsável comercial alterado",
    metadata: { novo_responsavel: data.userId },
  });
  return { ok: true };
}

export const setCsOwner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => setCsOwnerSchema.parse(d))
  .handler(async ({ data, context }) => setCsOwnerNucleo(context, data));

export const saveCsContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid().optional(),
        client_uid: z.string().min(1),
        nome: z.string().min(1),
        email: z.string().nullish(),
        whatsapp: z.string().nullish(),
        cargo: z.string().nullish(),
        modulos_vinculados: z.array(z.enum(CS_CONTACT_MODULES)).default([]),
        origem_detecao: z.enum(CS_CONTACT_ORIGINS).default("manual"),
        ativo_no_cliente: z.boolean().default(true),
        analista_pda: z.boolean().default(false),
        analista_certificado_em: z.string().nullish(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { id, ...fields } = data;
    if (id) {
      const { error } = await supabase
        .from("cs_contacts")
        .update(fields as never)
        .eq("id", id);
      if (error) throw new Error(error.message);
      return { id };
    }
    const { data: created, error } = await supabase
      .from("cs_contacts")
      .insert(fields as never)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id };
  });

/**
 * Corrige nome, cargo, e-mail e WhatsApp de um contato do cliente, sem mexer
 * em módulos, origem, analista PDA nem tags (o `saveCsContact` regrava tudo).
 */
export const editarContatoDoCliente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        nome: z.string().trim().min(1, "Informe o nome").max(200),
        cargo: z.string().trim().max(200).optional(),
        email: z.string().trim().max(200).optional(),
        whatsapp: z.string().trim().max(60).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const email = (data.email ?? "").toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("E-mail inválido");
    const { data: salvo, error } = await context.supabase
      .from("cs_contacts")
      .update({
        nome: data.nome,
        cargo: data.cargo || null,
        email: email || null,
        whatsapp: data.whatsapp || null,
      } as never)
      .eq("id", data.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!salvo?.length) throw new Error("Você não pode editar este contato");
    return { ok: true };
  });

export const deleteCsContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("cs_contacts").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const addCsTagSchema = z.object({ clientUid: z.string().min(1), tag: z.string().min(1) });

/** Núcleo de addCsTag: a mesma regra para a tela e para a assistente. */
export async function addCsTagNucleo(context: CtxNucleo, data: z.infer<typeof addCsTagSchema>) {
  const { addClientTag } = await import("@/lib/cs/cs-core.server");
  await addClientTag(context.supabase, {
    client_uid: data.clientUid,
    tag: data.tag.trim().toLowerCase().replace(/\s+/g, "_"),
    created_by: context.userId,
  });
  return { ok: true };
}

export const addCsTag = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => addCsTagSchema.parse(d))
  .handler(async ({ data, context }) => addCsTagNucleo(context, data));

/** Tags de um contato do cliente: acrescenta ou tira uma. */
export const tagDoContato = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        contactId: z.string().uuid(),
        tag: z.string().trim().min(1).max(60),
        acao: z.enum(["adicionar", "remover"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as import("@supabase/supabase-js").SupabaseClient;
    const tag = data.tag.toLowerCase().replace(/\s+/g, "_");
    const { data: c, error } = await db
      .from("cs_contacts")
      .select("tags")
      .eq("id", data.contactId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!c) throw new Error("Contato não encontrado");
    const atuais = ((c as { tags: string[] | null }).tags ?? []).filter(Boolean);
    const tags =
      data.acao === "adicionar" ? [...new Set([...atuais, tag])] : atuais.filter((t) => t !== tag);
    const { error: e2 } = await db.from("cs_contacts").update({ tags }).eq("id", data.contactId);
    if (e2) throw new Error(e2.message);
    return { tags };
  });

export const removeCsTagSchema = z.object({ id: z.string().uuid() });

/** Núcleo de removeCsTag: a mesma regra para a tela e para a assistente. */
export async function removeCsTagNucleo(
  context: CtxNucleo,
  data: z.infer<typeof removeCsTagSchema>,
) {
  const { error } = await context.supabase.from("cs_client_tags").delete().eq("id", data.id);
  if (error) throw new Error(error.message);
  return { ok: true };
}

export const removeCsTag = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => removeCsTagSchema.parse(d))
  .handler(async ({ data, context }) => removeCsTagNucleo(context, data));

export const addCsRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clientUid: z.string().min(1),
        tipo: z.string().default("nota"),
        content: z.string().min(1),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("cs_records").insert({
      client_uid: data.clientUid,
      tipo: data.tipo,
      content: data.content,
      author_id: context.userId,
    } as never);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Resolve o alerta do Kanban (modal obrigatório): registra contato, tag e follow-up. */
export const resolveCsAlertSchema = z.object({
  alertId: z.string().uuid(),
  contact_type: z.enum(CS_CONTACT_TYPES),
  whatsapp_answered: z.boolean().nullish(),
  agenda_type: z.enum(CS_AGENDA_TYPES).nullish(),
  observation: z.string().nullish(),
  cliente_autossuficiente: z.boolean().default(false),
});

/** Núcleo de resolveCsAlert: a mesma regra para a tela e para a assistente. */
export async function resolveCsAlertNucleo(
  context: CtxNucleo,
  data: z.infer<typeof resolveCsAlertSchema>,
) {
  const { supabase, userId } = context;
  const { addClientTag, logTimeline, recomputeHealth, tagForAgenda } =
    await import("@/lib/cs/cs-core.server");
  const { CS_AGENDA_TYPE_LABEL, CS_CONTACT_TYPE_LABEL } = await import("@/lib/cs-types");

  const { data: alert, error: alertErr } = await supabase
    .from("cs_alerts")
    .select("*")
    .eq("id", data.alertId)
    .maybeSingle();
  if (alertErr) throw new Error(alertErr.message);
  if (!alert) throw new Error("Alerta não encontrado");

  if (data.contact_type === "agenda" && !data.agenda_type) {
    throw new Error("Informe o tipo de agenda");
  }
  if (data.contact_type === "whatsapp" && data.whatsapp_answered == null) {
    throw new Error("Informe se o WhatsApp foi respondido");
  }

  const now = new Date();
  const needsFollowUp = data.contact_type === "whatsapp" && data.whatsapp_answered === false;
  const followUpAt = needsFollowUp ? new Date(now.getTime() + 2 * 86400000).toISOString() : null;
  const engajou =
    data.cliente_autossuficiente ||
    data.whatsapp_answered === true ||
    data.contact_type === "agenda";

  const { error } = await supabase
    .from("cs_alerts")
    .update({
      status: needsFollowUp ? "follow_up" : "resolved",
      contact_type: data.contact_type,
      whatsapp_answered: data.whatsapp_answered ?? null,
      agenda_type: data.agenda_type ?? null,
      observation: data.observation ?? null,
      resolved_by: userId,
      resolved_at: now.toISOString(),
      follow_up_at: followUpAt,
    })
    .eq("id", data.alertId);
  if (error) throw new Error(error.message);

  if (data.agenda_type) {
    await addClientTag(supabase, {
      client_uid: alert.client_uid,
      tag: tagForAgenda(data.agenda_type),
      origem_agenda_id: data.alertId,
      created_by: userId,
    });
  }

  await logTimeline(supabase, {
    client_uid: alert.client_uid,
    author_id: userId,
    event_type: data.contact_type === "agenda" ? "agenda" : "contato",
    channel: data.contact_type === "ligacao" ? "ligacao" : data.contact_type,
    title:
      data.contact_type === "agenda"
        ? `Agenda: ${CS_AGENDA_TYPE_LABEL[data.agenda_type ?? ""] ?? "—"}`
        : `Contato por ${CS_CONTACT_TYPE_LABEL[data.contact_type]}`,
    description: data.observation ?? alert.reason,
    metadata: {
      alert_id: data.alertId,
      alert_type: alert.alert_type,
      answered: data.whatsapp_answered === true,
      engajamento: engajou,
      autossuficiente: data.cliente_autossuficiente,
    },
  });

  await supabase
    .from("cs_clients")
    .update({ last_contact_at: now.toISOString() })
    .eq("client_uid", alert.client_uid);
  await recomputeHealth(supabase, alert.client_uid);

  return { ok: true, followUpAt };
}

export const resolveCsAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => resolveCsAlertSchema.parse(d))
  .handler(async ({ data, context }) => resolveCsAlertNucleo(context, data));

/** Varre a carteira e cria os alertas pendentes. */
export const runCsAlertScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { generateCsAlerts } = await import("@/lib/cs/cs-core.server");
    return generateCsAlerts(context.supabase);
  });

export const saveCsSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        weights: z
          .object({
            sinaleira: z.number().min(0).max(100),
            agenda: z.number().min(0).max(100),
            whatsapp: z.number().min(0).max(100),
            proposta_aberta: z.number().min(0).max(100),
            masterclass: z.number().min(0).max(100),
            analista_pda: z.number().min(0).max(100),
            plataforma_cs: z.number().min(0).max(100).default(0),
          })
          .optional(),
        signalPoints: z
          .object({
            verde: z.number().min(0).max(100),
            amarelo: z.number().min(0).max(100),
            vermelho: z.number().min(0).max(100),
          })
          .optional(),
        options: z.object({ renormalizar_sem_sinaleira: z.boolean() }).optional(),
        dailyTarget: z.object({ contatos_por_dia: z.number().int().min(0).max(100) }).optional(),
        evidence: z
          .object({
            exigir_evidencia: z.boolean(),
            canais: z.array(z.enum(["email", "whatsapp", "ligacao", "reuniao", "outro"])),
            antecedencia_horas: z.number().int().min(0).max(720),
            retroativo_horas: z.number().int().min(1).max(720),
            gestor_pode_concluir: z.boolean(),
            conta_bot: z.boolean(),
            reuniao_exige_aceite: z.boolean().default(false),
          })
          .optional(),
        masterclass: z
          .object({
            modulos: z.array(
              z.object({
                id: z.number().int().min(1).max(20),
                nome: z.string().min(1).max(120),
                descricao: z.string().max(500),
                tag_uso: z.enum(["recrutamento", "desenvolvimento"]).optional(),
              }),
            ),
            regras: z.array(
              z.object({
                id: z.string().min(1),
                cor: z.enum(["verde", "amarelo", "vermelho", "qualquer"]),
                semanas_min: z.number().int().min(0).optional(),
                semanas_max: z.number().int().min(0).optional(),
                causa: z
                  .enum(["analista_novo", "falta_projeto", "nao_ve_valor", "outro"])
                  .optional(),
                mes_contrato: z.number().int().min(1).optional(),
                analista_novo_dias: z.number().int().min(1).optional(),
                modulos: z.array(z.number().int()),
                usar_tag_uso: z.boolean().optional(),
                motivo: z.string().max(200),
              }),
            ),
            sucesso: z.object({
              primeiro: z.object({
                modulos: z.array(z.number().int()),
                participacoes: z.number().int().min(1),
                usos: z.number().int().min(0),
              }),
              segundo: z.object({
                modulos: z.array(z.number().int()),
                participacoes: z.number().int().min(1),
                usos: z.number().int().min(0),
              }),
            }),
          })
          .optional(),
        escalation: z
          .object({
            dias_atraso: z.number().int().min(1).max(90),
            dias_sem_acao: z.number().int().min(0).max(90),
            criterio: z.enum(["qualquer", "atraso", "sem_acao", "ambos"]),
            notificar_email: z.boolean(),
            diretoria_emails: z.array(z.string().email()).default([]),
          })
          .optional(),
        journey: z
          .object({
            modo: z.enum(["aprovacao", "automatico"]),
            assinatura: z.string().min(1).max(60),
            responder_para_responsavel: z.boolean(),
            janela_dias: z.number().int().min(0).max(120),
            emails: z.array(
              z.object({
                id: z.string().min(1),
                dia: z.number().int().min(1).max(730),
                titulo: z.string().max(120),
                assunto: z.string().max(200),
                tag_uso: z.array(z.string()),
                para_quem: z.string().max(300),
                corpo: z.string().max(6000),
                ativo: z.boolean(),
              }),
            ),
          })
          .optional(),
        sla: z
          .object({
            onboarding: z.number().int().min(1).max(400),
            ativacao: z.number().int().min(1).max(400),
            renovacao: z.number().int().min(1).max(400),
            sem_contato_dias: z.number().int().min(1).max(365),
          })
          .optional(),
        routing: z
          .object({
            porte_min_funcionarios: z.number().int().min(1),
            consultoria_cs: z.string().uuid().nullable(),
            cs_round_robin: z.array(z.string().uuid()),
            comercial_high: z.array(z.string().uuid()),
            renovacao_cs: z.string().uuid().nullable(),
            novo_cliente: z
              .object({
                ativo: z.boolean(),
                regra: z.enum(["rodizio", "menor_carteira", "fixo"]),
                cs_fixo: z.string().uuid().nullable(),
                tipos_venda: z.array(z.string().max(40)).max(20),
                manter_cs_em: z.array(z.string().max(40)).max(20),
                etapa_inicial: z.enum(["onboarding", "ativacao", "renovacao"]),
                valor_minimo: z.number().min(0),
                janela_dias: z.number().int().min(1).max(365),
                pular_ausentes: z.boolean(),
                avisar_gestao: z.boolean(),
                regras: z
                  .array(
                    z.object({
                      nome: z.string().trim().max(120),
                      ativa: z.boolean(),
                      condicoes: z
                        .array(
                          z.object({
                            campo: z.string().max(80),
                            op: z.string().max(40),
                            valor: z
                              .union([
                                z.string(),
                                z.number(),
                                z.boolean(),
                                z.array(z.string()),
                                z.null(),
                              ])
                              .optional(),
                            de: z.string().max(20).optional(),
                            ate: z.string().max(20).optional(),
                            dias: z.number().int().min(0).max(3650).optional(),
                            ref: z.string().max(80).optional(),
                          }),
                        )
                        .max(15),
                      modo: z.enum(["cs", "rodizio", "nenhum"]).optional(),
                      cs: z.string().uuid().nullable(),
                      rodizio: z.array(z.string().uuid()).max(20).default([]),
                      cursor: z.number().int().min(0).default(0),
                    }),
                  )
                  .max(30)
                  .default([]),
              })
              .optional(),
            carteira: z
              .object({
                ativo: z.boolean(),
                padrao: z.enum(["vendedor", "sem_dono"]),
                avisar_gestao: z.boolean(),
                regras: z
                  .array(
                    z.object({
                      nome: z.string().trim().max(120),
                      ativa: z.boolean(),
                      condicoes: z
                        .array(
                          z.object({
                            campo: z.string().max(80),
                            op: z.string().max(40),
                            valor: z
                              .union([
                                z.string(),
                                z.number(),
                                z.boolean(),
                                z.array(z.string()),
                                z.null(),
                              ])
                              .optional(),
                            de: z.string().max(20).optional(),
                            ate: z.string().max(20).optional(),
                            dias: z.number().int().min(0).max(3650).optional(),
                            ref: z.string().max(80).optional(),
                          }),
                        )
                        .max(15),
                      modo: z.enum(["cs", "rodizio", "nenhum"]).optional(),
                      cs: z.string().uuid().nullable(),
                      rodizio: z.array(z.string().uuid()).max(20).default([]),
                      cursor: z.number().int().min(0).default(0),
                    }),
                  )
                  .max(30)
                  .default([]),
              })
              .optional(),
          })
          .optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { getRouting, saveCsSetting } = await import("@/lib/cs/cs-core.server");
    const { data: isManager } = await supabase.rpc("is_manager", { _user_id: userId });
    if (!isManager) throw new Error("Apenas a gestão pode alterar as configurações de CS");
    if (data.weights) await saveCsSetting(supabase, "health_weights", data.weights);
    if (data.signalPoints) await saveCsSetting(supabase, "health_signal_points", data.signalPoints);
    if (data.options) await saveCsSetting(supabase, "health_options", data.options);
    if (data.dailyTarget) await saveCsSetting(supabase, "daily_contact_target", data.dailyTarget);
    if (data.evidence) await saveCsSetting(supabase, "evidence", data.evidence);
    if (data.escalation) await saveCsSetting(supabase, "escalation", data.escalation);
    if (data.masterclass) await saveCsSetting(supabase, "masterclass", data.masterclass);
    if (data.journey) await saveCsSetting(supabase, "journey_emails", data.journey);
    if (data.sla) await saveCsSetting(supabase, "stage_sla_days", data.sla);
    if (data.routing) {
      const current = await getRouting(supabase);
      await saveCsSetting(supabase, "routing", {
        ...data.routing,
        novo_cliente: data.routing.novo_cliente ?? current.novo_cliente,
        carteira: data.routing.carteira ?? current.carteira,
        rr_cursor: current.rr_cursor,
      });
    }
    return { ok: true };
  });

/** Importa a carteira (CSV/Excel convertido em linhas no cliente). */
export const importCsClients = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        rows: z
          .array(
            z.object({
              nome_empresa: z.string().min(1),
              cnpj: z.string().nullish(),
              parent_nome: z.string().nullish(),
              tipo_lead: z.enum(CS_CLIENT_TYPES).default("empresa"),
              origem: z.enum(CS_ORIGINS).default("marketing"),
              aporte_valor: z.number().default(0),
              login_pda: z.string().nullish(),
              linkedin_url: z.string().nullish(),
              site_url: z.string().nullish(),
              data_inicio_contrato: z.string().nullish(),
              data_renovacao: z.string().nullish(),
              cs_responsavel_email: z.string().nullish(),
              comercial_responsavel_email: z.string().nullish(),
            }),
          )
          .max(3000),
        autoRoute: z.boolean().default(true),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { resolveCsRouting, logTimeline } = await import("@/lib/cs/cs-core.server");

    const [{ data: existing }, { data: profiles }] = await Promise.all([
      supabase.from("cs_clients").select("client_uid, nome_empresa"),
      supabase.from("profiles").select("id, email"),
    ]);
    const norm = (s: string) => s.trim().toLowerCase();
    const byName = new Map((existing ?? []).map((c) => [norm(c.nome_empresa), c.client_uid]));
    const emailToId = new Map(
      (profiles ?? []).filter((p) => p.email).map((p) => [norm(p.email as string), p.id]),
    );

    let created = 0;
    let skipped = 0;
    const parents: Array<{ child: string; parentName: string }> = [];

    for (const row of data.rows) {
      if (byName.has(norm(row.nome_empresa))) {
        skipped++;
        continue;
      }
      let cs = row.cs_responsavel_email
        ? (emailToId.get(norm(row.cs_responsavel_email)) ?? null)
        : null;
      let comercial = row.comercial_responsavel_email
        ? (emailToId.get(norm(row.comercial_responsavel_email)) ?? null)
        : null;
      if (data.autoRoute && (!cs || !comercial)) {
        const routed = await resolveCsRouting(supabase, {
          tipo_lead: row.tipo_lead,
          origem: row.origem,
          porte: (row as { porte?: string | null }).porte ?? null,
          num_funcionarios: (row as { num_funcionarios?: number | null }).num_funcionarios ?? null,
          comercial_fechou: comercial,
        });
        cs = cs ?? routed.cs_responsavel_id;
        comercial = comercial ?? routed.comercial_responsavel_id;
      }

      const { data: inserted, error } = await supabase
        .from("cs_clients")
        .insert({
          nome_empresa: row.nome_empresa,
          cnpj: row.cnpj ?? null,
          tipo_lead: row.tipo_lead,
          origem: row.origem,
          aporte_valor: row.aporte_valor,
          login_pda: row.login_pda ?? null,
          linkedin_url: row.linkedin_url ?? null,
          site_url: row.site_url ?? null,
          data_inicio_contrato: row.data_inicio_contrato ?? null,
          data_renovacao: row.data_renovacao ?? null,
          cs_responsavel_id: cs,
          comercial_responsavel_id: comercial,
          created_by: userId,
        } as never)
        .select("client_uid")
        .single();
      if (error) throw new Error(`${row.nome_empresa}: ${error.message}`);
      byName.set(norm(row.nome_empresa), inserted.client_uid);
      created++;
      if (row.parent_nome)
        parents.push({ child: inserted.client_uid, parentName: row.parent_nome });
      await logTimeline(supabase, {
        client_uid: inserted.client_uid,
        author_id: userId,
        event_type: "card_criado",
        title: `Cliente importado (${inserted.client_uid})`,
      });
    }

    let linked = 0;
    for (const p of parents) {
      const parentUid = byName.get(norm(p.parentName));
      if (!parentUid || parentUid === p.child) continue;
      const { error } = await supabase
        .from("cs_clients")
        .update({ parent_client_uid: parentUid })
        .eq("client_uid", p.child);
      if (!error) linked++;
    }

    return { created, skipped, linked };
  });

/** Sincroniza a sinaleira com a aba mais recente da planilha. */
export const syncCsSignal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ tab: z.string().optional(), weekStart: z.string().optional() }).parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isManager } = await supabase.rpc("is_manager", { _user_id: userId });
    if (!isManager) throw new Error("Apenas a gestão pode sincronizar a sinaleira");
    const { syncSignalFromSheet } = await import("@/lib/cs/signal-sync.server");
    return syncSignalFromSheet({ tab: data.tab, weekStart: data.weekStart });
  });

/** Abas disponíveis na planilha da sinaleira (para escolher manualmente). */
export const listCsSignalTabs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { listSheetTabs, pickLatestTab } = await import("@/lib/cs/signal-sync.server");
    try {
      const tabs = await listSheetTabs();
      return { ok: true as const, tabs, latest: pickLatestTab(tabs) };
    } catch (e) {
      return {
        ok: false as const,
        tabs: [] as string[],
        latest: null,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  });

/* ------------------------------------------------------------------ */
/* Reuniões (cadastro manual, futuro vínculo com Calendly)            */
/* ------------------------------------------------------------------ */

/** Categorias de reunião + reuniões do cliente. */
export const listCsMeetings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ clientUid: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    const [meetings, categories] = await Promise.all([
      context.supabase
        .from("cs_meetings")
        .select("*")
        .eq("client_uid", data.clientUid)
        .order("occurred_at", { ascending: false }),
      context.supabase.from("cs_meeting_categories").select("*").eq("ativo", true).order("name"),
    ]);
    if (meetings.error) throw new Error(meetings.error.message);
    return { meetings: meetings.data ?? [], categories: categories.data ?? [] };
  });

/** Cria/edita uma reunião e espelha na timeline do cliente. */
export const saveCsMeetingSchema = z.object({
  id: z.string().uuid().optional(),
  clientUid: z.string().min(1),
  title: z.string().min(1),
  // Obrigatório: é o tipo que decide se a reunião vira tag de masterclass.
  categoryId: z.string().uuid({ message: "Escolha o tipo da reunião" }),
  occurredAt: z.string().min(1),
  durationMinutes: z.number().int().positive().nullable().optional(),
  status: z.enum(["realizada", "agendada", "cancelada", "no_show"]).default("realizada"),
  // Pessoa do cliente com quem é a reunião (cs_contacts).
  contactId: z.string().uuid().nullable().optional(),
  attendees: z.string().nullable().optional(),
  meetingUrl: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  nextStep: z.string().nullable().optional(),
  nextStepAt: z.string().nullable().optional(),
});

/** Núcleo de saveCsMeeting: a mesma regra para a tela e para a assistente. */
export async function saveCsMeetingNucleo(
  context: CtxNucleo,
  data: z.infer<typeof saveCsMeetingSchema>,
) {
  const { supabase, userId } = context;
  const row = {
    client_uid: data.clientUid,
    title: data.title,
    category_id: data.categoryId,
    occurred_at: new Date(data.occurredAt).toISOString(),
    duration_minutes: data.durationMinutes ?? null,
    status: data.status,
    attendees: data.attendees || null,
    meeting_url: data.meetingUrl || null,
    summary: data.summary || null,
    next_step: data.nextStep || null,
    next_step_at: data.nextStepAt ? new Date(data.nextStepAt).toISOString() : null,
    ...(data.contactId !== undefined ? { contact_id: data.contactId } : {}),
  };

  let meetingId = data.id ?? null;
  if (data.id) {
    // Editar (ex.: a agendada virou realizada) mantém o dono da reunião.
    const { error } = await supabase
      .from("cs_meetings")
      .update(row as never)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
  } else {
    const { data: created, error } = await supabase
      .from("cs_meetings")
      .insert({ ...row, owner_user_id: userId, created_by: userId, source: "manual" } as never)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    meetingId = (created as { id: string }).id;
  }

  // Uma entrada por reunião na linha do tempo: ao editar, atualiza a mesma.
  const evento = {
    title: data.title,
    description: data.summary || null,
    occurred_at: row.occurred_at,
    metadata: { meeting_id: meetingId, status: data.status, category_id: row.category_id },
  };
  const { data: jaTem } = data.id
    ? await supabase
        .from("cs_timeline_events")
        .select("id")
        .eq("client_uid", data.clientUid)
        .eq("event_type", "reuniao")
        .eq("metadata->>meeting_id", data.id)
        .limit(1)
    : { data: [] };
  const existente = ((jaTem ?? []) as Array<{ id: string }>)[0];
  if (existente)
    await supabase
      .from("cs_timeline_events")
      .update(evento as never)
      .eq("id", existente.id);
  else
    await supabase.from("cs_timeline_events").insert({
      ...evento,
      client_uid: data.clientUid,
      author_id: userId,
      event_type: "reuniao",
      channel: "reuniao",
    } as never);

  if (data.status === "realizada") {
    await supabase
      .from("cs_clients")
      .update({ last_contact_at: row.occurred_at } as never)
      .eq("client_uid", data.clientUid);

    /*
     * Reunião de masterclass registrada vira tag na empresa, com a agenda
     * que a originou. É por isso que o tipo é obrigatório: sem ele não dá
     * para saber se a reunião conta como masterclass.
     */
    const { data: categoria } = await supabase
      .from("cs_meeting_categories")
      .select("name, slug")
      .eq("id", data.categoryId)
      .maybeSingle();
    const rotulo = `${categoria?.slug ?? ""} ${categoria?.name ?? ""}`;
    if (/masterclass/i.test(rotulo)) {
      const { addClientTag } = await import("@/lib/cs/cs-core.server");
      await addClientTag(supabase, {
        client_uid: data.clientUid,
        tag: (categoria?.slug || categoria?.name || "masterclass")
          .trim()
          .toLowerCase()
          .replace(/\s+/g, "_"),
        origem_agenda_id: meetingId,
        created_by: userId,
      });
      // A pessoa da reunião também leva a tag.
      if (data.contactId) {
        const tagContato = (categoria?.slug || categoria?.name || "masterclass")
          .trim()
          .toLowerCase()
          .replace(/\s+/g, "_");
        const dbc = supabase as unknown as import("@supabase/supabase-js").SupabaseClient;
        const { data: ct } = await dbc
          .from("cs_contacts")
          .select("tags")
          .eq("id", data.contactId)
          .maybeSingle();
        const atuais = ((ct as { tags: string[] | null } | null)?.tags ?? []).filter(Boolean);
        if (!atuais.includes(tagContato))
          await dbc
            .from("cs_contacts")
            .update({ tags: [...atuais, tagContato] })
            .eq("id", data.contactId);
      }
    }
  }

  // Google Agenda de quem é dono da reunião (se conectou): cria, muda ou cancela.
  const { sincronizarSemFalhar } = await import("@/lib/cs/reuniao-google.server");
  const google = meetingId ? await sincronizarSemFalhar(meetingId) : "nada";
  return { ok: true, id: meetingId, google };
}

export const saveCsMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => saveCsMeetingSchema.parse(d))
  .handler(async ({ data, context }) => saveCsMeetingNucleo(context, data));

export const deleteCsMeeting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // Cancela antes no Google (avisa os convidados), se a reunião estava lá.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { cancelarNoGoogleAntesDeApagar } = await import("@/lib/cs/reuniao-google.server");
      await cancelarNoGoogleAntesDeApagar(
        supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient,
        data.id,
      );
    } catch (e) {
      console.warn("[google] apagar reunião", e);
    }
    const { error } = await context.supabase.from("cs_meetings").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Cria uma nova categoria de reunião (livre para o time). */
export const saveCsMeetingCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ name: z.string().min(2) }).parse(d))
  .handler(async ({ data, context }) => {
    const slug = data.name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const { data: created, error } = await context.supabase
      .from("cs_meeting_categories")
      .upsert({ name: data.name, slug, created_by: context.userId } as never, {
        onConflict: "slug",
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return { ok: true, category: created };
  });

/** Registro manual de atendimento direto na timeline (ligação, observação, etc). */
export const addCsTimelineEntrySchema = z.object({
  clientUid: z.string().min(1),
  channel: z.enum(["ligacao", "whatsapp", "email", "reuniao", "presencial", "observacao"]),
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  occurredAt: z.string().optional(),
  countsAsContact: z.boolean().default(true),
  /** Bloco 10: as cinco perguntas do diagnóstico do vermelho + causa principal. */
  diagnostico: z
    .object({
      respostas: z.record(z.string(), z.enum(["sim", "nao", "na"])),
      causa: z.enum(["analista_novo", "falta_projeto", "nao_ve_valor", "outro"]).nullable(),
      observacao: z.string().max(2000).nullable().optional(),
    })
    .optional(),
  /** Bloco 8/10: acionar o Executivo com contexto (vira tarefa para ele). */
  executivo: z
    .object({
      projeto: z.string().min(1).max(300),
      contato: z.string().max(200).nullable().optional(),
      resumo: z.string().max(2000).nullable().optional(),
    })
    .optional(),
});

/** Núcleo de addCsTimelineEntry: a mesma regra para a tela e para a assistente. */
export async function addCsTimelineEntryNucleo(
  context: CtxNucleo,
  data: z.infer<typeof addCsTimelineEntrySchema>,
) {
  const { supabase, userId } = context;
  const occurredAt = data.occurredAt
    ? new Date(data.occurredAt).toISOString()
    : new Date().toISOString();
  const DIAG_Q: Record<string, string> = {
    q1: "Sabe que está usando pouco",
    q2: "Há projeto parado",
    q3: "Mudança de equipe / saiu o analista",
    q4: "Dúvida técnica acumulada",
    q5: "Ainda acredita no valor",
  };
  let description = data.description || null;
  if (data.diagnostico) {
    const linhas = Object.entries(data.diagnostico.respostas)
      .filter(([, v]) => v !== "na")
      .map(([k, v]) => `${DIAG_Q[k] ?? k}: ${v === "sim" ? "sim" : "não"}`);
    const { DIAG_CAUSE_LABEL } = await import("@/lib/cs/masterclass");
    const causa = data.diagnostico.causa ? DIAG_CAUSE_LABEL[data.diagnostico.causa] : null;
    description = [
      description,
      `Diagnóstico do vermelho — ${linhas.join(" · ") || "sem respostas"}${causa ? ` · Causa principal: ${causa}` : ""}`,
      data.diagnostico.observacao?.trim() || null,
    ]
      .filter(Boolean)
      .join("\n");
    if (data.diagnostico.causa)
      await supabase
        .from("cs_clients")
        .update({ diagnostico_causa: data.diagnostico.causa })
        .eq("client_uid", data.clientUid);
  }
  const { error } = await supabase.from("cs_timeline_events").insert({
    client_uid: data.clientUid,
    author_id: userId,
    event_type: "contato_manual",
    channel: data.channel,
    title: data.title,
    description,
    occurred_at: occurredAt,
    metadata: {
      manual: true,
      ...(data.diagnostico ? { diagnostico: data.diagnostico } : {}),
    },
  } as never);
  if (error) throw new Error(error.message);

  if (data.executivo) {
    const { data: client } = await supabase
      .from("cs_clients")
      .select("nome_empresa, comercial_responsavel_id")
      .eq("client_uid", data.clientUid)
      .maybeSingle();
    const notes = [
      `Projeto/oportunidade: ${data.executivo.projeto}`,
      data.executivo.contato ? `Contato no cliente: ${data.executivo.contato}` : null,
      data.executivo.resumo ? `Última conversa: ${data.executivo.resumo}` : null,
    ]
      .filter(Boolean)
      .join("\n");
    const { ajustarDataDaTarefa } = await import("@/lib/cs/agenda-tarefas.server");
    const prazo = await ajustarDataDaTarefa(
      supabase,
      client?.comercial_responsavel_id ?? null,
      new Date(Date.now() + 2 * 86400000).toISOString(),
    );
    await supabase.from("cs_tasks").insert({
      client_uid: data.clientUid,
      owner_id: client?.comercial_responsavel_id ?? null,
      title:
        `Acionamento do CS — ${client?.nome_empresa ?? data.clientUid}: ${data.executivo.projeto}`.slice(
          0,
          200,
        ),
      task_type: "outro",
      due_at: prazo.iso,
      notes,
      created_by: userId,
      source: "acionamento_executivo",
    });
    await supabase.from("cs_timeline_events").insert({
      client_uid: data.clientUid,
      author_id: userId,
      event_type: "acionamento_executivo",
      channel: "observacao",
      title: `Executivo acionado: ${data.executivo.projeto}`.slice(0, 180),
      description: notes,
      occurred_at: occurredAt,
      metadata: { executivo_id: client?.comercial_responsavel_id ?? null },
    } as never);
  }

  // Registro com data futura é agendamento (aparece em Follow-ups CS), não contato feito.
  const isFuture = occurredAt > new Date().toISOString();
  if (data.countsAsContact && data.channel !== "observacao" && !isFuture) {
    await supabase
      .from("cs_clients")
      .update({ last_contact_at: occurredAt } as never)
      .eq("client_uid", data.clientUid);
    /*
     * Contato registrado na ficha conclui o card do Kanban da semana em que
     * aconteceu (gatilho confiável: um contato com canal, não uma observação).
     */
    const { semanaDoContato } = await import("@/lib/cs/semana-cs");
    await supabase
      .from("cs_cadence_tasks")
      .update({
        done: true,
        done_at: occurredAt,
        done_by: userId,
        done_via: "manual",
      } as never)
      .eq("client_uid", data.clientUid)
      .eq("week_start", semanaDoContato(occurredAt))
      .eq("done", false);
  }
  return { ok: true };
}

export const addCsTimelineEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => addCsTimelineEntrySchema.parse(d))
  .handler(async ({ data, context }) => addCsTimelineEntryNucleo(context, data));

/** Dados da página Início: quem sou, minha carteira, alertas abertos e atividade recente. */
export const getCsHome = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { getDailyTarget } = await import("@/lib/cs/cs-core.server");
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const [profile, clients, alerts, events, profiles, todayEvents, dailyTarget] =
      await Promise.all([
        supabase.from("profiles").select("full_name, email").eq("id", userId).maybeSingle(),
        supabase
          .from("cs_clients")
          .select(
            "client_uid, nome_empresa, current_signal, health_score, cs_responsavel_id, comercial_responsavel_id",
          )
          .eq("ativo", true),
        supabase
          .from("cs_alerts")
          .select("id, client_uid, alert_type, reason, severity, created_at")
          .eq("status", "open")
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("cs_timeline_events")
          .select("id, client_uid, event_type, channel, title, description, author_id, occurred_at")
          .order("occurred_at", { ascending: false })
          .limit(30),
        supabase.from("profiles").select("id, full_name, email"),
        supabase
          .from("cs_timeline_events")
          .select("id, channel")
          .eq("author_id", userId)
          .gte("occurred_at", startOfDay.toISOString())
          .in("channel", ["ligacao", "whatsapp", "email", "reuniao", "presencial"]),
        getDailyTarget(supabase),
      ]);

    const all = clients.data ?? [];
    const names = new Map(all.map((c) => [c.client_uid, c.nome_empresa]));
    const mine = all.filter(
      (c) => c.cs_responsavel_id === userId || c.comercial_responsavel_id === userId,
    );
    const mineSet = new Set(mine.map((c) => c.client_uid));
    const openAlerts = alerts.data ?? [];

    return {
      me: { id: userId, name: profile.data?.full_name || profile.data?.email || "" },
      contatosHoje: (todayEvents.data ?? []).length,
      metaDiaria: dailyTarget.contatos_por_dia,
      carteira: {
        total: all.length,
        mine: mine.length,
        mineRed: mine.filter((c) => c.current_signal === "vermelho").length,
        alertsOpen: openAlerts.length,
        alertsMine: openAlerts.filter((a) => mineSet.has(a.client_uid)).length,
      },
      alerts: openAlerts.map((a) => ({
        ...a,
        clientName: names.get(a.client_uid) ?? a.client_uid,
        mine: mineSet.has(a.client_uid),
      })),
      events: (events.data ?? []).map((e) => ({
        ...e,
        clientName: names.get(e.client_uid) ?? e.client_uid,
      })),
      profiles: profiles.data ?? [],
    };
  });

/** Delegações de carteira (cobertura de férias/afastamento). Gestão vê todas; analista vê as suas. */
export const listCsDelegations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("cs_delegations")
      .select("*")
      .order("starts_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const saveCsDelegation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid().optional(),
        from_user_id: z.string().uuid(),
        to_user_id: z.string().uuid(),
        starts_at: z.string().min(10),
        ends_at: z.string().nullish(),
        reason: z.string().nullish(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (data.from_user_id === data.to_user_id)
      throw new Error("Origem e destino precisam ser pessoas diferentes");
    const { id, ...fields } = data;
    if (id) {
      const { error } = await supabase
        .from("cs_delegations")
        .update(fields as never)
        .eq("id", id);
      if (error) throw new Error(error.message);
      return { id };
    }
    const { data: created, error } = await supabase
      .from("cs_delegations")
      .insert({ ...fields, created_by: userId } as never)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id };
  });

export const deleteCsDelegation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("cs_delegations").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Consultorias — acompanhamento por renovação.
 *
 * Consultoria não entra na carteira de atendimento nem na sinaleira: o que se
 * olha nela é o vencimento. A janela padrão é 15 dias para trás, para pegar o
 * que venceu e ninguém tratou, e 15 para frente, para agir antes.
 */
export const listCsConsultorias = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    /*
     * Todas as consultorias ativas: marcadas como consultoria na ficha do CS
     * OU na empresa (companies.tipo_lead) — a ficha só tinha 60 das 631.
     * Vencimento pela regra de src/lib/cs/consultorias.ts.
     */
    const { supabase } = context;
    const { fetchAllRows } = await import("@/lib/cs/cs-core.server");
    const { vencimentoDaConsultoria, faixaDaConsultoria, diasAte } =
      await import("@/lib/cs/consultorias");
    const { numeroDaPlanilha } = await import("@/lib/cs/sinaleira-painel");
    const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);

    const [empresas, fichas, perfis] = await Promise.all([
      fetchAllRows<{ uid: string | null }>((f, t) =>
        supabase.from("companies").select("uid").eq("tipo_lead", "consultoria").range(f, t),
      ),
      fetchAllRows<Record<string, unknown>>((f, t) =>
        supabase
          .from("cs_clients")
          .select(
            "client_uid, nome_empresa, tipo_lead, data_renovacao, provenance, aporte_valor, cs_responsavel_id, comercial_responsavel_id, last_contact_at, current_signal",
          )
          .eq("ativo", true)
          .range(f, t),
      ),
      supabase.from("profiles").select("id, full_name, email"),
    ]);
    const daEmpresa = new Set(empresas.map((e) => e.uid).filter(Boolean) as string[]);
    const consultorias = fichas.filter(
      (c) => c.tipo_lead === "consultoria" || daEmpresa.has(c.client_uid as string),
    );
    const nomeDe = new Map(
      (
        (perfis.data ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>
      ).map((p) => [p.id, p.full_name || p.email || "—"]),
    );

    // Sinaleira mais recente de cada uma (últimas 8 semanas).
    const desde = new Date(Date.now() - 56 * 86400000).toISOString().slice(0, 10);
    const uids = consultorias.map((c) => c.client_uid as string);
    const sinal = new Map<string, Record<string, unknown>>();
    for (let i = 0; i < uids.length; i += 150) {
      const lote = uids.slice(i, i + 150);
      const snaps = await fetchAllRows<{
        client_uid: string;
        week_start: string;
        metadata: unknown;
      }>((f, t) =>
        supabase
          .from("cs_signal_snapshots")
          .select("client_uid, week_start, metadata")
          .in("client_uid", lote)
          .gte("week_start", desde)
          .order("week_start", { ascending: false })
          .range(f, t),
      );
      for (const s of snaps)
        if (!sinal.has(s.client_uid))
          sinal.set(s.client_uid, (s.metadata ?? {}) as Record<string, unknown>);
    }

    const linhas = consultorias.map((c) => {
      const uid = c.client_uid as string;
      const m = sinal.get(uid) ?? null;
      const sheet = (m?.sheet ?? {}) as Record<string, unknown>;
      const prov = (c.provenance ?? {}) as Record<string, unknown>;
      const v = vencimentoDaConsultoria(
        {
          data: (c.data_renovacao as string | null) ?? null,
          origem: typeof prov.data_renovacao === "string" ? prov.data_renovacao : null,
        },
        m
          ? {
              expCreditos: m.data_expiracao_creditos ?? sheet["Data Expiracao dos Creditos"],
              expConta: m.data_expiracao_conta ?? sheet["Data Expiracao da Conta (informativo)"],
            }
          : null,
        hoje,
      );
      return {
        clientUid: uid,
        nome: (c.nome_empresa as string) || uid,
        vencimento: v.data,
        origem: v.origem,
        dias: v.data ? diasAte(v.data, hoje) : null,
        faixa: faixaDaConsultoria(v.data, hoje),
        cor: (c.current_signal as string | null) ?? "sem_dado",
        saldo: m ? numeroDaPlanilha(m.saldo_atual ?? sheet["Saldo Atual"]) : null,
        aporte: Number(c.aporte_valor ?? 0),
        csId: (c.cs_responsavel_id as string | null) ?? null,
        cs: nomeDe.get(c.cs_responsavel_id as string) ?? null,
        executivoId: (c.comercial_responsavel_id as string | null) ?? null,
        executivo: nomeDe.get(c.comercial_responsavel_id as string) ?? null,
        ultimoContato: (c.last_contact_at as string | null) ?? null,
      };
    });
    linhas.sort((a, b) => (a.vencimento ?? "9999").localeCompare(b.vencimento ?? "9999"));
    return { hoje, linhas };
  });

/** Últimos envios de cliente novo ao CS (venda ganha → ficha do CS). Só gestão. */
export const enviosDeClienteNovo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: gestor } = await context.supabase.rpc("is_manager", { _user_id: context.userId });
    if (!gestor) return { envios: [] };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("integration_logs")
      .select("status, detail, created_at")
      .eq("action", "cliente_novo_cs")
      .order("created_at", { ascending: false })
      .limit(15);
    const ids = [
      ...new Set(
        ((data ?? []) as Array<{ detail: { cs?: string } | null }>)
          .map((r) => r.detail?.cs)
          .filter(Boolean) as string[],
      ),
    ];
    const { data: perfis } = ids.length
      ? await supabaseAdmin.from("profiles").select("id, full_name").in("id", ids)
      : { data: [] };
    const nome = new Map(
      ((perfis ?? []) as Array<{ id: string; full_name: string | null }>).map((p) => [
        p.id,
        p.full_name,
      ]),
    );
    return {
      envios: (
        (data ?? []) as Array<{
          status: string;
          detail: Record<string, unknown> | null;
          created_at: string;
        }>
      ).map((r) => ({
        em: r.created_at,
        status: r.status,
        empresa: (r.detail?.empresa as string) ?? null,
        clientUid: (r.detail?.client_uid as string) ?? null,
        cs: r.detail?.cs ? (nome.get(String(r.detail.cs)) ?? null) : null,
        regra: (r.detail?.regra as string) ?? (r.detail?.erro as string) ?? null,
        acao: (r.detail?.acao as string) ?? null,
        tipoVenda: (r.detail?.tipo_venda as string) ?? null,
      })),
    };
  });

/** Aplica a regra de agora às vendas ganhas dos últimos N dias que ficaram sem CS. Só gestão. */
export const enviarGanhosPendentesAoCs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dias: z.number().int().min(1).max(365) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: r, error } = await (
      context.supabase as unknown as {
        rpc: (
          f: string,
          a: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { message: string } | null }>;
      }
    ).rpc("cs_enviar_ganhos_pendentes", { _dias: data.dias });
    if (error) throw new Error(error.message);
    const res = r as {
      enviados?: number;
      itens?: Array<{ acao?: string; motivo?: string }>;
    } | null;
    return { enviados: Number(res?.enviados ?? 0), itens: res?.itens ?? [] };
  });
