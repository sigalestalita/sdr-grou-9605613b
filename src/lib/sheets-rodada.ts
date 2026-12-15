/*
 * Planilha de leads: quando a rodada pode pular a leitura da base (15/12/2026).
 *
 * A sincronização roda a cada 2 minutos. Antes, toda rodada relia os ~95 mil
 * leads do banco (96 páginas, cerca de 12 s) só para descobrir que a planilha
 * não tinha nada novo. Agora a rodada compara a impressão digital da planilha
 * com a da última rodada completa: se for igual, a última terminou bem e é
 * recente, não relê a base. Mesmo sem mudança, uma rodada completa acontece a
 * cada RODADA_COMPLETA_A_CADA_MS, por segurança.
 */

export const RODADA_COMPLETA_A_CADA_MS = 30 * 60_000;

/** Impressão digital do conteúdo da planilha (SHA-256 das linhas). */
export async function impressaoDaPlanilha(rows: Array<{ row: string[] }>): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(rows.map((r) => r.row)));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type EstadoDaRodada = {
  sheet_hash?: string;
  status?: string;
  last_full_at?: string;
};

/** Só pula com a planilha idêntica, a última rodada completa ok e recente. */
export function podePularRodada(
  estado: EstadoDaRodada | null,
  impressao: string,
  agora: number,
): boolean {
  if (!estado || estado.status !== "ok" || estado.sheet_hash !== impressao) return false;
  const ultima = estado.last_full_at ? new Date(estado.last_full_at).getTime() : NaN;
  return (
    Number.isFinite(ultima) && agora - ultima >= 0 && agora - ultima < RODADA_COMPLETA_A_CADA_MS
  );
}
