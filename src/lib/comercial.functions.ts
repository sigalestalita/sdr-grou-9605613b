import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { responsavelDoNegocio, type ComResponsavel } from "@/lib/comercial/responsavel";
import { carregarNegociosDoFunil, type PedidoDeals } from "@/lib/comercial/pipeline-lista";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { somarDiasIso } from "@/lib/comercial/filtros-pipeline";
import { inicioDoDiaSP } from "@/lib/datas-sp";
import {
  DIAS_MAXIMO,
  diaIsoValido,
  diasInclusivos,
  granularidadeDoPeriodo,
  recortarNoPeriodo,
  serieNoPeriodo,
} from "@/lib/comercial/periodo-analise";
import { mesDe, type Meta, type Realizado } from "@/lib/comercial/metas";
import { acrescentarPorId } from "@/lib/comercial/pagina";
import {
  comMetaDoAno,
  ehSicredi,
  ESCOPO_LABEL,
  ESCOPOS_DE_META,
  linhaDaVenda,
  linhaDoEscopo,
  LINHA_LABEL,
  linhasDaPessoa,
  META_DO_TIME,
  metaDaEmpresaNoAno,
  type ConfigDaMeta,
} from "@/lib/comercial/linhas-de-meta";
import { tipoDoNegocio } from "@/lib/comercial/tipo-do-negocio";
import { emLotes } from "@/lib/paginar.server";

/*
 * Módulo Comercial — leitura dos negócios, do funil e das metas.
 *
 * Roda sobre o esquema que a migração do RD já alimenta (companies, deals,
 * pipelines, pipeline_stages). O corte de venda ganha segue o que a gestora
 * definiu: vale a ordem de compra, não o aceite da proposta. Quando o negócio
 * veio do RD sem data de OC, cai no closed_at para não zerar o histórico.
 */

const PAGE = 1000;

type DealRow = {
  id: string;
  nome: string | null;
  company_id: string | null;
  executivo_user_id: string | null;
  owner_user_id?: string | null;
  sdr_user_id: string | null;
  pipeline_id: string | null;
  stage_id: string | null;
  status: string;
  amount: number | null;
  temperatura: string | null;
  fonte: string | null;
  campanha: string | null;
  reuniao_em: string | null;
  agendado_em: string | null;
  closed_at: string | null;
  ordem_compra_em: string | null;
  proposta_aceita_em: string | null;
  faturado_em: string | null;
  cs_entregue_em: string | null;
  adm_checked_at: string | null;
  esteira: string;
  lost_reason: string | null;
  created_at: string;
  congelado_ate: string | null;
  tipo_venda?: string | null;
};

/** Aberto e não congelado: o que conta no funil e na previsão. */
const ativo = (d: Pick<DealRow, "status" | "congelado_ate">) =>
  d.status === "open" && !d.congelado_ate;

const DEAL_COLS =
  "id, nome, company_id, executivo_user_id, owner_user_id, sdr_user_id, pipeline_id, stage_id, status, amount, temperatura, fonte, campanha, reuniao_em, agendado_em, closed_at, ordem_compra_em, proposta_aceita_em, faturado_em, cs_entregue_em, adm_checked_at, esteira, lost_reason, created_at, congelado_ate, congelado_motivo, tipo_venda";

/** O kanban ordena por atualização; a coluna não entra no DEAL_COLS das outras telas. */
const COLS_DO_KANBAN = `${DEAL_COLS}, updated_at, proximo_passo, proximo_passo_em, companies:company_id(id, nome), contato:contact_id(id, nome, cargo, ativo)`;

/** Data que caracteriza a venda ganha, na regra da gestora. */
export function dataGanho(d: Pick<DealRow, "status" | "ordem_compra_em" | "closed_at">) {
  if (d.status !== "won") return null;
  return d.ordem_compra_em ?? d.closed_at ?? null;
}

const dentro = (iso: string | null | undefined, de: Date, ate: Date) => {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return t >= de.getTime() && t < ate.getTime();
};

