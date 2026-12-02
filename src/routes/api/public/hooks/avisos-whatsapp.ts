import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Body = z.object({
  texto: z.string().trim().min(1).max(12000),
  equipes: z.array(z.string().max(40)).max(20).nullable().default(null),
  userIds: z.array(z.string().uuid()).max(100).nullable().default(null),
  origem: z.string().max(60).default("hook"),
});

/**
 * Aviso interno por WhatsApp (número de avisos na Evolution API).
 * POST /api/public/hooks/avisos-whatsapp?token=<token do CS>
 * body: { texto, equipes?, userIds?, origem? } — sem filtro, vai para todos os destinatários ativos.
 * Usado pelo banco (net.http_post) para mandar as novidades do Compass.
 */
export const Route = createFileRoute("/api/public/hooks/avisos-whatsapp")({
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
        const { enviarAviso } = await import("@/lib/avisos-whatsapp/enviar.server");
        try {
          const r = await enviarAviso({ ...parsed.data, por: null });
          return Response.json({ ok: true, ...r });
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
