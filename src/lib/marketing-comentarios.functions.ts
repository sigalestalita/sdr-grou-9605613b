import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CtxNucleo } from "./nucleo";
export const ComentarPlanoSchema = z.object({
  plano_id: z.string().uuid(),
  peca_chave: z.string().max(60).nullable(),
  texto: z.string().trim().min(1).max(5000),
  bloqueante: z.boolean().default(false),
});
export const ResolverComentarioSchema = z.object({
  id: z.string().uuid(),
  resolvido: z.boolean(),
  versao: z.string(),
});
export async function comentarPlanoNucleo(
  ctx: CtxNucleo,
  data: z.infer<typeof ComentarPlanoSchema>,
) {
  const { data: plano, error: erroPlano } = await ctx.supabase
    .from("mkt_planos")
    .select("id,plano")
    .eq("id", data.plano_id)
    .single();
  if (erroPlano) throw new Error(erroPlano.message);
  if (data.peca_chave) {
    const p = z.object({ regua: z.array(z.object({ chave: z.string() })) }).parse(plano.plano);
    if (!p.regua.some((x) => x.chave === data.peca_chave)) throw new Error("Peça não encontrada.");
  }
  const r = await ctx.supabase
    .from("mkt_plano_comentarios")
    .insert({ ...data, autor: ctx.userId })
    .select("id")
    .single();
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
export const comentarPlano = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ComentarPlanoSchema.parse(d))
  .handler(({ context, data }) => comentarPlanoNucleo(context, data));
export async function resolverComentarioNucleo(
  ctx: CtxNucleo,
  data: z.infer<typeof ResolverComentarioSchema>,
) {
  const r = await ctx.supabase
    .from("mkt_plano_comentarios")
    .update({ resolvido: data.resolvido })
    .eq("id", data.id)
    .eq("updated_at", data.versao)
    .select("id")
    .maybeSingle();
  if (r.error) throw new Error(r.error.message);
  if (!r.data) throw new Error("O comentário mudou. Atualize a página.");
  return r.data;
}
export const resolverComentario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ResolverComentarioSchema.parse(d))
  .handler(({ context, data }) => resolverComentarioNucleo(context, data));