async function todosOsNegocios(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  filtros: { de: Date; ate: Date },
): Promise<DealRow[]> {
  const out: DealRow[] = [];
  const vistos = new Set<string>();
  // Traz o que foi criado, mexido ou fechado na janela, mais o que segue aberto.
  for (let page = 0; page < 40; page++) {
    const { data, error } = await supabase
      .from("deals")
      .select(DEAL_COLS)
      .is("absorvido_por", null)
      .or(
        `status.eq.open,created_at.gte.${filtros.de.toISOString()},closed_at.gte.${filtros.de.toISOString()}`,
      )
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    // O executivo do negócio é o da reunião ou, sem ele, o dono (vindo do RD).
    const rows = ((data ?? []) as DealRow[]).map((d) => ({
      ...d,
      executivo_user_id: responsavelDoNegocio(d),
    }));
    acrescentarPorId(out, vistos, rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

export type FunilEtapa = {
  stageId: string;
  nome: string;
  ordem: number;
  probabilidade: number;
  kind: string;
  quantidade: number;
  valor: number;
};

export type PessoaComercial = {
  id: string;
  nome: string;
  abertos: number;
  valorAberto: number;
  ganhos: number;
  valorGanho: number;
  perdidos: number;
  agendas: number;
  propostas: number;
  ticketMedio: number;
  conversao: number | null;
  /** Uma por linha de meta (a Mariana tem Empresas e Consultorias). */
  metas: MetaComRealizado[];
  realizado: Realizado;
};

export type MetaComRealizado = { rotulo: string | null; meta: Meta; realizado: Realizado };

/** Painel do módulo comercial: funil, pessoas, esteira e metas. */
export const getComercialDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        from: z.string().datetime(),
        to: z.string().datetime(),
        pipelineId: z.string().uuid().optional(),
        executivoId: z.string().uuid().optional(),
        // Vários executivos de uma vez (filtro da gestão). Vazio = todos.
        executivoIds: z.array(z.string().uuid()).max(100).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const de = new Date(data.from);
    const ate = new Date(data.to);

    const [{ data: isManager }, { data: pipelinesRaw }, { data: stagesRaw }, { data: profiles }] =
      await Promise.all([
        supabase.rpc("is_manager", { _user_id: userId }),
        supabase
          .from("pipelines")
          .select("id, nome, slug, tipo, ordem, ativo")
          .eq("tipo", "comercial")
          .order("ordem"),
        supabase
          .from("pipeline_stages")
          .select("id, pipeline_id, nome, slug, ordem, probabilidade, kind")
          .order("ordem"),
        supabase.from("profiles").select("id, full_name, email"),
      ]);

    const pipelines = (pipelinesRaw ?? []) as Array<{
      id: string;
      nome: string;
      slug: string;
      ordem: number;
      ativo: boolean;
    }>;
    const stages = (stagesRaw ?? []) as Array<{
      id: string;
      pipeline_id: string;
      nome: string;
      slug: string;
      ordem: number;
      probabilidade: number;
      kind: string;
    }>;
    const nomeDe = new Map(
      (profiles ?? []).map((p: { id: string; full_name: string | null; email: string | null }) => [
        p.id,
        p.full_name || p.email || p.id,
      ]),
    );

    // Quem não é gestão enxerga o próprio funil. A gestão pode escolher um ou
    // vários executivos.
    const escolhidos = [
      ...new Set([...(data.executivoIds ?? []), ...(data.executivoId ? [data.executivoId] : [])]),
    ];
    const focoIds = isManager ? escolhidos : [userId];
    const focoExecutivo = focoIds.length === 1 ? focoIds[0] : null;
    const noFoco = new Set(focoIds);

    let negocios = await todosOsNegocios(supabase, { de, ate });
    if (data.pipelineId) negocios = negocios.filter((d) => d.pipeline_id === data.pipelineId);
    const doFoco =
      noFoco.size > 0
        ? negocios.filter((d) => !!d.executivo_user_id && noFoco.has(d.executivo_user_id))
        : negocios;

    // ---- funil por etapa (só o que está aberto) ----
    const stageById = new Map(stages.map((s) => [s.id, s]));
    // Fase Agenda: reunião marcada pela SDR, ainda não é oportunidade. Fica
    // fora de "abertos"/"valor aberto", e o fechamento dela não é perda.
    const { ehFaseAgenda, ehFechamentoDeAgenda, ROTULO_FASE_AGENDA } =
      await import("@/lib/comercial/agenda");
    const naAgenda = (d: { stage_id: string | null }) =>
      !!d.stage_id && ehFaseAgenda(stageById.get(d.stage_id)?.slug);
    const oportunidade = (d: Pick<DealRow, "status" | "congelado_ate" | "stage_id">) =>
      ativo(d) && !naAgenda(d);
    const perdaDeVerdade = (d: { status: string; lost_reason?: string | null }) =>
      d.status === "lost" && !ehFechamentoDeAgenda(d.lost_reason);
    const porEtapa = new Map<string, { quantidade: number; valor: number }>();
    for (const d of doFoco) {
      if (!ativo(d) || !d.stage_id) continue;
      const atual = porEtapa.get(d.stage_id) ?? { quantidade: 0, valor: 0 };
      atual.quantidade += 1;
      atual.valor += Number(d.amount ?? 0);
      porEtapa.set(d.stage_id, atual);
    }
    const funil: FunilEtapa[] = stages
      .filter((s) => (data.pipelineId ? s.pipeline_id === data.pipelineId : true))
      .filter((s) => s.kind === "open")
      .map((s) => ({
        stageId: s.id,
        nome: ehFaseAgenda(s.slug) ? ROTULO_FASE_AGENDA : s.nome,
        ordem: s.ordem,
        probabilidade: s.probabilidade,
        kind: s.kind,
        quantidade: porEtapa.get(s.id)?.quantidade ?? 0,
        valor: porEtapa.get(s.id)?.valor ?? 0,
      }))
      .sort((a, b) => a.ordem - b.ordem);

    // ---- metas do período ----
    const { chave } = mesDe(de);
    const { data: metasRaw } = await supabase
      .from("commercial_goals")
      .select(
        "user_id, escopo, meta_valor, meta_quantidade, meta_agendas, meta_propostas, meta_contatos",
      )
      .eq("periodo", chave)
      .is("pipeline_id", null);
    const metasDe = new Map<string, Array<{ escopo: string; meta: Meta }>>();
    let metaDoTime: Meta | null = null;
    for (const m of (metasRaw ?? []) as Array<Record<string, unknown>>) {
      const meta: Meta = {
        meta_valor: Number(m.meta_valor ?? 0),
        meta_quantidade: Number(m.meta_quantidade ?? 0),
        meta_agendas: (m.meta_agendas as number | null) ?? null,
        meta_propostas: (m.meta_propostas as number | null) ?? null,
        meta_contatos: (m.meta_contatos as number | null) ?? null,
      };
      const escopo = String(m.escopo);
      if (escopo === META_DO_TIME) {
        metaDoTime = meta;
        continue;
      }
      const id = m.user_id as string;
      metasDe.set(id, [...(metasDe.get(id) ?? []), { escopo, meta }]);
    }
    const ganhosNoMes = negocios.filter((d) => dentro(dataGanho(d), de, ate));
    // Só busca o tipo do cliente quando alguém tem meta separada por ele.
    const separa = [...metasDe.values()].some((ms) =>
      ms.some((m) => linhaDoEscopo(m.escopo) !== "geral"),
    );
    const consultorias = new Set<string>();
    const sicredis = new Set<string>();
    if (separa) {
      const empresas = await emLotes<Record<string, unknown>>(
        [...new Set(ganhosNoMes.map((d) => d.company_id).filter((id): id is string => !!id))],
        (lote) =>
          supabase
            .from("companies")
            .select("id, nome, tipo_lead, parent_company_id")
            .in("id", lote),
      );
      // Unidade sem "Sicredi" no nome conta pela conta-mãe.
      const { data: maes } = await supabase
        .from("companies")
        .select("id")
        .ilike("nome", "%sicredi%")
        .is("parent_company_id", null);
      const maesSicredi = new Set((maes ?? []).map((m: { id: string }) => m.id));
      for (const e of empresas) {
        if (e.tipo_lead === "consultoria") consultorias.add(e.id as string);
        if (ehSicredi(e.nome as string) || maesSicredi.has(e.parent_company_id as string))
          sicredis.add(e.id as string);
      }
    }
    const vendaDe = (d: DealRow) => ({
      consultoria: !!d.company_id && consultorias.has(d.company_id),
      sicredi: !!d.company_id && sicredis.has(d.company_id),
    });
    const somaDe = (ds: DealRow[]) => ds.reduce((a, d) => a + Number(d.amount ?? 0), 0);

    /*
     * Atividade registrada por pessoa no período: é o "quantos e-mails, quantas
     * ligações" do briefing, e o que fecha a micrometa de contatos. Tolera a
     * migration de execução ainda não aplicada.
     */
    const contatosPorPessoa = new Map<string, number>();
    try {
      const { data: atividades } = await supabase
        .from("deal_activities")
        .select("author_id")
        .neq("tipo", "etapa")
        .gte("occurred_at", de.toISOString())
        .lt("occurred_at", ate.toISOString())
        .limit(20000);
      for (const a of atividades ?? []) {
        const id = a.author_id as string | null;
        if (!id) continue;
        contatosPorPessoa.set(id, (contatosPorPessoa.get(id) ?? 0) + 1);
      }
    } catch {
      // sem a tabela ainda, a micrometa de contatos fica zerada
    }

    // ---- uma linha por executivo ----
    const ids = new Set<string>();
    for (const d of negocios) if (d.executivo_user_id) ids.add(d.executivo_user_id);
    for (const id of metasDe.keys()) ids.add(id);

    const stageProposta = new Set(
      stages.filter((s) => /proposta/i.test(s.slug) || /proposta/i.test(s.nome)).map((s) => s.id),
    );

    const pessoas: PessoaComercial[] = [...ids]
      .map((id) => {
        const meus = negocios.filter((d) => d.executivo_user_id === id);
        const abertosList = meus.filter(oportunidade);
        const ganhosList = meus.filter((d) => dentro(dataGanho(d), de, ate));
        const perdidosList = meus.filter((d) => perdaDeVerdade(d) && dentro(d.closed_at, de, ate));
        const agendas = meus.filter(
          (d) => dentro(d.reuniao_em, de, ate) || dentro(d.agendado_em, de, ate),
        ).length;
        const propostas = meus.filter(
          (d) =>
            dentro(d.proposta_aceita_em, de, ate) ||
            (ativo(d) && d.stage_id && stageProposta.has(d.stage_id)),
        ).length;
        const valorGanho = ganhosList.reduce((a, d) => a + Number(d.amount ?? 0), 0);
        const decididos = ganhosList.length + perdidosList.length;
        const realizado: Realizado = {
          valor: valorGanho,
          quantidade: ganhosList.length,
          agendas,
          propostas,
          contatos: contatosPorPessoa.get(id) ?? 0,
        };
        const minhasMetas = metasDe.get(id) ?? [];
        const linhas = linhasDaPessoa(minhasMetas.map((m) => m.escopo));
        return {
          id,
          nome: nomeDe.get(id) ?? id,
          abertos: abertosList.length,
          valorAberto: abertosList.reduce((a, d) => a + Number(d.amount ?? 0), 0),
          ganhos: ganhosList.length,
          valorGanho,
          perdidos: perdidosList.length,
          agendas,
          propostas,
          ticketMedio: ganhosList.length ? Math.round(valorGanho / ganhosList.length) : 0,
          conversao: decididos ? Math.round((ganhosList.length / decididos) * 100) : null,
          metas: minhasMetas.map((m) => {
            const linha = linhaDoEscopo(m.escopo);
            const vendas = ganhosList.filter((d) => linhaDaVenda(vendaDe(d), linhas) === linha);
            return {
              rotulo: linhas.length > 1 && linha ? LINHA_LABEL[linha] : null,
              meta: m.meta,
              realizado: { ...realizado, valor: somaDe(vendas), quantidade: vendas.length },
            };
          }),
          realizado,
        };
      })
      .sort((a, b) => b.valorGanho - a.valorGanho);

    // ---- novos clientes: meta do time, qualquer um vende ----
    const slugDe = new Map(pipelines.map((p) => [p.id, p.slug]));
    const vendasNovas = ganhosNoMes.filter(
      (d) =>
        tipoDoNegocio({
          tipoVenda: d.tipo_venda,
          slugDoFunil: d.pipeline_id ? slugDe.get(d.pipeline_id) : null,
        }) === "novo",
    );
    const novosDoTime: MetaComRealizado | null =
      metaDoTime && isManager
        ? {
            rotulo: ESCOPO_LABEL[META_DO_TIME],
            meta: metaDoTime,
            realizado: {
              valor: somaDe(vendasNovas),
              quantidade: vendasNovas.length,
              agendas: 0,
              propostas: 0,
              contatos: 0,
            },
          }
        : null;

    // ---- esteira entre áreas ----
    const esteira = { comercial: 0, faturamento: 0, cs: 0, concluido: 0 } as Record<string, number>;
    for (const d of doFoco) {
      if (d.status !== "won") continue;
      esteira[d.esteira] = (esteira[d.esteira] ?? 0) + 1;
    }

    // ---- qualidade do corte de fechamento ----
    const ganhosNoPeriodo = doFoco.filter((d) => dentro(dataGanho(d), de, ate));
    const semOrdemCompra = ganhosNoPeriodo.filter((d) => !d.ordem_compra_em).length;

    const totalGanho = ganhosNoPeriodo.reduce((a, d) => a + Number(d.amount ?? 0), 0);
    const abertosFoco = doFoco.filter(oportunidade);
    const congeladosFoco = doFoco.filter((d) => d.status === "open" && !!d.congelado_ate);

    return {
      isManager: !!isManager,
      foco: focoExecutivo ? { id: focoExecutivo, nome: nomeDe.get(focoExecutivo) ?? "" } : null,
      /** Nomes dos executivos escolhidos quando são vários. */
      focoNomes: focoIds.length > 1 ? focoIds.map((id) => nomeDe.get(id) ?? id) : [],
      pipelines,
      resumo: {
        abertos: abertosFoco.length,
        valorAberto: abertosFoco.reduce((a, d) => a + Number(d.amount ?? 0), 0),
        congelados: congeladosFoco.length,
        valorCongelado: congeladosFoco.reduce((a, d) => a + Number(d.amount ?? 0), 0),
        ganhos: ganhosNoPeriodo.length,
        valorGanho: totalGanho,
        ticketMedio: ganhosNoPeriodo.length ? Math.round(totalGanho / ganhosNoPeriodo.length) : 0,
        perdidos: doFoco.filter((d) => perdaDeVerdade(d) && dentro(d.closed_at, de, ate)).length,
        agendas: doFoco.filter(
          (d) => dentro(d.reuniao_em, de, ate) || dentro(d.agendado_em, de, ate),
        ).length,
        semOrdemCompra,
      },
      funil,
      pessoas,
      novosDoTime,
      esteira,
      stagesById: Object.fromEntries(stages.map((s) => [s.id, stageById.get(s.id)?.nome ?? ""])),
    };
  });

export const TODOS_OS_FUNIS = "todos";
/** Filtro de responsável: negócios sem executivo e sem dono. */
export const SEM_RESPONSAVEL = "sem";

export type EtapaDeFunil = {
  id: string;
  pipeline_id: string;
  nome: string;
  slug: string;
  ordem: number;
  probabilidade: number;
  kind: string;
};

const chaveDaEtapa = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Junta as etapas de vários funis pelo nome ("Envio de Proposta" de todos vira
 * uma coluna). A ordem é a do funil de referência (Novos Negócios, igual ao
 * "[C] Vendas" do RD); etapas que só existem em outro funil entram antes, as
 * abertas, e Venda/Perda ficam no fim. Devolve as colunas e o mapa etapa → coluna.
 */
export function juntarEtapas(etapas: EtapaDeFunil[], referencia: string | undefined) {
  const colunas = new Map<string, EtapaDeFunil & { origem: number }>();
  const etapaDe = new Map<string, string>();
  const peso = (e: EtapaDeFunil) => (e.kind === "won" ? 2 : e.kind === "lost" ? 3 : 1);
  const ordenadas = [...etapas].sort(
    (a, b) =>
      Number(b.pipeline_id === referencia) - Number(a.pipeline_id === referencia) ||
      a.ordem - b.ordem,
  );
  for (const e of ordenadas) {
    const chave = `${e.kind === "open" ? "open" : e.kind}:${chaveDaEtapa(e.nome)}`;
    const id = `todos:${chave}`;
    if (!colunas.has(chave))
      colunas.set(chave, {
        ...e,
        id,
        pipeline_id: TODOS_OS_FUNIS,
        origem: e.pipeline_id === referencia ? 1 : 0,
      });
    etapaDe.set(e.id, id);
  }
  const lista = [...colunas.values()].sort(
    (a, b) =>
      peso(a) - peso(b) ||
      a.origem - b.origem || // as que só existem em outro funil vêm antes
      a.ordem - b.ordem,
  );
  return {
    etapas: lista.map((c, i) => ({
      id: c.id,
      pipeline_id: c.pipeline_id,
      nome: c.nome,
      slug: c.slug,
      ordem: i + 1,
      probabilidade: c.probabilidade,
      kind: c.kind,
    })),
    etapaDe: (stageId: string | null) => (stageId ? (etapaDe.get(stageId) ?? stageId) : stageId),
  };
}

/** Negócios de um pipeline, para o kanban comercial. */
export const listComercialDeals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        // "todos" junta os funis comerciais num quadro só (como o "[C] Vendas" do RD).
        pipelineId: z.union([z.string().uuid(), z.literal(TODOS_OS_FUNIS)]).optional(),
        // SEM_RESPONSAVEL: negócios sem executivo e sem dono (ex.: carteira de quem saiu).
        executivoId: z.union([z.string().uuid(), z.literal(SEM_RESPONSAVEL)]).optional(),
        somenteAbertos: z.boolean().optional(),
        // Dia de Brasília, inclusive. Sem isso o limite de cards (os mais
        // mexidos) escondia negócio antigo criado no período pedido.
        criadoDe: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        criadoAte: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        // Data da venda (ou da perda): closed_at, dia de Brasília, inclusive.
        fechadoDe: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        fechadoAte: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const [{ data: pipelinesRaw }, { data: stagesRaw }, { data: profiles }] = await Promise.all([
      supabase
        .from("pipelines")
        .select("id, nome, slug, ordem")
        .eq("tipo", "comercial")
        .order("ordem"),
      supabase
        .from("pipeline_stages")
        .select("id, pipeline_id, nome, slug, ordem, probabilidade, kind")
        .order("ordem"),
      supabase.from("profiles").select("id, full_name, email"),
    ]);
    const pipelines = (pipelinesRaw ?? []) as Array<{ id: string; nome: string; slug: string }>;
    const todos = data.pipelineId === TODOS_OS_FUNIS;
    const alvo = todos ? TODOS_OS_FUNIS : (data.pipelineId ?? pipelines[0]?.id ?? null);

    // Aberto pagina até o fim (o PostgREST corta em 1.000 por pedido). Fechado,
    // só com "Mostrar fechados", para num teto e a tela avisa. Os dois pedidos
    // são separados: fechado recente não pode esconder aberto antigo.
    let criadoDe = data.criadoDe;
    let criadoAte = data.criadoAte;
    if (criadoDe && criadoAte && criadoDe > criadoAte) {
      const tmp = criadoDe;
      criadoDe = criadoAte;
      criadoAte = tmp;
    }
    const carregados = await carregarNegociosDoFunil<Record<string, unknown> & ComResponsavel>(
      () => supabase.from("deals") as unknown as PedidoDeals,
      {
        cols: COLS_DO_KANBAN,
        pipelineIds: todos ? pipelines.map((p) => p.id) : alvo ? [alvo] : [],
        semResponsavel: data.executivoId === SEM_RESPONSAVEL,
        executivoId:
          data.executivoId && data.executivoId !== SEM_RESPONSAVEL ? data.executivoId : null,
        incluirFechados: data.somenteAbertos === false,
        criadoDesde: criadoDe ? inicioDoDiaSP(criadoDe) : null,
        criadoAntes: criadoAte ? inicioDoDiaSP(somarDiasIso(criadoAte, 1)) : null,
        fechadoDesde: data.fechadoDe ? inicioDoDiaSP(data.fechadoDe) : null,
        fechadoAntes: data.fechadoAte ? inicioDoDiaSP(somarDiasIso(data.fechadoAte, 1)) : null,
      },
    );
    const lista = carregados.negocios.map((d) => ({
      ...d,
      executivo_user_id: responsavelDoNegocio(d),
    }));
    const avisoFechados = {
      fechadosLimitados: carregados.fechadosLimitados,
      fechadosCarregados: carregados.fechadosCarregados,
    };
    if (todos) {
      const ids = new Set(pipelines.map((p) => p.id));
      const ordemPadrao =
        pipelines.find((p) => p.slug === "novos-negocios")?.id ?? pipelines[0]?.id;
      const { etapas, etapaDe } = juntarEtapas(
        ((stagesRaw ?? []) as EtapaDeFunil[]).filter((s) => ids.has(s.pipeline_id)),
        ordemPadrao,
      );
      return {
        pipelines,
        pipelineId: alvo,
        stages: etapas,
        deals: lista.map((d) => ({
          ...d,
          stage_id: etapaDe((d as Record<string, unknown>).stage_id as string | null),
        })),
        profiles: profiles ?? [],
        ...avisoFechados,
      };
    }
    return {
      pipelines,
      pipelineId: alvo,
      stages: ((stagesRaw ?? []) as Array<{ pipeline_id: string }>).filter(
        (s) => s.pipeline_id === alvo,
      ),
      deals: lista,
      profiles: profiles ?? [],
      ...avisoFechados,
    };
  });

