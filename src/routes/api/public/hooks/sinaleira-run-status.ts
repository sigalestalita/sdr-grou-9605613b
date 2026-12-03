import { createFileRoute } from "@tanstack/react-router";

/**
 * Progresso e resumo de uma rodada da Sinaleira PDA.
 * O robô chama a cada etapa (e no fim). O mesmo run_id atualiza a mesma linha.
 * Token: header x-cs-inbound-token ou ?token=, o mesmo dos outros hooks do CS.
 */
export const Route = createFileRoute("/api/public/hooks/sinaleira-run-status")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const token =
          url.searchParams.get("token") ?? request.headers.get("x-cs-inbound-token") ?? "";
        const { getInboundToken } = await import("@/lib/cs/integrations.server");
        const expected = await getInboundToken(false);
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "JSON inválido" }, { status: 400 });
        }
        const { responderPingSinaleira } = await import("@/lib/cs/sinaleira-runs");
        const { aplicarPingNoBanco } = await import("@/lib/cs/sinaleira-runs.server");
        const r = await responderPingSinaleira({
          token,
          expected,
          body,
          aplicar: aplicarPingNoBanco,
        });
        return Response.json(r.body, { status: r.status });
      },
    },
  },
});
