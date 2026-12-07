import { somarDias } from "./agenda-tarefas";
import { diaEmSaoPaulo, diasUteisEntre } from "./dias-uteis";

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Dias de atraso do card no Kanban de cadência, pelo dia em que ele está
 * no quadro. O relógio da cadência (`plan.overdueDays`) não entra: um card
 * de terça não nasce atrasado na segunda.
 *
 * O dia agendado é a segunda de `weekStart` mais (`weekday` − 1): 1 = segunda
 * (o próprio `weekStart`), 5 = sexta — o mesmo dia da coluna. O selo só sai
 * com o card em aberto e o dia da coluna já passado. O número é de dias úteis
 * em America/Sao_Paulo (pula sábado, domingo e feriado): sexta vista no
 * domingo ainda é 0; na segunda é 1. Card feito ou data ilegível devolve 0.
 */
export function atrasoDoCard(
  card: { weekStart: string; weekday: number; done: boolean },
  agora: Date = new Date(),
): number {
  if (card.done) return 0;
  if (!DIA.test(card.weekStart) || !Number.isInteger(card.weekday)) return 0;
  const agendado = somarDias(card.weekStart, card.weekday - 1);
  const hoje = diaEmSaoPaulo(agora);
  if (!DIA.test(agendado) || !DIA.test(hoje) || hoje <= agendado) return 0;
  const dias = diasUteisEntre(agendado, hoje);
  return Number.isFinite(dias) && dias > 0 ? dias : 0;
}
