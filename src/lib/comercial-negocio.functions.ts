import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { CtxNucleo } from "@/lib/nucleo";
import { filtroDoResponsavel } from "@/lib/comercial/responsavel";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { conferirGanho, resolverPolitica, soDigitos } from "@/lib/faturamento/politica";
import { carregarPolitica, type Db } from "@/lib/faturamento/politica.server";
import { notificar } from "@/lib/notificacoes.server";
import { avisarFaturamentoDaVenda } from "@/lib/faturamento/email-venda.server";
import { notaDeValor } from "@/lib/comercial/notas-de-valor";
import { nomeDoNovoNegocio } from "@/lib/comercial/fluxo-proposta";
import { totalItens } from "@/lib/catalogo/itens";
import { hojeSP, inicioDoDiaSP } from "@/lib/datas-sp";
import { notaDaAgenda, type MarcoAgenda } from "@/lib/comercial/marco-agenda";
import { SalvarItensSchema, salvarItensNucleo } from "@/lib/catalogo.functions";
import { usuarioPodeMudarValorUnitario } from "@/lib/catalogo/preco-unitario";

/*
 * O que o executivo comercial roda no dia a dia.
 *
 * O módulo nasceu só com leitura — funil, metas, análise. Aqui está a parte de
 * execução: abrir o negócio, registrar o que foi feito, combinar o próximo
 * passo, mover de etapa e fechar. Cada atividade registrada também é o que
 * alimenta o histórico de follow-up que a gestão pediu.
 */

export const TIPOS_ATIVIDADE = [
  { valor: "ligacao", rotulo: "Ligação" },
  { valor: "email", rotulo: "E-mail" },
  { valor: "reuniao", rotulo: "Reunião" },
  { valor: "whatsapp", rotulo: "WhatsApp" },
  { valor: "proposta", rotulo: "Proposta" },
  { valor: "nota", rotulo: "Anotação" },
] as const;

const DEAL_COLS =
  "id, nome, company_id, contact_id, executivo_user_id, owner_user_id, sdr_user_id, pipeline_id, stage_id, status, amount, temperatura, fonte, campanha, tipo_venda, categoria_venda, produtos_texto, observacao_adm, proximo_passo, proximo_passo_em, reuniao_em, agendado_em, devolutiva_em, proposta_aceita_em, ordem_compra_em, ordem_compra_numero, contrato_assinado_em, adm_checked_at, faturado_em, cs_entregue_em, closed_at, lost_reason, esteira, created_at, updated_at, congelado_ate, congelado_motivo, vezes_congelado";

/** Ficha do negócio: dados, etapas possíveis e histórico. */
export const getNegocio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    const { data: negocio, error } = await supabase
      .from("deals")
      .select(
        `${DEAL_COLS}, provenance, companies:company_id(id, nome, segmento, num_funcionarios, cidade, estado)`,
      )
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!negocio) throw new Error("Negócio não encontrado");

    // A coluna nasce na migration da previsão. Sem ela, a ficha segue sem o campo.
    const previsao = await supabase
      .from("deals")
      .select("previsao_fechamento" as "id")
      .eq("id", data.id)
      .maybeSingle();
    if (!previsao.error && previsao.data) {
      const dia = (previsao.data as { previsao_fechamento?: string | null }).previsao_fechamento;
      Object.assign(negocio, { previsao_fechamento: dia ?? null });
    }

    const [{ data: etapas }, { data: atividades }, { data: profiles }] = await Promise.all([
      supabase
        .from("pipeline_stages")
        .select("id, pipeline_id, nome, slug, ordem, probabilidade, kind")
        .eq("pipeline_id", negocio.pipeline_id ?? "")
        .order("ordem"),
      supabase
        .from("deal_activities")
        .select("id, tipo, descricao, occurred_at, author_id, rd_autor, de_stage_id, para_stage_id")
        .eq("deal_id", data.id)
        .order("occurred_at", { ascending: false })
        .limit(120),
      supabase.from("profiles").select("id, full_name, email"),
    ]);

    const nomeDe = new Map(
      (profiles ?? []).map((p: { id: string; full_name: string | null; email: string | null }) => [
        p.id,
        p.full_name || p.email || p.id,
      ]),
    );
    const nomeEtapa = new Map(
      ((etapas ?? []) as Array<{ id: string; nome: string }>).map((e) => [e.id, e.nome]),
    );

    // Negócio que nasceu de agenda da SDR: o marco "Agenda marcada" com o contexto do lead.
    let marcoAgenda: MarcoAgenda | null = null;
    const sdrId = (negocio.sdr_user_id as string | null) ?? null;
    if (sdrId) {
      const { leadDaAgenda } = await import("@/lib/comercial/agenda.functions");
      const ref = await leadDaAgenda(supabase as unknown as SupabaseClient, {
        id: data.id,
        company_id: (negocio.company_id as string | null) ?? null,
      });
      const { data: lead } = ref
        ? await supabase
            .from("leads")
            .select(
              "id, name, position, source, created_at, touch_count, company_size, company_segment, meeting_at, meeting_booked_at",
            )
            .eq("id", ref.id)
            .maybeSingle()
        : { data: null };
      const l = lead as Record<string, unknown> | null;
      const nota = notaDaAgenda(
        (atividades ?? []) as Array<{
          id: string;
          tipo: string;
          occurred_at: string;
          author_id: string | null;
        }>,
        sdrId,
      );
      const marcadaEm =
        nota?.occurred_at ??
        (negocio.agendado_em as string | null) ??
        (l?.meeting_booked_at as string | null) ??
        (negocio.created_at as string);
      marcoAgenda = {
        notaId: nota?.id ?? null,
        sdr: nomeDe.get(sdrId) ?? null,
        marcadaEm,
        reuniaoEm:
          (negocio.reuniao_em as string | null) ?? (l?.meeting_at as string | null) ?? null,
        contato: (l?.name as string | null) ?? null,
        cargo: (l?.position as string | null) ?? null,
        origem: (l?.source as string | null) ?? (negocio.fonte as string | null) ?? null,
        entrouEm: (l?.created_at as string | null) ?? null,
        toques: (l?.touch_count as number | null) ?? null,
        porte: (l?.company_size as string | null) ?? null,
        segmento: (l?.company_segment as string | null) ?? null,
        leadId: (l?.id as string | null) ?? null,
      };
    }

    return {
      negocio,
      marcoAgenda,
      etapas: etapas ?? [],
      // Quem responde: o executivo da reunião ou, sem ele, o dono do negócio.
      responsavelId:
        (negocio.executivo_user_id as string | null) ??
        (negocio as { owner_user_id?: string | null }).owner_user_id ??
        null,
      executivoNome:
        nomeDe.get(negocio.executivo_user_id as string) ??
        nomeDe.get((negocio as { owner_user_id?: string | null }).owner_user_id as string) ??
        null,
      sdrNome: nomeDe.get(negocio.sdr_user_id as string) ?? null,
      atividades: (atividades ?? []).map((a) => ({
        id: a.id as string,
        tipo: a.tipo as string,
        descricao: (a.descricao as string | null) ?? null,
        occurredAt: a.occurred_at as string,
        autor:
          nomeDe.get(a.author_id as string) ??
          ((a as { rd_autor?: string | null }).rd_autor
            ? `${(a as { rd_autor?: string | null }).rd_autor} (RD)`
            : null),
        deEtapa: nomeEtapa.get(a.de_stage_id as string) ?? null,
        paraEtapa: nomeEtapa.get(a.para_stage_id as string) ?? null,
      })),
    };
  });