// ---------------------------------------------------------------------------
// Metas
// ---------------------------------------------------------------------------
export const listMetasComerciais = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ periodo: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const [{ data: isManager }, { data: metas }, { data: profiles }, { data: cfg }] =
      await Promise.all([
        supabase.rpc("is_manager", { _user_id: userId }),
        supabase.from("commercial_goals").select("*").eq("periodo", data.periodo),
        supabase.from("profiles").select("id, full_name, email").order("full_name"),
        supabase.from("app_settings").select("value").eq("key", "comercial").maybeSingle(),
      ]);
    const conf = (cfg?.value ?? {}) as ConfigDaMeta & {
      ticket_medio?: number;
      meta_base?: string;
    };
    return {
      isManager: !!isManager,
      metas: metas ?? [],
      profiles: profiles ?? [],
      ticketMedio: Number(conf.ticket_medio ?? 4500),
      metaEmpresa: metaDaEmpresaNoAno(conf, data.periodo.slice(0, 4), 775000),
      metaBase: conf.meta_base === "venda" ? ("venda" as const) : ("faturamento" as const),
    };
  });

/**
 * Meta mensal da empresa inteira, que é o número da tela inicial da gestão.
 * Vale para o ano escolhido; os outros anos ficam como estão.
 *
 * A base é escolhida aqui porque as duas leituras existem e não dão o mesmo
 * número: a venda conta na ordem de compra, o faturamento conta dias depois,
 * quando o ADM fatura.
 */
