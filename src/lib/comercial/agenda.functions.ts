import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  MOTIVO_AGENDA_SEM_OPORTUNIDADE,
  MOTIVO_NO_SHOW,
  RESULTADOS_AGENDA,
  ROTULO_RESULTADO_AGENDA,
  ehFaseAgenda,
  etapaDaOportunidade,
  etapaDePerda,
  precisaTemperatura,
} from "./agenda";

/* A regra da fase Agenda está em agenda.ts. Aqui só se lê e grava. */

const solto = (s: unknown) => s as SupabaseClient;

/** BANT do lead (jsonb livre) em linhas "Chave: valor". */
function bantEmTexto(v: unknown): string | null {
  if (!v || typeof v !== "object") return typeof v === "string" && v.trim() ? v : null;
  const linhas = Object.entries(v as Record<string, unknown>)
    .map(([k, x]) => {
      const val =
        x && typeof x === "object"
          ? Object.values(x as Record<string, unknown>)
              .filter((y) => typeof y === "string" || typeof y === "number")
              .join(" · ")
          : String(x ?? "");
      return val.trim() ? `${k}: ${val}` : null;
    })
    .filter(Boolean);
  return linhas.length ? linhas.join("\n") : null;
}

type Etapa = { id: string; slug: string | null; ordem: number | null; nome: string | null };

/** O lead da agenda: o ligado ao negócio; sem ele, o agendado mais novo da mesma empresa. */
export async function leadDaAgenda(
  db: SupabaseClient,
  deal: { id: string; company_id: string | null },
): Promise<{ id: string; assigned_to: string | null; name: string | null } | null> {
  const { data: ligado } = await db
    .from("leads")
    .select("id, assigned_to, name")
    .eq("deal_id", deal.id)
    .order("meeting_at", { ascending: false, nullsFirst: false })
    .limit(1);
  const l = (
    (ligado ?? []) as Array<{ id: string; assigned_to: string | null; name: string | null }>
  )[0];
  if (l) return l;
  if (!deal.company_id) return null;
  const { data: agendado } = await db
    .from("stages")
    .select("id")
    .eq("slug", "agendado")
    .maybeSingle();
  const { data: daEmpresa } = await db
    .from("leads")
    .select("id, assigned_to, name")
    .eq("company_id", deal.company_id)
    .eq("stage_id", (agendado as { id: string } | null)?.id ?? "")
    .order("created_at", { ascending: false })
    .limit(1);
  return (
    (
      (daEmpresa ?? []) as Array<{ id: string; assigned_to: string | null; name: string | null }>
    )[0] ?? null
  );
}

/**
 * O que a página do negócio precisa para a fase Agenda: se está nela, as
 * temperaturas e o contexto da qualificação da SDR (o lead que virou agenda).
 */
