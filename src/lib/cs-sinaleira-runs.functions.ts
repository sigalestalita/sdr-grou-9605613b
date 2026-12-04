import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Histórico das rodadas da Sinaleira PDA. Todos os times (só leitura). */
export const listarRodadasDaSinaleira = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { listarRodadasNoBanco } = await import("@/lib/cs/sinaleira-runs.server");
    const runs = await listarRodadasNoBanco();
    return { runs };
  });
