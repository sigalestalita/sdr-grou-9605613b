import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CtxNucleo } from "./nucleo";

/* Lado Compass do link de aprovação: pedir, revogar, gerar link novo, ver o painel e responder. */
const Dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const PedirAprovacaoSchema = z.object({
  plano_id: z.string().uuid(),
  revisores: z
    .array(
      z.object({
        nome: z.string().trim().min(1).max(120),
        email: z.string().trim().toLowerCase().email(),
      }),
    )
    .min(1)
    .max(10),
  expira_em: Dia.nullable().default(null),
  enviar_email: z.boolean().default(true),
});
export const RevisorAcaoSchema = z.object({
  revisor_id: z.string().uuid(),
  acao: z.enum(["revogar", "novo_link", "validade"]),
  enviar_email: z.boolean().default(false),
  expira_em: Dia.nullable().default(null),
});
export const PlanoIdSchema = z.object({ plano_id: z.string().uuid() });
export const ResponderSchema = z.object({
  comentario_id: z.string().uuid(),
  texto: z.string().trim().min(1).max(3000),
});

const fimDoDia = (d: string) => new Date(`${d}T23:59:59-03:00`).toISOString();

async function exigirDonoOuGestao(ctx: CtxNucleo, planoId: string) {
  const { data: p, error } = await ctx.supabase
    .from("mkt_planos")
    .select("id,criado_por")
    .eq("id", planoId)
    .single();
  if (error || !p) throw new Error("Plano não encontrado.");
  if (p.criado_por === ctx.userId) return;
  const { data: g } = await ctx.supabase.rpc("is_manager", { _user_id: ctx.userId });
  if (!g) throw new Error("Só quem criou o plano ou a gestão pode pedir aprovação.");
}

export async function pedirAprovacaoNucleo(
  ctx: CtxNucleo,
  data: z.infer<typeof PedirAprovacaoSchema>,
) {
  await exigirDonoOuGestao(ctx, data.plano_id);
  const s = await import("./marketing/revisao.server");
  const { expiraPadrao } = await import("./marketing/revisao");
  const db = await s.admin();
  const plano = await s.carregarPlano(db, data.plano_id);
  if (!plano.plano.regua.length) throw new Error("O plano ainda não tem peças.");
  const expira = data.expira_em ? fimDoDia(data.expira_em) : expiraPadrao(plano.plano);
  if (new Date(expira).getTime() < Date.now())
    throw new Error("A validade precisa ser uma data futura.");
  const links: Array<{ id: string; nome: string; email: string; link: string; enviado: boolean }> =
    [];
  for (const r of data.revisores) {
    const token = s.novoToken();
    const { data: row, error } = await db
      .from("mkt_plano_revisores")
      .insert({
        plano_id: plano.id,
        nome: r.nome,
        email: r.email,
        token_hash: s.hashToken(token),
        criado_por: ctx.userId,
        expira_em: expira,
      })
      .select("id,nome,email,expira_em")
      .single();
    if (error || !row) throw new Error("Não foi possível criar o revisor.");
    await s.evento(db, {
      plano_id: plano.id,
      revisor_id: row.id,
      tipo: "pedido",
      detalhe: { por: ctx.userId },
    });
    const enviado = data.enviar_email ? await s.enviarLink(db, plano, row, token, "novo") : false;
    links.push({
      id: row.id,
      nome: row.nome,
      email: row.email,
      link: s.linkDoRevisor(token),
      enviado,
    });
  }
  return { links };
}
export const pedirAprovacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => PedirAprovacaoSchema.parse(d))
  .handler(({ context, data }) => pedirAprovacaoNucleo(context, data));

