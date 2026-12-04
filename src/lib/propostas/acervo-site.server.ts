import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { programaDaSecao } from "@/lib/propostas/acervo";
import { campoDeValorZ } from "@/lib/propostas/campo-valor-z";

/*
 * Recebe a apresentação comercial capturada do site (apresentacao.grougp.com)
 * pelo script scripts/apresentacao/capturar.cjs e troca o acervo de slides.
 *
 * O token não fica no banco: só o hash (app_settings.acervo_site_token.hash).
 * Primeiro cada imagem chega sozinha ("slide"); no fim, "concluir" grava as
 * linhas do acervo, tira as da importação anterior e guarda os preços.
 */

const BUCKET = "propostas-slides";
const CHAVE_TOKEN = "acervo_site_token";
const CHAVE_VALORES = "acervo_valores";
const MAX_IMAGEM = 8 * 1024 * 1024;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function admin(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function tokenValido(cabecalho: string | null): Promise<boolean> {
  const token = (cabecalho ?? "").replace(/^Bearer\s+/i, "").trim();
  if (token.length < 32) return false;
  const db = await admin();
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", CHAVE_TOKEN)
    .maybeSingle();
  const esperado = (data?.value as { hash?: string } | null)?.hash;
  if (!esperado || !/^[0-9a-f]{64}$/.test(esperado)) return false;
  const recebido = createHash("sha256").update(token).digest("hex");
  return timingSafeEqual(Buffer.from(recebido), Buffer.from(esperado));
}

const importacaoZ = z.string().regex(/^site-\d{10,16}$/);

const slideZ = z.object({
  acao: z.literal("slide"),
  importacao: importacaoZ,
  ordem: z.number().int().min(1).max(400),
  arquivo: z
    .string()
    .min(100)
    .max(Math.ceil((MAX_IMAGEM * 4) / 3) + 8),
});

const concluirZ = z.object({
  acao: z.literal("concluir"),
  importacao: importacaoZ,
  slides: z
    .array(
      z.object({
        ordem: z.number().int().min(1).max(400),
        programaNome: z.string().trim().min(1).max(160),
        titulo: z.string().trim().max(300).nullable(),
        imagemUrl: z.string().url().max(1000),
        campos: z.array(campoDeValorZ).max(80),
      }),
    )
    .min(1)
    .max(400),
});

export const pedidoAcervoSiteZ = z.discriminatedUnion("acao", [slideZ, concluirZ]);

export async function receberAcervoDoSite(pedido: z.infer<typeof pedidoAcervoSiteZ>) {
  const db = await admin();
  if (pedido.acao === "slide") {
    const bytes = Buffer.from(pedido.arquivo, "base64");
    // JPEG começa com FF D8: nada além de imagem entra no bucket.
    if (bytes.length > MAX_IMAGEM || bytes[0] !== 0xff || bytes[1] !== 0xd8)
      throw new Error("Imagem inválida");
    const caminho = `acervo/${pedido.importacao}/${String(pedido.ordem).padStart(3, "0")}.jpg`;
    const { error } = await db.storage.from(BUCKET).upload(caminho, bytes, {
      contentType: "image/jpeg",
      upsert: true,
      cacheControl: "31536000",
    });
    if (error) throw new Error(error.message);
    return { url: db.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl as string };
  }

  const pasta = `/${BUCKET}/acervo/${pedido.importacao}/`;
  if (pedido.slides.some((s) => !s.imagemUrl.includes(pasta)))
    throw new Error("Imagem fora da pasta desta importação");

  // Slide que a gestão escondeu continua escondido (mesmo programa e título).
  const { data: antigos } = await db
    .from("proposta_acervo_slides")
    .select("programa, titulo, ativo");
  const escondidos = new Set(
    ((antigos ?? []) as Array<{ programa: string; titulo: string | null; ativo: boolean }>)
      .filter((r) => !r.ativo)
      .map((r) => `${r.programa}|${r.titulo ?? ""}`),
  );

  const linhas = pedido.slides.map((s) => {
    const { programa, secao } = programaDaSecao(s.programaNome);
    return {
      ordem: s.ordem,
      programa,
      secao,
      titulo: s.titulo,
      imagem_url: s.imagemUrl,
      importacao: pedido.importacao,
      ativo: !escondidos.has(`${programa}|${s.titulo ?? ""}`),
    };
  });
  const { error: insErr } = await db.from("proposta_acervo_slides").insert(linhas);
  if (insErr) throw new Error(insErr.message);
  const { error: delErr } = await db
    .from("proposta_acervo_slides")
    .delete()
    .neq("importacao", pedido.importacao);
  if (delErr) throw new Error(delErr.message);

  const valores: Record<string, unknown> = {};
  for (const s of pedido.slides) if (s.campos.length) valores[s.imagemUrl] = s.campos;
  const { error: valErr } = await db
    .from("app_settings")
    .upsert({ key: CHAVE_VALORES, value: valores, updated_at: new Date().toISOString() });
  if (valErr) throw new Error(valErr.message);

  return {
    ok: true,
    slides: linhas.length,
    secoes: new Set(linhas.map((l) => l.programa)).size,
    comPreco: Object.keys(valores).length,
    escondidos: linhas.filter((l) => !l.ativo).length,
  };
}
