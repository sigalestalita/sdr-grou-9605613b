import { somarDias } from "./agenda-tarefas";

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Dia de calendário em America/Sao_Paulo (AAAA-MM-DD). O Brasil não observa
 * horário de verão; a comparação abaixo usa o fuso, não o relógio UTC.
 */
function diaEmSaoPaulo(agora: Date): string {
  return agora.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

/**
 * Dias de atraso do card no Kanban de cadência, pelo dia em que ele está
 * no quadro. O relógio da cadência (`plan.overdueDays`) não entra: um card
 * de terça não nasce atrasado na segunda.
 *
 * O dia agendado é a segunda de `weekStart` mais (`weekday` − 1): 1 = segunda
 * (o próprio `weekStart`), 5 = sexta — o mesmo dia da coluna. Hoje não conta;
 * ontem é 1. Card feito nunca está atrasado. Data ilegível devolve 0.
 */
export function atrasoDoCard(
  card: { weekStart: string; weekday: number; done: boolean },
  agora: Date = new Date(),
): number {
  if (card.done) return 0;
  if (!DIA.test(card.weekStart) || !Number.isInteger(card.weekday)) return 0;
  const agendado = somarDias(card.weekStart, card.weekday - 1);
  const hoje = diaEmSaoPaulo(agora);
  if (!DIA.test(agendado) || !DIA.test(hoje)) return 0;
  const dias = Math.round(
    (Date.parse(`${hoje}T00:00:00Z`) - Date.parse(`${agendado}T00:00:00Z`)) / 86_400_000,
  );
  return Number.isFinite(dias) && dias > 0 ? dias : 0;
}