export async function revisorAcaoNucleo(ctx: CtxNucleo, data: z.infer<typeof RevisorAcaoSchema>) {
  const s = await import("./marketing/revisao.server");
  const db = await s.admin();
  const { data: rev } = await db
    .from("mkt_plano_revisores")
    .select("id,plano_id,nome,email,expira_em,revogado_em")
    .eq("id", data.revisor_id)
    .single();
  if (!rev) throw new Error("Revisor não encontrado.");
  await exigirDonoOuGestao(ctx, rev.plano_id);
  if (data.acao === "revogar") {
    await db
      .from("mkt_plano_revisores")
      .update({ revogado_em: new Date().toISOString() })
      .eq("id", rev.id);
    await s.evento(db, {
      plano_id: rev.plano_id,
      revisor_id: rev.id,
      tipo: "revogado",
      detalhe: { por: ctx.userId },
    });
    return { link: null, enviado: false };
  }
  if (data.acao === "validade") {
    if (!data.expira_em) throw new Error("Informe a nova validade.");
    await db
      .from("mkt_plano_revisores")
      .update({ expira_em: fimDoDia(data.expira_em) })
      .eq("id", rev.id);
    return { link: null, enviado: false };
  }
  if (rev.revogado_em) throw new Error("Este revisor foi desativado.");
  // Link novo sem derrubar os já enviados (o anterior fica no evento).
  const { token, hashAnterior } = await s.trocarLinkDoRevisor(db, rev.id);
  await s.evento(db, {
    plano_id: rev.plano_id,
    revisor_id: rev.id,
    tipo: "novo_link",
    detalhe: { por: ctx.userId, hash_anterior: hashAnterior },
  });
  const enviado = data.enviar_email
    ? await s.enviarLink(db, await s.carregarPlano(db, rev.plano_id), rev, token, "reenvio")
    : false;
  return { link: s.linkDoRevisor(token), enviado };
}
export const revisorAcao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => RevisorAcaoSchema.parse(d))
  .handler(({ context, data }) => revisorAcaoNucleo(context, data));

export async function revisoesDoPlanoNucleo(ctx: CtxNucleo, data: z.infer<typeof PlanoIdSchema>) {
  const [revs, eventos] = await Promise.all([
    ctx.supabase
      .from("mkt_plano_revisores")
      .select(
        "id,nome,email,status,enviado_em,ultimo_acesso_em,decidido_em,revogado_em,expira_em,base_aprovada,created_at",
      )
      .eq("plano_id", data.plano_id)
      .order("created_at"),
    ctx.supabase
      .from("mkt_revisor_eventos")
      .select("id,revisor_id,tipo,peca_chave,created_at")
      .eq("plano_id", data.plano_id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  if (revs.error) throw new Error(revs.error.message);
  const revisores = revs.data ?? [];
  const pecas = revisores.length
    ? await ctx.supabase
        .from("mkt_revisor_pecas")
        .select("revisor_id,peca_chave,status,decidido_em,mudou_em")
        .in(
          "revisor_id",
          revisores.map((r) => r.id),
        )
    : { data: [] };
  const { resumoDosRevisores, baseMudou } = await import("./marketing/revisao");
  // Base mudou mais de 10% desde a aprovação de algum revisor?
  const avisosBase: Array<{ revisor: string; peca: string; antes: number; agora: number }> = [];
  const aprovadas = revisores.filter((r) => !r.revogado_em && r.base_aprovada);
  if (aprovadas.length) {
    const s = await import("./marketing/revisao.server");
    const db = await s.admin();
    const plano = await s.carregarPlano(db, data.plano_id);
    const est = await s.estimarBaseSeguro(db, plano.plano);
    if (!est.indisponivel)
      for (const r of aprovadas)
        for (const [peca, antes] of Object.entries(r.base_aprovada as Record<string, number>)) {
          const agora = est.pecas.find((p) => p.chave === peca)?.base ?? 0;
          if (baseMudou(Number(antes), agora))
            avisosBase.push({ revisor: r.nome, peca, antes: Number(antes), agora });
        }
  }
  return {
    resumo: resumoDosRevisores(
      revisores.map((r) => ({ status: r.status as "pendente", revogado_em: r.revogado_em })),
    ),
    revisores: revisores.map(({ base_aprovada: _b, ...r }) => r),
    pecas: pecas.data ?? [],
    eventos: eventos.data ?? [],
    avisosBase,
  };
}
export const revisoesDoPlano = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => PlanoIdSchema.parse(d))
  .handler(({ context, data }) => revisoesDoPlanoNucleo(context, data));

export async function responderComentarioNucleo(
  ctx: CtxNucleo,
  data: z.infer<typeof ResponderSchema>,
) {
  const { data: c, error } = await ctx.supabase
    .from("mkt_plano_comentarios")
    .select("id,plano_id,peca_chave")
    .eq("id", data.comentario_id)
    .single();
  if (error || !c) throw new Error("Comentário não encontrado.");
  const r = await ctx.supabase
    .from("mkt_plano_comentarios")
    .insert({
      plano_id: c.plano_id,
      peca_chave: c.peca_chave,
      texto: data.texto,
      autor: ctx.userId,
      resposta_de: c.id,
    })
    .select("id")
    .single();
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
export const responderComentario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ResponderSchema.parse(d))
  .handler(({ context, data }) => responderComentarioNucleo(context, data));
