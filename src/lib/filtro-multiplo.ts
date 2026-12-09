/*
 * Filtro de várias pessoas (ou funis) ao mesmo tempo. A gestora pediu para
 * escolher mais de um executivo, CS ou SDR de uma vez, em vez de um só.
 *
 * Regra comum a todas as telas: lista vazia é "todos". As visões salvas antes
 * guardavam um texto só ("todos", "eu" ou um id); continuam valendo.
 */

/** Valores que, nas versões antigas dos filtros, significavam "todos". */
const VALORES_DE_TODOS = new Set(["", "todos", "todas", "all"]);

/** Lê o valor salvo (texto antigo ou lista nova) como lista. Vazia = todos. */
export function listaDoFiltro(valor: string | readonly string[] | null | undefined): string[] {
  if (valor == null) return [];
  const brutos = typeof valor === "string" ? [valor] : [...valor];
  const out: string[] = [];
  for (const v of brutos) {
    if (typeof v !== "string") continue;
    const t = v.trim();
    if (VALORES_DE_TODOS.has(t)) return [];
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

/**
 * Como guardar na visão: um só continua texto (o formato antigo, que versões
 * antigas da tela ainda leem), vários viram lista, nenhum vira "todos".
 */
export function valorParaSalvar(lista: readonly string[]): string | string[] {
  if (lista.length === 0) return "todos";
  if (lista.length === 1) return lista[0];
  return [...lista];
}

/** Liga ou desliga uma opção. */
export function alternar(lista: readonly string[], id: string): string[] {
  return lista.includes(id) ? lista.filter((v) => v !== id) : [...lista, id];
}

/** Mesma seleção, em qualquer ordem. */
export function mesmaSelecao(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((v) => s.has(v));
}

/** Para comparar visões: a ordem da escolha não muda o filtro. */
export function chaveDaSelecao(lista: readonly string[]): string {
  return [...lista].sort().join("|");
}

/**
 * Passa no filtro? `valor` é quem responde pelo item (null = sem ninguém).
 * `sem` é o token de "sem responsável" usado pela tela.
 */
export function passaNaSelecao(
  valor: string | null | undefined,
  lista: readonly string[],
  sem = "sem",
): boolean {
  if (lista.length === 0) return true;
  if (!valor) return lista.includes(sem);
  return lista.includes(valor);
}

/**
 * Texto do botão: nenhum = "Todos os executivos", um = o nome,
 * vários = "2 executivos".
 */
export function rotuloDaSelecao(
  lista: readonly string[],
  opts: { todos: string; plural: string; nomeDe: (id: string) => string | undefined },
): string {
  if (lista.length === 0) return opts.todos;
  if (lista.length === 1) return opts.nomeDe(lista[0]) ?? `1 ${opts.plural}`;
  return `${lista.length} ${opts.plural}`;
}
