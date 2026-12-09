import type { SupabaseClient } from "@supabase/supabase-js";
import { phoneKey } from "@/lib/whatsapp/phone";

/*
 * Card do SDR que chega do RD antes de ter contato.
 *
 * A sincronização incremental lê os cards criados nos últimos minutos. Se a
 * SDR cria o card e liga o contato um minuto depois, o Compass via um card
 * sem pessoa e criava um lead com o nome da empresa, sem e-mail nem
 * telefone: a cadência começava num lead que não existe, e o lead de verdade
 * (com o contato) entrava em paralelo (caso Lupeon, 07/12/2026).
 *
 * Agora esse lead nasce escondido e com a cadência pausada, e a cada rodada
 * os dos últimos 3 dias são relidos no RD: com o contato, o lead é completado
 * e liberado; se já existe lead com o mesmo e-mail ou telefone, junta nele.
 */

export type ContatoDoCard = {
  nome: string | null;
  email: string | null;
  telefone: string | null;
  cargo: string | null;
};

export function contatoDoCard(card: unknown): ContatoDoCard | null {
  const c = (
    card as {
      contacts?: Array<{
        name?: string | null;
        title?: string | null;
        emails?: Array<{ email?: string | null }>;
        phones?: Array<{ phone?: string | null }>;
      }>;
    } | null
  )?.contacts?.[0];
  if (!c) return null;
  const email = c.emails?.find((e) => e.email?.trim())?.email?.trim() ?? null;
  const telefone = c.phones?.find((p) => p.phone?.trim())?.phone?.trim() ?? null;
  const nome = c.name?.trim() || null;
  if (!email && !telefone && !nome) return null;
  return { nome, email, telefone, cargo: c.title?.trim() || null };
}

/** Card sem pessoa: sem e-mail e sem telefone não dá para achar nem falar com ninguém. */
export function cardSemContato(email: string | null, telefone: string | null): boolean {
  return !email?.trim() && !telefone?.trim();
}

const RD_BASE = "https://crm.rdstation.com/api/v1";

export async function completarLeadsSemContato(
  db: SupabaseClient,
  token: string,
): Promise<{ completados: number; juntados: number }> {
  const desde = new Date(Date.now() - 3 * 86400000).toISOString();
  const { data } = await db
    .from("leads")
    .select("id, name, rd_deal_id, contact_id")
    .not("rd_deal_id", "is", null)
    .is("email", null)
    .is("phone", null)
    .gte("created_at", desde)
    .limit(30);
  const pendentes = (data ?? []) as Array<{
    id: string;
    name: string | null;
    rd_deal_id: string;
    contact_id: string | null;
  }>;
  let completados = 0;
  let juntados = 0;
  for (const lead of pendentes) {
    let card: unknown = null;
    try {
      const qs = new URLSearchParams({ token }).toString();
      const res = await fetch(`${RD_BASE}/deals/${encodeURIComponent(lead.rd_deal_id)}?${qs}`, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) continue;
      card = await res.json();
    } catch {
      continue;
    }
    const contato = contatoDoCard(card);
    if (!contato || cardSemContato(contato.email, contato.telefone)) continue;

    // Já existe lead dessa pessoa? Junta nele.
    let outro: { id: string; rd_deal_id: string | null } | null = null;
    if (contato.email) {
      const { data: porEmail } = await db
        .from("leads")
        .select("id, rd_deal_id")
        .ilike("email", contato.email)
        .neq("id", lead.id)
        .limit(1);
      outro = ((porEmail ?? []) as Array<{ id: string; rd_deal_id: string | null }>)[0] ?? null;
    }
    const chave = phoneKey(contato.telefone);
    if (!outro && chave) {
      const { data: porTel } = await db
        .from("leads")
        .select("id, rd_deal_id")
        .eq("phone_key", chave)
        .neq("id", lead.id)
        .gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString())
        .limit(1);
      outro = ((porTel ?? []) as Array<{ id: string; rd_deal_id: string | null }>)[0] ?? null;
    }

    if (outro) {
      await db.from("integration_logs").insert({
        provider: "compass",
        action: "juntar_leads_duplicados",
        status: "ok",
        detail: {
          motivo: "Lead criado do card do RD antes do contato; juntado no lead da mesma pessoa",
          fica: outro.id,
          sai: lead.id,
          rd_deal_id: lead.rd_deal_id,
        },
      } as never);
      await db.from("lead_interactions").update({ lead_id: outro.id }).eq("lead_id", lead.id);
      await db.from("lead_touches").update({ lead_id: outro.id }).eq("lead_id", lead.id);
      await db
        .from("leads")
        .update({
          rd_deal_id: null,
          oculto_sdr: true,
          cadence_status: "encerrada",
          lost_reason: "Duplicado: card do RD lido antes de ter contato",
        } as never)
        .eq("id", lead.id);
      if (!outro.rd_deal_id)
        await db
          .from("leads")
          .update({ rd_deal_id: lead.rd_deal_id } as never)
          .eq("id", outro.id);
      if (lead.contact_id)
        await db
          .from("contacts")
          .update({ arquivado_em: new Date().toISOString() } as never)
          .eq("id", lead.contact_id)
          .is("email", null)
          .is("telefone", null);
      juntados++;
    } else {
      await db
        .from("leads")
        .update({
          ...(contato.nome ? { name: contato.nome } : {}),
          email: contato.email,
          phone: contato.telefone,
          ...(contato.cargo ? { position: contato.cargo } : {}),
          oculto_sdr: false,
          cadence_status: "ativa",
        } as never)
        .eq("id", lead.id);
      completados++;
    }
  }
  return { completados, juntados };
}
