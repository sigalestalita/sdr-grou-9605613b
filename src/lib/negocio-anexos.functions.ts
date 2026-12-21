import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/*
 * Anexos do negócio (21/12/2026): PDF da proposta aceita, OC, contrato e outros
 * arquivos, guardados no bucket privado "negocio-anexos" em <dealId>/<arquivo>.
 * Quem vê o negócio vê os anexos (RLS de deal_anexos); o arquivo sai por link
 * assinado de 1 hora. Apaga quem anexou ou a gestão.
 */
const BUCKET = "negocio-anexos";
const LIMITE = 25 * 1024 * 1024;
export const TIPOS_DE_ANEXO = ["proposta", "oc", "contrato", "outro"] as const;
export type TipoDeAnexo = (typeof TIPOS_DE_ANEXO)[number];

export type AnexoDoNegocio = {
  id: string;
  tipo: TipoDeAnexo;
  nome: string;
  tamanho: number | null;
  observacao: string | null;
  criadoPor: string | null;
  criadoEm: string;
  url: string | null;
};

/** Nome de arquivo seguro para o caminho no bucket (sem acento nem barra). */
export function nomeSeguro(nome: string): string {
  const base = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return (base || "arquivo").slice(-120);
}

async function negocioVisivel(sb: unknown, dealId: string) {
  const { data } = await (sb as import("@supabase/supabase-js").SupabaseClient)
    .from("deals")
    .select("id")
    .eq("id", dealId)
    .maybeSingle();
  if (!data) throw new Error("Negócio não encontrado");
}

export const listarAnexos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dealId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<AnexoDoNegocio[]> => {
    const sb = context.supabase as unknown as import("@supabase/supabase-js").SupabaseClient;
    const { data: linhas, error } = await sb
      .from("deal_anexos")
      .select("id, tipo, nome, caminho, tamanho, observacao, criado_por, created_at")
      .eq("deal_id", data.dealId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const rows = (linhas ?? []) as Array<{
      id: string;
      tipo: TipoDeAnexo;
      nome: string;
      caminho: string;
      tamanho: number | null;
      observacao: string | null;
      criado_por: string | null;
      created_at: string;
    }>;
    if (!rows.length) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ids = [...new Set(rows.map((r) => r.criado_por).filter((x): x is string => !!x))];
    const [{ data: perfis }, { data: links }] = await Promise.all([
      ids.length
        ? supabaseAdmin.from("profiles").select("id, full_name, email").in("id", ids)
        : Promise.resolve({
            data: [] as Array<{ id: string; full_name: string | null; email: string | null }>,
          }),
      supabaseAdmin.storage.from(BUCKET).createSignedUrls(
        rows.map((r) => r.caminho),
        3600,
      ),
    ]);
    const nome = new Map(
      ((perfis ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>).map(
        (p) => [p.id, p.full_name || p.email || ""],
      ),
    );
    const url = new Map(
      ((links ?? []) as Array<{ path: string | null; signedUrl: string | null }>).map((l) => [
        l.path ?? "",
        l.signedUrl,
      ]),
    );
    return rows.map((r) => ({
      id: r.id,
      tipo: r.tipo,
      nome: r.nome,
      tamanho: r.tamanho,
      observacao: r.observacao,
      criadoPor: r.criado_por ? (nome.get(r.criado_por) ?? null) : null,
      criadoEm: r.created_at,
      url: url.get(r.caminho) ?? null,
    }));
  });

/** Libera o envio de um arquivo: devolve o caminho e o token do upload assinado. */
export const pedirEnvioDeAnexo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        dealId: z.string().uuid(),
        nome: z.string().min(1).max(200),
        tamanho: z.number().int().positive().max(LIMITE, "Arquivo maior que 25 MB"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await negocioVisivel(context.supabase, data.dealId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const caminho = `${data.dealId}/${crypto.randomUUID()}-${nomeSeguro(data.nome)}`;
    const { data: up, error } = await supabaseAdmin.storage
      .from(BUCKET)
      .createSignedUploadUrl(caminho);
    if (error || !up) throw new Error(error?.message ?? "Não foi possível liberar o envio");
    return { caminho, token: up.token };
  });

/** Registra o arquivo já enviado e anota no histórico do negócio. */
export const registrarAnexo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        dealId: z.string().uuid(),
        caminho: z.string().min(1).max(400),
        nome: z.string().min(1).max(200),
        tamanho: z.number().int().nonnegative().optional(),
        mime: z.string().max(120).optional(),
        tipo: z.enum(TIPOS_DE_ANEXO),
        observacao: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (!data.caminho.startsWith(`${data.dealId}/`)) throw new Error("Caminho inválido");
    const sb = context.supabase as unknown as import("@supabase/supabase-js").SupabaseClient;
    const { data: linha, error } = await sb
      .from("deal_anexos")
      .insert({
        deal_id: data.dealId,
        caminho: data.caminho,
        nome: data.nome,
        tamanho: data.tamanho ?? null,
        mime: data.mime ?? null,
        tipo: data.tipo,
        observacao: data.observacao || null,
        criado_por: context.userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const rotulo = {
      proposta: "Proposta",
      oc: "Ordem de compra",
      contrato: "Contrato",
      outro: "Arquivo",
    }[data.tipo];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("deal_activities").insert({
      deal_id: data.dealId,
      tipo: "nota",
      descricao: `${rotulo} anexada: ${data.nome}${data.observacao ? ` — ${data.observacao}` : ""}`,
      occurred_at: new Date().toISOString(),
      author_id: context.userId,
    } as never);
    return { id: (linha as { id: string }).id };
  });

export const removerAnexo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as unknown as import("@supabase/supabase-js").SupabaseClient;
    const { data: linha, error } = await sb
      .from("deal_anexos")
      .delete()
      .eq("id", data.id)
      .select("caminho")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!linha) throw new Error("Só quem anexou ou a gestão pode apagar este arquivo");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.storage.from(BUCKET).remove([(linha as { caminho: string }).caminho]);
    return { ok: true };
  });
