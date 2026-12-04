import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Composição da nota de saúde de um cliente (ficha da empresa). */
export const composicaoDaSaude = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ clientUid: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    const { entradaDaSaude } = await import("@/lib/cs/cs-core.server");
    const { computeHealthBreakdown } = await import("@/lib/cs-types");
    const { explicarSaude } = await import("@/lib/cs/saude-explicada");
    const e = await entradaDaSaude(context.supabase, data.clientUid);
    if (!e) return null;
    const { score, breakdown } = computeHealthBreakdown(e.input, e.weights, e.points, e.options);
    return { score, ...explicarSaude(e.input, breakdown) };
  });
