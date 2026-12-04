import { z } from "zod";

/** Validação de um valor editável em cima de um slide (ver CampoDeValor em render.ts). */
export const campoDeValorZ = z.object({
  x: z.number().min(-5).max(105),
  y: z.number().min(-5).max(105),
  w: z.number().min(0).max(110),
  h: z.number().min(0).max(110),
  texto: z.string().max(200),
  fonte: z.number().min(0.1).max(20),
  peso: z.number().int().min(100).max(1000),
  cor: z.string().max(60),
  alinhar: z.enum(["left", "center", "right"]),
  familia: z.string().max(60).nullable().optional(),
});

export const valoresDosSlidesZ = z.record(
  z.string().regex(/^\d{1,3}$/),
  z.array(campoDeValorZ).max(80),
);
