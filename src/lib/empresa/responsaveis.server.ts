import { completarResponsaveis, type EmpresaResp, type LeadResp } from "./responsaveis";

const MARIANA_BORGES_USER_ID = "81068193-826f-42e8-8670-df87fcdfecf5";
/**
 * Só lead que chegou há pouco (o caso da empresa que nasce junto com o lead).
 * O histórico antigo é decisão da gestão, não do robô.
 */
const JANELA_DIAS = 3;

/** Completa SDR e dono das empresas a partir dos leads recentes (roda com as automações). */
export async function completarResponsaveisDasEmpresas(): Promise<{ atualizadas: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabaseAdmin as any;
  const desde = new Date(Date.now() - JANELA_DIAS * 86_400_000).toISOString();
  const { data: leads, error } = await db
    .from("leads")
    .select("company_id, assigned_to, lead_type, updated_at")
    .not("company_id", "is", null)
    .gte("created_at", desde)
    .order("updated_at", { ascending: false })
    .limit(3000);
  if (error) throw new Error(error.message);
  const ids = [...new Set(((leads ?? []) as LeadResp[]).map((l) => l.company_id))];
  if (!ids.length) return { atualizadas: 0 };

  // Quem atende consultoria pode ser trocado na configuração da IA do WhatsApp.
  const { data: cfg } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "whatsapp_ai_agent")
    .maybeSingle();
  const dono =
    (cfg?.value as { consultoriaHandoffUserId?: string | null } | null)?.consultoriaHandoffUserId ??
    MARIANA_BORGES_USER_ID;

  const empresas: EmpresaResp[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error: e } = await db
      .from("companies")
      .select("id, sdr_user_id, owner_user_id, tipo_lead")
      .in("id", ids.slice(i, i + 200))
      .eq("ativo", true)
      .or("sdr_user_id.is.null,owner_user_id.is.null");
    if (e) throw new Error(e.message);
    empresas.push(...((data ?? []) as EmpresaResp[]));
  }
  const mudancas = completarResponsaveis(empresas, (leads ?? []) as LeadResp[], dono);
  let atualizadas = 0;
  for (const m of mudancas) {
    const { id, ...patch } = m;
    // A condição "ainda vazio" vai junto: nunca sobrescreve quem a gestão escolheu no meio tempo.
    let q = db.from("companies").update(patch).eq("id", id);
    if (patch.sdr_user_id) q = q.is("sdr_user_id", null);
    if (patch.owner_user_id) q = q.is("owner_user_id", null);
    const { error: e } = await q;
    if (!e) atualizadas++;
  }
  return { atualizadas };
}
