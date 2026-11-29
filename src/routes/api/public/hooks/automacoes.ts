import { createFileRoute } from "@tanstack/react-router";

/**
 * Motor das automações (src/lib/automacoes/motor.server.ts). Chamado a cada 5
 * minutos pelo agendamento no banco, com o mesmo token dos outros ganchos.
 */
export const Route = createFileRoute("/api/public/hooks/automacoes")({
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
          const { rodarAutomacoes } = await import("@/lib/automacoes/motor.server");
          return Response.json({ ok: true, ...(await rodarAutomacoes()) });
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
