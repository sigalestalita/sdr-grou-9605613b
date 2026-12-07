import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/*
 * "Não é cliente": empresa com ficha do CS sem venda de verdade (ex.: marcada
 * "Cliente" no RD só por ganhos históricos do HubSpot com valor 0). Desativa a
 * ficha sem apagar o histórico, tira o CS e as tarefas de cadência pendentes,
 * e fixa o ciclo de vida da empresa em oportunidade (com negócio aberto) ou
 * lead. A ficha fica marcada como desativada à mão: a sincronização do RD não
 * a reativa. CS ou gestão.
 */
export const marcarNaoCliente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clientUid: z.string().trim().min(1).max(20),
        motivo: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as unknown as SupabaseClient;
    const [{ data: gestao }, { data: cs }] = await Promise.all([
      sb.rpc("is_manager", { _user_id: context.userId }),
      sb.rpc("has_team", { _user_id: context.userId, _team: "cs" }),
    ]);
    if (!gestao && !cs) throw new Error("Só o CS ou a gestão marca que a empresa não é cliente");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const adm = supabaseAdmin as unknown as SupabaseClient;
    const { data: f } = await adm
      .from("cs_clients")
      .select("client_uid, company_id, nome_empresa, provenance")
      .eq("client_uid", data.clientUid)
      .maybeSingle();
    const ficha = f as {
      client_uid: string;
      company_id: string | null;
      nome_empresa: string;
      provenance: Record<string, unknown> | null;
    } | null;
    if (!ficha) throw new Error("Ficha não encontrada");
    const motivo = data.motivo?.trim() || "sem venda";

    const { error } = await adm
      .from("cs_clients")
      .update({
        ativo: false,
        cs_responsavel_id: null,
        provenance: { ...(ficha.provenance ?? {}), ativo: "manual" },
        updated_at: new Date().toISOString(),
      })
      .eq("client_uid", ficha.client_uid);
    if (error) throw new Error(error.message);
    await adm
      .from("cs_cadence_tasks")
      .delete()
      .eq("client_uid", ficha.client_uid)
      .eq("done", false);

    const { logTimeline } = await import("@/lib/cs/cs-core.server");
    await logTimeline(adm as never, {
      client_uid: ficha.client_uid,
      author_id: context.userId,
      event_type: "nao_cliente",
      title: "Marcada como não cliente: ficha do CS desativada",
      description: motivo,
    });

    let ciclo: "lead" | "oportunidade" | null = null;
    if (ficha.company_id) {
      const { count } = await adm
        .from("deals")
        .select("id", { count: "exact", head: true })
        .eq("company_id", ficha.company_id)
        .eq("status", "open")
        .is("arquivado_em", null);
      ciclo = (count ?? 0) > 0 ? "oportunidade" : "lead";
      await adm
        .from("companies")
        .update({
          lifecycle_manual: ciclo,
          lifecycle_manual_por: context.userId,
          lifecycle_manual_em: new Date().toISOString(),
          lifecycle_manual_motivo: `Não é cliente: ${motivo}`,
        })
        .eq("id", ficha.company_id);
      await adm.rpc("recalcular_ciclo_de_vida", { _company: ficha.company_id });
      await adm.from("company_activities").insert({
        company_id: ficha.company_id,
        tipo: "ciclo_de_vida",
        descricao: `Marcada como não cliente (${motivo}): ciclo de vida ${ciclo}, ficha do CS desativada e sem CS.`,
        occurred_at: new Date().toISOString(),
        author_id: context.userId,
      });
    }
    return { companyId: ficha.company_id, ciclo };
  });
