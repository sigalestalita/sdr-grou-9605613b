import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CtxNucleo } from "@/lib/nucleo";
import type { Json } from "@/integrations/supabase/types";
import { RegrasSchema, type Regras } from "@/lib/email-marketing/regras";
import { FERIADOS_NACIONAIS } from "@/lib/cs/agenda-tarefas";
import {
  checarEtapa2,
  montarWhatsApp,
  montarAutomacoes,
  comentariosBloqueiam,
} from "./marketing/etapa2";
import {
  IdSchema,
  SalvarPlanoSchema,
  StatusSchema,
  GerarPlanoSchema,
  ArgumentoSchema,
  ArgumentoAcaoSchema,
  PlanoSchema,
  checarPlano,
  cansacoDaBase,
  montarPublicacao,
  argumentoValido,
  podeExcluirPlano,
  type Plano,
  type Checagem,
} from "./marketing/modelo";
import { disparosParaAgendar, type SituacaoDoDisparo } from "./marketing/agenda";
export {
  SalvarPlanoSchema,
  StatusSchema,
  GerarPlanoSchema,
  ArgumentoSchema,
  ArgumentoAcaoSchema,
} from "./marketing/modelo";
const json = (v: unknown): NonNullable<Json> => {
  if (v == null) throw new Error("Conteúdo vazio");
  return JSON.parse(JSON.stringify(v));
};
const ok = <T>(r: { data: T; error: { message: string } | null }): NonNullable<T> => {
  if (r.error) throw new Error(r.error.message);
  if (r.data == null) throw new Error("Registro não encontrado ou alterado. Atualize a página.");
  return r.data;
};
export async function gestorNucleo(ctx: CtxNucleo) {
  return Boolean(ok(await ctx.supabase.rpc("is_manager", { _user_id: ctx.userId })));
}
async function exigirGestor(ctx: CtxNucleo) {
  if (!(await gestorNucleo(ctx))) throw new Error("Só gestão pode aprovar ou publicar.");
}
export async function listarGeradorNucleo(ctx: CtxNucleo) {
  const [planos, argumentos, produtos, turmas, gestor] = await Promise.all([
    ctx.supabase
      .from("mkt_planos")
      .select("id,nome,status,origem,solicitante,inicio,fim,updated_at")
      .order("updated_at", { ascending: false }),
    ctx.supabase.from("mkt_argumentos").select("*").order("tipo").order("titulo"),
    ctx.supabase
      .from("products")
      .select("id,nome,preco_tabela,descricao")
      .eq("ativo", true)
      .order("nome"),
    ctx.supabase
      .from("turmas")
      .select("id,nome,inicio,product_id")
      .gte("inicio", new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }))
      .order("inicio"),
    gestorNucleo(ctx),
  ]);
  return {
    planos: ok(planos),
    argumentos: ok(argumentos),
    produtos: ok(produtos),
    turmas: ok(turmas),
    gestor,
  };
}
export const listarGerador = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => listarGeradorNucleo(context));
export async function verPlanoNucleo(ctx: CtxNucleo, data: z.infer<typeof IdSchema>) {
  const r = ok(await ctx.supabase.from("mkt_planos").select("*").eq("id", data.id).single());
  const [comentarios, modelos, pessoas, gestor] = await Promise.all([
    ctx.supabase
      .from("mkt_plano_comentarios")
      .select("*")
      .eq("plano_id", data.id)
      .order("created_at"),
    ctx.supabase
      .from("whatsapp_templates")
      .select("id,name,status,body,header_text,footer_text,buttons,rejection_reason")
      .eq("plano_id", data.id),
    ctx.supabase.from("profiles").select("id,nome:full_name").order("full_name"),
    gestorNucleo(ctx),
  ]);
  const plano = PlanoSchema.parse(r.plano);
  const mapas = z.object({ templates: z.record(z.string()).default({}) }).parse(r.criados);
  const templates = ok(modelos);
  const originais = z
    .object({
      regua: z.array(z.object({ chave: z.string(), modelo: z.string().optional() })).default([]),
    })
    .parse(r.plano);
  for (const p of plano.regua.filter((p) => p.canal === "whatsapp")) {
    const tpl = templates.find((t) => t.id === mapas.templates[p.chave]);
    if (tpl && !originais.regua.find((x) => x.chave === p.chave)?.modelo) {
      p.modelo = tpl.body;
      p.cabecalho = tpl.header_text ?? "";
      p.rodape = tpl.footer_text ?? "";
      p.botoes = z
        .array(z.object({ type: z.literal("QUICK_REPLY"), text: z.string() }))
        .parse(tpl.buttons ?? []);
    }
  }
  return {
    ...r,
    eu: ctx.userId,
    plano,
    gestor,
    comentarios: ok(comentarios),
    templates,
    pessoas: ok(pessoas).map((p) => ({ ...p, nome: p.nome ?? "Colaborador" })),
  };
}
export const verPlano = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => IdSchema.parse(d))
  .handler(({ context, data }) => verPlanoNucleo(context, data));
