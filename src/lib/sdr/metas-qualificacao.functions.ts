import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  RESULTADOS,
  erroDoResultado,
  intervaloDoMes,
  montarPainel,
  normalizarMeta,
  periodoAtual,
  podeRegistrarResultado,
  slugDaTemperatura,
  type LeadDaMeta,
  type LinhaDoPainel,
  type MetaGravada,
  type ResultadoReuniao,
  type TemperaturaConfig,
} from "./metas-qualificacao";
import {
  CHAVE_METAS_INDICADORES,
  contatosDaSdr,
  lerMetasDosIndicadores,
  noShowDaSdr,
  primeiroContatoDaSdr,
  tempoDeRespostaDaSdr,
  METAS_INDICADORES_PADRAO,
  type Contatos,
  type MensagemParaResposta,
  type MetasDosIndicadores,
  type NoShow,
  type PrimeiroContato,
  type TempoDeResposta,
  type ToqueParaContagem,
} from "./indicadores-sdr";

/*
 * Leitura e gravação das metas da SDR e do resultado da reunião.
 * A conta em si está em metas-qualificacao.ts. Aqui só busca, confere quem
 * pode e grava. A migration é que cria as tabelas — sem ela, a tela avisa
 * em vez de quebrar o Início.
 */

type Db = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (t: string) => any;
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => PromiseLike<{
    data: unknown;
    error: { message: string } | null;
  }>;
};

export type IndicadoresDaSdr = {
  /** Lead novo → primeira ação da SDR (por lead). */
  primeiroContato: PrimeiroContato;
  /** Lead escreveu → SDR respondeu, por número de WhatsApp. */
  respostaPorNumero: Array<TempoDeResposta & { conta: string }>;
  noShow: NoShow;
  contatos: Contatos;
};

export type PainelSdr = {
  migrationPendente: boolean;
  periodo: string;
  podeEditar: boolean;
  eu: string;
  temperaturas: TemperaturaConfig[];
  linhas: Array<LinhaDoPainel & { indicadores?: IndicadoresDaSdr }>;
  /** Metas de tempo de resposta e de no-show (app_settings sdr_indicadores_metas). */
  metasIndicadores: MetasDosIndicadores;
  metas: MetaGravada[];
  sdrs: { id: string; nome: string }[];
};

const vazio = (periodo: string, eu: string): PainelSdr => ({
  migrationPendente: true,
  periodo,
  podeEditar: false,
  eu,
  temperaturas: [],
  linhas: [],
  metasIndicadores: METAS_INDICADORES_PADRAO,
  metas: [],
  sdrs: [],
});

