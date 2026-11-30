import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = {
  supabase: { rpc: (f: string, a: unknown) => PromiseLike<{ data: unknown }> };
  userId: string;
};

async function exigirGestao(context: Ctx) {
  const { data: isMgr } = await context.supabase.rpc("is_manager", { _user_id: context.userId });
  if (!isMgr) throw new Error("Apenas gestores veem a integração do Meta.");
}

function urlDoWebhook() {
  const base = (process.env.APP_PUBLIC_URL || "https://compass.grougp.com").replace(/\/$/, "");
  return `${base}/api/public/meta/leads`;
}

/** Situação do webhook de leads do Meta, para a tela de Configurações. */
export const getStatusMetaLeads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirGestao(context as unknown as Ctx);
    const { configMetaLeads } = await import("./meta-leads.server");
    const cfg = configMetaLeads();
    const faltando = [
      cfg.pageToken ? null : "META_LEADS_PAGE_TOKEN",
      cfg.appSecret ? null : "META_APP_SECRET",
      cfg.appId ? null : "META_APP_ID",
    ].filter((v): v is string => !!v);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: logs }, { data: est }, { data: chegadas }] = await Promise.all([
      supabaseAdmin
        .from("integration_logs")
        .select("created_at, status, detail")
        .eq("provider", "meta_leads")
        .order("created_at", { ascending: false })
        .limit(15),
      supabaseAdmin
        .from("app_settings")
        .select("value, updated_at")
        .eq("key", "meta_leads_recuperacao")
        .maybeSingle(),
      // Por onde os leads do Meta entraram nos últimos 7 dias.
      supabaseAdmin
        .from("leads")
        .select("form_payload")
        .eq("source", "meta_ads")
        .gte("created_at", new Date(Date.now() - 7 * 86400000).toISOString())
        .limit(2000),
    ]);
    const porCaminho = { direto: 0, planilha: 0 };
    for (const l of (chegadas ?? []) as Array<{ form_payload: { via?: string } | null }>)
      if (l.form_payload?.via === "meta_webhook") porCaminho.direto++;
      else porCaminho.planilha++;
    return {
      webhookUrl: urlDoWebhook(),
      faltando,
      porCaminho,
      recuperacao: (est?.value ?? null) as null | {
        ultimo?: string;
        formularios?: number;
        lidos?: number;
        novos?: number;
        erros?: string[];
      },
      ultimos: (logs ?? []).map((l) => ({
        em: l.created_at as string,
        status: l.status as string,
        detalhe: (l.detail ?? {}) as unknown as {
          resultado?: string;
          via?: string;
          nome?: string;
          email?: string;
          formulario?: string;
          erro?: string;
          sem_campo?: string[];
          passos?: Array<{ passo: string; ok: boolean; erro?: string }>;
        },
      })),
    };
  });

/** Página, permissões do token, formulários e se o webhook está assinado. */
export const diagnosticoMeta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirGestao(context as unknown as Ctx);
    const { diagnosticoMetaLeads } = await import("./meta-leads.server");
    return diagnosticoMetaLeads();
  });

/** Cadastra o webhook no app e assina o app na página. */
export const assinarWebhookMeta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirGestao(context as unknown as Ctx);
    const { assinarWebhookDoMeta } = await import("./meta-leads.server");
    return { passos: await assinarWebhookDoMeta(urlDoWebhook()) };
  });

/** Busca agora os leads dos últimos dias em todos os formulários e grava o que faltar. */
export const buscarLeadsDoMetaAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dias: z.number().int().min(1).max(90) }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirGestao(context as unknown as Ctx);
    const { recuperarLeadsDoMeta } = await import("./meta-leads.server");
    return recuperarLeadsDoMeta({ desde: new Date(Date.now() - data.dias * 86400000) });
  });
