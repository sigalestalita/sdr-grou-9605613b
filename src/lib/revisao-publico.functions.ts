import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/*
 * Página pública /revisao/<token>, sem login. Tudo pelo service role e sempre
 * a partir do hash do token. Nunca devolve contatos, só números da base; o
 * link nunca publica, agenda nem envia campanha.
 */
const Token = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Link inválido");
export const VerRevisaoSchema = z.object({ token: Token });
export const ComentarLinkSchema = z.object({
  token: Token,
  peca_chave: z.string().max(60).nullable(),
  texto: z.string().trim().min(1).max(3000),
  trecho: z.string().max(2000).nullable().default(null),
  trecho_inicio: z.number().int().min(0).nullable().default(null),
  trecho_fim: z.number().int().min(0).nullable().default(null),
});
export const DecidirPecaSchema = z
  .object({
    token: Token,
    peca_chave: z.string().max(60),
    decisao: z.enum(["aprovou", "pediu_ajuste"]),
    comentario: z.string().trim().max(3000).default(""),
  })
  .refine(
    (d) => d.decisao === "aprovou" || d.comentario.length > 0,
    "Explique o ajuste no comentário.",
  );

export const verRevisao = createServerFn({ method: "POST" })
  .inputValidator((d) => VerRevisaoSchema.parse(d))
  .handler(async ({ data }) => {
    const { verRevisaoNucleo } = await import("./revisao-publico.server");
    return verRevisaoNucleo(data);
  });
export const comentarPeloLink = createServerFn({ method: "POST" })
  .inputValidator((d) => ComentarLinkSchema.parse(d))
  .handler(async ({ data }) => {
    const { comentarPeloLinkNucleo } = await import("./revisao-publico.server");
    return comentarPeloLinkNucleo(data);
  });
export const decidirPeca = createServerFn({ method: "POST" })
  .inputValidator((d) => DecidirPecaSchema.parse(d))
  .handler(async ({ data }) => {
    const { decidirPecaNucleo } = await import("./revisao-publico.server");
    return decidirPecaNucleo(data);
  });
export const aprovarCampanha = createServerFn({ method: "POST" })
  .inputValidator((d) => VerRevisaoSchema.parse(d))
  .handler(async ({ data }) => {
    const { aprovarCampanhaNucleo } = await import("./revisao-publico.server");
    return aprovarCampanhaNucleo(data);
  });