export const salvarMetaDaEmpresa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        valor: z.number().min(0).max(1_000_000_000),
        base: z.enum(["faturamento", "venda"]),
        ano: z.number().int().min(2020).max(2100),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isManager } = await supabase.rpc("is_manager", { _user_id: userId });
    if (!isManager) throw new Error("Apenas a gestão define a meta da empresa");

    const { data: atual } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", "comercial")
      .maybeSingle();
    const value = {
      ...comMetaDoAno((atual?.value ?? {}) as ConfigDaMeta, data.ano, data.valor),
      meta_base: data.base,
    };
    const { error } = await supabase
      .from("app_settings")
      .upsert({ key: "comercial", value, updated_at: new Date().toISOString() } as never);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const salvarMetaComercial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        // Vazio só na meta do time (novos clientes).
        userId: z.string().uuid().nullable(),
        periodo: z.string().regex(/^\d{4}-\d{2}-01$/),
        escopo: z.enum(ESCOPOS_DE_META).default("ambos"),
        meta_valor: z.number().min(0).max(100_000_000),
        meta_quantidade: z.number().int().min(0).max(10_000),
        meta_agendas: z.number().int().min(0).max(10_000).nullable().optional(),
        meta_propostas: z.number().int().min(0).max(10_000).nullable().optional(),
        meta_contatos: z.number().int().min(0).max(100_000).nullable().optional(),
        // Meta dividida (comissão é separada em produto e serviço).
        meta_produto: z.number().min(0).max(100_000_000).nullable().optional(),
        meta_servico: z.number().min(0).max(100_000_000).nullable().optional(),
        observacao: z.string().max(500).nullable().optional(),
        /** Editando: a própria meta, mesmo que troque o tipo. */
        id: z.string().uuid().optional(),
      })
      .refine((m) => (m.userId === null) === (m.escopo === META_DO_TIME), {
        message: "Escolha a pessoa. Só a meta de novos clientes é do time todo",
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isManager } = await supabase.rpc("is_manager", { _user_id: userId });
    if (!isManager) throw new Error("Apenas a gestão define metas");
    // Com a meta dividida, a de valor é a soma das duas.
    const dividida = data.meta_produto != null || data.meta_servico != null;
    const metaValor = dividida
      ? (data.meta_produto ?? 0) + (data.meta_servico ?? 0)
      : data.meta_valor;

    let busca = supabase
      .from("commercial_goals")
      .select("id")
      .eq("periodo", data.periodo)
      .eq("escopo", data.escopo)
      .is("pipeline_id", null);
    busca = data.userId ? busca.eq("user_id", data.userId) : busca.is("user_id", null);
    const { data: igual, error: erroBusca } = await busca.maybeSingle();
    if (erroBusca) throw new Error(erroBusca.message);
    const igualId = (igual as { id: string } | null)?.id;
    if (data.id && igualId && igualId !== data.id)
      throw new Error("Já existe uma meta deste tipo para esta pessoa no mês");
    const alvo = data.id ?? igualId;
    const linha = {
      user_id: data.userId,
      periodo: data.periodo,
      escopo: data.escopo,
      pipeline_id: null,
      meta_valor: metaValor,
      meta_produto: data.meta_produto ?? null,
      meta_servico: data.meta_servico ?? null,
      meta_quantidade: data.meta_quantidade,
      meta_agendas: data.meta_agendas ?? null,
      meta_propostas: data.meta_propostas ?? null,
      meta_contatos: data.meta_contatos ?? null,
      observacao: data.observacao ?? null,
      updated_at: new Date().toISOString(),
    };
    const { error } = alvo
      ? await supabase
          .from("commercial_goals")
          .update(linha as never)
          .eq("id", alvo)
      : await supabase.from("commercial_goals").insert({ ...linha, created_by: userId } as never);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const removerMetaComercial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isManager } = await supabase.rpc("is_manager", { _user_id: userId });
    if (!isManager) throw new Error("Apenas a gestão define metas");
    const { error } = await supabase.from("commercial_goals").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Análise comercial