export const getAgendaDoNegocio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dealId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const { data: deal } = await db
      .from("deals")
      .select(
        "id, status, company_id, stage_id, sdr_user_id, reuniao_em, temperatura, status_reuniao, lost_reason",
      )
      .eq("id", data.dealId)
      .maybeSingle();
    if (!deal) return null;
    const d = deal as {
      id: string;
      status: string;
      company_id: string | null;
      stage_id: string | null;
      sdr_user_id: string | null;
      reuniao_em: string | null;
      temperatura: string | null;
      status_reuniao: string | null;
      lost_reason: string | null;
    };
    const { data: etapa } = d.stage_id
      ? await db.from("pipeline_stages").select("slug").eq("id", d.stage_id).maybeSingle()
      : { data: null };
    const naAgenda = d.status === "open" && ehFaseAgenda((etapa as { slug: string } | null)?.slug);

    const { temperaturasDe } = await import("@/lib/sdr/metas-qualificacao.functions");
    const { TEMPERATURAS_PADRAO } = await import("@/lib/sdr/metas-qualificacao");
    const temps = (await temperaturasDe(db as never)).filter((t) => t.ativa);

    const lead = await leadDaAgenda(db, d);
    let qualificacao = null as null | {
      leadId: string | null;
      nome: string | null;
      cargo: string | null;
      empresa: string | null;
      dor: string | null;
      proximaAcao: string | null;
      bant: string | null;
      resumoWhatsapp: string | null;
      /** O que a SDR escreveu: a anotação da agenda no negócio e as notas do lead. */
      itens: Array<{ em: string; tipo: string; texto: string; autor: string | null }>;
    };
    const vazio = { data: [] as unknown[] };
    const [{ data: l }, notas, interacoes, conversa, notasDoNegocio, { data: perfis }] =
      await Promise.all([
        lead
          ? db
              .from("leads")
              .select(
                "id, name, position, company_name, probable_pain, next_action, bant, meeting_handoff, meeting_invite_sent_at, assigned_to",
              )
              .eq("id", lead.id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        lead
          ? db
              .from("lead_notes")
              .select("content, created_at, author_id")
              .eq("lead_id", lead.id)
              .order("created_at", { ascending: false })
              .limit(20)
          : Promise.resolve(vazio),
        // Só anotações escritas (os toques da cadência ficam no lead).
        lead
          ? db
              .from("lead_interactions")
              .select("type, content, created_at, author_id")
              .eq("lead_id", lead.id)
              .in("type", ["note", "nota", "rd_note"])
              .order("created_at", { ascending: false })
              .limit(20)
          : Promise.resolve(vazio),
        lead
          ? db
              .from("whatsapp_conversations")
              .select("ai_summary")
              .eq("lead_id", lead.id)
              .not("ai_summary", "is", null)
              .order("last_message_at", { ascending: false })
              .limit(1)
          : Promise.resolve(vazio),
        // A anotação que a SDR deixa no negócio ao marcar a agenda (como era no RD).
        d.sdr_user_id
          ? db
              .from("deal_activities")
              .select("descricao, occurred_at, author_id")
              .eq("deal_id", d.id)
              .eq("tipo", "nota")
              .eq("author_id", d.sdr_user_id)
              .order("occurred_at", { ascending: false })
              .limit(20)
          : Promise.resolve(vazio),
        db.from("profiles").select("id, full_name"),
      ]);
    const nome = new Map(
      ((perfis ?? []) as Array<{ id: string; full_name: string | null }>).map((p) => [
        p.id,
        p.full_name,
      ]),
    );
    const autor = (id: string | null) => (id ? (nome.get(id) ?? null) : null);
    const itens = [
      ...((notasDoNegocio.data ?? []) as Array<Record<string, string | null>>).map((n) => ({
        em: String(n.occurred_at),
        tipo: "No negócio",
        texto: String(n.descricao ?? ""),
        autor: autor(n.author_id),
      })),
      ...((notas.data ?? []) as Array<Record<string, string | null>>).map((n) => ({
        em: String(n.created_at),
        tipo: "No lead",
        texto: String(n.content ?? ""),
        autor: autor(n.author_id),
      })),
      ...((interacoes.data ?? []) as Array<Record<string, string | null>>).map((i) => ({
        em: String(i.created_at),
        tipo: i.type === "rd_note" ? "Do RD" : "No lead",
        texto: String(i.content ?? ""),
        autor: autor(i.author_id),
      })),
    ]
      .filter((x) => x.texto.trim())
      .sort((a, b) => b.em.localeCompare(a.em))
      .slice(0, 20);
    const ll = l as Record<string, unknown> | null;
    if (lead || itens.length) {
      qualificacao = {
        leadId: lead?.id ?? null,
        nome: (ll?.name as string | null) ?? lead?.name ?? null,
        cargo: (ll?.position as string | null) ?? null,
        empresa: (ll?.company_name as string | null) ?? null,
        dor: (ll?.probable_pain as string | null) ?? null,
        proximaAcao: (ll?.next_action as string | null) ?? null,
        bant: bantEmTexto(ll?.bant),
        resumoWhatsapp:
          ((conversa.data ?? []) as Array<{ ai_summary: string | null }>)[0]?.ai_summary ?? null,
        itens,
      };
    }

    /*
     * Passada de bastão: o briefing que a SDR mandou no e-mail do executivo
     * junto com o convite (leads.meeting_handoff). Fica fixa no topo do
     * negócio (pedido do Douglas/Talita, 21/12/2026).
     */
    const textoBastao = ((ll?.meeting_handoff as string | null) ?? "").trim();
    const passadaDeBastao = textoBastao
      ? {
          texto: textoBastao,
          enviadaEm: (ll?.meeting_invite_sent_at as string | null) ?? null,
          sdr: autor((ll?.assigned_to as string | null) ?? d.sdr_user_id),
          leadId: lead?.id ?? null,
        }
      : null;

    return {
      naAgenda,
      passadaDeBastao,
      reuniaoEm: d.reuniao_em,
      temperatura: d.temperatura,
      statusReuniao: d.status_reuniao,
      motivoFechamento: d.lost_reason,
      temperaturas: temps.length ? temps : TEMPERATURAS_PADRAO,
      qualificacao,
    };
  });

