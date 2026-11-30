import { createFileRoute } from "@tanstack/react-router";

/**
 * Rede de segurança do webhook de leads do Meta: a cada 10 minutos lê os
 * leads recentes de todos os formulários da página e grava o que faltar
 * (src/lib/meta-leads.server.ts, recuperarLeadsDoMeta). Sem token
 * configurado, não faz nada.
 */
export const Route = createFileRoute("/api/public/hooks/meta-leads")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const token =
          url.searchParams.get("token") ?? request.headers.get("x-cs-inbound-token") ?? "";
        const { getInboundToken } = await import("@/lib/cs/integrations.server");
        const expected = await getInboundToken(false);
        if (!expected || token !== expected) return new Response("Unauthorized", { status: 401 });
        try {
          const { recuperarLeadsDoMeta } = await import("@/lib/meta-leads.server");
          return Response.json(await recuperarLeadsDoMeta());
        } catch (e) {
          return Response.json(
            { ok: false, erro: e instanceof Error ? e.message : String(e) },
            { status: 500 },
          );
        }
      },
    },
  },
});