/**
 * Registra o que foi feito e, no mesmo gesto, combina o próximo passo. Juntar
 * as duas coisas é o que evita negócio parado sem ninguém perceber.
 */
export const registrarAtividadeSchema = z.object({
  dealId: z.string().uuid(),
  tipo: z.enum(["ligacao", "email", "reuniao", "whatsapp", "proposta", "nota"]),
  descricao: z.string().max(2000).optional(),
  occurredAt: z.string().datetime().optional(),
  proximoPasso: z.string().max(300).nullable().optional(),
  proximoPassoEm: z.string().datetime().nullable().optional(),
  // Pessoas marcadas no registro: recebem notificação com o link do negócio.
  mencionados: z.array(z.string().uuid()).max(10).optional(),
});

/** Núcleo de registrarAtividade: a mesma regra para a tela e para a assistente. */
export async function registrarAtividadeNucleo(
  context: CtxNucleo,
  data: z.infer<typeof registrarAtividadeSchema>,
) {
  const { supabase, userId } = context;

  const { error } = await supabase.from("deal_activities").insert({
    deal_id: data.dealId,
    tipo: data.tipo,
    descricao: data.descricao?.trim() || null,
    occurred_at: data.occurredAt ?? new Date().toISOString(),
    author_id: userId,
  } as never);
  if (error) throw new Error(error.message);

  // Próximo passo só é tocado quando veio no formulário.
  if (data.proximoPasso !== undefined || data.proximoPassoEm !== undefined) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.proximoPasso !== undefined) patch.proximo_passo = data.proximoPasso || null;
    if (data.proximoPassoEm !== undefined) patch.proximo_passo_em = data.proximoPassoEm || null;
    const { error: upErr } = await supabase
      .from("deals")
      .update(patch as never)
      .eq("id", data.dealId);
    if (upErr) throw new Error(upErr.message);
  }

  if (data.mencionados?.length) {
    const [{ data: deal }, { data: autor }] = await Promise.all([
      supabase.from("deals").select("nome").eq("id", data.dealId).maybeSingle(),
      supabase.from("profiles").select("full_name, email").eq("id", userId).maybeSingle(),
    ]);
    await notificar(supabase as unknown as Db, userId, {
      para: data.mencionados,
      tipo: "mencao",
      titulo: `${autor?.full_name || autor?.email || "Alguém"} mencionou você em ${deal?.nome ?? "um negócio"}`,
      corpo: data.descricao ?? null,
      link: `/negocio/${data.dealId}`,
      dealId: data.dealId,
    });
  }

  // Reunião registrada alimenta a métrica de agendas da meta.
  if (data.tipo === "reuniao") {
    await supabase
      .from("deals")
      .update({ reuniao_em: data.occurredAt ?? new Date().toISOString() } as never)
      .eq("id", data.dealId)
      .is("reuniao_em", null);
  }

  return { ok: true };
}

export const registrarAtividade = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => registrarAtividadeSchema.parse(d))
  .handler(async ({ data, context }) => registrarAtividadeNucleo(context, data));

/**
 * Visto no próximo passo do negócio: registra no histórico que foi feito e
 * limpa o próximo passo (o negócio sai de "Minhas tarefas").
 */
export const concluirProximoPasso = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dealId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: deal, error } = await supabase
      .from("deals")
      .select("id, proximo_passo, proximo_passo_em, provenance")
      .eq("id", data.dealId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!deal) throw new Error("Negócio não encontrado");
    const d = deal as {
      proximo_passo: string | null;
      proximo_passo_em: string | null;
      provenance: Record<string, string> | null;
    };
    if (!d.proximo_passo && !d.proximo_passo_em) return { ok: true };
    // Tarefa que veio do RD: guarda que foi feita, para o RD não trazê-la de volta.
    const prov = { ...(d.provenance ?? {}) };
    if (prov.proximo_passo_rd) {
      const feitas = new Set((prov.tarefas_rd_feitas ?? "").split(",").filter(Boolean));
      feitas.add(prov.proximo_passo_rd);
      prov.tarefas_rd_feitas = [...feitas].slice(-50).join(",");
      delete prov.proximo_passo_rd;
    }
    const { data: feito, error: errUp } = await supabase
      .from("deals")
      .update({
        proximo_passo: null,
        proximo_passo_em: null,
        provenance: prov,
        updated_at: new Date().toISOString(),
      } as never)
      .eq("id", data.dealId)
      .select("id");
    if (errUp) throw new Error(errUp.message);
    if (!feito?.length) throw new Error("Sem permissão para mexer neste negócio.");
    const quando = d.proximo_passo_em
      ? ` (previsto para ${new Date(d.proximo_passo_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })})`
      : "";
    await supabase.from("deal_activities").insert({
      deal_id: data.dealId,
      tipo: "nota",
      descricao: `Próximo passo concluído${quando}: ${d.proximo_passo || "sem descrição"}`,
      author_id: userId,
    } as never);
    return { ok: true };
  });

export const moverEtapaSchema = z.object({ dealId: z.string().uuid(), stageId: z.string().uuid() });

/** Núcleo de moverEtapa: a mesma regra para a tela e para a assistente. */
export async function moverEtapaNucleo(context: CtxNucleo, data: z.infer<typeof moverEtapaSchema>) {
  const { supabase } = context;
  // A mudança vira atividade sozinha, por trigger no banco.
  const { error } = await supabase
    .from("deals")
    .update({ stage_id: data.stageId, updated_at: new Date().toISOString() } as never)
    .eq("id", data.dealId);
  if (error) throw new Error(error.message);
  return { ok: true };
}

export const moverEtapa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => moverEtapaSchema.parse(d))
  .handler(async ({ data, context }) => moverEtapaNucleo(context, data));

/** Edita os campos que o executivo mexe com frequência. */
export const salvarNegocioSchema = z.object({
  id: z.string().uuid(),
  nome: z.string().min(1).max(200).optional(),
  amount: z.number().min(0).max(100_000_000).optional(),
  temperatura: z.enum(["quente", "morno", "frio"]).nullable().optional(),
  tipo_venda: z.string().max(120).nullable().optional(),
  produtos_texto: z.string().max(1000).nullable().optional(),
  proximo_passo: z.string().max(300).nullable().optional(),
  proximo_passo_em: z.string().datetime().nullable().optional(),
  // Reunião que o próprio executivo marcou (vai para o Início e a agenda).
  reuniao_em: z.string().datetime().nullable().optional(),
  // Dia em que o negócio deve fechar. A previsão de vendas agrupa por esse mês.
  previsao_fechamento: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  // Quem responde pelo negócio (vira também o dono, para a carteira e os filtros).
  executivo_user_id: z.string().uuid().optional(),
});

