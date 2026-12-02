/** Clique com Ctrl/Cmd/Shift ou com o botão do meio pede nova aba. */
type Clique = {
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  button?: number;
  preventDefault?: () => void;
  stopPropagation?: () => void;
};

export function querNovaAba(e?: Clique | null): boolean {
  return !!e && (!!e.ctrlKey || !!e.metaKey || !!e.shiftKey || e.button === 1);
}

/**
 * Abre `href` em nova aba quando o clique pede (Ctrl/Cmd + clique, botão do
 * meio); senão segue a navegação normal da tela (`ir`). Para cards e linhas que
 * navegam por código e por isso não têm o comportamento de link do navegador.
 */
export function abrirOuNovaAba(e: Clique | null | undefined, href: string, ir: () => void) {
  if (querNovaAba(e)) {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    window.open(href, "_blank", "noopener");
    return;
  }
  ir();
}
