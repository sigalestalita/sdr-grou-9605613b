import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { abrirFichaDaEmpresa } from "@/lib/empresa-unificada.functions";
import { FichaDaEmpresa } from "@/components/empresa/ficha-da-empresa";
import { FichaDoCliente } from "@/components/empresa/ficha/ficha-do-cliente";

export const Route = createFileRoute("/_app/empresas/$uid")({
  component: CompanyPage,
});

/**
 * /empresas/$uid abre a ficha do cliente ou, se a empresa ainda não é cliente,
 * a ficha da base. As duas usam o mesmo desenho (cabeçalho, abas, coluna direita).
 */
function CompanyPage() {
  const { uid } = useParams({ from: "/_app/empresas/$uid" });
  const navigate = useNavigate();
  const abrirFn = useServerFn(abrirFichaDaEmpresa);
  const { data: alvo, isLoading } = useQuery({
    queryKey: ["abrir-ficha", uid],
    queryFn: () => abrirFn({ data: { chave: uid } }),
    staleTime: 60_000,
  });
  useEffect(() => {
    if (alvo?.tipo === "cliente" && alvo.clientUid !== uid)
      void navigate({ to: "/empresas/$uid", params: { uid: alvo.clientUid }, replace: true });
  }, [alvo, uid, navigate]);
  if (isLoading || (alvo?.tipo === "cliente" && alvo.clientUid !== uid))
    return <p className="p-6 text-sm text-muted-foreground">Carregando empresa…</p>;
  if (alvo?.tipo === "empresa") return <FichaDaEmpresa companyId={alvo.companyId} />;
  return <FichaDoCliente clientUid={uid} />;
}
