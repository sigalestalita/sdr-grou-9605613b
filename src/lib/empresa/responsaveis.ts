/*
 * Responsáveis que a empresa herda do lead.
 *
 * A empresa nasce do lead (vincular_lead) no instante em que o lead entra, e o
 * responsável do lead às vezes chega milissegundos depois (alinhado ao RD,
 * roteamento do WhatsApp, SDR que assume a conversa). A empresa ficava sem SDR
 * para sempre. E consultoria é sempre da Mariana: ela atende, vende e é a CS
 * (regra da Talita, 02/12/2026) — a empresa de consultoria sem dono ficava
 * "esperando a gestão definir o dono" mesmo com a Mariana já atendendo.
 *
 * Só completa o que está vazio: nunca troca um SDR ou dono já escolhido.
 */

export type EmpresaResp = {
  id: string;
  sdr_user_id: string | null;
  owner_user_id: string | null;
  tipo_lead: string | null;
};
export type LeadResp = {
  company_id: string;
  assigned_to: string | null;
  lead_type: string | null;
  updated_at: string;
};

export function completarResponsaveis(
  empresas: EmpresaResp[],
  leads: LeadResp[],
  donoDasConsultorias: string,
): Array<{ id: string; sdr_user_id?: string; owner_user_id?: string }> {
  // Lead mais recente com responsável, por empresa.
  const ultimo = new Map<string, LeadResp>();
  for (const l of leads) {
    if (!l.assigned_to) continue;
    const atual = ultimo.get(l.company_id);
    if (!atual || l.updated_at > atual.updated_at) ultimo.set(l.company_id, l);
  }
  const consultoriaPeloLead = new Set(
    leads.filter((l) => l.lead_type === "consultoria").map((l) => l.company_id),
  );
  const out: Array<{ id: string; sdr_user_id?: string; owner_user_id?: string }> = [];
  for (const e of empresas) {
    const patch: { id: string; sdr_user_id?: string; owner_user_id?: string } = { id: e.id };
    const l = ultimo.get(e.id);
    if (!e.sdr_user_id && l?.assigned_to) patch.sdr_user_id = l.assigned_to;
    const consultoria = e.tipo_lead === "consultoria" || consultoriaPeloLead.has(e.id);
    if (!e.owner_user_id && consultoria) patch.owner_user_id = donoDasConsultorias;
    if (patch.sdr_user_id || patch.owner_user_id) out.push(patch);
  }
  return out;
}
