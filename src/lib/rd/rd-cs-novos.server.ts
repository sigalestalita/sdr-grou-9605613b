import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getRdToken } from "@/lib/rd-token.server";

const RD_BASE = "https://crm.rdstation.com/api/v1";

export interface ItemCsNovos {
  /** companies.id no Compass. */
  company_id: string;
  /** Usuário do RD que fica responsável pelo card (o CS). */
  rd_user_id: string;
  /** Etapa do funil [CS] Novos (Boas-vindas). */
  deal_stage_id: string;
  /** Nome do card; sem ele, o nome da empresa. */
  nome?: string;
}

export interface ResultadoCsNovos {
  company_id: string;
  empresa: string | null;
  acao: "criado" | "ja_existe" | "sem_empresa_no_rd" | "simulado" | "erro";
  rd_deal_id?: string;
  erro?: string;
}

/*
 * Cria no RD o card do funil [CS] Novos (o que o Pluga faz quando a venda é ganha) para
 * empresas que ficaram sem ele. Usado enquanto o RD não é cancelado; não mexe em nada
 * além de criar o card. Pula a empresa que já tem card em algum funil [CS] no espelho do RD.
 */
export async function criarCardsCsNovosNoRd(
  itens: ItemCsNovos[],
  dryRun: boolean,
): Promise<ResultadoCsNovos[]> {
  const token = await getRdToken();
  if (!token) throw new Error("RD Station não conectado.");
  const out: ResultadoCsNovos[] = [];
  for (const it of itens) {
    const { data: c } = await supabaseAdmin
      .from("companies")
      .select("id, nome, rd_org_id")
      .eq("id", it.company_id)
      .maybeSingle();
    if (!c?.rd_org_id) {
      out.push({ company_id: it.company_id, empresa: c?.nome ?? null, acao: "sem_empresa_no_rd" });
      continue;
    }
    const { count } = await supabaseAdmin
      .from("rd_deals")
      .select("rd_id", { count: "exact", head: true })
      .eq("rd_org_id", c.rd_org_id)
      .like("pipeline", "[CS]%");
    if ((count ?? 0) > 0) {
      out.push({ company_id: c.id, empresa: c.nome, acao: "ja_existe" });
      continue;
    }
    if (dryRun) {
      out.push({ company_id: c.id, empresa: c.nome, acao: "simulado" });
      continue;
    }
    try {
      const res = await fetch(`${RD_BASE}/deals?token=${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          deal: {
            name: it.nome || c.nome,
            deal_stage_id: it.deal_stage_id,
            user_id: it.rd_user_id,
          },
          organization: { _id: c.rd_org_id },
        }),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`RD ${res.status}: ${text.slice(0, 300)}`);
      const json = JSON.parse(text) as { _id?: string; id?: string };
      const rdDealId = String(json._id ?? json.id ?? "");
      out.push({ company_id: c.id, empresa: c.nome, acao: "criado", rd_deal_id: rdDealId });
    } catch (e) {
      out.push({
        company_id: c.id,
        empresa: c.nome,
        acao: "erro",
        erro: e instanceof Error ? e.message : String(e),
      });
    }
  }
  await supabaseAdmin.from("integration_logs").insert({
    provider: "rd",
    action: "cs_novos_manual",
    status: out.some((r) => r.acao === "erro") ? "partial" : "ok",
    detail: { dryRun, itens: out },
  } as never);
  return out;
}
