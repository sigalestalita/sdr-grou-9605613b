/**
 * Quando a conversa conta como lida, e quando o chat desce sozinho.
 *
 * Abrir a conversa não é ler: a aba em segundo plano, a janela sem foco ou o
 * histórico no meio da tela não zeram o contador. Só zera com a pessoa olhando
 * para o fim.
 */

export function deveMarcarComoLida(o: {
  visivel: boolean;
  focado: boolean;
  noFim: boolean;
}): boolean {
  return o.visivel && o.focado && o.noFim;
}

/** Conversa curta (cabe na tela) já está no fim. */
export function estaNoFim(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
  folga = 48,
): boolean {
  if (scrollHeight <= clientHeight + folga) return true;
  return scrollHeight - scrollTop - clientHeight <= folga;
}

export function deveRolarParaOFim(o: {
  primeiraCarga: boolean;
  estavaNoFim: boolean;
  carregouAnteriores: boolean;
}): boolean {
  if (o.carregouAnteriores) return false;
  if (o.primeiraCarga) return true;
  return o.estavaNoFim;
}
