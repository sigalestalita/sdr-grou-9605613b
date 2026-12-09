/*
 * Agenda: a reunião que a SDR marca para o executivo (regra da Talita,
 * 09/12/2026).
 *
 * No RD era preciso um negócio para a agenda e outro para o negócio que saía
 * dela. No Compass é um registro só: o negócio nasce na fase Agenda (a etapa
 * "agendamento" dos funis comerciais) e, depois da reunião, o executivo
 * registra o resultado nele mesmo:
 *  - Virou oportunidade: o mesmo negócio avança para a etapa seguinte;
 *  - Agenda sem oportunidade: fecha, sem contar como perda do executivo;
 *  - No-show: fecha, o lead volta para a etapa No-show da SDR e ela é avisada
 *    por e-mail para remarcar (a remarcação reabre esta mesma agenda).
 * A temperatura da reunião é gravada nos dois primeiros.
 *
 * A fase Agenda fica fora do valor do funil, da previsão e das perdas.
 */

export const ETAPA_AGENDA = "agendamento";
export const ROTULO_FASE_AGENDA = "Agenda";

export const MOTIVO_AGENDA_SEM_OPORTUNIDADE = "Agenda sem oportunidade";
export const MOTIVO_NO_SHOW = "No-show";

export const RESULTADOS_AGENDA = ["oportunidade", "sem_oportunidade", "no_show"] as const;
export type ResultadoAgenda = (typeof RESULTADOS_AGENDA)[number];

export const ROTULO_RESULTADO_AGENDA: Record<ResultadoAgenda, string> = {
  oportunidade: "Virou oportunidade",
  sem_oportunidade: "Agenda sem oportunidade",
  no_show: "No-show",
};

export function ehFaseAgenda(slugDaEtapa: string | null | undefined): boolean {
  return (slugDaEtapa ?? "").toLowerCase() === ETAPA_AGENDA;
}

/** Fechamento de agenda (sem oportunidade ou no-show): não é perda do executivo. */
export function ehFechamentoDeAgenda(motivo: string | null | undefined): boolean {
  const m = (motivo ?? "").trim().toLowerCase();
  return m === MOTIVO_AGENDA_SEM_OPORTUNIDADE.toLowerCase() || m === MOTIVO_NO_SHOW.toLowerCase();
}

export function precisaTemperatura(r: ResultadoAgenda): boolean {
  return r !== "no_show";
}

type Etapa = { id: string; slug: string | null; ordem: number | null };

/** Etapa para onde a agenda vai quando vira oportunidade: a primeira aberta depois da Agenda. */
export function etapaDaOportunidade(etapas: Etapa[]): Etapa | null {
  const agenda = etapas.find((e) => ehFaseAgenda(e.slug));
  const fechamento = new Set(["venda", "perda"]);
  const abertas = etapas
    .filter((e) => !ehFaseAgenda(e.slug) && !fechamento.has((e.slug ?? "").toLowerCase()))
    .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const depois = agenda ? abertas.filter((e) => (e.ordem ?? 0) >= (agenda.ordem ?? 0)) : abertas;
  return depois[0] ?? abertas[0] ?? null;
}

/** Etapa de perda do funil (onde a agenda fechada fica). */
export function etapaDePerda(etapas: Etapa[]): Etapa | null {
  return etapas.find((e) => (e.slug ?? "").toLowerCase() === "perda") ?? null;
}
