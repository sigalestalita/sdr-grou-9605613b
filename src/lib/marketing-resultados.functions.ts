import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CtxNucleo } from "@/lib/nucleo";
import type { Json } from "@/integrations/supabase/types";
import {
  agruparLinks,
  argumentoDeAprendizado,
  AprendizadoSchema,
  numerosParaIa,
  testeDuasProporcoes,
  type Aprendizado,
} from "@/lib/marketing/resultados";

const ok = <T>(r: { data: T; error: { message: string } | null }): NonNullable<T> => {
  if (r.error) throw new Error(r.error.message);
  if (r.data == null) throw new Error("Registro não encontrado.");
  return r.data;
};
const n = (v: unknown) => Number(v ?? 0);

export const ResultadosGuardadosSchema = z.object({
  ab: z
    .array(
      z.object({
        a: z.string().uuid(),
        b: z.string().uuid(),
        vencedora: z.string().uuid().nullable().default(null),
      }),
    )
    .default([]),
  aprendizados: z.array(AprendizadoSchema).default([]),
  aprendizados_em: z.string().nullable().default(null),
});

async function numerosEmail(ctx: CtxNucleo, ids: string[]) {
  if (!ids.length) return [];
  return ok(await ctx.supabase.rpc("mkt_resultados_email", { _ids: ids })).map((r) => ({
    campanha_id: r.campanha_id,
    nome: r.nome,
    assunto: r.assunto,
    status: r.status,
    iniciada_em: r.iniciada_em,
    enviados: n(r.enviados),
    falhas: n(r.falhas),
    aberturas: n(r.aberturas),
    cliques: n(r.cliques),
    descadastros: n(r.descadastros),
    respostas: n(r.respostas),
    aberturas_brutas: n(r.aberturas_brutas),
    cliques_brutos: n(r.cliques_brutos),
  }));
}
async function links(ctx: CtxNucleo, ids: string[]) {
  if (!ids.length) return [];
  const r = ok(await ctx.supabase.rpc("mkt_cliques_por_link", { _ids: ids }));
  return agruparLinks(
    r.map((l) => ({
      campanha_id: l.campanha_id,
      url: l.url,
      cliques: n(l.cliques),
      unicos: n(l.unicos),
      humanos: n(l.humanos),
    })),
  );
}
async function linhaDoTempo(ctx: CtxNucleo, emails: string[], whats: string[]) {
  const r = ok(await ctx.supabase.rpc("mkt_linha_do_tempo", { _emails: emails, _whats: whats }));
  return r.map((d) => ({
    dia: d.dia,
    envios: n(d.envios),
    aberturas: n(d.aberturas),
    cliques: n(d.cliques),
    respostas: n(d.respostas),
  }));
}

export const ResultadosSchema = z.object({ id: z.string().uuid() });
export async function resultadosDoPlanoNucleo(
  ctx: CtxNucleo,
  data: z.infer<typeof ResultadosSchema>,
) {
  const plano = ok(
    await ctx.supabase
      .from("mkt_planos")
      .select("id,nome,inicio,fim,plano,resultados,status")
      .eq("id", data.id)
      .single(),
  );
  const [em, wa] = await Promise.all([
    ctx.supabase.from("email_campanhas").select("id").eq("plano_id", data.id),
    ctx.supabase.from("whatsapp_campaigns").select("id").eq("plano_id", data.id),
  ]);
  const emailIds = ok(em).map((x) => x.id);
  const waIds = ok(wa).map((x) => x.id);
  const guardados = ResultadosGuardadosSchema.parse(plano.resultados ?? {});
  const abIds = guardados.ab.flatMap((p) => [p.a, p.b]).filter((x) => !emailIds.includes(x));
  const [emails, extras, porLink, whatsapp, dias] = await Promise.all([
    numerosEmail(ctx, emailIds),
    numerosEmail(ctx, [...new Set(abIds)]),
    links(ctx, emailIds),
    waIds.length
      ? ctx.supabase.rpc("mkt_resultados_whatsapp", { _ids: waIds }).then(ok)
      : Promise.resolve([]),
    linhaDoTempo(ctx, emailIds, waIds),
  ]);
  const todos = [...emails, ...extras];
  const ab = guardados.ab.map((p) => {
    const a = todos.find((e) => e.campanha_id === p.a);
    const b = todos.find((e) => e.campanha_id === p.b);
    return {
      ...p,
      a_nome: a?.nome ?? "?",
      b_nome: b?.nome ?? "?",
      abertura:
        a && b ? testeDuasProporcoes(a.aberturas, a.enviados, b.aberturas, b.enviados) : null,
      clique: a && b ? testeDuasProporcoes(a.cliques, a.enviados, b.cliques, b.enviados) : null,
      na: a?.enviados ?? 0,
      nb: b?.enviados ?? 0,
    };
  });
  const metas = z
    .object({ metas: z.record(z.string()).default({}) })
    .catch({ metas: {} })
    .parse(plano.plano).metas;
  return {
    emails,
    extras,
    links: porLink,
    whatsapp: whatsapp.map((w) => ({
      ...w,
      enviados: n(w.enviados),
      falhas: n(w.falhas),
      entregues: n(w.entregues),
      lidos: n(w.lidos),
      respostas: n(w.respostas),
      botoes: z.record(z.number()).catch({}).parse(w.botoes),
    })),
    dias,
    ab,
    metas,
    aprendizados: guardados.aprendizados,
    aprendizados_em: guardados.aprendizados_em,
    inicio: plano.inicio,
    fim: plano.fim,
  };
}
export const resultadosDoPlano = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ResultadosSchema.parse(d))
  .handler(({ context, data }) => resultadosDoPlanoNucleo(context, data));

