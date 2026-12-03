/*
 * Lead esperando resposta no WhatsApp.
 *
 * Caso que originou isto (03/12/2026): a lead pediu agenda, o robô disse que
 * a responsável ia assumir, ela respondeu "no aguardo" — e o card estava em
 * "Desqualificado". Ficou três dias sem resposta, porque no kanban ninguém via:
 * a coluna é ordenada por data de criação e só carrega os 250 mais recentes.
 *
 * A regra agora: se a última mensagem da conversa é do lead, o card sobe para
 * o topo da coluna em que estiver, com o tempo de espera à vista, e é
 * carregado mesmo que esteja fora do teto da coluna ou do período filtrado.
 */

/** Abaixo disso a IA ou a pessoa ainda está no meio da conversa: não alarma. */
export const ESPERA_MINIMA_MS = 10 * 60_000;

/** Conversa parada há mais que isso já não é "esperando resposta": é histórico. */
export const JANELA_DIAS = 30;

export type UltimaMensagem = { sender_type: string | null; created_at: string } | null;

/**
 * Quando o lead começou a esperar, ou null se a bola não está com a Grou.
 * Disparo automático (campanha) não conta como resposta e já vem filtrado da
 * consulta; aqui só se olha quem falou por último.
 */
export function esperandoDesde(ultima: UltimaMensagem, agora: number): string | null {
  if (!ultima || ultima.sender_type !== "lead") return null;
  const t = new Date(ultima.created_at).getTime();
  if (!Number.isFinite(t)) return null;
  if (agora - t < ESPERA_MINIMA_MS) return null;
  if (agora - t > JANELA_DIAS * 86_400_000) return null;
  return ultima.created_at;
}

/** "12 min", "3 h", "2 d" — curto, para caber no selo do card. */
export function tempoDeEspera(desde: string, agora: number): string {
  const min = Math.max(0, Math.floor((agora - new Date(desde).getTime()) / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h`;
  return `${Math.floor(h / 24)} d`;
}

/**
 * Quem está esperando vai para o topo, o que espera há mais tempo primeiro.
 * O resto mantém a ordem em que veio (ordenação estável).
 */
export function comEsperandoNoTopo<T extends { id: string }>(
  leads: T[],
  esperando: Record<string, string> | undefined,
): T[] {
  if (!esperando) return leads;
  const topo: T[] = [];
  const resto: T[] = [];
  for (const l of leads) (esperando[l.id] ? topo : resto).push(l);
  if (!topo.length) return leads;
  topo.sort((a, b) => new Date(esperando[a.id]).getTime() - new Date(esperando[b.id]).getTime());
  return [...topo, ...resto];
}