export async function salvarPlanoNucleo(ctx: CtxNucleo, data: z.infer<typeof SalvarPlanoSchema>) {
  const { id, versao, ...rest } = data;
  const campos = {
    ...rest,
    briefing: json(rest.briefing),
    perguntas: json(rest.perguntas),
    plano: json(rest.plano),
  };
  if (id) {
    if (!versao) throw new Error("Atualize a página antes de salvar.");
    const r = ok(
      await ctx.supabase
        .from("mkt_planos")
        .update(campos)
        .eq("id", id)
        .eq("updated_at", versao)
        .select("id,updated_at,status")
        .maybeSingle(),
    );
    if (!r) throw new Error("O plano mudou ou não pode ser editado. Atualize a página.");
    // Peça aprovada pelo link que mudou volta a pendente e o revisor recebe o link de novo.
    try {
      const { sincronizarRevisoes } = await import("./marketing/revisao.server");
      await sincronizarRevisoes(id);
    } catch (e) {
      console.error("[revisao] sincronizar", e instanceof Error ? e.message : e);
    }
    return r;
  }
  return ok(
    await ctx.supabase
      .from("mkt_planos")
      .insert({ ...campos, criado_por: ctx.userId })
      .select("id,updated_at,status")
      .single(),
  );
}
export const salvarPlano = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => SalvarPlanoSchema.parse(d))
  .handler(({ context, data }) => salvarPlanoNucleo(context, data));
export async function salvarArgumentoNucleo(ctx: CtxNucleo, data: z.infer<typeof ArgumentoSchema>) {
  const { id, ...rest } = data;
  return id
    ? ok(await ctx.supabase.from("mkt_argumentos").update(rest).eq("id", id).select("id").single())
    : ok(
        await ctx.supabase
          .from("mkt_argumentos")
          .insert({ ...rest, criado_por: ctx.userId })
          .select("id")
          .single(),
      );
}
export const salvarArgumento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ArgumentoSchema.parse(d))
  .handler(({ context, data }) => salvarArgumentoNucleo(context, data));
export async function argumentoAcaoNucleo(
  ctx: CtxNucleo,
  data: z.infer<typeof ArgumentoAcaoSchema>,
) {
  await exigirGestor(ctx);
  return ok(
    await ctx.supabase
      .from("mkt_argumentos")
      .update(
        data.acao === "aprovar"
          ? { aprovado: true, arquivado: false }
          : { aprovado: false, arquivado: true },
      )
      .eq("id", data.id)
      .select("id")
      .single(),
  );
}
export const argumentoAcao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ArgumentoAcaoSchema.parse(d))
  .handler(({ context, data }) => argumentoAcaoNucleo(context, data));
