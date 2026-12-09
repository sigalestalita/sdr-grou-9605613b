/*
 * Metas da SDR e qualificação da reunião que ela marcou.
 *
 * A Lisiane marca a agenda da empresa que entra pelo marketing. A meta dela é
 * de agendas marcadas e de agendas qualificadas. Quem qualifica é o executivo,
 * na hora em que a reunião acontece: ele escolhe a temperatura. Entram na meta
 * de qualificadas só as temperaturas que a gestão marcou como "qualifica"
 * (hoje: muito quente, quente e morno).
 *
 * Consultoria não entra. A Mariana atende consultoria e não tem meta. Pessoa
 * física entra, porque não é consultoria.
 *
 * O mês é o de Brasília. Agenda marcada conta no mês em que foi marcada
 * (meeting_booked_at). Qualificada conta no mês da reunião (meeting_at), e só
 * se o resultado for "realizada" e a temperatura qualificar.
 */

import { dataSP, inicioDoDiaSP } from "@/lib/datas-sp";

export const RESULTADOS = ["realizada", "no_show", "cancelada"] as const;
export type ResultadoReuniao = (typeof RESULTADOS)[number];

export const RESULTADO_ROTULO: Record<ResultadoReuniao, string> = {
  realizada: "Realizada",
  no_show: "No-show",
  cancelada: "Cancelada",
};

/** Lisiane Baudini — SDR das empresas. A semente da migration usa o mesmo id. */
export const LISIANE_USER_ID = "96c713e5-af8f-48fd-b536-59c2e1879f73";
/** Mariana Borges — consultoria e CS. Sem meta de agenda. */
export const MARIANA_BORGES_USER_ID = "81068193-826f-42e8-8670-df87fcdfecf5";

export type TemperaturaConfig = {
  slug: string;
  rotulo: string;
  ordem: number;
  qualifica: boolean;
  ativa: boolean;
};

/** O que a migration semeia. A tela da gestão pode mudar isso sem deploy. */
export const TEMPERATURAS_PADRAO: TemperaturaConfig[] = [
  { slug: "muito_quente", rotulo: "Muito quente", ordem: 1, qualifica: true, ativa: true },
  { slug: "quente", rotulo: "Quente", ordem: 2, qualifica: true, ativa: true },
  { slug: "morno", rotulo: "Morno", ordem: 3, qualifica: true, ativa: true },
  { slug: "frio", rotulo: "Frio", ordem: 4, qualifica: false, ativa: true },
  { slug: "congelado", rotulo: "Congelado", ordem: 5, qualifica: false, ativa: true },
];

export const META_PADRAO_LISIANE = { agendas: 35, qualificadas: 30 };

export type MetaGravada = {
  userId: string;
  /** null = padrão de todo mês que não tiver exceção. */
  periodo: string | null;
  metaAgendas: number | null;
  metaQualificadas: number | null;
};

export type LeadDaMeta = {
  sdrId: string | null;
  leadType: string | null;
  bookedAt: string | null;
  meetingAt: string | null;
  resultado: ResultadoReuniao | null;
  temperatura: string | null;
};

/** Compass mede empresa. Consultoria fica de fora; o resto entra. */
export function entraNaMeta(leadType: string | null | undefined): boolean {
  return leadType !== "consultoria";
}

/** "YYYY-MM-01" do instante, no calendário de Brasília. */
export function mesDoInstante(iso: string | null | undefined): string | null {
  if (!iso || Number.isNaN(Date.parse(iso))) return null;
  const dia = dataSP(iso);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return null;
  return `${dia.slice(0, 7)}-01`;
}

export function periodoAtual(agora = new Date()): string {
  return mesDoInstante(agora.toISOString()) ?? "1970-01-01";
}

/** Meia-noite de Brasília do dia 1 até a meia-noite do mês seguinte. */
export function intervaloDoMes(periodo: string): { de: string; ate: string } {
  const [y, m] = periodo.slice(0, 7).split("-").map(Number);
  const prox = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { de: inicioDoDiaSP(`${periodo.slice(0, 7)}-01`), ate: inicioDoDiaSP(prox) };
}

export function slugDaTemperatura(rotulo: string): string {
  const s = rotulo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return s || "temperatura";
}

/** Zero ou vazio não é meta: a pessoa fica sem alvo. */
export function normalizarMeta(n: number | null | undefined): number | null {
  if (n == null || !Number.isFinite(Number(n)) || Number(n) <= 0) return null;
  return Math.min(10_000, Math.floor(Number(n)));
}

export function metaVigente(
  metas: MetaGravada[],
  userId: string,
  periodo: string,
): { agendas: number | null; qualificadas: number | null; origem: "mes" | "padrao" | "nenhuma" } {
  const doMes = metas.find((m) => m.userId === userId && m.periodo === periodo);
  if (doMes) {
    return {
      agendas: normalizarMeta(doMes.metaAgendas),
      qualificadas: normalizarMeta(doMes.metaQualificadas),
      origem: "mes",
    };
  }
  const padrao = metas.find((m) => m.userId === userId && m.periodo == null);
  if (padrao) {
    return {
      agendas: normalizarMeta(padrao.metaAgendas),
      qualificadas: normalizarMeta(padrao.metaQualificadas),
      origem: "padrao",
    };
  }
  return { agendas: null, qualificadas: null, origem: "nenhuma" };
}

export function temperaturasQueQualificam(temps: TemperaturaConfig[]): Set<string> {
  return new Set(temps.filter((t) => t.qualifica).map((t) => t.slug));
}

export type Contagem = {
  marcadas: number;
  qualificadas: number;
  porTemperatura: { slug: string; rotulo: string; qualifica: boolean; n: number }[];
  realizadas: number;
};