/** Núcleo de salvarNegocio: a mesma regra para a tela e para a assistente. */
export async function salvarNegocioNucleo(
  context: CtxNucleo,
  data: z.infer<typeof salvarNegocioSchema>,
) {
  const { supabase, userId } = context;
  const { id, ...campos } = data;
  let valorAntes: number | null = null;
  if (campos.amount !== undefined) {
    const { data: atual } = await supabase
      .from("deals")
      .select("amount")
      .eq("id", id)
      .maybeSingle();
    valorAntes = Number((atual as { amount?: number | null } | null)?.amount ?? 0);
  }
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const [k, v] of Object.entries(campos)) if (v !== undefined) patch[k] = v;
  if (campos.executivo_user_id) patch.owner_user_id = campos.executivo_user_id;
  const { error } = await supabase
    .from("deals")
    .update(patch as never)
    .eq("id", id);
  if (error) throw new Error(error.message);
  const nota =
    valorAntes != null && campos.amount !== undefined
      ? notaDeValor(valorAntes, campos.amount)
      : null;
  if (campos.executivo_user_id) {
    const { data: p } = await supabase
      .from("profiles")
      .select("full_name, email")
      .eq("id", campos.executivo_user_id)
      .maybeSingle();
    const pp = p as { full_name: string | null; email: string | null } | null;
    await supabase.from("deal_activities").insert({
      deal_id: id,
      tipo: "nota",
      descricao: `Executivo do negócio: ${pp?.full_name || pp?.email || "alterado"}.`,
      author_id: userId,
      occurred_at: new Date().toISOString(),
    } as never);
  }
  if (nota) {
    await supabase.from("deal_activities").insert({
      deal_id: id,
      tipo: "nota",
      descricao: nota,
      author_id: userId,
      occurred_at: new Date().toISOString(),
    } as never);
  }
  return { ok: true };
}

export const salvarNegocio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => salvarNegocioSchema.parse(d))
  .handler(async ({ data, context }) => salvarNegocioNucleo(context, data));

/**
 * Fecha o negócio. Ganho exige a data da ordem de compra, que é a regra da
 * gestão: aceite de proposta não é venda, e é daí que vinha a diferença entre
 * o número dela e o do financeiro.
 *
 * O ganho também leva o que o ADM precisa para faturar (os campos que hoje
 * vão por e-mail) e é conferido contra a política do cliente: se o cliente
 * exige OC e ela não veio, ou se só paga à vista e veio parcelado, o ganho não
 * passa — é a nota que voltaria 60 dias depois.
 */
export const fecharNegocioSchema = z.discriminatedUnion("resultado", [
  z.object({
    resultado: z.literal("ganho"),
    dealId: z.string().uuid(),
    ordemCompraEm: z.string().datetime(),
    // "numero" (padrão), "nao_tem" (cliente não emite OC) ou "anexo".
    ocSituacao: z.enum(["numero", "nao_tem", "anexo"]).default("numero"),
    ordemCompraNumero: z.string().trim().max(60).optional(),
    ocAnexoUrl: z.string().trim().url().max(500).optional(),
    contratoAssinadoEm: z.string().datetime().nullable().optional(),
    amount: z.number().min(0).max(100_000_000).optional(),
    observacaoAdm: z.string().max(4000).optional(),
    cnpjFaturamento: z.string().max(20).optional(),
    emissaoPrevistaEm: z.string().date().optional(),
    prazoPagamento: z.string().trim().max(120).optional(),
    formaPagamento: z.string().trim().max(60).optional(),
    parcelas: z.number().int().min(1).max(24).optional(),
    contatoFaturamentoId: z.string().uuid().optional(),
    /** Mais e-mails que recebem nota e boleto (outro contato ou digitado). */
    emailsFaturamento: z.array(z.string().trim().toLowerCase().email()).max(10).optional(),
    /** Cortesia: ganho sem cobrança (R$ 0); não passa pelas regras de faturamento. */
    cortesia: z.boolean().optional(),
  }),
  z.object({
    resultado: z.literal("perdido"),
    dealId: z.string().uuid(),
    motivo: z.string().min(2).max(300),
  }),
]);

/** Núcleo de fecharNegocio: a mesma regra para a tela e para a assistente. */
export async function fecharNegocioNucleo(
  context: CtxNucleo,
  data: z.infer<typeof fecharNegocioSchema>,
) {
  const { supabase, userId } = context;
  const agora = new Date().toISOString();

  const { data: etapas } = await supabase
    .from("pipeline_stages")
    .select("id, kind, pipeline_id")
    .eq("kind", data.resultado === "ganho" ? "won" : "lost");
  const { data: negocio } = await supabase
    .from("deals")
    .select("pipeline_id, company_id, amount, tipo_venda")
    .eq("id", data.dealId)
    .maybeSingle();

  if (data.resultado === "ganho") {
    const companyId = (negocio as { company_id?: string | null } | null)?.company_id ?? null;
    const pol = companyId ? await carregarPolitica(supabase as unknown as Db, companyId) : null;
    const bloqueios = conferirGanho(
      {
        ocSituacao: data.ocSituacao,
        ocNumero: data.ordemCompraNumero ?? null,
        ocAnexoUrl: data.ocAnexoUrl ?? null,
        cnpjFaturamento: data.cnpjFaturamento || pol?.empresa?.cnpj || null,
        emissaoPrevistaEm: data.emissaoPrevistaEm ?? null,
        parcelas: data.parcelas ?? null,
        valor: data.amount ?? Number((negocio as { amount?: number } | null)?.amount ?? 0),
        contatoFaturamento: true,
        clienteNovo: false,
        cortesia: data.cortesia ?? false,
      },
      pol?.efetiva ?? resolverPolitica(null),
    ).filter((p) => p.bloqueia);
    if (bloqueios.length > 0) throw new Error(bloqueios.map((p) => p.mensagem).join(" · "));
  }
  const etapaFinal =
    ((etapas ?? []) as Array<{ id: string; pipeline_id: string }>).find(
      (e) => e.pipeline_id === negocio?.pipeline_id,
    )?.id ?? null;

  const patch: Record<string, unknown> =
    data.resultado === "ganho"
      ? {
          status: "won",
          ordem_compra_em: data.ordemCompraEm,
          oc_situacao: data.ocSituacao,
          ordem_compra_numero: data.ocSituacao === "numero" ? data.ordemCompraNumero || null : null,
          oc_anexo_url: data.ocSituacao === "anexo" ? data.ocAnexoUrl || null : null,
          cnpj_faturamento: soDigitos(data.cnpjFaturamento) || null,
          emissao_prevista_em: data.emissaoPrevistaEm ?? null,
          prazo_pagamento: data.prazoPagamento || null,
          forma_pagamento: data.formaPagamento || null,
          parcelas: data.parcelas ?? null,
          contato_faturamento_id: data.contatoFaturamentoId ?? null,
          ...(data.emailsFaturamento
            ? { emails_faturamento: [...new Set(data.emailsFaturamento)] }
            : {}),
          contrato_assinado_em: data.contratoAssinadoEm ?? null,
          closed_at: data.ordemCompraEm,
          ...(data.cortesia
            ? {
                cortesia: true,
                amount: 0,
                observacao_adm: `CORTESIA — sem cobrança, não emitir nota.${data.observacaoAdm ? `\n${data.observacaoAdm}` : ""}`,
              }
            : {
                ...(data.amount !== undefined ? { amount: data.amount } : {}),
                ...(data.observacaoAdm ? { observacao_adm: data.observacaoAdm } : {}),
              }),
          proximo_passo: null,
          proximo_passo_em: null,
        }
      : {
          status: "lost",
          lost_reason: data.motivo,
          closed_at: agora,
          proximo_passo: null,
          proximo_passo_em: null,
        };
  if (etapaFinal) patch.stage_id = etapaFinal;
  patch.updated_at = agora;

  const { error } = await supabase
    .from("deals")
    .update(patch as never)
    .eq("id", data.dealId);
  if (error) throw new Error(error.message);

  await supabase.from("deal_activities").insert({
    deal_id: data.dealId,
    tipo: "nota",
    descricao:
      data.resultado === "ganho"
        ? data.cortesia
          ? "Venda ganha como cortesia (sem cobrança, R$ 0)."
          : `Venda ganha — ${
              data.ocSituacao === "nao_tem"
                ? "cliente não emite ordem de compra"
                : data.ocSituacao === "anexo"
                  ? "ordem de compra anexada"
                  : `ordem de compra ${data.ordemCompraNumero}`
            }. Segue para o ADM.`
        : `Negócio perdido — ${data.motivo}`,
    author_id: userId,
  } as never);

  // Venda ganha: o faturamento recebe o e-mail com os dados para emitir a nota.
  // Falha aqui nunca derruba o ganho, que já está gravado.
  if (data.resultado === "ganho") {
    try {
      await avisarFaturamentoDaVenda(context, data.dealId);
    } catch (err) {
      console.error("[email-venda]", err);
    }
  }

  // A comemoração (confete, palmas e aviso ao time). Cortesia não comemora.
  let comemoracao: Comemoracao | null = null;
  if (data.resultado === "ganho" && !data.cortesia) {
    try {
      comemoracao = await montarComemoracao(supabase, data.dealId, userId);
    } catch (err) {
      console.error("[comemoracao]", err);
    }
  }

  return { ok: true, comemoracao };
}

