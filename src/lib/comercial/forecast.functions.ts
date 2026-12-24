import { createServerFn } from "@tanstack/react-start";
import { ehFaseAgenda } from "@/lib/comercial/agenda";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dataSP, hojeSP, inicioDoDiaSP } from "@/lib/datas-sp";
import {
  comMetaDoAno,
  linhaDoEscopo,
  metaDaEmpresaNoAno,
  type ConfigDaMeta,
} from "@/lib/comercial/linhas-de-meta";
import { responsavelDoNegocio } from "@/lib/comercial/responsavel";
import {
  mesesDaJanela,
  metasDoTipo,
  montarPainel,
  negociosDoTipo,
  TIPOS_DA_PREVISAO,
  podeAjustarPrevisao,
  probabilidadeDaEtapa,
  recorteDaPrevisao,
  verTudoNaPrevisao,
  type AjusteLinha,
  type MetaLinha,
  type NegocioDoForecast,
} from "@/lib/comercial/forecast";

/*
 * Previsão de vendas. Lê com a sessão (RLS). O ajuste e a meta passam por
 * podeAjustarPrevisao: gestão, super_admin ou time Administrativo.
 * Executivo recebe só os próprios negócios — o recorte é decidido aqui, não
 * pelo que a tela pede.
 */

const PAGE = 1000;
const solto = (s: unknown) => s as SupabaseClient;

const MIGRACAO =
  "A previsão de vendas ainda não está no banco. Falta aplicar a migration (coluna deals.previsao_fechamento e tabela previsao_ajustes).";

function migracaoAusente(msg: string): boolean {
  return /previsao_fechamento|previsao_ajustes|definir_probabilidade_da_etapa|does not exist|schema cache/i.test(
    msg,
  );
}

function erroDe(msg: string): Error {
  return new Error(migracaoAusente(msg) ? MIGRACAO : msg);
}

async function quem(
  db: SupabaseClient,
  userId: string,
): Promise<{ papeis: string[]; times: string[] }> {
  const [{ data: papeis, error: erroPapeis }, { data: times, error: erroTimes }] =
    await Promise.all([
      db.from("user_roles").select("role").eq("user_id", userId),
      db.from("user_teams").select("team").eq("user_id", userId),
    ]);
  if (erroPapeis) throw new Error(erroPapeis.message);
  if (erroTimes) throw new Error(erroTimes.message);
  return {
    papeis: ((papeis ?? []) as Array<{ role: string }>).map((r) => r.role),
    times: ((times ?? []) as Array<{ team: string }>).map((t) => t.team),
  };
}

async function exigirAjuste(db: SupabaseClient, userId: string) {
  const eu = await quem(db, userId);
  if (!podeAjustarPrevisao(eu)) {
    throw new Error("Só a gestão, o Administrativo ou o super admin ajustam a previsão");
  }
  return eu;
}

type LinhaDeal = {
  id: string;
  nome: string | null;
  amount: number | string | null;
  status: string;
  stage_id: string | null;
  pipeline_id: string | null;
  executivo_user_id: string | null;
  owner_user_id: string | null;
  previsao_fechamento: string | null;
  ordem_compra_em: string | null;
  closed_at: string | null;
  congelado_ate: string | null;
  company_id: string | null;
  companies: { tipo_lead: string | null } | { tipo_lead: string | null }[] | null;
};

