import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Body = z.object({
  dryRun: z.boolean().default(true),
  itens: z
    .array(
      z.object({
        company_id: z.string().uuid(),
        rd_user_id: z.string().regex(/^[0-9a-f]{24}$/),
        deal_stage_id: z.string().regex(/^[0-9a-f]{24}$/),
        nome: z.string().trim().max(200).optional(),
      }),
    )
    .min(1)
    .max(50),
});

/**
 * Cria no RD o card do funil [CS] Novos para empresas que ficaram sem ele (venda ganha
 * que o Pluga não pegou). POST /api/public/hooks/rd-cs-novos?token=<token do CS>
 * body: { dryRun?: boolean (padrão true), itens: [{ company_id, rd_user_id, deal_stage_id, nome? }] }
 * Chamado pela gestão pelo banco (pg_net), para o token do RD não sair do servidor.
 */
export const Route = createFileRoute("/api/public/hooks/rd-cs-novos")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const token =
          url.searchParams.get("token") ?? request.headers.get("x-cs-inbound-token") ?? "";
        const { getInboundToken } = await import("@/lib/cs/integrations.server");
        const expected = await getInboundToken(false);
        if (!expected || token !== expected) return new Response("Unauthorized", { status: 401 });
        const parsed = Body.safeParse(await request.json().catch(() => ({})));
        if (!parsed.success)
          return Response.json({ ok: false, error: "corpo inválido" }, { status: 400 });
        const { criarCardsCsNovosNoRd } = await import("@/lib/rd/rd-cs-novos.server");
        try {
          const itens = await criarCardsCsNovosNoRd(parsed.data.itens, parsed.data.dryRun);
          return Response.json({ ok: true, itens });
        } catch (e) {
          return Response.json(
            { ok: false, error: e instanceof Error ? e.message : String(e) },
            { status: 500 },
          );
        }
      },
    },
  },
});
