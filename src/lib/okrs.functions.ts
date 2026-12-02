import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BASES, BASES_IDS } from "@/lib/relatorios/catalogo";
import {
  CHAVE_OKRS,
  OkrSchema,
  formatoDaMetrica,
  lerConfig,
  progresso,
  progressoDoObjetivo,
  ritmo,
  specDoKr,
  tempoDecorrido,
  type ConfigOkrs,
  type Okr,
  type Ritmo,
} from "@/lib/okrs/modelo";

/*
 * OKRs por equipe (Configurações → OKRs e bloco "OKRs" do Início).
 * - Todos leem e veem o andamento (é a meta do time).
 * - Edita quem é gestão/super admin ou tem acesso "gestão" no time da OKR.
 * - O valor lançado à mão pode ser atualizado também por quem responde pelo KR
 *   ou pelo objetivo.
 * Os números do CRM saem do construtor de relatórios (mesmo catálogo e filtros),
 * com o acesso do servidor: o time inteiro vê o mesmo número.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function lerOkrsDoBanco(): Promise<{ config: ConfigOkrs; bruto: unknown }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as Db)
    .from("app_settings")
    .select("value")
    .eq("key", CHAVE_OKRS)
    .maybeSingle();
  return { config: lerConfig(data?.value), bruto: data?.value };
}

async function gravarOkrs(config: ConfigOkrs) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await (supabaseAdmin as Db)
    .from("app_settings")
    .upsert(
      { key: CHAVE_OKRS, value: config, updated_at: new Date().toISOString() },
      { onConflict: "key" },
    );
  if (error) throw new Error(error.message);
}

type Acesso = { isManager: boolean; equipesQueGere: string[] };

async function acessoDe(supabase: Db, userId: string): Promise<Acesso> {
  const [{ data: roles }, { data: times }] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", userId),
    supabase.from("user_teams").select("team, access").eq("user_id", userId),
  ]);
  const r = ((roles ?? []) as Array<{ role: string }>).map((x) => x.role);
  return {
    isManager: r.includes("super_admin") || r.includes("gestao"),
    equipesQueGere: ((times ?? []) as Array<{ team: string; access: string[] | null }>)
      .filter((t) => (t.access ?? []).includes("gestao"))
      .map((t) => t.team),
  };
}

const podeEditar = (a: Acesso, equipe: string) => a.isManager || a.equipesQueGere.includes(equipe);

/** Configuração, equipes, pessoas e o catálogo de métricas para a tela. */
export const lerOkrs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabase = context.supabase as Db;
    const [{ config }, acesso, { data: teams }, { data: perfis }, { data: links }] =
      await Promise.all([
        lerOkrsDoBanco(),
        acessoDe(supabase, context.userId),
        supabase.from("teams").select("slug, nome, cor, ativo").order("nome"),
        supabase.from("profiles").select("id, full_name, email"),
        supabase.from("user_teams").select("user_id, team"),
      ]);
    const equipes = (
      (teams ?? []) as Array<{ slug: string; nome: string; cor: string; ativo: boolean }>
    )
      .filter((t) => t.ativo !== false)
      .map((t) => ({ slug: t.slug, nome: t.nome, cor: t.cor }));
    const ativos = new Set(((links ?? []) as Array<{ user_id: string }>).map((l) => l.user_id));
    const pessoas = (
      (perfis ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>
    )
      .filter((p) => ativos.has(p.id))
      .map((p) => ({ id: p.id, nome: p.full_name || p.email || p.id }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
    return {
      okrs: config.okrs,
      equipes,
      pessoas,
      euId: context.userId,
      isManager: acesso.isManager,
      equipesQueEdito: acesso.isManager ? equipes.map((e) => e.slug) : acesso.equipesQueGere,
      catalogo: BASES.map((b) => ({
        id: b.id,
        nome: b.nome,
        descricao: b.descricao,
        metricas: b.metricas,
        dimensoes: b.dimensoes,
        datas: b.datas,
      })),
    };
  });

export const salvarOkr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ okr: OkrSchema }).parse(d))
  .handler(async ({ context, data }) => {
    const acesso = await acessoDe(context.supabase as Db, context.userId);
    const { config } = await lerOkrsDoBanco();
    const antiga = config.okrs.find((o) => o.id === data.okr.id);
    if (!podeEditar(acesso, data.okr.equipe) || (antiga && !podeEditar(acesso, antiga.equipe)))
      throw new Error("Só a gestão do time edita as OKRs dele");
    // O formato do KR do CRM vem da métrica escolhida (moeda, percentual…).
    const okr: Okr = {
      ...data.okr,
      krs: data.okr.krs.map((k) =>
        k.fonte.tipo === "crm"
          ? { ...k, formato: formatoDaMetrica(k.fonte.base, k.fonte.metrica) }
          : k,
      ),
    };
    const okrs = antiga
      ? config.okrs.map((o) => (o.id === okr.id ? okr : o))
      : [...config.okrs, okr];
    await gravarOkrs({ okrs });
    return { ok: true };
  });

export const apagarOkr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().min(1).max(40) }).parse(d))
  .handler(async ({ context, data }) => {
    const acesso = await acessoDe(context.supabase as Db, context.userId);
    const { config } = await lerOkrsDoBanco();
    const alvo = config.okrs.find((o) => o.id === data.id);
    if (!alvo) return { ok: true };
    if (!podeEditar(acesso, alvo.equipe)) throw new Error("Só a gestão do time apaga as OKRs dele");
    await gravarOkrs({ okrs: config.okrs.filter((o) => o.id !== data.id) });
    return { ok: true };
  });

