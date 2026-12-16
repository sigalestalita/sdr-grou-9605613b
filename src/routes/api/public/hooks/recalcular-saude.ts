import { createFileRoute } from "@tanstack/react-router";

/**
 * Recalcula o health score da carteira ativa inteira. Chamado todo dia pelo
 * agendamento no banco, depois do sync da sinaleira, com o mesmo token dele.
 * Também passa ao comercial quem entrou na fase de renovação (60 dias).
 */
export const Route = createFileRoute("/api/public/hooks/recalcular-saude")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const token =
          url.searchParams.get("token") ?? request.headers.get("x-cs-inbound-token") ?? "";
        const { getInboundToken } = await import("@/lib/cs/integrations.server");
        const expected = await getInboundToken(false);
        if (!expected || token !== expected) return new Response("Unauthorized", { status: 401 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { recomputeHealthAll } = await import("@/lib/cs/cs-core.server");
        const { atualizarCardsAbertosDaSemana } = await import("@/lib/cs/cards-da-semana.server");
        const inicio = Date.now();
        try {
          const r = await recomputeHealthAll(supabaseAdmin);
          const cards = await atualizarCardsAbertosDaSemana(supabaseAdmin);
          await supabaseAdmin.from("integration_logs").insert({
            provider: "cs_health",
            action: "recalcular_carteira",
            status: r.erros ? "partial" : "success",
            detail: { ...r, cardsAtualizados: cards.atualizados, ms: Date.now() - inicio } as never,
          });
          // Etapa da jornada pela data de início da licença (anda sozinha com o tempo).
          let etapas: unknown = null;
          try {
            const { atualizarEtapasPelaData } = await import("@/lib/cs/etapa-pela-data.server");
            etapas = await atualizarEtapasPelaData(supabaseAdmin as never);
          } catch (e) {
            etapas = { erro: e instanceof Error ? e.message : String(e) };
          }
          // Fase de renovação → comercial (aviso ao executivo; negócio se ligado).
          let renovacao: unknown = null;
          try {
            const { passarRenovacoesAoComercial } =
              await import("@/lib/cs/renovacao-comercial.server");
            renovacao = await passarRenovacoesAoComercial();
          } catch (e) {
            renovacao = { erro: e instanceof Error ? e.message : String(e) };
          }
          return Response.json({
            ok: true,
            ...r,
            cardsAtualizados: cards.atualizados,
            etapas,
            renovacao,
          });
        } catch (e) {
          const erro = e instanceof Error ? e.message : String(e);
          await supabaseAdmin.from("integration_logs").insert({
            provider: "cs_health",
            action: "recalcular_carteira",
            status: "error",
            detail: { erro: erro.slice(0, 500) } as never,
          });
          return Response.json({ ok: false, erro }, { status: 500 });
        }
      },
    },
  },
});