async function paginas(
  buscar: (
    de: number,
    ate: number,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<LinhaDeal[]> {
  const out: LinhaDeal[] = [];
  for (let page = 0; page < 40; page++) {
    const { data, error } = await buscar(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw erroDe(error.message);
    const rows = (data ?? []) as LinhaDeal[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

async function idsDeConsultoria(db: SupabaseClient): Promise<Set<string>> {
  const ids = new Set<string>();
  for (let page = 0; page < 20; page++) {
    const { data, error } = await db
      .from("companies")
      .select("id")
      .eq("tipo_lead", "consultoria")
      .order("id", { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Array<{ id: string }>;
    for (const r of rows) ids.add(r.id);
    if (rows.length < PAGE) break;
  }
  const uids: string[] = [];
  for (let page = 0; page < 20; page++) {
    const { data, error } = await db
      .from("cs_clients")
      .select("client_uid, company_id")
      .eq("tipo_lead", "consultoria")
      .order("client_uid", { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Array<{ client_uid: string | null; company_id: string | null }>;
    for (const r of rows) {
      if (r.company_id) ids.add(r.company_id);
      else if (r.client_uid) uids.push(r.client_uid);
    }
    if (rows.length < PAGE) break;
  }
  for (let i = 0; i < uids.length; i += 150) {
    const lote = uids.slice(i, i + 150);
    const { data, error } = await db.from("companies").select("id").in("uid", lote);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as Array<{ id: string }>) ids.add(r.id);
  }
  return ids;
}

function tipoLead(companies: LinhaDeal["companies"]): string | null {
  if (!companies) return null;
  const row = Array.isArray(companies) ? companies[0] : companies;
  return row?.tipo_lead ?? null;
}

function ganhoEm(d: Pick<LinhaDeal, "status" | "ordem_compra_em" | "closed_at">): string | null {
  if (d.status !== "won") return null;
  const iso = d.ordem_compra_em ?? d.closed_at;
  return iso ? dataSP(iso) : null;
}

const filtroEntrada = z.object({
  executivoId: z.string().uuid().optional(),
  tipo: z.enum(TIPOS_DA_PREVISAO).default("empresa"),
  time: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{0,40}$/)
    .optional(),
}).parse;

export const getPrevisao = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => filtroEntrada(d ?? {}))
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const eu = await quem(db, context.userId);
    const verTudo = verTudoNaPrevisao(eu);
    const hoje = hojeSP();
    const meses = mesesDaJanela(hoje, 1, 5);
    const inicio = inicioDoDiaSP(`${meses[0]}-01`);
    const fimMeta = `${meses[meses.length - 1]}-01`;

    const { data: pipelinesRaw, error: erroPipes } = await db
      .from("pipelines")
      .select("id, nome, slug")
      .eq("tipo", "comercial")
      .eq("ativo", true);
    if (erroPipes) throw new Error(erroPipes.message);
    const pipelines = (pipelinesRaw ?? []) as Array<{ id: string; nome: string; slug: string }>;
    const pipeIds = pipelines.map((p) => p.id);

    const cols =
      "id, nome, amount, status, stage_id, pipeline_id, executivo_user_id, owner_user_id, previsao_fechamento, ordem_compra_em, closed_at, congelado_ate, company_id, companies:company_id(tipo_lead)";

    const [abertos, ganhos, stagesRaw, consultoriaIds] = await Promise.all([
      pipeIds.length
        ? paginas((de, ate) =>
            db
              .from("deals")
              .select(cols)
              .eq("status", "open")
              .eq("exemplo", false)
              .is("congelado_ate", null)
              .is("absorvido_por", null)
              .in("pipeline_id", pipeIds)
              .order("id", { ascending: true })
              .range(de, ate),
          )
        : Promise.resolve([] as LinhaDeal[]),
      pipeIds.length
        ? paginas((de, ate) =>
            db
              .from("deals")
              .select(cols)
              .eq("status", "won")
              .eq("exemplo", false)
              .is("absorvido_por", null)
              .in("pipeline_id", pipeIds)
              .or(`ordem_compra_em.gte.${inicio},closed_at.gte.${inicio}`)
              .order("id", { ascending: true })
              .range(de, ate),
          )
        : Promise.resolve([] as LinhaDeal[]),
      db
        .from("pipeline_stages")
        .select("id, pipeline_id, nome, slug, ordem, probabilidade, kind")
        .order("ordem"),
      idsDeConsultoria(db),
    ]);
    if (stagesRaw.error) throw new Error(stagesRaw.error.message);

    const stages = (stagesRaw.data ?? []) as Array<{
      id: string;
      pipeline_id: string;
      nome: string;
      slug: string;
      ordem: number;
      probabilidade: number | null;
      kind: string;
    }>;
    const stageDe = new Map(stages.map((s) => [s.id, s]));
    const nomePipe = new Map(pipelines.map((p) => [p.id, p.nome]));

    const negocios: NegocioDoForecast[] = [];
    const vistos = new Set<string>();
    for (const d of [...abertos, ...ganhos]) {
      if (vistos.has(d.id)) continue;
      vistos.add(d.id);
      const etapa = d.stage_id ? stageDe.get(d.stage_id) : undefined;
      const consultoria =
        tipoLead(d.companies) === "consultoria" ||
        (d.company_id != null && consultoriaIds.has(d.company_id));
      negocios.push({
        id: d.id,
        nome: d.nome || "Sem nome",
        status: d.status,
        amount: Number(d.amount ?? 0),
        previsao: d.previsao_fechamento ? String(d.previsao_fechamento).slice(0, 10) : null,
        ganhoEm: ganhoEm(d),
        probabilidade: probabilidadeDaEtapa(
          etapa
            ? {
                slug: etapa.slug,
                kind: etapa.kind,
                probabilidade: etapa.probabilidade == null ? null : Number(etapa.probabilidade),
              }
            : null,
        ),
        responsavelId: responsavelDoNegocio(d),
        congelado: d.status === "open" && !!d.congelado_ate,
        consultoria,
        exemplo: false,
        agenda: ehFaseAgenda(etapa?.slug),
      });
    }

    const [
      { data: metasRaw, error: erroMetas },
      { data: cfg },
      { data: ajustesRaw, error: erroAjustes },
    ] = await Promise.all([
      db
        .from("commercial_goals")
        .select("user_id, periodo, escopo, pipeline_id, meta_valor")
        .gte("periodo", `${meses[0]}-01`)
        .lte("periodo", fimMeta)
        .is("pipeline_id", null),
      db.from("app_settings").select("value").eq("key", "comercial").maybeSingle(),
      db
        .from("previsao_ajustes")
        .select("periodo, executivo_user_id, valor, ajustado_por, ajustado_em")
        .gte("periodo", `${meses[0]}-01`)
        .lte("periodo", fimMeta),
    ]);
    if (erroMetas) throw new Error(erroMetas.message);
    if (erroAjustes) throw erroDe(erroAjustes.message);

    const metas: MetaLinha[] = (
      (metasRaw ?? []) as Array<{
        user_id: string | null;
        periodo: string;
        escopo: string;
        pipeline_id: string | null;
        meta_valor: number | string | null;
      }>
    ).map((m) => ({
      userId: m.user_id,
      periodo: String(m.periodo).slice(0, 10),
      escopo: m.escopo,
      pipelineId: m.pipeline_id,
      valor: Number(m.meta_valor ?? 0),
    }));
    const metaEmpresa = (mes: string) =>
      metaDaEmpresaNoAno((cfg?.value ?? {}) as ConfigDaMeta, mes.slice(0, 4), 0);
    const ajustes: AjusteLinha[] = (
      (ajustesRaw ?? []) as Array<{
        periodo: string;
        executivo_user_id: string | null;
        valor: number | string | null;
        ajustado_por: string | null;
        ajustado_em: string | null;
      }>
    ).map((a) => ({
      periodo: String(a.periodo).slice(0, 10),
      executivoId: a.executivo_user_id,
      valor: Number(a.valor ?? 0),
      por: a.ajustado_por,
      em: a.ajustado_em,
    }));

    const [{ data: memberships }, { data: timesRaw }, { data: papeisExec }, { data: profiles }] =
      await Promise.all([
        db.from("user_teams").select("user_id, team, access"),
        db.from("teams").select("slug, nome, ativo").eq("ativo", true).order("nome"),
        db.from("user_roles").select("user_id").eq("role", "executivo"),
        db.from("profiles").select("id, full_name, email"),
      ]);

    const nomes = new Map<string, string>();
    for (const p of (profiles ?? []) as Array<{
      id: string;
      full_name: string | null;
      email: string | null;
    }>) {
      nomes.set(p.id, p.full_name || p.email || "Sem nome");
    }

    const membros = (memberships ?? []) as Array<{
      user_id: string;
      team: string;
      access: string[] | null;
    }>;
    const timesComExecutivo = new Set(
      membros.filter((m) => (m.access ?? []).includes("executivo")).map((m) => m.team),
    );
    const times = ((timesRaw ?? []) as Array<{ slug: string; nome: string }>)
      .filter((t) => timesComExecutivo.has(t.slug))
      .map((t) => ({ slug: t.slug, nome: t.nome }));
    const idsDoTime =
      verTudo && data.time
        ? membros.filter((m) => m.team === data.time).map((m) => m.user_id)
        : null;

    const recorte = recorteDaPrevisao({
      userId: context.userId,
      papeis: eu.papeis,
      times: eu.times,
      executivoId: verTudo ? (data.executivoId ?? null) : null,
      timeIds: idsDoTime && idsDoTime.length ? idsDoTime : data.time && verTudo ? [] : null,
    });

    const painel = montarPainel({
      negocios: negociosDoTipo(negocios, data.tipo),
      meses,
      ajustes,
      metas: metasDoTipo(metas, data.tipo),
      metaEmpresa,
      recorte,
    });
    // Total geral (empresas + consultorias), mostrado ao lado quando o seletor não está em "Tudo".
    const geral = montarPainel({
      negocios: negociosDoTipo(negocios, "tudo"),
      meses,
      ajustes,
      metas,
      metaEmpresa,
      recorte,
    });

    const idsExec = new Set(
      ((papeisExec ?? []) as Array<{ user_id: string }>).map((r) => r.user_id),
    );
    for (const n of negocios) if (n.responsavelId) idsExec.add(n.responsavelId);
    const executivos = [...idsExec]
      .map((id) => ({ id, nome: nomes.get(id) ?? "Sem nome" }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

    const nome = (id: string | null) => (id ? (nomes.get(id) ?? null) : null);

    return {
      podeAjustar: podeAjustarPrevisao(eu),
      verTudo,
      eu: context.userId,
      meuNome: nomes.get(context.userId) ?? "",
      recorte,
      mesAtual: hoje.slice(0, 7),
      metaEmpresa: metaEmpresa(hoje.slice(0, 7)),
      fonteMetaGeral: painel.fonteMetaGeral,
      meses: painel.meses.map((m) => ({
        ...m,
        ajustadoPorNome: nome(m.ajustadoPor),
      })),
      tipo: data.tipo,
      geralPorMes: Object.fromEntries(
        geral.meses.map((m) => [
          m.chave,
          { ganho: m.ganho, ganhos: m.ganhos, previsto: m.previsto },
        ]),
      ) as Record<string, { ganho: number; ganhos: number; previsto: number }>,
      semPrevisao: painel.semPrevisao,
      semPrevisaoMaiores: painel.semPrevisaoMaiores.map((i) => ({
        ...i,
        responsavelNome: nome(i.responsavelId),
      })),
      foraDaJanela: painel.foraDaJanela,
      ganhosSemData: painel.ganhosSemData,
      pessoas: painel.pessoas
        .map((p) => ({
          id: p.id,
          nome: p.id ? (nomes.get(p.id) ?? "Sem nome") : "Sem responsável",
          meses: p.meses.map((m) => ({ ...m, ajustadoPorNome: nome(m.ajustadoPor) })),
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      executivos: verTudo ? executivos : [],
      times: verTudo && times.length > 1 ? times : [],
      etapas: stages
        .filter((s) => s.kind === "open" && pipeIds.includes(s.pipeline_id))
        .map((s) => ({
          id: s.id,
          pipeline: nomePipe.get(s.pipeline_id) ?? "",
          nome: s.nome,
          slug: s.slug,
          probabilidade: Number(s.probabilidade ?? 0),
        })),
      filtro: {
        executivoId: recorte.tipo === "pessoa" && verTudo ? recorte.id : null,
        time: recorte.tipo === "time" ? (data.time ?? null) : null,
      },
    };
  });

export const salvarAjustePrevisao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        periodo: z.string().regex(/^\d{4}-\d{2}-01$/),
        executivoId: z.string().uuid().nullable(),
        valor: z.number().min(-100_000_000).max(100_000_000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    await exigirAjuste(db, context.userId);
    const agora = new Date().toISOString();
    let q = db.from("previsao_ajustes").select("id").eq("periodo", data.periodo);
    q = data.executivoId
      ? q.eq("executivo_user_id", data.executivoId)
      : q.is("executivo_user_id", null);
    const { data: atual, error: erroLeitura } = await q.maybeSingle();
    if (erroLeitura) throw erroDe(erroLeitura.message);
    const patch = {
      valor: data.valor,
      ajustado_por: context.userId,
      ajustado_em: agora,
    };
    if (atual?.id) {
      const { error } = await db.from("previsao_ajustes").update(patch).eq("id", atual.id);
      if (error) throw erroDe(error.message);
    } else {
      const { error } = await db.from("previsao_ajustes").insert({
        periodo: data.periodo,
        executivo_user_id: data.executivoId,
        ...patch,
      });
      if (error) throw erroDe(error.message);
    }
    return { ok: true };
  });

export const salvarMetaPrevisao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .discriminatedUnion("tipo", [
        z.object({
          tipo: z.literal("empresa"),
          valor: z.number().min(0).max(1_000_000_000),
        }),
        z.object({
          tipo: z.literal("pessoa"),
          userId: z.string().uuid(),
          periodo: z.string().regex(/^\d{4}-\d{2}-01$/),
          valor: z.number().min(0).max(100_000_000),
        }),
      ])
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    await exigirAjuste(db, context.userId);
    if (data.tipo === "empresa") {
      const { data: atual } = await db
        .from("app_settings")
        .select("value")
        .eq("key", "comercial")
        .maybeSingle();
      // Vale para o ano corrente; os outros anos são definidos em Metas.
      const value = comMetaDoAno(
        (atual?.value ?? {}) as ConfigDaMeta,
        Number(hojeSP().slice(0, 4)),
        data.valor,
      );
      const { error } = await db.from("app_settings").upsert({
        key: "comercial",
        value,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      return { ok: true };
    }

    // Quem tem metas separadas não pode ter o total sobrescrito por aqui.
    const { data: delas, error: erroMetas } = await db
      .from("commercial_goals")
      .select("escopo")
      .eq("user_id", data.userId)
      .eq("periodo", data.periodo)
      .is("pipeline_id", null);
    if (erroMetas) throw new Error(erroMetas.message);
    if (
      ((delas ?? []) as Array<{ escopo: string }>).some((m) => linhaDoEscopo(m.escopo) !== "geral")
    )
      throw new Error("Esta pessoa tem mais de uma meta no mês. Altere em Metas comerciais");

    const { data: existente, error: erroLeitura } = await db
      .from("commercial_goals")
      .select("id, meta_quantidade")
      .eq("user_id", data.userId)
      .eq("periodo", data.periodo)
      .eq("escopo", "ambos")
      .is("pipeline_id", null)
      .maybeSingle();
    if (erroLeitura) throw new Error(erroLeitura.message);
    if (existente?.id) {
      const { error } = await db
        .from("commercial_goals")
        .update({ meta_valor: data.valor, updated_at: new Date().toISOString() })
        .eq("id", existente.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await db.from("commercial_goals").insert({
        user_id: data.userId,
        periodo: data.periodo,
        escopo: "ambos",
        pipeline_id: null,
        meta_valor: data.valor,
        meta_quantidade: 0,
        created_by: context.userId,
      });
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const salvarProbabilidadeEtapa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        stageId: z.string().uuid(),
        probabilidade: z.number().int().min(0).max(100),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    await exigirAjuste(db, context.userId);
    const { error } = await db.rpc("definir_probabilidade_da_etapa", {
      _stage: data.stageId,
      _pct: data.probabilidade,
    });
    if (error) throw erroDe(error.message);
    return { ok: true };
  });
