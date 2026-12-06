/**
 * Página de mensagens da conversa.
 *
 * O chat pede as mais novas primeiro (o banco devolve em ordem decrescente) e
 * a tela mostra em ordem cronológica. O cursor é o par (created_at, id): o
 * instante sozinho empata em histórico espelhado, que chega com precisão de
 * segundo.
 */

export const LIMITE_DE_MENSAGENS = 500;

export type CursorDeMensagem = { em: string; id: string };

export function paginaCronologica<T extends { id: string; created_at: string }>(
  linhasMaisNovasPrimeiro: T[],
  limite = LIMITE_DE_MENSAGENS,
): { mensagens: T[]; temMais: boolean; antes: CursorDeMensagem | null } {
  const temMais = linhasMaisNovasPrimeiro.length > limite;
  const pagina = linhasMaisNovasPrimeiro.slice(0, limite);
  const mensagens = [...pagina].reverse();
  const maisAntiga = mensagens[0];
  return {
    mensagens,
    temMais,
    antes: temMais && maisAntiga ? { em: maisAntiga.created_at, id: maisAntiga.id } : null,
  };
}

/**
 * Junta o que está no mesmo instante do cursor (id menor) com o que é mais
 * antigo. A lista já vem da mais nova para a mais antiga.
 */
export function juntarAntesDoCursor<T>(mesmoInstante: T[], maisAntigas: T[], limite: number): T[] {
  if (mesmoInstante.length > limite) return mesmoInstante;
  return [...mesmoInstante, ...maisAntigas];
}

export function compararMensagens(
  a: { created_at: string; id: string },
  b: { created_at: string; id: string },
): number {
  const da = new Date(a.created_at).getTime();
  const db = new Date(b.created_at).getTime();
  if (da !== db && !Number.isNaN(da) && !Number.isNaN(db)) return da - db;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Une por id (a que chega por último vence) e devolve em ordem cronológica. */
export function juntarMensagens<T extends { id: string; created_at: string }>(
  atual: T[],
  chegando: T[],
): T[] {
  const porId = new Map<string, T>();
  for (const m of atual) porId.set(m.id, m);
  for (const m of chegando) porId.set(m.id, m);
  return [...porId.values()].sort(compararMensagens);
}

/**
 * Mensagem que saiu da janela das 500 mais novas continua na tela.
 * Some de verdade (escondida, apagada) só se ainda cabia nessa janela.
 */
export function mensagensQueSairamDaJanela<T extends { id: string; created_at: string }>(
  anteriores: T[],
  novas: T[],
): T[] {
  if (novas.length === 0 || anteriores.length === 0) return [];
  const primeira = novas[0];
  if (!primeira) return [];
  const ids = new Set(novas.map((m) => m.id));
  let maisAntiga = primeira;
  for (const m of novas) {
    if (compararMensagens(m, maisAntiga) < 0) maisAntiga = m;
  }
  return anteriores.filter((m) => !ids.has(m.id) && compararMensagens(m, maisAntiga) < 0);
}