async function feriadosDoPlano(ctx: CtxNucleo) {
  const r = await ctx.supabase
    .from("cs_settings")
    .select("value")
    .eq("key", "agenda_tarefas")
    .maybeSingle();
  const lista = z
    .object({ feriados: z.array(z.object({ data: z.string() })).optional() })
    .safeParse(r.data?.value);
  return [
    ...new Set([
      ...FERIADOS_NACIONAIS.map((f) => f.data),
      ...(lista.success ? (lista.data.feriados?.map((f) => f.data) ?? []) : []),
    ]),
  ];
}
async function emailsDoPublico(ctx: CtxNucleo, regras: Regras): Promise<string[]> {
  const emails: string[] = [];
  for (let de = 0; de < 200000; de += 1000) {
    const r = ok(
      await ctx.supabase
        .rpc("email_segmento_leads", { regras: json(regras), limite: 200000 })
        .range(de, de + 999),
    );
    emails.push(...r.map((x) => x.email));
    if (r.length < 1000) return [...new Set(emails)];
  }
  throw new Error("Público grande demais para conferir integralmente. Divida a segmentação.");
}
async function publicoDaCampanha(
  ctx: CtxNucleo,
  id: string,
  vistos = new Set<string>(),
): Promise<string[]> {
  if (vistos.has(id)) throw new Error("Ciclo no reengajamento da campanha.");
  vistos.add(id);
  const c = ok(
    await ctx.supabase
      .from("email_campanhas")
      .select("segmento_id,origem_campanha_id,reengajar")
      .eq("id", id)
      .single(),
  );
  if (c.segmento_id) {
    const s = ok(
      await ctx.supabase.from("email_segmentos").select("regras").eq("id", c.segmento_id).single(),
    );
    return emailsDoPublico(ctx, RegrasSchema.parse(s.regras));
  }
  if (c.origem_campanha_id) return publicoDaCampanha(ctx, c.origem_campanha_id, vistos);
  return [];
}
export async function checarPlanoNucleo(ctx: CtxNucleo, data: z.infer<typeof IdSchema>) {
  const p = await verPlanoNucleo(ctx, data);
  const feriados = await feriadosDoPlano(ctx);
  const avisos = checarPlano(p.plano, p.inicio, p.fim, p.nome, feriados);
  const argumentos = ok(
    await ctx.supabase.from("mkt_argumentos").select("id,texto,aprovado,arquivado,valido_ate"),
  );
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const referencias = z
    .object({ referencias_whatsapp: z.array(z.string()).default([]) })
    .parse(p.criados);
  avisos.push(
    ...checarEtapa2(
      p.plano,
      feriados,
      argumentos.filter((a) => argumentoValido(a, hoje)),
      referencias.referencias_whatsapp,
    ),
  );
  if (comentariosBloqueiam(p.comentarios))
    avisos.push({
      codigo: "comentario_bloqueante",
      nivel: "erro",
      texto: "Há comentários bloqueantes em aberto.",
    });
  const publicos: Record<string, { total: number; emails: string[] }> = {};
  for (const publico of p.plano.publicos) {
    const emails = await emailsDoPublico(ctx, publico.regras);
    publicos[publico.chave] = { total: emails.length, emails };
  }
  const emailDaPeca = (chave: string, vistos = new Set<string>()): string[] => {
    if (vistos.has(chave)) return [];
    vistos.add(chave);
    const peca = p.plano.regua.find((x) => x.chave === chave);
    return peca?.publico
      ? (publicos[peca.publico]?.emails ?? [])
      : peca?.reengajar
        ? emailDaPeca(peca.reengajar.de, vistos)
        : [];
  };
  const dias = new Set(p.plano.regua.filter((x) => x.canal === "email").map((x) => x.data));
  const audiencias = [];
  for (let de = 0; ; de += 1000) {
    const campanhas = ok(
      await ctx.supabase
        .from("email_campanhas")
        .select("id,nome,status,agendada_para,iniciada_em,concluida_em,plano_id")
        .in("status", ["agendada", "enviando", "enviada"])
        .order("id")
        .range(de, de + 999),
    );
    for (const c of campanhas) {
      const momento =
        c.status === "agendada"
          ? c.agendada_para
          : (c.iniciada_em ?? c.concluida_em ?? c.agendada_para);
      if (!momento) continue;
      const dia = new Date(momento).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
      if (!dias.has(dia)) continue;
      audiencias.push({ id: c.id, nome: c.nome, dia, emails: await publicoDaCampanha(ctx, c.id) });
    }
    if (campanhas.length < 1000) break;
  }
  const cansaco = cansacoDaBase(
    p.plano.regua
      .filter((x) => x.canal === "email")
      .map((x) => ({ chave: x.chave, data: x.data, emails: emailDaPeca(x.chave) })),
    audiencias,
  );
  for (const c of cansaco)
    avisos.push({
      nivel: "atencao",
      codigo: "cansaco",
      peca: c.peca,
      texto: `Mesmo dia de ${c.campanha}: até ${c.comuns.toLocaleString("pt-BR")} contatos em comum (estimativa pela base atual).`,
    });
  const contagens = Object.fromEntries(Object.entries(publicos).map(([k, v]) => [k, v.total]));
  return { avisos, contagens, cansaco, versao: p.updated_at };
}
export const checarPlanoSalvo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => IdSchema.parse(d))
  .handler(({ context, data }) => checarPlanoNucleo(context, data));
