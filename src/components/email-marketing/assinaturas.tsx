/*
 * Lista só de leitura das assinaturas. Não edita: a tabela nasce da migração.
 * Sem a tabela, avisa que o envio segue sem assinatura.
 */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { LinhaAssinatura } from "@/lib/email-marketing/assinatura";
import { listarAssinaturas } from "@/lib/email-marketing.functions";

export function ListaDeAssinaturas({
  itens,
  disponivel,
}: {
  itens: LinhaAssinatura[];
  disponivel: boolean;
}) {
  return (
    <details className="surface-panel p-4">
      <summary className="cursor-pointer text-[13px] font-medium">
        Assinaturas dos remetentes
      </summary>
      {!disponivel ? (
        <p className="mt-2 text-[12px] text-muted-foreground">
          A lista entra quando a tabela de assinaturas estiver no banco. Até lá o envio segue sem
          assinatura.
        </p>
      ) : itens.length === 0 ? (
        <p className="mt-2 text-[12px] text-muted-foreground">Nenhuma assinatura cadastrada.</p>
      ) : (
        <ul className="mt-3 divide-y">
          {itens.map((a) => (
            <li key={a.email} className="flex items-center gap-3 py-2 text-[13px]">
              {a.foto_url ? (
                <img
                  src={a.foto_url}
                  alt=""
                  width={38}
                  height={38}
                  className="h-[38px] w-[38px] rounded-full object-cover"
                />
              ) : (
                <span className="h-[38px] w-[38px] shrink-0 rounded-full bg-muted" aria-hidden />
              )}
              <span className="min-w-0">
                <span className="font-medium">{a.nome_exibicao}</span>
                <span className="text-muted-foreground"> · {a.cargo}</span>
                {!a.ativo && <span className="text-[11px] text-muted-foreground"> · inativa</span>}
                <span className="block truncate text-[12px] text-muted-foreground">
                  {a.email}
                  {a.telefone ? ` · ${a.telefone}` : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

/** Carrega a lista para a tela de campanhas. */
export function PainelDeAssinaturas() {
  const listarFn = useServerFn(listarAssinaturas);
  const { data, isLoading } = useQuery({
    queryKey: ["email-mkt", "assinaturas"],
    queryFn: () => listarFn(),
    staleTime: 60_000,
  });
  if (isLoading || !data) return null;
  return <ListaDeAssinaturas itens={data.itens} disponivel={data.disponivel} />;
}
