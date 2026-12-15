/*
 * Kanban/cadência do CS guardado (15/12/2026).
 *
 * O cálculo lia ~1,7 mil clientes e ~45 mil eventos da linha do tempo a cada
 * abertura da tela. Agora o resultado fica em `cache_calculos` e só é refeito
 * quando algo muda: a função `cs_cadencia_impressao()` do banco devolve uma
 * impressão digital das tabelas de origem (contagem e última alteração), e o
 * dia entra junto porque prazos e atrasos dependem da data. Regras puras aqui;
 * a leitura e a gravação ficam em cadencia-cache.server.ts.
 */

/** Mesmo sem mudança detectada, o resultado é refeito depois desse tempo. */
export const IDADE_MAXIMA_DO_CACHE_MS = 30 * 60_000;

export function diaEmSaoPaulo(agora: Date): string {
  return agora.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

/** Impressão das tabelas + o dia: o que identifica um resultado ainda válido. */
export function marcaDoCache(impressaoDasTabelas: string, agora: Date): string {
  return `${diaEmSaoPaulo(agora)}:${impressaoDasTabelas}`;
}

export function cacheAindaVale(
  guardado: { impressao: string; atualizado_em: string } | null | undefined,
  marca: string,
  agora: Date,
): boolean {
  if (!guardado || guardado.impressao !== marca) return false;
  const idade = agora.getTime() - new Date(guardado.atualizado_em).getTime();
  return Number.isFinite(idade) && idade >= 0 && idade < IDADE_MAXIMA_DO_CACHE_MS;
}

export function chaveDaCadencia(d: {
  tipo: string;
  weeks: number;
  ownerId?: string | null;
}): string {
  return `cs_cadencia:${d.tipo}:${d.weeks}:${d.ownerId ?? "todos"}`;
}