// ---------------------------------------------------------------------------

/** Colunas que só existem depois da migration do módulo comercial. */
const COLS_NOVAS =
  "ordem_compra_em, proposta_aceita_em, faturado_em, cs_entregue_em, adm_checked_at, esteira";
const COLS_BASE =
  "id, nome, company_id, executivo_user_id, owner_user_id, sdr_user_id, pipeline_id, stage_id, status, amount, temperatura, fonte, campanha, tipo_venda, categoria_venda, motivo_venda, reuniao_em, agendado_em, closed_at, lost_reason, created_at";

/**
 * Busca os negócios tolerando a migration ainda não aplicada. Se as colunas
 * novas não existirem, repete a consulta só com as antigas — assim a análise
 * roda sobre o histórico que já veio do RD, sem esperar o SQL.
 *
 * Ordem created_at + id: a carga de nov/2026 deixou dezenas de negócios com
 * o mesmo created_at, e a página de 1.000 cortava o empate (lia 14.106 e
 * ficava com 14.063). Negócio absorvido numa mescla não entra — o valor já
 * está no que ficou.
 */
async function negociosParaAnalise(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  desde: Date,
): Promise<{ linhas: Array<Record<string, unknown>>; temColunasNovas: boolean }> {
  const buscar = async (cols: string) => {
    const out: Array<Record<string, unknown>> = [];
    const vistos = new Set<string>();
    for (let page = 0; page < 30; page++) {
      const { data, error } = await supabase
        .from("deals")
        .select(cols)
        .is("absorvido_por", null)
        .or(
          `status.eq.open,created_at.gte.${desde.toISOString()},closed_at.gte.${desde.toISOString()}`,
        )
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as Array<Record<string, unknown>>;
      acrescentarPorId(out, vistos, rows);
      if (rows.length < PAGE) break;
    }
    return out;
  };

  try {
    return { linhas: await buscar(`${COLS_BASE}, ${COLS_NOVAS}`), temColunasNovas: true };
  } catch {
    return { linhas: await buscar(COLS_BASE), temColunasNovas: false };
  }
}

