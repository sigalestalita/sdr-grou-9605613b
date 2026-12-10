/*
 * Assinatura que a prévia da campanha mostra. No modo executivo a prévia não
 * tem um destinatário, então mostra a de reserva (endereço fixo ou marketing@).
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { pacoteParaEnvio, type PacoteAssinatura } from "@/lib/email-marketing/assinatura";
import { listarAssinaturas, listarPessoasParaResponder } from "@/lib/email-marketing.functions";

export function useAssinaturaNaPrevia(opts: {
  modo: string;
  fixo: string | null;
  usuarioId: string | null;
}): { pacote: PacoteAssinatura | null; observacao: string | null } {
  const listarFn = useServerFn(listarAssinaturas);
  const pessoasFn = useServerFn(listarPessoasParaResponder);
  const { data: catalogo } = useQuery({
    queryKey: ["email-mkt", "assinaturas"],
    queryFn: () => listarFn(),
    staleTime: 60_000,
  });
  const { data: pessoas } = useQuery({
    queryKey: ["email-mkt", "pessoas-responder"],
    queryFn: () => pessoasFn(),
    enabled: opts.modo === "pessoa",
    staleTime: 60_000,
  });
  const emailDaPessoa = pessoas?.find((p) => p.id === opts.usuarioId)?.email ?? null;
  return useMemo(() => {
    if (!catalogo?.disponivel) return { pacote: null, observacao: null };
    const pacote = pacoteParaEnvio({
      modo: opts.modo,
      fixo: opts.fixo,
      emailDaPessoa,
      linhas: catalogo.itens,
    });
    return {
      pacote,
      observacao:
        opts.modo === "executivo" && pacote
          ? "No envio, cada destinatário recebe a assinatura do executivo da empresa. Esta prévia mostra a de reserva (o endereço fixo, ou marketing@)."
          : null,
    };
  }, [catalogo, emailDaPessoa, opts.modo, opts.fixo]);
}