/** KR de valor manual: atualiza quem responde por ele, pelo objetivo ou a gestão do time. */
export const lancarValorDoKr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ okrId: z.string().max(40), krId: z.string().max(40), valor: z.number().nullable() })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const acesso = await acessoDe(context.supabase as Db, context.userId);
    const { config } = await lerOkrsDoBanco();
    const okr = config.okrs.find((o) => o.id === data.okrId);
    const kr = okr?.krs.find((k) => k.id === data.krId);
    if (!okr || !kr) throw new Error("KR não encontrado");
    if (kr.fonte.tipo !== "manual") throw new Error("Esse KR vem do CRM; não se lança à mão");
    const pode =
      podeEditar(acesso, okr.equipe) ||
      kr.responsavel_id === context.userId ||
      okr.responsavel_id === context.userId;
    if (!pode) throw new Error("Só quem responde pelo KR ou a gestão do time atualiza");
    kr.fonte = {
      tipo: "manual",
      valor: data.valor,
      atualizado_em: new Date().toISOString(),
      atualizado_por: context.userId,
    };
    await gravarOkrs(config);
    return { ok: true };
  });

export type ResultadoKr = {
  id: string;
  atual: number | null;
  progresso: number | null;
  ritmo: Ritmo;
  erro: string | null;
  atualizadoEm: string | null;
};
export type ResultadoOkr = {
  id: string;
  progresso: number | null;
  ritmo: Ritmo;
  decorrido: number;
  krs: ResultadoKr[];
};

// Mesma métrica pedida por várias telas em sequência: guarda 2 minutos.
const cache = new Map<string, { em: number; valor: number | null }>();

async function valorDoCrm(okr: Okr, krId: string): Promise<number | null> {
  const kr = okr.krs.find((k) => k.id === krId)!;
  const spec = specDoKr(kr, okr);
  if (!spec) throw new Error("Métrica inválida");
  const chave = JSON.stringify(spec);
  const c = cache.get(chave);
  if (c && Date.now() - c.em < 120_000) return c.valor;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { executarRelatorio } = await import("@/lib/relatorios/executar.server");
  const r = await executarRelatorio(supabaseAdmin as unknown as SupabaseClient, spec);
  const v = r.totais[spec.metricas[0]] ?? null;
  cache.set(chave, { em: Date.now(), valor: v });
  return v;
}

async function calcular(okrs: Okr[]): Promise<ResultadoOkr[]> {
  const hoje = new Date();
  return Promise.all(
    okrs.map(async (okr) => {
      const decorrido = tempoDecorrido(okr.de, okr.ate, hoje);
      const krs = await Promise.all(
        okr.krs.map(async (kr): Promise<ResultadoKr> => {
          let atual: number | null = null;
          let erro: string | null = null;
          let atualizadoEm: string | null = null;
          if (kr.fonte.tipo === "manual") {
            atual = kr.fonte.valor;
            atualizadoEm = kr.fonte.atualizado_em;
          } else {
            try {
              atual = await valorDoCrm(okr, kr.id);
            } catch (e) {
              erro = e instanceof Error ? e.message : String(e);
            }
          }
          const p = progresso(kr, atual);
          return { id: kr.id, atual, progresso: p, ritmo: ritmo(p, decorrido), erro, atualizadoEm };
        }),
      );
      const p = progressoDoObjetivo(krs.map((k) => k.progresso));
      return { id: okr.id, progresso: p, ritmo: ritmo(p, decorrido), decorrido, krs };
    }),
  );
}

/** Andamento das OKRs (todas as ativas, ou só as de algumas equipes / ids). */
export const resultadosDasOkrs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        equipes: z.array(z.string().max(40)).max(20).nullable().default(null),
        ids: z.array(z.string().max(40)).max(50).nullable().default(null),
        incluirInativas: z.boolean().default(false),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data }) => {
    const { config } = await lerOkrsDoBanco();
    const okrs = config.okrs.filter(
      (o) =>
        (data.incluirInativas || o.ativa) &&
        (!data.equipes || data.equipes.includes(o.equipe)) &&
        (!data.ids || data.ids.includes(o.id)),
    );
    return calcular(okrs);
  });

/** Valores que aparecem num campo (para os filtros do KR): os 100 mais comuns. */
export const valoresDoCampo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ base: z.enum(BASES_IDS), campo: z.string().max(40) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const acesso = await acessoDe(context.supabase as Db, context.userId);
    if (!acesso.isManager && acesso.equipesQueGere.length === 0)
      throw new Error("Só a gestão configura OKRs");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { executarRelatorio } = await import("@/lib/relatorios/executar.server");
    const r = await executarRelatorio(supabaseAdmin as unknown as SupabaseClient, {
      base: data.base,
      titulo: "valores",
      dimensoes: [data.campo],
      metricas: ["quantidade"],
      periodo: null,
      filtros: [],
      ordenar_por: "quantidade",
      ordem: "desc",
      limite: 100,
      grafico: "tabela",
    });
    return r.linhas
      .map((l) => ({ valor: String(l[data.campo] ?? ""), n: Number(l.quantidade ?? 0) }))
      .filter((x) => x.valor && x.valor !== "—");
  });
