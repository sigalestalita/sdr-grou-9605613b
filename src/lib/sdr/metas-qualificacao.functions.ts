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

export type PainelSdr = {
  migrationPendente: boolean;
  periodo: string;
  podeEditar: boolean;
  eu: string;
  temperaturas: TemperaturaConfig[];
  linhas: LinhaDoPainel[];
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
  metas: [],
  sdrs: [],
});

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

    return {
      migrationPendente: false,
      periodo,
      podeEditar: gestor,
      eu: context.userId,
      temperaturas: temps,
      linhas: montarPainel({ leads, metas, temperaturas: temps, pessoas, periodo }).map((l) => ({
        ...l,
        remarcadas: remarcadasDe.get(l.userId) ?? 0,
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