export type Comemoracao = {
  dealId: string;
  negocio: string;
  empresa: string | null;
  valor: number;
  vendedorId: string;
  vendedor: string;
  /** Vendas (com valor) do vendedor no mês, contando esta. */
  vendasNoMes: number;
  totalNoMes: number;
  /** Vendas do time comercial no mês, contando esta. */
  vendasDoTimeNoMes: number;
};

/** Números da comemoração: quem vendeu, quanto e como está o mês dele e do time. */
async function montarComemoracao(
  supabase: SupabaseClient,
  dealId: string,
  userId: string,
): Promise<Comemoracao | null> {
  const { data: d } = await supabase
    .from("deals")
    .select("id, nome, amount, executivo_user_id, companies:company_id(nome)")
    .eq("id", dealId)
    .maybeSingle();
  if (!d) return null;
  const deal = d as unknown as {
    id: string;
    nome: string | null;
    amount: number | null;
    executivo_user_id: string | null;
    companies: { nome: string | null } | null;
  };
  const vendedorId = deal.executivo_user_id ?? userId;
  const inicioMes = inicioDoDiaSP(`${hojeSP().slice(0, 7)}-01`);
  // As vendas do time inteiro (a pessoa pode não enxergar os negócios dos outros).
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data: perfil }, { data: doMes }] = await Promise.all([
    supabase.from("profiles").select("full_name, email").eq("id", vendedorId).maybeSingle(),
    supabaseAdmin
      .from("deals")
      .select("id, amount, executivo_user_id")
      .eq("status", "won")
      .gte("closed_at", inicioMes)
      .gt("amount", 0)
      .limit(2000),
  ]);
  const vendas = (doMes ?? []) as Array<{
    id: string;
    amount: number | null;
    executivo_user_id: string | null;
  }>;
  // A data da venda é a da OC: se ela veio de outro mês, esta ainda conta neste.
  if (!vendas.some((v) => v.id === deal.id))
    vendas.push({ id: deal.id, amount: deal.amount, executivo_user_id: vendedorId });
  const minhas = vendas.filter((v) => v.executivo_user_id === vendedorId);
  const p = perfil as { full_name: string | null; email: string | null } | null;
  return {
    dealId: deal.id,
    negocio: deal.nome ?? "",
    empresa: deal.companies?.nome ?? null,
    valor: Number(deal.amount ?? 0),
    vendedorId,
    vendedor: p?.full_name || p?.email || "Alguém do time",
    vendasNoMes: minhas.length,
    totalNoMes: minhas.reduce((s, v) => s + Number(v.amount ?? 0), 0),
    vendasDoTimeNoMes: vendas.length,
  };
}

export const fecharNegocio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => fecharNegocioSchema.parse(d))
  .handler(async ({ data, context }) => fecharNegocioNucleo(context, data));

/**
 * Reabre um negócio perdido (no RD: "converter a perda"). Volta para a etapa
 * em que estava antes da perda (pelo histórico de etapas) ou, sem histórico,
 * para a primeira etapa aberta do funil. O motivo da perda fica no histórico.
 */
export const reabrirNegocio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dealId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: n } = await supabase
      .from("deals")
      .select("id, status, pipeline_id, lost_reason, lost_note")
      .eq("id", data.dealId)
      .maybeSingle();
    const negocio = n as {
      status: string;
      pipeline_id: string | null;
      lost_reason: string | null;
      lost_note: string | null;
    } | null;
    if (!negocio) throw new Error("Negócio não encontrado");
    if (negocio.status !== "lost") throw new Error("Só negócio perdido pode ser reaberto");

    const { data: etapas } = await supabase
      .from("pipeline_stages")
      .select("id, kind, ordem")
      .eq("pipeline_id", negocio.pipeline_id ?? "")
      .order("ordem");
    const abertas = ((etapas ?? []) as Array<{ id: string; kind: string }>).filter(
      (e) => e.kind === "open",
    );
    const { data: ultimas } = await supabase
      .from("deal_activities")
      .select("de_stage_id, occurred_at")
      .eq("deal_id", data.dealId)
      .eq("tipo", "etapa")
      .not("de_stage_id", "is", null)
      .order("occurred_at", { ascending: false })
      .limit(10);
    const antes = ((ultimas ?? []) as Array<{ de_stage_id: string }>)
      .map((a) => a.de_stage_id)
      .find((id) => abertas.some((e) => e.id === id));
    const etapa = antes ?? abertas[0]?.id ?? null;

    const { error } = await supabase
      .from("deals")
      .update({
        status: "open",
        closed_at: null,
        lost_reason: null,
        lost_note: null,
        ...(etapa ? { stage_id: etapa } : {}),
        updated_at: new Date().toISOString(),
      } as never)
      .eq("id", data.dealId);
    if (error) throw new Error(error.message);
    await supabase.from("deal_activities").insert({
      deal_id: data.dealId,
      tipo: "nota",
      descricao: `Negócio reaberto (estava perdido${negocio.lost_reason ? ` — ${negocio.lost_reason}` : ""}${negocio.lost_note ? `: ${negocio.lost_note}` : ""})`,
      author_id: userId,
    } as never);
    return { ok: true };
  });

/**
 * Desfaz uma venda ganha (registrada por engano, cliente desistiu): o negócio
 * volta a aberto na etapa de antes do ganho, os dados do ganho saem e o
 * faturamento é avisado. Não desfaz o que o ADM já conferiu ou faturou.
 * Gestão sempre; quem registrou a venda, enquanto o ADM não conferiu.
 */
export const desfazerVenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        dealId: z.string().uuid(),
        motivo: z.string().trim().min(3, "Diga o motivo").max(500),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => desfazerVendaNucleo(context, data));