export async function mudarStatusPlanoNucleo(ctx: CtxNucleo, data: z.infer<typeof StatusSchema>) {
  if (data.status !== "em_revisao") await exigirGestor(ctx);
  const p = await verPlanoNucleo(ctx, data);
  if (data.status === "em_revisao" && p.status !== "rascunho")
    throw new Error("Só rascunhos podem ser enviados para revisão.");
  if (data.status === "aprovado" && !["em_revisao", "aprovado_solicitantes"].includes(p.status))
    throw new Error("Envie para revisão antes de aprovar.");
  if (data.status === "rascunho") {
    if (p.status !== "em_revisao" || !data.comentario.trim())
      throw new Error("Devolva o plano em revisão com um comentário.");
  }
  if (data.status === "aprovado") {
    const checks = await checarPlanoNucleo(ctx, data);
    if (checks.avisos.some((a) => a.nivel === "erro"))
      throw new Error("Corrija os erros antes de aprovar.");
  }
  if (data.status === "rascunho") {
    return ok(
      await ctx.supabase.rpc("mkt_devolver_plano", {
        _id: p.id,
        _versao: data.versao,
        _texto: data.comentario.trim(),
      }),
    );
  }
  const campos =
    data.status === "aprovado"
      ? { status: data.status, aprovado_por: ctx.userId, aprovado_em: new Date().toISOString() }
      : { status: data.status };
  const r = ok(
    await ctx.supabase
      .from("mkt_planos")
      .update(campos)
      .eq("id", p.id)
      .eq("updated_at", data.versao)
      .select("id,status")
      .maybeSingle(),
  );
  if (!r) throw new Error("O plano mudou. Atualize a página.");
  return r;
}
export const mudarStatusPlano = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => StatusSchema.parse(d))
  .handler(({ context, data }) => mudarStatusPlanoNucleo(context, data));
export async function publicarPlanoNucleo(ctx: CtxNucleo, data: z.infer<typeof IdSchema>) {
  await exigirGestor(ctx);
  const p = await verPlanoNucleo(ctx, data);
  if (!["aprovado", "publicado"].includes(p.status))
    throw new Error("Aprove o plano antes de publicar.");
  const checks = await checarPlanoNucleo(ctx, data);
  if (checks.avisos.some((a) => a.nivel === "erro"))
    throw new Error("Corrija os erros e aprove novamente antes de publicar.");
  return ok(
    await ctx.supabase.rpc("mkt_publicar_etapa2", {
      _id: p.id,
      _versao: p.updated_at,
      _registros: json({
        ...montarPublicacao(p.plano, p.nome),
        whatsapp: montarWhatsApp(p.plano, p.nome, p.fim),
        ...montarAutomacoes(p.plano, p.nome),
      }),
    }),
  );
}
export const publicarPlano = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => IdSchema.parse(d))
  .handler(({ context, data }) => publicarPlanoNucleo(context, data));
export async function gerarPlanoNucleo(ctx: CtxNucleo, data: z.infer<typeof GerarPlanoSchema>) {
  if (!data.briefing_texto.trim()) throw new Error("Cole a demanda antes de gerar.");
  if (data.id) {
    const p = await verPlanoNucleo(ctx, { id: data.id });
    if (!p.gestor && !["rascunho", "em_revisao"].includes(p.status))
      throw new Error("Este plano não é editável.");
  }
  const catalogo = await listarGeradorNucleo(ctx);
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const argumentos = catalogo.argumentos.filter((a) => argumentoValido(a, hoje));
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const demanda = norm(data.briefing_texto);
  const citados = catalogo.produtos.filter(
    (p) =>
      data.produtos.includes(p.id) ||
      demanda.includes(norm(p.nome)) ||
      norm(p.nome)
        .split(/\s+/)
        .filter((w) => w.length > 3)
        .some((w) => demanda.includes(w)),
  );
  const { gerarComIa } = await import("./marketing/gerador.server");
  const r = await gerarComIa(data, {
    hoje,
    argumentos,
    produtos: citados,
    turmas: catalogo.turmas,
    feriados: await feriadosDoPlano(ctx),
    regras_exemplo: RegrasSchema.parse({}),
  });
  const produtosValidos = new Set(citados.map((p) => p.id));
  if (r.briefing.produtos.some((id) => !produtosValidos.has(id)))
    throw new Error("A IA citou um produto fora do catálogo informado. Revise a demanda.");
  // Sem "perguntas em aberto": o que a IA ainda quiser confirmar vira risco.
  const confirmar = r.perguntas.map((q) => (/^confirmar:/i.test(q) ? q : `Confirmar: ${q}`));
  return {
    ...r,
    perguntas: [],
    plano: { ...r.plano, riscos: [...r.plano.riscos, ...confirmar].slice(0, 40) },
  };
}
export const gerarPlano = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => GerarPlanoSchema.parse(d))
  .handler(({ context, data }) => gerarPlanoNucleo(context, data));