/**
 * Conta as reuniões de uma SDR no mês.
 * Marcadas: meeting_booked_at cai no mês.
 * Qualificadas: a reunião é no mês, foi realizada e a temperatura qualifica.
 */
export function contarDoSdr(
  leads: LeadDaMeta[],
  sdrId: string,
  periodo: string,
  temps: TemperaturaConfig[],
): Contagem {
  const quais = temperaturasQueQualificam(temps);
  const porSlug = new Map(temps.map((t) => [t.slug, t]));
  const cont = new Map<string, number>();
  let marcadas = 0;
  let qualificadas = 0;
  let realizadas = 0;

  for (const l of leads) {
    if (l.sdrId !== sdrId || !entraNaMeta(l.leadType)) continue;
    if (mesDoInstante(l.bookedAt) === periodo) marcadas++;
    if (mesDoInstante(l.meetingAt) !== periodo || l.resultado !== "realizada") continue;
    realizadas++;
    if (!l.temperatura) continue;
    cont.set(l.temperatura, (cont.get(l.temperatura) ?? 0) + 1);
    if (quais.has(l.temperatura)) qualificadas++;
  }

  const porTemperatura = [...cont.entries()]
    .map(([slug, n]) => ({
      slug,
      rotulo: porSlug.get(slug)?.rotulo ?? slug,
      qualifica: quais.has(slug),
      n,
    }))
    .sort(
      (a, b) =>
        (porSlug.get(a.slug)?.ordem ?? 99) - (porSlug.get(b.slug)?.ordem ?? 99) ||
        a.rotulo.localeCompare(b.rotulo, "pt-BR"),
    );

  return { marcadas, qualificadas, porTemperatura, realizadas };
}

export type LinhaDoPainel = {
  userId: string;
  nome: string;
  marcadas: number;
  qualificadas: number;
  metaAgendas: number | null;
  metaQualificadas: number | null;
  origemMeta: "mes" | "padrao" | "nenhuma";
  porTemperatura: Contagem["porTemperatura"];
  /** Remarcações no mês (cada uma conta): não somam em agendas marcadas. */
  remarcadas?: number;
};

/**
 * Quem aparece: tem meta (mesmo zerada no realizado) ou teve reunião de
 * empresa no mês. Sem meta e sem reunião, fica de fora — é o caso da Mariana.
 */
export function montarPainel(opts: {
  leads: LeadDaMeta[];
  metas: MetaGravada[];
  temperaturas: TemperaturaConfig[];
  pessoas: { id: string; nome: string }[];
  periodo: string;
}): LinhaDoPainel[] {
  const ids = new Set<string>();
  for (const m of opts.metas) ids.add(m.userId);
  for (const l of opts.leads) {
    if (l.sdrId && entraNaMeta(l.leadType)) ids.add(l.sdrId);
  }
  const nome = new Map(opts.pessoas.map((p) => [p.id, p.nome]));
  const linhas: LinhaDoPainel[] = [];

  for (const id of ids) {
    const meta = metaVigente(opts.metas, id, opts.periodo);
    const c = contarDoSdr(opts.leads, id, opts.periodo, opts.temperaturas);
    const temMeta = meta.agendas != null || meta.qualificadas != null;
    const temNumero = c.marcadas > 0 || c.realizadas > 0;
    if (!temMeta && !temNumero) continue;
    linhas.push({
      userId: id,
      nome: nome.get(id) ?? "SDR",
      marcadas: c.marcadas,
      qualificadas: c.qualificadas,
      metaAgendas: meta.agendas,
      metaQualificadas: meta.qualificadas,
      origemMeta: meta.origem,
      porTemperatura: c.porTemperatura,
    });
  }

  return linhas.sort((a, b) => {
    const ga = a.metaAgendas != null || a.metaQualificadas != null ? 1 : 0;
    const gb = b.metaAgendas != null || b.metaQualificadas != null ? 1 : 0;
    return gb - ga || b.marcadas - a.marcadas || a.nome.localeCompare(b.nome, "pt-BR");
  });
}

export function textoDaMeta(realizado: number, meta: number | null): string {
  if (meta == null) return String(realizado);
  return `${realizado}/${meta}`;
}

export function pctDaMeta(realizado: number, meta: number | null): number | null {
  if (meta == null || meta <= 0) return null;
  return Math.min(100, Math.round((realizado / meta) * 100));
}

/** Realizada exige uma temperatura ativa da lista. No-show e cancelada, não. */
export function erroDoResultado(
  resultado: string,
  temperatura: string | null | undefined,
  temps: TemperaturaConfig[],
): string | null {
  if (!RESULTADOS.includes(resultado as ResultadoReuniao)) return "Resultado inválido";
  if (resultado !== "realizada") return null;
  if (!temperatura) return "Escolha a temperatura da reunião";
  const op = temps.find((t) => t.slug === temperatura);
  if (!op || !op.ativa) return "Essa temperatura não está na lista";
  return null;
}

/**
 * Realizada: só o executivo da reunião, ou a gestão.
 * No-show e cancelada: o executivo, a SDR que marcou, ou a gestão.
 */
export function podeRegistrarResultado(opts: {
  userId: string;
  gestor: boolean;
  executivoId: string | null;
  sdrId: string | null;
  resultado: ResultadoReuniao;
}): boolean {
  if (opts.gestor) return true;
  if (opts.resultado === "realizada") {
    return opts.executivoId != null && opts.executivoId === opts.userId;
  }
  return opts.userId === opts.executivoId || opts.userId === opts.sdrId;
}
