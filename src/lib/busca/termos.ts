/*
 * Regras puras da busca global (15/12/2026, revisão com o CS).
 *
 * - Cada palavra é procurada separada, em qualquer ordem e campo: "Milena
 *   Goulart" acha "Milena Pimentel Fernandes Goulart" (antes o texto tinha de
 *   aparecer inteiro, na ordem digitada).
 * - Sem acento e sem diferenciar maiúsculas: "gestao" acha "Gestão". O banco
 *   não tem unaccent, então o padrão do ilike troca vogais e "c" por um
 *   curinga de um caractere e o resultado é conferido aqui (`contemTodas`).
 */

export function semAcento(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Palavras da busca, limpas do que o PostgREST trata como curinga ou separador. */
export function palavrasDaBusca(q: string): string[] {
  return q
    .replace(/[%_*,()"\\]/g, " ")
    .split(/\s+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2 || /\d/.test(p))
    .slice(0, 6);
}

/** Padrão do ilike para uma palavra: vogais e "c" viram curinga de um caractere. */
export function padraoDaPalavra(palavra: string): string {
  return `%${semAcento(palavra).replace(/[aeiouc]/g, "_")}%`;
}

/** Confere de verdade (sem acento) se o texto tem todas as palavras. */
export function contemTodas(texto: string, palavras: string[]): boolean {
  const t = semAcento(texto);
  return palavras.every((p) => t.includes(semAcento(p)));
}

/** Ordena: quem começa com a busca primeiro, depois o título mais curto. */
export function ordemDaBusca(titulo: string, q: string): number {
  const t = semAcento(titulo);
  const alvo = semAcento(q.trim());
  return (t === alvo ? 0 : t.startsWith(alvo) ? 1 : t.includes(alvo) ? 2 : 3) * 1000 + t.length;
}