/** O executivo registra o resultado da agenda (ver agenda.ts). */
export const registrarResultadoDaAgenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        dealId: z.string().uuid(),
        resultado: z.enum(RESULTADOS_AGENDA),
        temperatura: z.string().max(40).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const { userId } = context;
    const { data: deal, error } = await db
      .from("deals")
      .select(
        "id, nome, status, company_id, pipeline_id, stage_id, sdr_user_id, executivo_user_id, owner_user_id",
      )
      .eq("id", data.dealId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!deal) throw new Error("Negócio não encontrado");
    const d = deal as {
      id: string;
      nome: string | null;
      status: string;
      company_id: string | null;
      pipeline_id: string | null;
      stage_id: string | null;
      sdr_user_id: string | null;
      executivo_user_id: string | null;
      owner_user_id: string | null;
    };
    const { data: etapasRaw } = await db
      .from("pipeline_stages")
      .select("id, slug, ordem, nome")
      .eq("pipeline_id", d.pipeline_id ?? "");
    const etapas = (etapasRaw ?? []) as Etapa[];
    const atual = etapas.find((e) => e.id === d.stage_id);
    if (d.status !== "open" || !ehFaseAgenda(atual?.slug))
      throw new Error("Este negócio não está na fase Agenda.");

    const { temperaturasDe } = await import("@/lib/sdr/metas-qualificacao.functions");
    const { TEMPERATURAS_PADRAO } = await import("@/lib/sdr/metas-qualificacao");
    const temps = (await temperaturasDe(db as never)).filter((t) => t.ativa);
    const lista = temps.length ? temps : TEMPERATURAS_PADRAO;
    const temp = precisaTemperatura(data.resultado) ? (data.temperatura ?? null) : null;
    if (precisaTemperatura(data.resultado) && !lista.some((t) => t.slug === temp))
      throw new Error("Escolha a temperatura da reunião.");

    const agora = new Date().toISOString();
    let patch: Record<string, unknown>;
    if (data.resultado === "oportunidade") {
      const prox = etapaDaOportunidade(etapas);
      if (!prox) throw new Error("O funil não tem etapa depois da Agenda.");
      patch = { stage_id: prox.id, temperatura: temp, status_reuniao: "realizada" };
    } else {
      const perda = etapaDePerda(etapas);
      patch = {
        status: "lost",
        lost_reason: data.resultado === "no_show" ? MOTIVO_NO_SHOW : MOTIVO_AGENDA_SEM_OPORTUNIDADE,
        closed_at: agora,
        status_reuniao: data.resultado === "no_show" ? "no_show" : "realizada",
        proximo_passo: null,
        proximo_passo_em: null,
        ...(temp ? { temperatura: temp } : {}),
        ...(perda ? { stage_id: perda.id } : {}),
      };
    }
    const { data: feito, error: errUp } = await db
      .from("deals")
      .update({ ...patch, updated_at: agora } as never)
      .eq("id", d.id)
      .select("id");
    if (errUp) throw new Error(errUp.message.replace(/^.*ERROR:\s*/, ""));
    if (!feito?.length) throw new Error("Sem permissão para mexer neste negócio.");

    // O lead da agenda: resultado da reunião e, no no-show, de volta para a SDR.
    const lead = await leadDaAgenda(db, d);
    let leadErro: string | null = null;
    if (lead) {
      const leadPatch: Record<string, unknown> = {
        meeting_resultado: data.resultado === "no_show" ? "no_show" : "realizada",
        meeting_temperatura: temp,
        meeting_realizada_em: agora,
        meeting_qualificada_por: userId,
      };
      if (data.resultado === "no_show") {
        const { data: ns } = await db
          .from("stages")
          .select("id")
          .eq("slug", "no_show")
          .maybeSingle();
        if (ns) leadPatch.stage_id = (ns as { id: string }).id;
      }
      const { data: atualLead } = await db
        .from("leads")
        .select("deal_id, executivo_id")
        .eq("id", lead.id)
        .maybeSingle();
      const al = atualLead as { deal_id: string | null; executivo_id: string | null } | null;
      if (!al?.deal_id) leadPatch.deal_id = d.id;
      // Agenda vinda do RD chega sem executivo no lead; sem ele o banco não
      // aceita a temperatura e a agenda qualificada não conta na meta da SDR.
      const doNegocio = d.executivo_user_id ?? d.owner_user_id;
      if (!al?.executivo_id && doNegocio === userId) leadPatch.executivo_id = userId;
      const { error: errLead } = await db.from("leads").update(leadPatch).eq("id", lead.id);
      if (errLead) leadErro = errLead.message.replace(/^.*ERROR:\s*/, "");
    }

    const rotuloTemp = temp ? (lista.find((t) => t.slug === temp)?.rotulo ?? temp) : null;
    await db.from("deal_activities").insert({
      deal_id: d.id,
      tipo: "reuniao",
      descricao: `Resultado da agenda: ${ROTULO_RESULTADO_AGENDA[data.resultado]}${rotuloTemp ? ` · ${rotuloTemp}` : ""}.`,
      author_id: userId,
      occurred_at: agora,
    } as never);

    // No-show: a SDR é avisada (sino e e-mail) para remarcar.
    const sdr = lead?.assigned_to ?? d.sdr_user_id;
    if (data.resultado === "no_show" && sdr) {
      const { notificar } = await import("@/lib/notificacoes.server");
      await notificar(context.supabase as never, userId, {
        para: [sdr],
        tipo: "mencao",
        titulo: `No-show: ${lead?.name ?? d.nome ?? "agenda"} — remarcar`,
        corpo: `A reunião de ${d.nome ?? "agenda"} não aconteceu (no-show). O lead voltou para a etapa No-show do seu funil para você tentar remarcar. Ao remarcar, a mesma agenda volta para o executivo.`,
        link: lead ? `/lead/${lead.id}` : `/negocio/${d.id}`,
        dealId: d.id,
      }).catch(() => undefined);
    }
    return { ok: true, leadErro };
  });