const CriadosSchema = z.object({
  campanhas: z.record(z.string()).default({}),
  whatsapp: z.record(z.string()).default({}),
});
/** Situação das campanhas criadas pelo plano e o que a régua agendaria. */
export async function disparosDoPlanoNucleo(ctx: CtxNucleo, data: z.infer<typeof IdSchema>) {
  const r = ok(
    await ctx.supabase.from("mkt_planos").select("plano,criados,status").eq("id", data.id).single(),
  );
  const plano = PlanoSchema.parse(r.plano);
  const criados = CriadosSchema.parse(r.criados ?? {});
  const emails = Object.values(criados.campanhas);
  const zaps = Object.values(criados.whatsapp);
  const situacoes: Record<string, SituacaoDoDisparo> = {};
  if (emails.length)
    for (const c of ok(
      await ctx.supabase.from("email_campanhas").select("id,status,agendada_para").in("id", emails),
    ))
      situacoes[c.id] = { id: c.id, status: c.status, agendada_para: c.agendada_para };
  if (zaps.length)
    for (const c of ok(
      await ctx.supabase
        .from("whatsapp_campaigns")
        .select("id,status,scheduled_at,whatsapp_templates:template_id(status)")
        .in("id", zaps),
    ))
      situacoes[c.id] = {
        id: c.id,
        status: c.status,
        agendada_para: c.scheduled_at,
        template: (c.whatsapp_templates as { status: string | null } | null)?.status ?? null,
      };
  return {
    status: r.status,
    disparos: disparosParaAgendar(plano, criados, situacoes, new Date()),
  };
}
export const disparosDoPlano = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => IdSchema.parse(d))
  .handler(({ context, data }) => disparosDoPlanoNucleo(context, data));
/**
 * Agenda as campanhas publicadas no dia e hora de cada peça da régua, nos
 * motores que já existem: e-mail marketing (status "agendada") e campanhas de
 * WhatsApp (status "scheduled", que a rotina de cada minuto dispara quando o
 * template estiver aprovado). Só gestão, só plano publicado.
 */
export async function agendarDisparosNucleo(ctx: CtxNucleo, data: z.infer<typeof IdSchema>) {
  await exigirGestor(ctx);
  const { status, disparos } = await disparosDoPlanoNucleo(ctx, data);
  if (status !== "publicado") throw new Error("Publique o plano antes de agendar os disparos.");
  const agendados: string[] = [];
  for (const d of disparos) {
    if (!d.id || (d.acao !== "agendar" && d.acao !== "reagendar")) continue;
    if (d.canal === "email")
      ok(
        await ctx.supabase
          .from("email_campanhas")
          .update({
            status: "agendada",
            agendada_para: d.quando,
            updated_at: new Date().toISOString(),
          })
          .eq("id", d.id)
          .in("status", ["rascunho", "agendada"])
          .select("id"),
      );
    else
      ok(
        await ctx.supabase
          .from("whatsapp_campaigns")
          .update({ status: "scheduled", scheduled_at: d.quando })
          .eq("id", d.id)
          .in("status", ["draft", "scheduled"])
          .select("id"),
      );
    agendados.push(d.chave);
  }
  return { agendados, pulados: disparos.filter((d) => d.acao === "pular") };
}
export const agendarDisparos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => IdSchema.parse(d))
  .handler(({ context, data }) => agendarDisparosNucleo(context, data));

/**
 * Exclui um plano em rascunho. A sessão autenticada não tem GRANT DELETE nem
 * política de DELETE em mkt_planos (só leitura, criação e edição); a exclusão
 * usa a chave do servidor e só ocorre se o status ainda for rascunho.
 * Comentários e revisão caem em cascata. Campanhas, segmentos, modelos e
 * automações só perdem o vínculo (ON DELETE SET NULL): status e agendamento
 * de envio não são alterados.
 */
export async function excluirPlanoNucleo(ctx: CtxNucleo, data: z.infer<typeof IdSchema>) {
  const plano = ok(
    await ctx.supabase.from("mkt_planos").select("id,status").eq("id", data.id).maybeSingle(),
  );
  if (!podeExcluirPlano(plano.status)) throw new Error("Só rascunhos podem ser excluídos.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error, count } = await supabaseAdmin
    .from("mkt_planos")
    .delete({ count: "exact" })
    .eq("id", data.id)
    .eq("status", "rascunho");
  if (error) throw new Error(error.message);
  if (!count) throw new Error("Só rascunhos podem ser excluídos.");
  return { ok: true as const };
}
export const excluirPlano = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => IdSchema.parse(d))
  .handler(({ context, data }) => excluirPlanoNucleo(context, data));
