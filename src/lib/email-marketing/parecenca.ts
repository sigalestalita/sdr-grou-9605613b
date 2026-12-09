/**
 * Nome igual ao buscado primeiro, depois os que começam com ele, depois os
 * que têm a palavra, depois o resto. Em ordem alfabética, "grou" ficava atrás
 * de dezenas de "...Group" e a própria Grou nem aparecia.
 */
export function ordenarPorParecenca<T extends { nome?: unknown }>(linhas: T[], termo: string): T[] {
  const t = termo.trim().toLowerCase();
  const nota = (nome: string) => {
    const n = nome.trim().toLowerCase();
    if (n === t) return 0;
    if (n.startsWith(t)) return 1;
    if (
      new RegExp(
        `(^|[^\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}\\p{N}]|$)`,
        "u",
      ).test(n)
    )
      return 2;
    return 3;
  };
  return [...linhas].sort(
    (a, b) =>
      nota(String(a.nome ?? "")) - nota(String(b.nome ?? "")) ||
      String(a.nome ?? "").localeCompare(String(b.nome ?? ""), "pt-BR"),
  );
}