/** Páginas de 1000 de uma consulta (a montagem recebe o intervalo). */
async function todasAsPaginas(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  montar: (de: number, ate: number) => PromiseLike<{ data: any[] | null; error: any }>,
  maxPaginas = 15,
): Promise<Array<Record<string, unknown>>> {
  const linhas: Array<Record<string, unknown>> = [];
  for (let p = 0; p < maxPaginas; p++) {
    const { data, error } = await montar(p * 1000, p * 1000 + 999);
    if (error) throw new Error(error.message);
    linhas.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return linhas;
}

/**
 * Primeiro contato, resposta na conversa (por número), no-show e contatos de
 * cada SDR do painel (regras em indicadores-sdr.ts). Erro aqui não derruba o
 * painel de agendas.
 */
async function indicadoresDoMes(
  db: Db,
  ids: string[],
  leads: LeadDaMeta[],
  periodo: string,
  de: string,
  ate: string,
  metas: MetasDosIndicadores,
): Promise<Map<string, IndicadoresDaSdr>> {
  const out = new Map<string, IndicadoresDaSdr>();
  if (ids.length === 0) return out;

  const toquesRaw = await todasAsPaginas((a, b) =>
    db
      .from("lead_touches")
      .select("author_id, channel, occurred_at, lead_id")
      .in("author_id", ids)
      .gte("occurred_at", de)
      .lt("occurred_at", ate)
      .order("occurred_at")
      .range(a, b),
  );
  const toques: ToqueParaContagem[] = toquesRaw.map((t) => ({
    autor: (t.author_id as string | null) ?? null,
    canal: (t.channel as string | null) ?? null,
    em: String(t.occurred_at),
    lead: (t.lead_id as string | null) ?? null,
  }));
  const { data: contas } = await db.from("whatsapp_accounts").select("id, label, espelhada");
  const rotuloDaConta = new Map<string, string>(
    ((contas ?? []) as Array<{ id: string; label: string | null; espelhada: boolean | null }>).map(
      (c) => [c.id, c.label || (c.espelhada ? "Celular" : "Número da Grou")],
    ),
  );
  const ehHistorico = (m: Record<string, unknown>) =>
    (m.metadata as { origem?: string } | null)?.origem === "historico";

  for (const id of ids) {
    /* 1. Primeiro contato: leads novos dela no mês → primeira ação dela. */
    const novos = (
      await todasAsPaginas((a, b) =>
        db
          .from("leads")
          .select("id, created_at, lead_type, exemplo, oculto_sdr")
          .eq("assigned_to", id)
          .gte("created_at", de)
          .lt("created_at", ate)
          .order("created_at")
          .range(a, b),
      )
    ).filter((l) => l.lead_type !== "consultoria" && !l.exemplo && !l.oculto_sdr);
    const primeiro = new Map<string, string>();
    const guardar = (lead: string, em: string) => {
      const atual = primeiro.get(lead);
      if (!atual || Date.parse(em) < Date.parse(atual)) primeiro.set(lead, em);
    };
    const idsNovos = novos.map((l) => String(l.id));
    for (let i = 0; i < idsNovos.length; i += 150) {
      const lote = idsNovos.slice(i, i + 150);
      const [tq, ms] = await Promise.all([
        todasAsPaginas((a, b) =>
          db
            .from("lead_touches")
            .select("lead_id, occurred_at")
            .in("lead_id", lote)
            .eq("author_id", id)
            .order("occurred_at")
            .range(a, b),
        ),
        todasAsPaginas((a, b) =>
          db
            .from("whatsapp_messages")
            .select("lead_id, created_at, metadata")
            .in("lead_id", lote)
            .eq("sender_type", "sdr")
            .eq("sender_user_id", id)
            .order("created_at")
            .range(a, b),
        ),
      ]);
      for (const t of tq) guardar(String(t.lead_id), String(t.occurred_at));
      for (const m of ms) if (!ehHistorico(m)) guardar(String(m.lead_id), String(m.created_at));
    }
    const primeiroContato = primeiroContatoDaSdr(
      novos.map((l) => ({ id: String(l.id), criadoEm: String(l.created_at) })),
      primeiro,
      metas.respostaMinutos,
    );

    /* 2. Resposta na conversa, por número: só conversa com lead (sem consultoria). */
    const [escritas, dela] = await Promise.all([
      todasAsPaginas((a, b) =>
        db
          .from("whatsapp_messages")
          .select("conversation_id")
          .eq("sender_type", "sdr")
          .eq("sender_user_id", id)
          .gte("created_at", de)
          .lt("created_at", ate)
          .order("created_at")
          .range(a, b),
      ),
      todasAsPaginas((a, b) =>
        db
          .from("whatsapp_conversations")
          .select("id")
          .eq("assigned_user_id", id)
          .not("lead_id", "is", null)
          .gte("last_message_at", de)
          .order("last_message_at")
          .range(a, b),
      ),
    ]);
    const candidatas = [
      ...new Set([
        ...escritas.map((m) => String(m.conversation_id)),
        ...dela.map((c) => String(c.id)),
      ]),
    ];
    const contaDaConversa = new Map<string, string>();
    for (let i = 0; i < candidatas.length; i += 150) {
      const info = await todasAsPaginas((a, b) =>
        db
          .from("whatsapp_conversations")
          .select("id, account_id, lead:leads!whatsapp_conversations_lead_id_fkey(lead_type)")
          .in("id", candidatas.slice(i, i + 150))
          .not("lead_id", "is", null)
          .range(a, b),
      );
      for (const c of info) {
        const tipo = (c.lead as { lead_type?: string | null } | null)?.lead_type;
        if (tipo === "consultoria") continue;
        contaDaConversa.set(
          String(c.id),
          rotuloDaConta.get(String(c.account_id)) ?? "Outro número",
        );
      }
    }
    const conversas = [...contaDaConversa.keys()];
    const conversasDela = new Set(
      dela.map((c) => String(c.id)).filter((c) => contaDaConversa.has(c)),
    );
    const mensagens: MensagemParaResposta[] = [];
    for (let i = 0; i < conversas.length; i += 100) {
      const lote = conversas.slice(i, i + 100);
      const linhas = await todasAsPaginas((a, b) =>
        db
          .from("whatsapp_messages")
          .select("conversation_id, created_at, sender_type, sender_user_id, metadata")
          .in("conversation_id", lote)
          .gte("created_at", de)
          .lt("created_at", ate)
          .order("created_at")
          .range(a, b),
      );
      for (const m of linhas) {
        if (ehHistorico(m)) continue;
        mensagens.push({
          conversa: String(m.conversation_id),
          em: String(m.created_at),
          tipo: String(m.sender_type ?? ""),
          autor: (m.sender_user_id as string | null) ?? null,
        });
      }
    }
    const porConta = new Map<string, MensagemParaResposta[]>();
    for (const m of mensagens) {
      const conta = contaDaConversa.get(m.conversa) ?? "Outro número";
      const lista = porConta.get(conta) ?? [];
      lista.push(m);
      porConta.set(conta, lista);
    }
    const respostaPorNumero = [...porConta.entries()]
      .map(([conta, lista]) => ({
        conta,
        ...tempoDeRespostaDaSdr(lista, id, conversasDela, de, ate, metas.respostaMinutos),
      }))
      .filter((r) => r.respondidas > 0 || r.semResposta > 0)
      .sort((a, b) => b.respondidas - a.respondidas);

    out.set(id, {
      primeiroContato,
      respostaPorNumero,
      noShow: noShowDaSdr(leads, id, periodo),
      contatos: contatosDaSdr(toques, id),
    });
  }
  return out;
}

function tabelaAusente(message: string | undefined): boolean {
  return /sdr_metas|sdr_temperaturas|meeting_resultado|meeting_temperatura|schema cache|does not exist|Could not find the/i.test(
    message ?? "",
  );
}

async function ehGestor(db: Db, userId: string): Promise<boolean> {
  const { data } = await db.rpc("is_manager", { _user_id: userId });
  return !!data;
}

function exigirGestor(gestor: boolean) {
  if (!gestor) throw new Error("Só a gestão configura as metas da SDR");
}

export async function temperaturasDe(db: Db): Promise<TemperaturaConfig[]> {
  const { data, error } = await db
    .from("sdr_temperaturas")
    .select("slug, rotulo, ordem, qualifica, ativa")
    .order("ordem");
  if (error) {
    if (tabelaAusente(error.message)) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map((t: Record<string, unknown>) => ({
    slug: String(t.slug),
    rotulo: String(t.rotulo),
    ordem: Number(t.ordem ?? 0),
    qualifica: !!t.qualifica,
    ativa: t.ativa !== false,
  }));
}

async function paginaDeLeads(
  db: Db,
  coluna: "meeting_booked_at" | "meeting_at",
  de: string,
  ate: string,
) {
  const linhas: Array<Record<string, unknown>> = [];
  for (let page = 0; page < 8; page++) {
    const { data, error } = await db
      .from("leads")
      .select(
        "id, assigned_to, lead_type, meeting_booked_at, meeting_at, meeting_resultado, meeting_temperatura",
      )
      .gte(coluna, de)
      .lt(coluna, ate)
      .range(page * 1000, page * 1000 + 999);
    if (error) return { error, linhas };
    linhas.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return { error: null, linhas };
}

async function leadsDoMes(db: Db, de: string, ate: string): Promise<LeadDaMeta[]> {
  const [marcadas, realizadas] = await Promise.all([
    paginaDeLeads(db, "meeting_booked_at", de, ate),
    paginaDeLeads(db, "meeting_at", de, ate),
  ]);
  const erro = marcadas.error ?? realizadas.error;
  if (erro) {
    if (tabelaAusente(erro.message)) return [];
    throw new Error(erro.message);
  }
  const porId = new Map<string, Record<string, unknown>>();
  for (const r of [...marcadas.linhas, ...realizadas.linhas]) porId.set(String(r.id), r);
  return [...porId.values()].map((r) => {
    const resultado = r.meeting_resultado as ResultadoReuniao | null;
    return {
      sdrId: (r.assigned_to as string | null) ?? null,
      leadType: (r.lead_type as string | null) ?? null,
      bookedAt: (r.meeting_booked_at as string | null) ?? null,
      meetingAt: (r.meeting_at as string | null) ?? null,
      resultado: RESULTADOS.includes(resultado as ResultadoReuniao) ? resultado : null,
      temperatura: (r.meeting_temperatura as string | null) ?? null,
    };
  });
}

export const getPainelSdrMetas = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        periodo: z
          .string()
          .regex(/^\d{4}-\d{2}-01$/)
          .optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<PainelSdr> => {
    const db = context.supabase as unknown as Db;
    const periodo = data.periodo ?? periodoAtual();
    const gestor = await ehGestor(db, context.userId);

    const temps = await temperaturasDe(db);
    const { data: metasRaw, error: metasErr } = await db
      .from("sdr_metas")
      .select("user_id, periodo, meta_agendas, meta_qualificadas");
    if (metasErr) {
      if (tabelaAusente(metasErr.message)) return vazio(periodo, context.userId);
      throw new Error(metasErr.message);
    }
    if (temps.length === 0 && (metasRaw ?? []).length === 0) {
      const sonda = await db.from("sdr_temperaturas").select("slug").limit(1);
      if (sonda.error && tabelaAusente(sonda.error.message)) return vazio(periodo, context.userId);
    }

    const metas: MetaGravada[] = (metasRaw ?? []).map((m: Record<string, unknown>) => ({
      userId: String(m.user_id),
      periodo: (m.periodo as string | null) ?? null,
      metaAgendas: (m.meta_agendas as number | null) ?? null,
      metaQualificadas: (m.meta_qualificadas as number | null) ?? null,
    }));

    const { de, ate } = intervaloDoMes(periodo);
    const leads = await leadsDoMes(db, de, ate);

    const { data: papeis } = await db.from("user_roles").select("user_id").eq("role", "sdr");
    const ids = new Set<string>([
      ...(papeis ?? []).map((p: { user_id: string }) => p.user_id),
      ...metas.map((m) => m.userId),
      ...leads.map((l) => l.sdrId).filter((id): id is string => !!id),
    ]);
    const { data: perfis } = ids.size
      ? await db
          .from("profiles")
          .select("id, full_name, email")
          .in("id", [...ids])
      : { data: [] };
    const pessoas: { id: string; nome: string }[] = (perfis ?? []).map(
      (p: { id: string; full_name: string | null; email: string | null }) => ({
        id: p.id,
        nome: p.full_name || p.email || "SDR",
      }),
    );
    const nomeDe = new Map<string, string>(pessoas.map((p) => [p.id, p.nome]));

    // Remarcações do mês (histórico "remarcacao" do lead), pela SDR do lead.
    const remarcadasDe = new Map<string, number>();
    {
      const { data: rem } = await db
        .from("lead_interactions")
        .select("lead_id, leads:lead_id(assigned_to, lead_type)")
        .eq("type", "remarcacao")
        .gte("created_at", de)
        .lt("created_at", ate)
        .limit(5000);
      for (const r of (rem ?? []) as Array<{
        leads: { assigned_to: string | null; lead_type: string | null } | null;
      }>) {
        const sdr = r.leads?.assigned_to;
        if (!sdr || r.leads?.lead_type === "consultoria") continue;
        remarcadasDe.set(sdr, (remarcadasDe.get(sdr) ?? 0) + 1);
      }
    }

    const linhasBase = montarPainel({ leads, metas, temperaturas: temps, pessoas, periodo });
    const { data: cfg } = await db
      .from("app_settings")
      .select("value")
      .eq("key", CHAVE_METAS_INDICADORES)
      .maybeSingle();
    const metasIndicadores = lerMetasDosIndicadores((cfg as { value?: unknown } | null)?.value);
    let indicadores = new Map<string, IndicadoresDaSdr>();
    try {
      indicadores = await indicadoresDoMes(
        db,
        linhasBase.map((l) => l.userId),
        leads,
        periodo,
        de,
        ate,
        metasIndicadores,
      );
    } catch (e) {
      console.error("[sdr-metas] indicadores:", e instanceof Error ? e.message : e);
    }

    return {
      migrationPendente: false,
      periodo,
      podeEditar: gestor,
      eu: context.userId,
      temperaturas: temps,
      metasIndicadores,
      linhas: linhasBase.map((l) => ({
        ...l,
        remarcadas: remarcadasDe.get(l.userId) ?? 0,
        indicadores: indicadores.get(l.userId),
      })),
      metas,
      sdrs: [...ids]
        .map((id) => ({ id, nome: nomeDe.get(id) ?? "SDR" }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    };
  });

const metaSchema = z.object({
  userId: z.string().uuid(),
  periodo: z
    .string()
    .regex(/^\d{4}-\d{2}-01$/)
    .nullable(),
  metaAgendas: z.number().int().min(0).max(10_000).nullable(),
  metaQualificadas: z.number().int().min(0).max(10_000).nullable(),
});

export const salvarMetaSdr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => metaSchema.parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    exigirGestor(await ehGestor(db, context.userId));
    const agendas = normalizarMeta(data.metaAgendas);
    const qualificadas = normalizarMeta(data.metaQualificadas);

    let apaga = db.from("sdr_metas").delete().eq("user_id", data.userId);
    apaga = data.periodo ? apaga.eq("periodo", data.periodo) : apaga.is("periodo", null);

    // Padrão com os dois vazios some. Exceção do mês com os dois vazios fica,
    // e significa "neste mês, sem meta" — senão o padrão voltaria sozinho.
    if (data.periodo == null && agendas == null && qualificadas == null) {
      const { error } = await apaga;
      if (error) throw new Error(error.message);
      return { ok: true };
    }

    const { error: delErr } = await apaga;
    if (delErr) throw new Error(delErr.message);
    const { error } = await db.from("sdr_metas").insert({
      user_id: data.userId,
      periodo: data.periodo,
      meta_agendas: agendas,
      meta_qualificadas: qualificadas,
      created_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Tira a exceção do mês. O padrão volta a valer. */
export const removerExcecaoMetaSdr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ userId: z.string().uuid(), periodo: z.string().regex(/^\d{4}-\d{2}-01$/) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    exigirGestor(await ehGestor(db, context.userId));
    const { error } = await db
      .from("sdr_metas")
      .delete()
      .eq("user_id", data.userId)
      .eq("periodo", data.periodo);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const salvarTemperaturaSdr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        slug: z.string().min(1).max(40),
        rotulo: z.string().min(1).max(40),
        ordem: z.number().int().min(0).max(100),
        qualifica: z.boolean(),
        ativa: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    exigirGestor(await ehGestor(db, context.userId));
    const { error } = await db.from("sdr_temperaturas").upsert(
      {
        slug: data.slug,
        rotulo: data.rotulo.trim(),
        ordem: data.ordem,
        qualifica: data.qualifica,
        ativa: data.ativa,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "slug" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const criarTemperaturaSdr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ rotulo: z.string().min(1).max(40), qualifica: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    exigirGestor(await ehGestor(db, context.userId));
    const temps = await temperaturasDe(db);
    let slug = slugDaTemperatura(data.rotulo);
    const usados = new Set(temps.map((t) => t.slug));
    if (usados.has(slug)) {
      let n = 2;
      while (usados.has(`${slug}_${n}`)) n++;
      slug = `${slug}_${n}`.slice(0, 40);
    }
    const ordem = temps.reduce((m, t) => Math.max(m, t.ordem), 0) + 1;
    const { error } = await db.from("sdr_temperaturas").insert({
      slug,
      rotulo: data.rotulo.trim(),
      ordem,
      qualifica: data.qualifica,
      ativa: true,
    });
    if (error) throw new Error(error.message);
    return { ok: true, slug };
  });

export type ContextoReuniao = {
  leadId: string;
  empresa: string | null;
  nome: string | null;
  meetingAt: string | null;
  resultado: ResultadoReuniao | null;
  temperatura: string | null;
  executivoId: string | null;
  podeRealizada: boolean;
  podeOutros: boolean;
  temperaturas: TemperaturaConfig[];
};

async function contextoDoLead(db: Db, leadId: string, userId: string): Promise<ContextoReuniao> {
  const [{ data: lead, error }, temps, gestor] = await Promise.all([
    db
      .from("leads")
      .select(
        "id, name, company_name, meeting_at, meeting_resultado, meeting_temperatura, executivo_id, assigned_to",
      )
      .eq("id", leadId)
      .maybeSingle(),
    temperaturasDe(db),
    ehGestor(db, userId),
  ]);
  if (error)
    throw new Error(
      tabelaAusente(error.message) ? "A migration das metas ainda não foi aplicada" : error.message,
    );
  if (!lead?.meeting_at) throw new Error("Esse lead não tem reunião marcada");
  const resultado = RESULTADOS.includes(lead.meeting_resultado) ? lead.meeting_resultado : null;
  const base = {
    userId,
    gestor,
    executivoId: (lead.executivo_id as string | null) ?? null,
    sdrId: (lead.assigned_to as string | null) ?? null,
  };
  return {
    leadId,
    empresa: (lead.company_name as string | null) ?? null,
    nome: (lead.name as string | null) ?? null,
    meetingAt: lead.meeting_at as string,
    resultado,
    temperatura: (lead.meeting_temperatura as string | null) ?? null,
    executivoId: base.executivoId,
    podeRealizada: podeRegistrarResultado({ ...base, resultado: "realizada" }),
    podeOutros: podeRegistrarResultado({ ...base, resultado: "no_show" }),
    temperaturas: temps.filter((t) => t.ativa),
  };
}

export const getContextoReuniao = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ leadId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) =>
    contextoDoLead(context.supabase as unknown as Db, data.leadId, context.userId),
  );

export const getReuniaoSdrDoNegocio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dealId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const { data: lead, error } = await db
      .from("leads")
      .select("id")
      .eq("deal_id", data.dealId)
      .not("meeting_at", "is", null)
      .order("meeting_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      if (tabelaAusente(error.message)) return null;
      throw new Error(error.message);
    }
    if (!lead) return null;
    return contextoDoLead(db, lead.id as string, context.userId);
  });

export const registrarResultadoReuniao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        leadId: z.string().uuid(),
        resultado: z.enum(RESULTADOS),
        temperatura: z.string().max(40).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const ctx = await contextoDoLead(db, data.leadId, context.userId);
    const temps = await temperaturasDe(db);
    const erro = erroDoResultado(
      data.resultado,
      data.temperatura,
      temps.filter((t) => t.ativa),
    );
    if (erro) throw new Error(erro);
    const permitido = data.resultado === "realizada" ? ctx.podeRealizada : ctx.podeOutros;
    if (!permitido) {
      throw new Error(
        data.resultado === "realizada"
          ? ctx.executivoId
            ? "Só o executivo da reunião qualifica a temperatura"
            : "Defina o executivo da reunião antes de qualificar"
          : "Só o executivo, a SDR ou a gestão registram o resultado",
      );
    }

    const agora = new Date().toISOString();
    const { error } = await db
      .from("leads")
      .update({
        meeting_resultado: data.resultado,
        meeting_temperatura: data.resultado === "realizada" ? data.temperatura : null,
        meeting_realizada_em: agora,
        meeting_qualificada_por: context.userId,
      })
      .eq("id", data.leadId);
    if (error) throw new Error(error.message.replace(/^.*ERROR:\s*/, ""));

    const rotulo =
      data.resultado === "realizada"
        ? (temps.find((t) => t.slug === data.temperatura)?.rotulo ?? data.temperatura)
        : data.resultado === "no_show"
          ? "no-show"
          : "cancelada";
    const { data: lead } = await db
      .from("leads")
      .select("deal_id")
      .eq("id", data.leadId)
      .maybeSingle();
    if (lead?.deal_id) {
      await db.from("deal_activities").insert({
        deal_id: lead.deal_id,
        tipo: "reuniao",
        descricao:
          data.resultado === "realizada"
            ? `Reunião da SDR qualificada como ${rotulo}.`
            : `Reunião da SDR: ${rotulo}.`,
        author_id: context.userId,
        occurred_at: agora,
      });
    }
    return { ok: true };
  });

/** Metas de tempo de resposta e no-show (gestão). */
export const salvarMetasDosIndicadores = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        respostaMinutos: z.number().int().min(1).max(1440),
        noShowMaxPct: z.number().min(0.1).max(100),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    exigirGestor(await ehGestor(db, context.userId));
    const { error } = await db.from("app_settings").upsert({
      key: CHAVE_METAS_INDICADORES,
      value: data,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
