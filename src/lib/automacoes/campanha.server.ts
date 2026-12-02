import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { negocioInterrompeNutricao } from "./campanha";

export async function responsaveisDaEmpresa(
  db: SupabaseClient<Database>,
  companyId: string | null,
) {
  if (!companyId) return { cs: null, comercial: null, clientUid: null };
  const [conta, empresa] = await Promise.all([
    db
      .from("cs_clients")
      .select("client_uid,cs_responsavel_id,comercial_responsavel_id")
      .eq("company_id", companyId)
      .eq("ativo", true)
      .is("mesclado_em", null)
      .limit(2),
    db.from("companies").select("owner_user_id").eq("id", companyId).single(),
  ]);
  if (conta.error || empresa.error)
    throw new Error("Não foi possível conferir responsáveis da empresa.");
  const ficha = conta.data.length === 1 ? conta.data[0] : null;
  return {
    cs: ficha?.cs_responsavel_id ?? null,
    comercial: ficha?.comercial_responsavel_id ?? empresa.data.owner_user_id,
    clientUid: ficha?.client_uid ?? null,
  };
}
export async function campanhaSemRetorno(
  db: SupabaseClient<Database>,
  execucaoId: string,
  leadId: string,
  email: string | null,
  companyId: string | null,
) {
  const exec = await db
    .from("automacao_execucoes")
    .select("created_at")
    .eq("id", execucaoId)
    .single();
  if (exec.error) throw new Error("Não foi possível conferir a entrada da nutrição.");
  const desde = exec.data.created_at;
  if (companyId) {
    const negocios = await db
      .from("deals")
      .select("id,status,deal_data_ganho")
      .eq("company_id", companyId)
      .or(`status.eq.open,and(status.eq.won,deal_data_ganho.gte.${desde})`)
      .limit(1);
    if (negocios.error) throw new Error("Não foi possível conferir os negócios da empresa.");
    if (negocios.data.some((n) => negocioInterrompeNutricao(n.status, n.deal_data_ganho, desde)))
      return false;
  }
  if (email) {
    const [resposta, saiu] = await Promise.all([
      db
        .from("cs_emails")
        .select("id")
        .ilike("from_email", email.replace(/[%_]/g, "\\$&"))
        .eq("direction", "inbound")
        .gte("received_at", desde)
        .limit(1),
      db
        .from("email_descadastros")
        .select("id")
        .ilike("email", email.replace(/[%_]/g, "\\$&"))
        .limit(1),
    ]);
    if (resposta.error || saiu.error)
      throw new Error("Não foi possível conferir respostas e descadastros.");
    if (resposta.data.length || saiu.data.length) return false;
  }
  const conversas = await db.from("whatsapp_conversations").select("id").eq("lead_id", leadId);
  if (conversas.error) throw new Error("Não foi possível conferir conversas de WhatsApp.");
  if (conversas.data.length) {
    const resposta = await db
      .from("whatsapp_messages")
      .select("id")
      .in(
        "conversation_id",
        conversas.data.map((c) => c.id),
      )
      .eq("sender_type", "lead")
      .gte("created_at", desde)
      .limit(1);
    if (resposta.error) throw new Error("Não foi possível conferir respostas de WhatsApp.");
    if (resposta.data.length) return false;
  }
  return true;
}
