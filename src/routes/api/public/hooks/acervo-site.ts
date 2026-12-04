import { createFileRoute } from "@tanstack/react-router";

/**
 * Recebe a apresentação comercial capturada de apresentacao.grougp.com e troca
 * o acervo de slides das propostas (src/lib/propostas/acervo-site.server.ts).
 */
export const Route = createFileRoute("/api/public/hooks/acervo-site")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { tokenValido, pedidoAcervoSiteZ, receberAcervoDoSite } =
          await import("@/lib/propostas/acervo-site.server");
        if (!(await tokenValido(request.headers.get("authorization"))))
          return new Response("Unauthorized", { status: 401 });
        let corpo: unknown;
        try {
          corpo = await request.json();
        } catch {
          return Response.json({ erro: "JSON inválido" }, { status: 400 });
        }
        const pedido = pedidoAcervoSiteZ.safeParse(corpo);
        if (!pedido.success)
          return Response.json(
            { erro: pedido.error.issues[0]?.message ?? "Pedido inválido" },
            { status: 400 },
          );
        try {
          return Response.json(await receberAcervoDoSite(pedido.data));
        } catch (e) {
          return Response.json(
            { erro: e instanceof Error ? e.message : String(e) },
            { status: 500 },
          );
        }
      },
    },
  },
});
