import { createFileRoute } from "@tanstack/react-router";
import { CsPage } from "@/routes/_app.cs";

/*
 * Lista de Empresas no endereço /empresas. É a mesma tela de /cs (que nasceu
 * como carteira do CS); /cs continua abrindo para não quebrar links antigos.
 */
export const Route = createFileRoute("/_app/empresas/")({
  component: CsPage,
  head: () => ({
    meta: [
      { title: "Empresas | Grou Compass" },
      {
        name: "description",
        content: "Empresas da base e clientes do CS: sinaleira, saúde, etapa e responsáveis.",
      },
      { property: "og:title", content: "Empresas | Grou Compass" },
      { property: "og:type", content: "website" },
    ],
  }),
});