export async function desfazerVendaNucleo(
  context: CtxNucleo,
  data: { dealId: string; motivo: string },
) {
  const { supabase, userId } = context;
  const { data: n } = await supabase
    .from("deals")
    .select(
      "id, nome, status, pipeline_id, stage_id, adm_checked_at, faturado_em, amount, cortesia",
    )
    .eq("id", data.dealId)
    .maybeSingle();
  const negocio = n as {
    nome: string | null;
    status: string;
    pipeline_id: string | null;
    stage_id: string | null;
    adm_checked_at: string | null;
    faturado_em: string | null;
    amount: number | null;
    cortesia: boolean | null;
  } | null;
  if (!negocio) throw new Error("Negócio não encontrado");
  if (negocio.status !== "won") throw new Error("Este negócio não está como venda ganha");
  if (negocio.faturado_em || negocio.adm_checked_at)
    throw new Error(
      "O ADM já conferiu ou faturou esta venda: fale com o faturamento para desfazer.",
    );
  const { count: faturas } = await supabase
    .from("faturas")
    .select("id", { count: "exact", head: true })
    .eq("deal_id", data.dealId);
  if ((faturas ?? 0) > 0)
    throw new Error("Esta venda já tem fatura: fale com o faturamento para desfazer.");

  // Quem pode: gestão, ou quem registrou a venda.
  const [{ data: gestor }, { data: ganho }] = await Promise.all([
    supabase.rpc("is_manager", { _user_id: userId }),
    supabase
      .from("deal_activities")
      .select("author_id")
      .eq("deal_id", data.dealId)
      .eq("tipo", "nota")
      .like("descricao", "Venda ganha%")
      .order("occurred_at", { ascending: false })
      .limit(1),
  ]);
  const registrou = ((ganho ?? []) as Array<{ author_id: string | null }>)[0]?.author_id;
  if (!gestor && registrou !== userId)
    throw new Error("Só a gestão ou quem registrou a venda pode desfazer.");

  // Volta para a etapa de onde saiu para a etapa de venda.
  const [{ data: etapas }, { data: mudancas }] = await Promise.all([
    supabase
      .from("pipeline_stages")
      .select("id, kind, ordem")
      .eq("pipeline_id", negocio.pipeline_id ?? "")
      .order("ordem"),
    supabase
      .from("deal_activities")
      .select("de_stage_id, para_stage_id, occurred_at")
      .eq("deal_id", data.dealId)
      .eq("tipo", "etapa")
      .not("de_stage_id", "is", null)
      .order("occurred_at", { ascending: false })
      .limit(20),
  ]);
  const abertas = ((etapas ?? []) as Array<{ id: string; kind: string }>).filter(
    (e) => e.kind === "open",
  );
  const lista = (mudancas ?? []) as Array<{ de_stage_id: string; para_stage_id: string | null }>;
  const antes =
    lista.find(
      (m) => m.para_stage_id === negocio.stage_id && abertas.some((e) => e.id === m.de_stage_id),
    )?.de_stage_id ??
    lista.map((m) => m.de_stage_id).find((id) => abertas.some((e) => e.id === id)) ??
    abertas[abertas.length - 1]?.id ??
    null;

  const { error } = await supabase
    .from("deals")
    .update({
      status: "open",
      closed_at: null,
      ordem_compra_em: null,
      oc_situacao: null,
      ordem_compra_numero: null,
      oc_anexo_url: null,
      cnpj_faturamento: null,
      emissao_prevista_em: null,
      prazo_pagamento: null,
      forma_pagamento: null,
      parcelas: null,
      contato_faturamento_id: null,
      contrato_assinado_em: null,
      cortesia: false,
      ...(antes ? { stage_id: antes } : {}),
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", data.dealId);
  if (error) throw new Error(error.message);
  // O rateio por CNPJ era do ganho; se a venda voltar, ele é feito de novo.
  await supabase.from("deal_faturamento_cnpjs").delete().eq("deal_id", data.dealId);

  await supabase.from("deal_activities").insert({
    deal_id: data.dealId,
    tipo: "nota",
    descricao: `Venda desfeita — ${data.motivo}. O negócio voltou a aberto.`,
    author_id: userId,
  } as never);

  try {
    const { avisarFaturamentoVendaDesfeita } = await import("@/lib/faturamento/email-venda.server");
    await avisarFaturamentoVendaDesfeita(context, data.dealId, data.motivo);
  } catch (err) {
    console.error("[email-venda-desfeita]", err);
  }
  return { ok: true };
}

/**
 * A fila do executivo: o que ele combinou de fazer e ainda não fez, atrasado
 * primeiro. É a tela que substitui a planilha pessoal.
 */
export const minhaFilaComercial = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        executivoId: z.string().uuid().optional(),
        dias: z.number().int().min(1).max(60).default(7),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isManager } = await supabase.rpc("is_manager", { _user_id: userId });
    const alvo = isManager && data.executivoId ? data.executivoId : userId;

    const limite = new Date();
    limite.setHours(23, 59, 59, 999);
    limite.setDate(limite.getDate() + data.dias);

    const [{ data: comPasso }, { data: semPasso }] = await Promise.all([
      supabase
        .from("deals")
        .select(
          `id, nome, amount, proximo_passo, proximo_passo_em, stage_id, companies:company_id(nome)`,
        )
        .or(filtroDoResponsavel(alvo))
        .eq("status", "open")
        .not("proximo_passo_em", "is", null)
        .lte("proximo_passo_em", limite.toISOString())
        .order("proximo_passo_em"),
      // Negócio aberto sem próximo passo é o que some do radar.
      supabase
        .from("deals")
        .select(`id, nome, amount, stage_id, updated_at, companies:company_id(nome)`)
        .or(filtroDoResponsavel(alvo))
        .eq("status", "open")
        .is("congelado_ate", null)
        .is("proximo_passo_em", null)
        .order("updated_at", { ascending: true })
        .limit(20),
    ]);

    const agora = Date.now();
    return {
      isManager: !!isManager,
      alvo,
      fila: (comPasso ?? []).map((d) => ({
        id: d.id as string,
        nome: (d.nome as string) ?? "",
        empresa: (d.companies as { nome?: string } | null)?.nome ?? null,
        amount: Number(d.amount ?? 0),
        proximoPasso: (d.proximo_passo as string | null) ?? null,
        quando: d.proximo_passo_em as string,
        atrasado: new Date(d.proximo_passo_em as string).getTime() < agora,
      })),
      semProximoPasso: (semPasso ?? []).map((d) => ({
        id: d.id as string,
        nome: (d.nome as string) ?? "",
        empresa: (d.companies as { nome?: string } | null)?.nome ?? null,
        amount: Number(d.amount ?? 0),
        paradoDesde: d.updated_at as string,
      })),
    };
  });

export const MOTIVOS_CONGELAR = [
  "Orçamento previsto para mais adiante",
  "Decisão adiada pelo cliente",
  "Aguardando outro projeto ou evento do cliente",
  "Troca de gestão ou reestruturação no cliente",
] as const;

/**
 * Congela o negócio até uma data: o cliente decide depois do nosso ciclo
 * (orçamento do ano que vem, decisão adiada). Em vez de perda por tempo, o
 * negócio sai do funil ativo e da previsão, e volta sozinho na data, com o
 * próximo passo marcado e aviso para o executivo. `ate` null descongela agora.
 */
export const congelarNegocioSchema = z.object({
  dealId: z.string().uuid(),
  ate: z.string().date().nullable(),
  motivo: z.string().trim().min(3).max(300).optional(),
});

