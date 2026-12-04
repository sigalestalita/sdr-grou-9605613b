import { createFileRoute } from "@tanstack/react-router";

/**
 * Motor das automações (src/lib/automacoes/motor.server.ts). Chamado a cada 5
 * minutos pelo agendamento no banco, com o mesmo token dos outros ganchos.
 * Também solta os avisos de comentários do link de aprovação que ficaram na fila.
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
        // Avisos de comentários do link de aprovação que esperavam a janela de 10 min
        // (independente das automações: uma falha aqui não para o motor).
        let revisao: unknown = null;
        try {
          const { avisarComentariosPendentes } = await import("@/lib/marketing/revisao.server");
          revisao = await avisarComentariosPendentes();
        } catch (e) {
          revisao = { erro: e instanceof Error ? e.message : String(e) };
        }
        // Empresa que nasceu do lead sem SDR/dono: completa pelo lead (só o vazio).
        let responsaveis: unknown = null;
        try {
          const { completarResponsaveisDasEmpresas } =
            await import("@/lib/empresa/responsaveis.server");
          responsaveis = await completarResponsaveisDasEmpresas();
        } catch (e) {
          responsaveis = { erro: e instanceof Error ? e.message : String(e) };
        }
        // Tickets do CS andam pelo que acontece no WhatsApp/e-mail (e a IA confere resolução).
        let tickets: unknown = null;
        try {
          const { sincronizarTickets } = await import("@/lib/cs/tickets-andamento.server");
          tickets = await sincronizarTickets({ comIa: true, limiteIa: 10 });
        } catch (e) {
          tickets = { erro: e instanceof Error ? e.message : String(e) };
        }
        try {
          const { rodarAutomacoes } = await import("@/lib/automacoes/motor.server");
          return Response.json({
            ok: true,
            ...(await rodarAutomacoes()),
            revisao,
            responsaveis,
            tickets,
          });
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
