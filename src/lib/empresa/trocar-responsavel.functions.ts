import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ENTIDADES_RESPONSAVEL, campoPermitido, type EntidadeResponsavel } from "./responsavel-ficha";

const schema = z.object({
  entidade: z.enum(ENTIDADES_RESPONSAVEL),
  ids: z.array(z.string().trim().min(1).max(80)).min(1).max(200),
  campo: z.string().trim().min(1).max(80),
  destino: z.string().uuid().nullable(),
  motivo: z.string().trim().max(500).optional(),
});

export type TrocaDeResponsavel = z.infer<typeof schema>;

type Rpc = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: number | null; error: { message: string } | null }>;
};

/**
 * Troca o responsável e grava o histórico. A função no banco marca
 * provenance.<campo> = 'manual' (onde a tabela tem provenance) e não mexe no
 * nome original do RD. Quem pode escrever é a RLS de cada tabela.
 */
export async function trocarResponsavelNucleo(
  supabase: SupabaseClient,
  data: TrocaDeResponsavel,
): Promise<{ atualizados: number }> {
  if (!campoPermitido(data.entidade as EntidadeResponsavel, data.campo)) {
    throw new Error("Esse campo não pode ser trocado por aqui");
  }
  const { data: n, error } = await (supabase as unknown as Rpc).rpc("trocar_responsavel", {
    _entidade: data.entidade,
    _ids: data.ids,
    _campo: data.campo,
    _destino: data.destino,
    _motivo: data.motivo ?? null,
  });
  if (error) throw new Error(error.message);
  return { atualizados: Number(n ?? 0) };
}

export const trocarResponsavel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => schema.parse(d))
  .handler(async ({ data, context }) => trocarResponsavelNucleo(context.supabase, data));