/** Núcleo de congelarNegocio: a mesma regra para a tela e para a assistente. */
export async function congelarNegocioNucleo(
  context: CtxNucleo,
  data: z.infer<typeof congelarNegocioSchema>,
) {
  const { supabase, userId } = context;
  const { data: atual, error: e1 } = await supabase
    .from("deals")
    .select("status, vezes_congelado")
    .eq("id", data.dealId)
    .maybeSingle();
  if (e1) throw new Error(e1.message);
  if (!atual) throw new Error("Negócio não encontrado");
  const a = atual as unknown as { status: string; vezes_congelado: number | null };
  if (a.status !== "open") throw new Error("Só dá para congelar negócio em aberto");
  const agora = new Date().toISOString();

  let patch: Record<string, unknown>;
  let nota: string;
  if (data.ate) {
    const hoje = new Date().toISOString().slice(0, 10);
    const limite = new Date(Date.now() + 548 * 864e5).toISOString().slice(0, 10);
    if (data.ate <= hoje) throw new Error("A data de retomada precisa ser depois de hoje");
    if (data.ate > limite) throw new Error("Congele por no máximo 18 meses");
    if (!data.motivo) throw new Error("Diga o motivo de congelar");
    const dataBr = data.ate.split("-").reverse().join("/");
    patch = {
      congelado_ate: data.ate,
      congelado_motivo: data.motivo,
      congelado_em: agora,
      congelado_por: userId,
      vezes_congelado: (a.vezes_congelado ?? 0) + 1,
      proximo_passo: `Retomar a negociação (congelado: ${data.motivo})`.slice(0, 500),
      proximo_passo_em: new Date(`${data.ate}T09:00:00-03:00`).toISOString(),
      updated_at: agora,
    };
    nota = `Negócio congelado até ${dataBr} — ${data.motivo}`;
  } else {
    patch = { congelado_ate: null, updated_at: agora };
    nota = "Negócio descongelado antes da data.";
  }
  const { error } = await supabase
    .from("deals")
    .update(patch as never)
    .eq("id", data.dealId);
  if (error) throw new Error(error.message);
  await supabase.from("deal_activities").insert({
    deal_id: data.dealId,
    tipo: "nota",
    descricao: nota,
    occurred_at: agora,
    author_id: userId,
  } as never);
  return { ok: true };
}

export const congelarNegocio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => congelarNegocioSchema.parse(d))
  .handler(async ({ data, context }) => congelarNegocioNucleo(context, data));

/** Texto literal para ilike (sem % e _ virarem curinga). */
const semCuringa = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Fontes que o executivo escolhe ao abrir um negócio por conta própria. */
export const FONTES_NEGOCIO_DO_EXECUTIVO = [
  "Prospecção do executivo",
  "Carteira ativa",
  "Carteira receptiva",
  "Relacionamento",
  "Indicação",
  "Evento",
  "Outro",
] as const;

export const CriarNegocioSchema = z
  .object({
    empresaId: z.string().uuid().nullable(),
    empresaNome: z.string().trim().max(200).default(""),
    tipoEmpresa: z.enum(["empresa", "pessoa_fisica", "consultoria"]).default("empresa"),
    contato: z
      .object({
        nome: z.string().trim().min(1).max(200),
        email: z.string().trim().toLowerCase().email().max(254).nullable(),
        telefone: z.string().trim().max(40).nullable(),
        cargo: z.string().trim().max(120).nullable(),
      })
      .nullable(),
    nome: z.string().trim().max(200).default(""),
    pipelineId: z.string().uuid().nullable(),
    /** Etapa escolhida (aberta, fora da Agenda). Vazio: a primeira etapa depois da Agenda. */
    etapaId: z.string().uuid().nullable().default(null),
    valor: z.number().min(0).max(100_000_000).default(0),
    produtos: z.string().trim().max(1000).nullable(),
    fonte: z.string().trim().max(120).nullable(),
    executivoId: z.string().uuid().nullable(),
    proximoPasso: z.string().trim().max(300).nullable(),
    proximoPassoEm: z.string().datetime().nullable(),
    /** Contatos que já existem na empresa e entram no negócio. */
    contatosIds: z.array(z.string().uuid()).max(100).default([]),
    /** Qual deles é o principal (sem contato novo). Padrão: o primeiro. */
    principalId: z.string().uuid().nullable().default(null),
    /**
     * Itens de catálogo. O formulário exige ao menos um; a assistente ainda
     * pode abrir o negócio e gravar os itens no passo seguinte.
     */
    itens: z
      .array(
        z.object({
          product_id: z.string().uuid().nullable(),
          nome: z.string().trim().min(1).max(160),
          quantidade: z.number().min(0.01).max(1_000_000),
          valor_unitario: z.number().min(0).max(100_000_000),
          desconto_tipo: z.enum(["pct", "valor"]).default("pct"),
          desconto: z.number().min(0).max(100_000_000).default(0),
          recorrencia: z.enum(["unico", "mensal", "anual"]).default("unico"),
        }),
      )
      .max(60)
      .default([]),
    valorImpostos: z.number().min(0).max(100_000_000).nullable().default(null),
  })
  .refine((d) => d.empresaId || d.empresaNome, "Escolha ou digite a empresa");
export type CriarNegocioInput = z.infer<typeof CriarNegocioSchema>;

