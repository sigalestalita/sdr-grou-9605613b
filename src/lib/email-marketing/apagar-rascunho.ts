/** Na lista, só some o rascunho que ainda não tem nenhuma linha de envio. */
export function podeApagarRascunhoNaLista(status: string, envios: number) {
  return status === "rascunho" && envios === 0;
}