export const getComercialAnalise = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        meses: z.number().int().min(3).max(24).optional(),
        de: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
          .optional(),
        ate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
          .optional(),
        pipelineId: z.string().uuid().optional(),
        executivoId: z.string().uuid().optional(),
        // Vários executivos de uma vez (filtro da gestão). Vazio = todos.
        executivoIds: z.array(z.string().uuid()).max(100).optional(),
      })
      .superRefine((v, ctx) => {
        if (!v.de && !v.ate) return;
        if (!v.de || !v.ate || !diaIsoValido(v.de) || !diaIsoValido(v.ate)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Informe a data inicial e a data final.",
          });
          return;
        }
        if (v.ate < v.de) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "A data final não pode ser anterior à inicial.",
          });
          return;
        }
        if (diasInclusivos(v.de, v.ate) > DIAS_MAXIMO) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "O período pode ter no máximo 10 anos.",
          });
        }
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const {
      agrupar,
      cicloMedianoDias,
      funilComConversao,
      porMes,
      recortarPelaJanelaMensal,
      taxaVitoria,
    } = await import("@/lib/comercial/analise");
    type NegocioAnalise = import("@/lib/comercial/analise").NegocioAnalise;

    const hoje = new Date();
    const personalizado = Boolean(data.de && data.ate);
    const meses = data.meses ?? 12;
    // Atalho: primeiro dia do mês mais antigo, no fuso do servidor, como antes.
    // Intervalo livre: meia-noite de Brasília do dia inicial. O corte de verdade
    // (data do ganho, não created_at) acontece depois, em memória.
    const desde = personalizado
      ? new Date(inicioDoDiaSP(data.de!))
      : new Date(hoje.getFullYear(), hoje.getMonth() - (meses - 1), 1);

    const [{ data: isManager }, { data: pipelinesRaw }, { data: stagesRaw }, { data: profiles }] =
      await Promise.all([
        supabase.rpc("is_manager", { _user_id: userId }),
        supabase
          .from("pipelines")
          .select("id, nome, slug, ordem")
          .eq("tipo", "comercial")
          .order("ordem"),
        supabase
          .from("pipeline_stages")
          .select("id, pipeline_id, nome, ordem, kind")
          .order("ordem"),
        supabase.from("profiles").select("id, full_name, email"),
      ]);

    const { linhas, temColunasNovas } = await negociosParaAnalise(supabase, desde);

    // Quem não é gestão analisa a própria carteira. A gestão escolhe um ou vários.
    const foco = new Set(
      isManager
        ? [...(data.executivoIds ?? []), ...(data.executivoId ? [data.executivoId] : [])]
        : [userId],
    );

    let negocios: NegocioAnalise[] = linhas.map((r) => ({
      id: String(r.id),
      status: String(r.status ?? "open"),
      amount: r.amount == null ? null : Number(r.amount),
      created_at: String(r.created_at),
      closed_at: (r.closed_at as string | null) ?? null,
      // A regra da gestora: vale a ordem de compra; sem ela, o fechamento antigo.
      ganho_em:
        r.status === "won"
          ? ((r.ordem_compra_em as string | null) ?? (r.closed_at as string | null) ?? null)
          : null,
      executivo_user_id: responsavelDoNegocio(r as ComResponsavel),
      stage_id: (r.stage_id as string | null) ?? null,
      fonte: (r.fonte as string | null) ?? null,
      campanha: (r.campanha as string | null) ?? null,
      tipo_venda: (r.tipo_venda as string | null) ?? null,
      motivo_venda: (r.motivo_venda as string | null) ?? null,
      lost_reason: (r.lost_reason as string | null) ?? null,
      reuniao_em: (r.reuniao_em as string | null) ?? null,
      agendado_em: (r.agendado_em as string | null) ?? null,
    }));

    const pipelineDe = new Map(
      (linhas ?? []).map((r) => [String(r.id), (r.pipeline_id as string | null) ?? null]),
    );
    if (data.pipelineId)
      negocios = negocios.filter((n) => pipelineDe.get(n.id) === data.pipelineId);
    if (foco.size > 0)
      negocios = negocios.filter((n) => !!n.executivo_user_id && foco.has(n.executivo_user_id));
    // Agenda fechada (sem oportunidade ou no-show) não é negócio perdido.
    {
      const { ehFechamentoDeAgenda } = await import("@/lib/comercial/agenda");
      negocios = negocios.filter(
        (n) => !(n.status === "lost" && ehFechamentoDeAgenda(n.lost_reason)),
      );
    }

    // Totais e gráfico na mesma janela, pela data do ganho (não pela criação).
    if (personalizado && data.de && data.ate) {
      negocios = recortarNoPeriodo(negocios, data.de, data.ate);
    } else {
      negocios = recortarPelaJanelaMensal(negocios, meses, hoje);
    }

    /*
     * "Novos Negócios" conta só venda de cliente novo pelo tipo de venda
     * (regra da Talita, 22/12/2026). Os negócios antigos do RD sem tipo de
     * venda (antes de mai/2026 o campo não existia) e os de carteira que estão
     * no funil (Recompra, up-sell, cross-sell) ficam fora; a tela mostra quanto.
     */
    const slugDoFunil = (pipelinesRaw ?? []).find(
      (p: { id: string; slug: string }) => p.id === data.pipelineId,
    )?.slug as string | undefined;
    let foraDeNovos: null | {
      semTipo: { ganhos: number; valorGanho: number; abertos: number; valorAberto: number };
      carteira: { ganhos: number; valorGanho: number; abertos: number; valorAberto: number };
    } = null;
    if (slugDoFunil === "novos-negocios") {
      const { tipoDoNegocio } = await import("@/lib/comercial/tipo-do-negocio");
      const vazio = () => ({ ganhos: 0, valorGanho: 0, abertos: 0, valorAberto: 0 });
      const fora = { semTipo: vazio(), carteira: vazio() };
      negocios = negocios.filter((n) => {
        const tipo = tipoDoNegocio({ tipoVenda: n.tipo_venda, slugDoFunil });
        if (tipo === "novo") return true;
        const semTipo = tipo === "sem_tipo";
        const alvo = semTipo ? fora.semTipo : fora.carteira;
        if (n.ganho_em) {
          alvo.ganhos += 1;
          alvo.valorGanho += Number(n.amount ?? 0);
        } else if (n.status === "open") {
          alvo.abertos += 1;
          alvo.valorAberto += Number(n.amount ?? 0);
        }
        return false;
      });
      foraDeNovos = fora;
    }

    // ---- funil com conversão ----
    const stages = (stagesRaw ?? []) as Array<{
      id: string;
      pipeline_id: string;
      nome: string;
      ordem: number;
      kind: string;
    }>;
    const abertos = negocios.filter((n) => n.status === "open");
    const contagem = new Map<string, { quantidade: number; valor: number }>();
    for (const n of abertos) {
      if (!n.stage_id) continue;
      const a = contagem.get(n.stage_id) ?? { quantidade: 0, valor: 0 };
      a.quantidade += 1;
      a.valor += Number(n.amount ?? 0);
      contagem.set(n.stage_id, a);
    }
    const etapasDoFunil = stages
      .filter((s) => s.kind === "open")
      .filter((s) => (data.pipelineId ? s.pipeline_id === data.pipelineId : true))
      .map((s) => ({ id: s.id, nome: s.nome, ordem: s.ordem }));

    // ---- ranking de executivos ----
    const nomeDe = new Map(
      (profiles ?? []).map((p: { id: string; full_name: string | null; email: string | null }) => [
        p.id,
        p.full_name || p.email || p.id,
      ]),
    );
    const porPessoa = new Map<string, { valor: number; quantidade: number; perdidos: number }>();
    for (const n of negocios) {
      const id = n.executivo_user_id;
      if (!id) continue;
      const a = porPessoa.get(id) ?? { valor: 0, quantidade: 0, perdidos: 0 };
      if (n.ganho_em) {
        a.valor += Number(n.amount ?? 0);
        a.quantidade += 1;
      } else if (n.status === "lost" && n.closed_at) a.perdidos += 1;
      porPessoa.set(id, a);
    }
    const ranking = [...porPessoa.entries()]
      .map(([id, v]) => ({
        id,
        nome: nomeDe.get(id) ?? id,
        ...v,
        taxa:
          v.quantidade + v.perdidos
            ? Math.round((v.quantidade / (v.quantidade + v.perdidos)) * 100)
            : null,
      }))
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 10);

    const ganhos = negocios.filter((n) => n.ganho_em);
    const valorGanho = ganhos.reduce((a, n) => a + Number(n.amount ?? 0), 0);

    // ---- lista das vendas do período (mesmo filtro de pessoa e funil) ----
    const linhaDe = new Map((linhas ?? []).map((r) => [String(r.id), r]));
    const idsEmpresa = [
      ...new Set(
        ganhos
          .map((n) => linhaDe.get(n.id)?.company_id as string | null | undefined)
          .filter((x): x is string => !!x),
      ),
    ];
    const nomeEmpresa = new Map<string, string>();
    for (let i = 0; i < idsEmpresa.length; i += 200) {
      const { data: emp } = await supabase
        .from("companies")
        .select("id, nome")
        .in("id", idsEmpresa.slice(i, i + 200));
      for (const e of (emp ?? []) as Array<{ id: string; nome: string | null }>)
        nomeEmpresa.set(e.id, e.nome ?? "");
    }
    const nomeFunil = new Map(
      ((pipelinesRaw ?? []) as Array<{ id: string; nome: string }>).map((p) => [p.id, p.nome]),
    );
    const vendas = ganhos
      .map((n) => {
        const r = linhaDe.get(n.id);
        const companyId = (r?.company_id as string | null | undefined) ?? null;
        const pipelineId = pipelineDe.get(n.id) ?? null;
        return {
          id: n.id,
          nome: String(r?.nome ?? "Negócio"),
          empresa: companyId ? (nomeEmpresa.get(companyId) ?? null) : null,
          funil: pipelineId ? (nomeFunil.get(pipelineId) ?? null) : null,
          executivo: n.executivo_user_id ? (nomeDe.get(n.executivo_user_id) ?? null) : null,
          valor: Number(n.amount ?? 0),
          ganhoEm: n.ganho_em as string,
        };
      })
      .sort((a, b) => a.ganhoEm.localeCompare(b.ganhoEm));

    return {
      isManager: !!isManager,
      temColunasNovas,
      pipelines: (pipelinesRaw ?? []) as Array<{ id: string; nome: string }>,
      executivos: [...porPessoa.keys()].map((id) => ({ id, nome: nomeDe.get(id) ?? id })),
      vendas,
      foraDeNovos,
      resumo: {
        valorGanho,
        quantidade: ganhos.length,
        ticketMedio: ganhos.length ? Math.round(valorGanho / ganhos.length) : 0,
        taxaVitoria: taxaVitoria(negocios),
        cicloDias: cicloMedianoDias(negocios),
        abertos: abertos.length,
        valorAberto: abertos.reduce((a, n) => a + Number(n.amount ?? 0), 0),
      },
      personalizado,
      granularidade:
        personalizado && data.de && data.ate ? granularidadeDoPeriodo(data.de, data.ate) : "mes",
      serieMensal:
        personalizado && data.de && data.ate
          ? serieNoPeriodo(negocios, data.de, data.ate)
          : porMes(negocios, meses, hoje),
      funil: funilComConversao(etapasDoFunil, contagem),
      origens: agrupar(ganhos, (n) => n.fonte, { topo: 7 }),
      tiposVenda: agrupar(ganhos, (n) => n.tipo_venda, { topo: 6 }),
      motivosPerda: agrupar(
        negocios.filter((n) => n.status === "lost"),
        (n) => n.lost_reason ?? n.motivo_venda,
        { topo: 7, ordenarPor: "quantidade" },
      ),
      ranking,
    };
  });
