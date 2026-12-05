import type { MouseEvent, ReactNode } from "react";
import { Link, useCanGoBack, useRouter, type LinkProps } from "@tanstack/react-router";

/*
 * Voltar para onde a pessoa estava (pedido de 05/12/2026: "verifique se as
 * telas estão voltando pro lugar correto quando são fechadas"). Os botões de
 * voltar levavam sempre a um lugar fixo — o negócio voltava para o pipeline
 * mesmo quando a pessoa tinha vindo da empresa, das Propostas ou das
 * Tarefas. Agora volta no histórico do Compass; sem histórico (link aberto
 * direto, nova aba), vai para o destino padrão.
 */

/** Função que volta para a tela anterior do Compass, ou vai para o padrão. */
export function useVoltar(padrao: () => void) {
  const router = useRouter();
  const podeVoltar = useCanGoBack();
  return () => {
    if (podeVoltar) router.history.back();
    else padrao();
  };
}

type Props = {
  /** Destino quando não há tela anterior no Compass. */
  to: LinkProps["to"];
  params?: LinkProps["params"];
  title?: string;
  className?: string;
  children: ReactNode;
};

export function Voltar({ to, params, title, className, children }: Props) {
  const router = useRouter();
  const podeVoltar = useCanGoBack();
  const aoClicar = (e: MouseEvent<HTMLAnchorElement>) => {
    // Ctrl/Cmd + clique e botão do meio continuam abrindo o destino em outra aba.
    if (!podeVoltar || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    router.history.back();
  };
  return (
    <Link to={to} params={params as never} title={title} className={className} onClick={aoClicar}>
      {children}
    </Link>
  );
}
