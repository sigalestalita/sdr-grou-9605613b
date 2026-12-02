import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DestinatarioSchema, normalizarTelefone } from "@/lib/avisos-whatsapp/modelo";

/*
 * Avisos internos por WhatsApp (Configurações → "Avisos por WhatsApp").
 * Só gestão / super admin: conectar o número (QR da Evolution), escolher quem
 * recebe e mandar avisos. O envio em si fica em enviar.server.ts.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function exigirGestao(context: { supabase: unknown; userId: string }) {
  const { data } = await (context.supabase as Db).rpc("is_manager", { _user_id: context.userId });
  if (!data) throw new Error("Só a gestão mexe nos avisos por WhatsApp");
}

export const lerAvisosWhatsapp = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirGestao(context);
    const { lerConfigDoBanco } = await import("@/lib/avisos-whatsapp/enviar.server");
    const { estadoDaInstancia, evolutionConfigurada } =
      await import("@/lib/avisos-whatsapp/evolution.server");
    const config = await lerConfigDoBanco();
    const estado = evolutionConfigurada()
      ? await estadoDaInstancia(config.instancia)
      : { estado: "nao_configurado" as const };
    const supabase = context.supabase as Db;
    const [{ data: perfis }, { data: links }, { data: logs }] = await Promise.all([
      supabase.from("profiles").select("id, full_name, email"),
      supabase.from("user_teams").select("user_id, team"),
      supabase
        .from("integration_logs")
        .select("created_at, status, detail")
        .eq("provider", "whatsapp_avisos")
        .order("created_at", { ascending: false })
        .limit(10),
    ]);
    const ativos = new Set(((links ?? []) as Array<{ user_id: string }>).map((l) => l.user_id));
    return {
      euId: context.userId,
      config,
      estado,
      pessoas: (
        (perfis ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>
      )
        .filter((p) => ativos.has(p.id))
        .map((p) => ({ id: p.id, nome: p.full_name || p.email || p.id }))
        .sort((a, b) => a.nome.localeCompare(b.nome)),
      ultimos: (
        (logs ?? []) as Array<{
          created_at: string;
          status: string;
          detail: Record<string, unknown> | null;
        }>
      ).map((l) => ({
        created_at: l.created_at,
        status: l.status,
        enviados: Number(l.detail?.enviados ?? 0),
        destinatarios: Number(l.detail?.destinatarios ?? 0),
        inicio: String(l.detail?.inicio ?? ""),
      })),
    };
  });

export const conectarNumeroDeAvisos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirGestao(context);
    const { lerConfigDoBanco } = await import("@/lib/avisos-whatsapp/enviar.server");
    const { qrCodeParaConectar } = await import("@/lib/avisos-whatsapp/evolution.server");
    const config = await lerConfigDoBanco();
    return qrCodeParaConectar(config.instancia);
  });

export const desconectarNumeroDeAvisos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirGestao(context);
    const { lerConfigDoBanco } = await import("@/lib/avisos-whatsapp/enviar.server");
    const { desconectar } = await import("@/lib/avisos-whatsapp/evolution.server");
    await desconectar((await lerConfigDoBanco()).instancia);
    return { ok: true };
  });

export const salvarDestinatariosDosAvisos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ destinatarios: z.array(DestinatarioSchema).max(100) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await exigirGestao(context);
    const invalidos = data.destinatarios.filter((d) => !normalizarTelefone(d.telefone));
    if (invalidos.length) throw new Error("Há telefone inválido na lista (use DDD + número)");
    const vistos = new Set<string>();
    const destinatarios = data.destinatarios
      .filter((d) => (vistos.has(d.user_id) ? false : (vistos.add(d.user_id), true)))
      .map((d) => ({ ...d, telefone: normalizarTelefone(d.telefone)! }));
    const { lerConfigDoBanco, gravarConfig } = await import("@/lib/avisos-whatsapp/enviar.server");
    const config = await lerConfigDoBanco();
    await gravarConfig({ ...config, destinatarios });
    return { ok: true };
  });

export const enviarAvisoWhatsapp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        texto: z.string().trim().min(1).max(12000),
        equipes: z.array(z.string().max(40)).max(20).nullable().default(null),
        userIds: z.array(z.string().uuid()).max(100).nullable().default(null),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await exigirGestao(context);
    const { enviarAviso } = await import("@/lib/avisos-whatsapp/enviar.server");
    return enviarAviso({ ...data, origem: "tela", por: context.userId });
  });