/** Núcleo (também usado pela assistente, com o acesso de quem pede). */
export async function criarNegocioNucleo(
  supabase: SupabaseClient,
  userId: string,
  data: CriarNegocioInput,
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: pode } = await db.rpc("is_manager", { _user_id: userId });
  const { data: comercial } = await db.rpc("has_team", { _user_id: userId, _team: "comercial" });
  if (!pode && !comercial) throw new Error("Só o comercial abre negócio");
  // Só a gestão abre negócio no nome de outra pessoa.
  const executivo = pode && data.executivoId ? data.executivoId : userId;

  // Empresa: a escolhida ou uma nova (sem duplicar pelo nome exato).
  let companyId = data.empresaId;
  if (!companyId) {
    const { data: mesma } = await db
      .from("companies")
      .select("id")
      .ilike("nome", semCuringa(data.empresaNome))
      .limit(1)
      .maybeSingle();
    if (mesma) companyId = (mesma as { id: string }).id;
    else {
      const { data: nova, error } = await db
        .from("companies")
        .insert({
          nome: data.empresaNome,
          tipo_lead: data.tipoEmpresa,
          owner_user_id: executivo,
          provenance: { origem: "negocio_do_executivo" },
        })
        .select("id")
        .single();
      if (error) throw new Error(`Empresa: ${error.message}`);
      companyId = (nova as { id: string }).id;
    }
  }
  const { data: empresa } = await db.from("companies").select("nome").eq("id", companyId).single();
  const nomeEmpresa = (empresa as { nome: string } | null)?.nome ?? data.empresaNome;
  const nomeNegocio = nomeDoNovoNegocio(data.nome, data.itens[0]?.nome ?? "", nomeEmpresa);

  // Contato: o de mesmo e-mail, se já existe; senão, um novo na empresa.
  let contactId: string | null = null;
  if (data.contato) {
    const c = data.contato;
    if (c.email) {
      const { data: existe } = await db
        .from("contacts")
        .select("id, company_id")
        .ilike("email", semCuringa(c.email))
        .limit(1)
        .maybeSingle();
      if (existe) {
        contactId = (existe as { id: string }).id;
        if (!(existe as { company_id: string | null }).company_id)
          await db.from("contacts").update({ company_id: companyId }).eq("id", contactId);
      }
    }
    if (!contactId) {
      const { data: novo, error } = await db
        .from("contacts")
        .insert({
          nome: c.nome,
          email: c.email,
          emails: c.email ? [c.email] : [],
          telefone: c.telefone,
          phones: c.telefone ? [c.telefone] : [],
          cargo: c.cargo,
          company_id: companyId,
          provenance: { origem: "negocio_do_executivo" },
        })
        .select("id")
        .single();
      if (error) throw new Error(`Contato: ${error.message}`);
      contactId = (novo as { id: string }).id;
    }
    await db
      .from("company_contacts")
      .upsert(
        { company_id: companyId, contact_id: contactId, principal: true },
        { onConflict: "company_id,contact_id", ignoreDuplicates: true },
      );
  }

  // Funil: o escolhido ou Novos Negócios; entra na primeira etapa aberta.
  let pipelineId = data.pipelineId;
  if (!pipelineId) {
    const { data: p } = await db
      .from("pipelines")
      .select("id")
      .eq("slug", "novos-negocios")
      .maybeSingle();
    pipelineId = (p as { id: string } | null)?.id ?? null;
  }
  if (!pipelineId) throw new Error("Funil não encontrado");
  // Negócio do executivo começa depois da fase Agenda: a Agenda é a reunião
  // marcada pela SDR (regra de 09/12/2026), não um negócio criado à mão.
  const { data: abertas } = await db
    .from("pipeline_stages")
    .select("id, slug")
    .eq("pipeline_id", pipelineId)
    .eq("kind", "open")
    .order("ordem");
  const { ehFaseAgenda } = await import("@/lib/comercial/agenda");
  const listaAbertas = (abertas ?? []) as Array<{ id: string; slug: string | null }>;
  // A pessoa pode escolher a etapa (21/12/2026), menos a Agenda, que é da SDR.
  const escolhida = data.etapaId
    ? listaAbertas.find((e) => e.id === data.etapaId && !ehFaseAgenda(e.slug))
    : undefined;
  if (data.etapaId && !escolhida) throw new Error("Essa etapa não é deste funil");
  const etapa =
    escolhida ?? listaAbertas.find((e) => !ehFaseAgenda(e.slug)) ?? listaAbertas[0] ?? null;
  const { count: ganhos } = await db
    .from("deals")
    .select("id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .eq("status", "won");

  const { data: negocio, error } = await db
    .from("deals")
    .insert({
      nome: nomeNegocio,
      company_id: companyId,
      contact_id: contactId,
      pipeline_id: pipelineId,
      stage_id: (etapa as { id: string } | null)?.id ?? null,
      status: "open",
      amount: data.itens.length ? totalItens(data.itens) : data.valor,
      executivo_user_id: executivo,
      owner_user_id: executivo,
      fonte: data.fonte || "Prospecção do executivo",
      tipo_venda: (ganhos ?? 0) > 0 ? "Recompra" : "Cliente novo",
      produtos_texto: data.itens.length
        ? data.itens.map((i) => `${i.quantidade}× ${i.nome}`).join(", ")
        : data.produtos,
      proximo_passo: data.proximoPasso,
      proximo_passo_em: data.proximoPassoEm,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const dealId = (negocio as { id: string }).id;

  /*
   * Contatos da empresa escolhidos no formulário (só os que são mesmo da
   * empresa). O principal é o contato novo, se houver; senão o marcado como
   * principal, ou o primeiro da lista. Ele também vai para deals.contact_id.
   */
  let escolhidos: string[] = [];
  if (data.contatosIds.length) {
    const ids = [...new Set(data.contatosIds)];
    const [diretos, vinculados] = await Promise.all([
      db.from("contacts").select("id").in("id", ids).eq("company_id", companyId),
      db
        .from("company_contacts")
        .select("contact_id")
        .eq("company_id", companyId)
        .in("contact_id", ids),
    ]);
    const daEmpresa = new Set<string>([
      ...((diretos.data ?? []) as Array<{ id: string }>).map((c) => c.id),
      ...((vinculados.data ?? []) as Array<{ contact_id: string }>).map((c) => c.contact_id),
    ]);
    escolhidos = ids.filter((id) => daEmpresa.has(id) && id !== contactId);
  }
  const principal =
    contactId ??
    (data.principalId && escolhidos.includes(data.principalId)
      ? data.principalId
      : (escolhidos[0] ?? null));
  const vinculos = [...(contactId ? [contactId] : []), ...escolhidos].map((id) => ({
    deal_id: dealId,
    contact_id: id,
    principal: id === principal,
  }));
  if (vinculos.length)
    await db
      .from("deal_contacts")
      .upsert(vinculos, { onConflict: "deal_id,contact_id", ignoreDuplicates: true });
  if (principal && principal !== contactId)
    await db.from("deals").update({ contact_id: principal }).eq("id", dealId);
  await db.from("deal_activities").insert({
    deal_id: dealId,
    tipo: "nota",
    descricao: "Negócio aberto pelo executivo no Compass.",
    author_id: userId,
    occurred_at: new Date().toISOString(),
  });
  if (executivo !== userId)
    await notificar(db as Db, userId, {
      para: [executivo],
      tipo: "mencao",
      titulo: `Novo negócio para você: ${nomeNegocio}`,
      corpo: "Aberto pela gestão comercial.",
      link: `/negocio/${dealId}`,
      dealId,
    });
  // Itens pelo mesmo núcleo da ficha (preço de tabela travado para quem não é gestão/financeiro).
  let itensErro: string | null = null;
  if (data.itens.length) {
    try {
      const payload = SalvarItensSchema.parse({
        dealId,
        itens: data.itens,
        valorImpostos: data.valorImpostos,
      });
      await salvarItensNucleo(supabase, payload, userId);
    } catch (e) {
      itensErro = e instanceof Error ? e.message : "Erro ao salvar os itens";
    }
  }
  return { dealId, itensErro };
}

/**
 * O executivo abre um negócio do zero (prospecção própria, indicação, evento),
 * sem depender do SDR, do CS ou do RD. É o que libera a proposta: ela só nasce
 * de um negócio. Mesma forma do negócio que nasce na passagem do SDR
 * (passar_lead_para_executivo): funil, primeira etapa aberta, Cliente novo ou
 * Recompra, contato principal e uma nota no histórico.
 */
export const criarNegocio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => CriarNegocioSchema.parse(d))
  .handler(async ({ data, context }) =>
    criarNegocioNucleo(context.supabase as unknown as SupabaseClient, context.userId, data),
  );

/** O que o formulário de novo negócio precisa: funis, executivos e se é gestão. */
export const opcoesNovoNegocio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabase as any;
    const [{ data: isManager }, { data: pipelines }, { data: etapasAbertas }] = await Promise.all([
      db.rpc("is_manager", { _user_id: userId }),
      db.from("pipelines").select("id, nome, slug").eq("ativo", true).order("ordem"),
      db
        .from("pipeline_stages")
        .select("id, pipeline_id, nome, slug, ordem")
        .eq("kind", "open")
        .order("ordem"),
    ]);
    // Etapas que o "Novo negócio" oferece: abertas e fora da Agenda (que é da SDR).
    const { ehFaseAgenda } = await import("@/lib/comercial/agenda");
    const etapas = (
      (etapasAbertas ?? []) as Array<{
        id: string;
        pipeline_id: string;
        nome: string;
        slug: string | null;
      }>
    )
      .filter((e) => !ehFaseAgenda(e.slug))
      .map((e) => ({ id: e.id, pipelineId: e.pipeline_id, nome: e.nome }));
    let executivos: Array<{ id: string; nome: string }> = [];
    if (isManager) {
      const { executivosDeNegocio } = await import("@/lib/sdr/executivos-da-agenda");
      const ids = [...new Set([...(await executivosDeNegocio(db)), userId])];
      const { data } = await db.from("profiles").select("id, full_name, email").in("id", ids);
      executivos = (
        (data ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>
      )
        .map((p) => ({ id: p.id, nome: p.full_name || p.email || p.id }))
        .sort((a, b) => a.nome.localeCompare(b.nome));
    }
    return {
      isManager: !!isManager,
      meuId: userId,
      pipelines: (pipelines ?? []) as Array<{ id: string; nome: string; slug: string }>,
      etapas,
      executivos,
      /** Time Administrativo ou super_admin. Gestão e Trainers não entram. */
      podeMudarValorUnitario: await usuarioPodeMudarValorUnitario(supabase, userId),
    };
  });

