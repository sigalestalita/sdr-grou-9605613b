import { createFileRoute } from "@tanstack/react-router";

/**
 * POST /api/public/integracao — o Sales Coach grava aqui a análise de cada reunião.
 * Authorization: Bearer compass_… (gerado em Configurações → Integração com o Sales Coach).
 * Corpo: { action, ... }; ver src/lib/integracao-sales-coach.server.ts.
 */
export const Route = createFileRoute("/api/public/integracao")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const erro = (codigo: number, msg: string) =>
          Response.json({ error: msg, erro: msg }, { status: codigo });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { resumoDaResposta } = await import("@/lib/integracao-sales-coach-log");
        const { acaoSalesCoach, tokenValido, ErroIntegracao } =
          await import("@/lib/integracao-sales-coach.server");
        const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
        if (!(await tokenValido(db, request.headers.get("authorization") ?? "")))
          return erro(401, "Token inválido ou revogado");
        let body: Record<string, unknown> = {};
        try {
          const b = await request.json();
          if (b && typeof b === "object" && !Array.isArray(b)) body = b as Record<string, unknown>;
        } catch {
          return erro(400, "Corpo inválido");
        }
        // Cada chamada fica registrada (sem o texto da nota): o que o Sales
        // Coach pediu, para qual negócio e como terminou. Sem isso não dava
        // para saber por que uma reunião não chegou (Lupeon, 08/12/2026).
        const { resumoDaChamada } = await import("@/lib/integracao-sales-coach-log");
        const registrar = async (status: "ok" | "erro", extra: Record<string, unknown>) => {
          try {
            await db.from("integration_logs").insert({
              provider: "sales_coach",
              action: String(body.action ?? "?").slice(0, 40),
              status,
              detail: { ...resumoDaChamada(body), ...extra },
            } as never);
          } catch {
            /* o registro nunca derruba a integração */
          }
        };
        try {
          const resposta = await acaoSalesCoach(db, body);
          await registrar("ok", resumoDaResposta(resposta));
          return Response.json(resposta);
        } catch (e) {
          const codigo = e instanceof ErroIntegracao ? e.codigo : 500;
          const msg = e instanceof Error ? e.message : String(e);
          if (codigo >= 500) console.error("[integracao sales coach]", msg);
          await registrar("erro", { codigo, erro: msg.slice(0, 500) });
          return erro(codigo, msg);
        }
      },
      GET: async () => Response.json({ error: "Use POST" }, { status: 405 }),
    },
  },
});
