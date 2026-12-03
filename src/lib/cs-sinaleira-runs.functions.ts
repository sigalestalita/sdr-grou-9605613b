import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Histórico das rodadas da Sinaleira PDA. CS e gestão. */
export const listarRodadasDaSinaleira = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertCsAccess } = await import("@/lib/cs/integrations.server");
    const access = await assertCsAccess(context.userId);
    if (!access.isManager && !access.inCs) {
      throw new Error("Acesso restrito ao time de Customer Success");
    }
    const { listarRodadasNoBanco } = await import("@/lib/cs/sinaleira-runs.server");
    const runs = await listarRodadasNoBanco();
    return { runs };
  });
