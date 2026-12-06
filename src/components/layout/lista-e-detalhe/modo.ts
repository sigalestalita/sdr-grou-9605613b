/** No computador os dois painéis; no celular, a lista ou o detalhe. */
export function modoDaLista(estreito: boolean, temSelecao: boolean) {
  if (!estreito) return "ambos" as const;
  return temSelecao ? ("detalhe" as const) : ("lista" as const);
}