export const FunilSchema = z.object({
  id: z.string().uuid(),
  pagina: z.number().int().min(0).max(1000).default(0),
});
const LinhaFunil = z.object({
  id: z.string(),
  nome: z.string().nullable(),
  uid: z.string().nullable(),
  comos: z.array(z.string()),
  leads: z.number(),
  negocios: z.number(),
  reunioes: z.number(),
  propostas: z.number(),
  ganhos: z.number(),
  valor: z.coerce.number(),
});
export async function funilDoPlanoNucleo(ctx: CtxNucleo, data: z.infer<typeof FunilSchema>) {
  const r = ok(
    await ctx.supabase.rpc("mkt_funil_plano", {
      _plano: data.id,
      _limite: 20,
      _offset: data.pagina * 20,
    }),
  );
  return z
    .object({
      ini: z.string().nullable(),
      fim: z.string().nullable(),
      totais: z.record(z.coerce.number()).default({}),
      total_empresas: z.coerce.number(),
      empresas: z.array(LinhaFunil),
    })
    .parse(r);
}
export const funilDoPlano = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => FunilSchema.parse(d))
  .handler(({ context, data }) => funilDoPlanoNucleo(context, data));

export const CompararSchema = z.object({ ids: z.array(z.string().uuid()).min(2).max(4) });
export async function compararCampanhasNucleo(
  ctx: CtxNucleo,
  data: z.infer<typeof CompararSchema>,
) {
  const [emails, porLink, dias] = await Promise.all([
    numerosEmail(ctx, data.ids),
    links(ctx, data.ids),
    linhaDoTempo(ctx, data.ids, []),
  ]);
  const ordenados = data.ids
    .map((id) => emails.find((e) => e.campanha_id === id))
    .filter((e) => !!e);
  const [a, ...resto] = ordenados;
  const testes = a
    ? resto.map((b) => ({
        a: a.nome,
        b: b.nome,
        abertura: testeDuasProporcoes(a.aberturas, a.enviados, b.aberturas, b.enviados),
        clique: testeDuasProporcoes(a.cliques, a.enviados, b.cliques, b.enviados),
      }))
    : [];
  return { emails: ordenados, links: porLink, dias, testes };
}
export const compararCampanhas = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => CompararSchema.parse(d))
  .handler(({ context, data }) => compararCampanhasNucleo(context, data));

export const BuscarCampanhasSchema = z.object({ texto: z.string().max(100).default("") });
export async function buscarCampanhasEmailNucleo(
  ctx: CtxNucleo,
  data: z.infer<typeof BuscarCampanhasSchema>,
) {
  let q = ctx.supabase
    .from("email_campanhas")
    .select("id,nome,status,iniciada_em,agendada_para")
    .order("created_at", { ascending: false })
    .limit(30);
  const t = data.texto.trim().replace(/[%,()]/g, " ");
  if (t) q = q.ilike("nome", `%${t}%`);
  return ok(await q);
}
export const buscarCampanhasEmail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => BuscarCampanhasSchema.parse(d))
  .handler(({ context, data }) => buscarCampanhasEmailNucleo(context, data));