/**
 * Contatos da empresa para o "Novo negócio": os do CRM ligados à empresa
 * (contacts.company_id ou company_contacts), com cargo, e-mail e telefone, e
 * em quantos negócios cada um já esteve.
 */
export const contatosDaEmpresaParaNegocio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ companyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = context.supabase as any;
    const { data: ligados } = await db
      .from("company_contacts")
      .select("contact_id")
      .eq("company_id", data.companyId)
      .limit(1000);
    const extras = ((ligados ?? []) as Array<{ contact_id: string }>).map((l) => l.contact_id);
    const campos = "id, nome, cargo, email, telefone, analista_pda, ativo";
    const [diretos, porVinculo] = await Promise.all([
      db.from("contacts").select(campos).eq("company_id", data.companyId).limit(1000),
      extras.length
        ? db.from("contacts").select(campos).in("id", extras.slice(0, 500))
        : { data: [] },
    ]);
    const porId = new Map<string, Record<string, unknown>>();
    for (const c of [...(diretos.data ?? []), ...(porVinculo.data ?? [])] as Array<
      Record<string, unknown>
    >)
      if (c.ativo !== false) porId.set(String(c.id), c);
    const ids = [...porId.keys()];
    const emNegocios = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 150) {
      const { data: dc } = await db
        .from("deal_contacts")
        .select("contact_id")
        .in("contact_id", ids.slice(i, i + 150));
      for (const r of (dc ?? []) as Array<{ contact_id: string }>)
        emNegocios.set(r.contact_id, (emNegocios.get(r.contact_id) ?? 0) + 1);
    }
    return [...porId.values()]
      .map((c) => ({
        id: String(c.id),
        nome: String(c.nome ?? "Sem nome"),
        cargo: (c.cargo as string | null) ?? null,
        email: (c.email as string | null) ?? null,
        telefone: (c.telefone as string | null) ?? null,
        analistaPda: c.analista_pda === true,
        negocios: emNegocios.get(String(c.id)) ?? 0,
      }))
      .sort((a, b) => b.negocios - a.negocios || a.nome.localeCompare(b.nome, "pt-BR"));
  });

/**
 * Traz do RD o histórico (anotações e tarefas) do negócio e do card de SDR que
 * gerou a agenda. Roda ao abrir o negócio, no máximo a cada 12 horas por
 * negócio: agenda nova chegava ao Compass sem o que foi registrado no RD.
 */
export const atualizarHistoricoRdDoNegocio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dealId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // Só quem enxerga o negócio dispara a busca.
    const { data: deal } = await context.supabase
      .from("deals")
      .select("id, rd_deal_id, rd_historico_em")
      .eq("id", data.dealId)
      .maybeSingle();
    if (!deal || !deal.rd_deal_id) return { gravadas: 0, pulou: true };
    const ultima = deal.rd_historico_em ? Date.parse(String(deal.rd_historico_em)) : 0;
    if (Date.now() - ultima < 12 * 3600_000) return { gravadas: 0, pulou: true };
    const { puxarHistoricoRdDoNegocio } = await import("@/lib/rd/historico-do-negocio.server");
    const r = await puxarHistoricoRdDoNegocio(data.dealId);
    return { gravadas: r.gravadas, pulou: false };
  });

/** Funis comerciais para onde um negócio pode ir (os que têm etapa de venda). */
export const funisDoNegocio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = context.supabase as any;
    const [{ data: pipelines }, { data: ganhos }] = await Promise.all([
      db.from("pipelines").select("id, nome").eq("ativo", true).order("ordem"),
      db.from("pipeline_stages").select("pipeline_id").eq("kind", "won"),
    ]);
    const comVenda = new Set(
      ((ganhos ?? []) as Array<{ pipeline_id: string }>).map((e) => e.pipeline_id),
    );
    return ((pipelines ?? []) as Array<{ id: string; nome: string }>).filter((p) =>
      comVenda.has(p.id),
    );
  });

/**
 * Troca o funil do negócio (ex.: entrou em Novos Negócios e é recompra). A
 * etapa vai para a equivalente no novo funil, o tipo de venda acompanha e os
 * três campos ficam marcados como manuais, para a releitura do RD não desfazer.
 */
export const trocarFunilDoNegocio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ dealId: z.string().uuid(), pipelineId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { etapaNoNovoFunil, tipoDeVendaDoFunil } = await import("@/lib/comercial/trocar-funil");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = context.supabase as any;
    const { data: negocio } = await db
      .from("deals")
      .select("id, status, pipeline_id, stage_id, tipo_venda, provenance")
      .eq("id", data.dealId)
      .maybeSingle();
    if (!negocio) throw new Error("Negócio não encontrado");
    if (negocio.pipeline_id === data.pipelineId) return { ok: true, mudou: false };
    const [{ data: funis }, { data: etapas }] = await Promise.all([
      db.from("pipelines").select("id, nome").in("id", [negocio.pipeline_id, data.pipelineId]),
      db
        .from("pipeline_stages")
        .select("id, pipeline_id, nome, slug, ordem, kind")
        .in("pipeline_id", [negocio.pipeline_id, data.pipelineId]),
    ]);
    const nomeDoFunil = (id: string | null) =>
      ((funis ?? []) as Array<{ id: string; nome: string }>).find((f) => f.id === id)?.nome ?? "—";
    const todas = (etapas ?? []) as Array<{
      id: string;
      pipeline_id: string;
      nome: string;
      slug: string | null;
      ordem: number;
      kind: string;
    }>;
    const destino = todas.filter((e) => e.pipeline_id === data.pipelineId);
    if (!destino.some((e) => e.kind === "won")) throw new Error("Este funil não é de vendas");
    const atual = todas.find((e) => e.id === negocio.stage_id) ?? null;
    const nova = etapaNoNovoFunil(String(negocio.status), atual, destino);
    if (!nova) throw new Error("O funil de destino não tem etapa para este negócio");
    const tipo = tipoDeVendaDoFunil(nomeDoFunil(data.pipelineId), negocio.tipo_venda ?? null);
    const provenance = {
      ...((negocio.provenance as Record<string, unknown> | null) ?? {}),
      pipeline_id: "manual",
      stage_id: "manual",
      tipo_venda: "manual",
    };
    const { data: gravado, error } = await db
      .from("deals")
      .update({
        pipeline_id: data.pipelineId,
        stage_id: nova.id,
        tipo_venda: tipo,
        provenance,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.dealId)
      .select("id");
    if (error) throw new Error(error.message);
    if (!gravado?.length) throw new Error("Você não tem permissão para mudar este negócio");
    await db.from("deal_activities").insert({
      deal_id: data.dealId,
      tipo: "nota",
      descricao: `Funil alterado: ${nomeDoFunil(negocio.pipeline_id)} → ${nomeDoFunil(data.pipelineId)} (etapa ${nova.nome}).`,
      author_id: context.userId,
      occurred_at: new Date().toISOString(),
    });
    return { ok: true, mudou: true };
  });