/**
 * Remarcação depois de no-show: a agenda fechada como No-show volta para a
 * fase Agenda (a mesma, com o histórico), em vez de nascer outra.
 */
export async function reabrirAgendaDoNoShow(
  db: SupabaseClient,
  leadId: string,
): Promise<string | null> {
  const { data: lead } = await db
    .from("leads")
    .select("deal_id, meeting_at")
    .eq("id", leadId)
    .maybeSingle();
  const l = lead as { deal_id: string | null; meeting_at: string | null } | null;
  if (!l?.deal_id) return null;
  const { data: deal } = await db
    .from("deals")
    .select("id, status, lost_reason, pipeline_id")
    .eq("id", l.deal_id)
    .maybeSingle();
  const d = deal as {
    id: string;
    status: string;
    lost_reason: string | null;
    pipeline_id: string | null;
  } | null;
  if (!d || d.status !== "lost" || d.lost_reason !== MOTIVO_NO_SHOW) return null;
  const { data: etapas } = await db
    .from("pipeline_stages")
    .select("id, slug")
    .eq("pipeline_id", d.pipeline_id ?? "");
  const agenda = ((etapas ?? []) as Array<{ id: string; slug: string | null }>).find((e) =>
    ehFaseAgenda(e.slug),
  );
  await db
    .from("deals")
    .update({
      status: "open",
      lost_reason: null,
      closed_at: null,
      status_reuniao: null,
      reuniao_em: l.meeting_at,
      ...(agenda ? { stage_id: agenda.id } : {}),
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", d.id);
  await db.from("deal_activities").insert({
    deal_id: d.id,
    tipo: "reuniao",
    descricao: `Agenda remarcada depois do no-show${l.meeting_at ? ` para ${new Date(l.meeting_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}` : ""}.`,
  } as never);
  return d.id;
}

/** Agendas abertas da empresa: o "Novo negócio" sugere usar a agenda em vez de duplicar. */
export const agendasAbertasDaEmpresa = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ companyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const { data: deals } = await db
      .from("deals")
      .select("id, nome, reuniao_em, stage_id, pipeline_stages:stage_id(slug, nome)")
      .eq("company_id", data.companyId)
      .eq("status", "open")
      .is("absorvido_por", null)
      .is("arquivado_em", null)
      .order("created_at", { ascending: false })
      .limit(20);
    // Todos os negócios abertos; `agenda` marca os que estão na fase de agenda
    // (o negócio que a SDR abriu), que é onde o executivo segue e cria a proposta.
    return (
      (deals ?? []) as unknown as Array<{
        id: string;
        nome: string | null;
        reuniao_em: string | null;
        pipeline_stages: { slug: string | null; nome: string | null } | null;
      }>
    ).map((d) => ({
      id: d.id,
      nome: d.nome,
      reuniaoEm: d.reuniao_em,
      etapa: d.pipeline_stages?.nome ?? null,
      agenda: ehFaseAgenda(d.pipeline_stages?.slug),
    }));
  });