export async function resumoDosPlanosNucleo(ctx: CtxNucleo) {
  return ok(await ctx.supabase.rpc("mkt_resumo_planos")).map((r) => ({
    plano_id: r.plano_id,
    enviados: n(r.enviados),
    aberturas: n(r.aberturas),
    cliques: n(r.cliques),
    respostas: n(r.respostas),
    negocios: n(r.negocios),
  }));
}
export const resumoDosPlanos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => resumoDosPlanosNucleo(context));

async function guardar(
  ctx: CtxNucleo,
  id: string,
  muda: (g: z.infer<typeof ResultadosGuardadosSchema>) => void,
) {
  const p = ok(await ctx.supabase.from("mkt_planos").select("resultados").eq("id", id).single());
  const g = ResultadosGuardadosSchema.parse(p.resultados ?? {});
  muda(g);
  ok(
    await ctx.supabase
      .from("mkt_planos")
      .update({ resultados: g as unknown as NonNullable<Json> })
      .eq("id", id)
      .select("id")
      .single(),
  );
  return g;
}

export const AbSchema = z.object({
  id: z.string().uuid(),
  acao: z.enum(["adicionar", "remover", "vencedora"]),
  a: z.string().uuid(),
  b: z.string().uuid(),
  vencedora: z.string().uuid().nullable().default(null),
});
export async function testeAbNucleo(ctx: CtxNucleo, data: z.infer<typeof AbSchema>) {
  if (data.a === data.b) throw new Error("Escolha duas campanhas diferentes.");
  if (data.vencedora && ![data.a, data.b].includes(data.vencedora))
    throw new Error("Vencedora fora do teste.");
  const mesmo = (p: { a: string; b: string }) =>
    (p.a === data.a && p.b === data.b) || (p.a === data.b && p.b === data.a);
  await guardar(ctx, data.id, (g) => {
    if (data.acao === "remover") g.ab = g.ab.filter((p) => !mesmo(p));
    else if (data.acao === "adicionar") {
      if (!g.ab.some(mesmo)) g.ab.push({ a: data.a, b: data.b, vencedora: null });
    } else g.ab = g.ab.map((p) => (mesmo(p) ? { ...p, vencedora: data.vencedora } : p));
  });
  return { ok: true };
}
export const testeAb = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => AbSchema.parse(d))
  .handler(({ context, data }) => testeAbNucleo(context, data));

export async function gerarAprendizadosNucleo(
  ctx: CtxNucleo,
  data: z.infer<typeof ResultadosSchema>,
) {
  const r = await resultadosDoPlanoNucleo(ctx, data);
  const funil = await funilDoPlanoNucleo(ctx, { id: data.id, pagina: 0 });
  const enviados =
    r.emails.reduce((s, e) => s + e.enviados, 0) + r.whatsapp.reduce((s, w) => s + w.enviados, 0);
  if (!enviados) throw new Error("Ainda não há envios neste plano para analisar.");
  const { gerarAprendizadosComIa } = await import("./marketing/aprendizados.server");
  const lista = await gerarAprendizadosComIa(
    numerosParaIa([...r.emails, ...r.extras], {
      links: r.links.slice(0, 15),
      whatsapp: r.whatsapp.map((w) => ({
        nome: w.nome,
        enviados: w.enviados,
        lidos: w.lidos,
        respostas: w.respostas,
        botoes: w.botoes,
      })),
      testes_ab: r.ab.map((t) => ({
        a: t.a_nome,
        b: t.b_nome,
        na: t.na,
        nb: t.nb,
        abertura: t.abertura,
        clique: t.clique,
      })),
      funil_influenciado: funil.totais,
      metas: r.metas,
    }),
  );
  await guardar(ctx, data.id, (g) => {
    g.aprendizados = lista;
    g.aprendizados_em = new Date().toISOString();
  });
  return lista;
}
export const gerarAprendizados = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ResultadosSchema.parse(d))
  .handler(({ context, data }) => gerarAprendizadosNucleo(context, data));

export const SugerirSchema = z.object({
  id: z.string().uuid(),
  aprendizado: AprendizadoSchema,
  origem: z.string().url(),
});
export async function sugerirArgumentoNucleo(ctx: CtxNucleo, data: z.infer<typeof SugerirSchema>) {
  const a: Aprendizado = data.aprendizado;
  const linha = argumentoDeAprendizado(a, data.id, new URL(data.origem).origin);
  return ok(
    await ctx.supabase
      .from("mkt_argumentos")
      .insert({ ...linha, criado_por: ctx.userId })
      .select("id")
      .single(),
  );
}
export const sugerirArgumento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => SugerirSchema.parse(d))
  .handler(({ context, data }) => sugerirArgumentoNucleo(context, data));
