import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CriarRelatorioSchema } from "./marketing/relatorio";

/*
 * Relatório compartilhável de campanhas: o time cria o link (com login) e
 * qualquer pessoa com o link vê os números em /relatorio/<token>, sem login.
 * Núcleo em relatorio-compartilhado.server.ts.
 */
const Token = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Link inválido");
export const VerRelatorioSchema = z.object({
  token: Token,
  senha: z.string().max(60).optional(),
});
export const ListarRelatoriosSchema = z.object({
  email_id: z.string().uuid().optional(),
  plano_id: z.string().uuid().optional(),
});
export const RevogarRelatorioSchema = z.object({ id: z.string().uuid() });

export const criarRelatorio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => CriarRelatorioSchema.parse(d))
  .handler(async ({ context, data }) => {
    const { criarRelatorioNucleo } = await import("./relatorio-compartilhado.server");
    return criarRelatorioNucleo(context, data);
  });

export const listarRelatorios = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ListarRelatoriosSchema.parse(d))
  .handler(async ({ context, data }) => {
    const { listarRelatoriosNucleo } = await import("./relatorio-compartilhado.server");
    return listarRelatoriosNucleo(context, data);
  });

export const revogarRelatorio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => RevogarRelatorioSchema.parse(d))
  .handler(async ({ context, data }) => {
    const { revogarRelatorioNucleo } = await import("./relatorio-compartilhado.server");
    return revogarRelatorioNucleo(context, data);
  });

export const verRelatorio = createServerFn({ method: "POST" })
  .inputValidator((d) => VerRelatorioSchema.parse(d))
  .handler(async ({ data }) => {
    const { verRelatorioNucleo } = await import("./relatorio-compartilhado.server");
    return verRelatorioNucleo(data);
  });
