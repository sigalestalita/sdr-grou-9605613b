/**
 * O select de itens só lista produtos ativos. Quando o item aponta para um
 * produto inativo (o caso comum dos negócios vindos do RD), o navegador não
 * acha a opção e mostra o placeholder "—". Esta função devolve a opção extra
 * que mantém o nome visível, sem tirar os produtos ativos da lista.
 */
export function opcaoForaDosAtivos(input: {
  productId: string | null;
  nome: string;
  /** false = catálogo inativo; true = ativo; null = o vínculo não trouxe o flag. */
  ativo: boolean | null;
  estaNosAtivos: boolean;
}): { value: string; label: string } | null {
  if (!input.productId) {
    return { value: "", label: input.nome.trim() || "Escolha do catálogo" };
  }
  // Já está no grupo dos ativos: a opção real cobre o valor selecionado.
  if (input.estaNosAtivos && input.ativo !== false) return null;
  const nome = input.nome.trim() || "Item";
  // Ativo que o catálogo ainda não carregou: mostra o nome, sem o sufixo.
  const inativo = input.ativo === false || (input.ativo == null && !input.estaNosAtivos);
  return { value: input.productId, label: inativo ? `${nome} (inativo)` : nome };
}
