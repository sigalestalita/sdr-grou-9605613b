import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { APP_URL, enviarEmailInterno } from "@/lib/email-interno.server";
import { assuntoEmailVenda, htmlEmailVenda, type DadosEmailVenda } from "./email-venda";

/** Para quem vai o e-mail de nova venda (app_settings.faturamento_email_venda.para). */
const PARA_PADRAO = ["lauren.garcia@grougp.com.br"];

type Row = Record<string, unknown>;
const txt = (v: unknown) => (v == null || v === "" ? null : String(v));

/**
 * Manda o e-mail "Nova venda" para o faturamento, com quem registrou em cópia.
 * Nunca derruba o registro da venda: erro só vai para o log.
 */
export async function enviarEmailDeVenda(dealId: string, registradoPorId: string) {
  const db = supabaseAdmin as unknown as SupabaseClient;
  try {
    const { data: d } = await db
      .from("deals")
      .select(
        "id, nome, amount, valor_impostos, valor_liquido, executivo_user_id, owner_user_id, contact_id, ordem_compra_em, oc_situacao, ordem_compra_numero, oc_anexo_url, emissao_prevista_em, prazo_pagamento, forma_pagamento, parcelas, contato_faturamento_id, observacao_adm, cortesia, cnpj_faturamento, companies:company_id(nome, cnpj)",
      )
      .eq("id", dealId)
      .maybeSingle();
    if (!d) return;
    const n = d as Row;
    const emp = (n.companies as { nome?: string; cnpj?: string } | null) ?? null;
    const responsavel = (n.executivo_user_id ?? n.owner_user_id) as string | null;
    const [itens, contato, recebe, pessoas, config] = await Promise.all([
      db.from("deal_products").select("nome, quantidade").eq("deal_id", dealId).order("ordem"),
      n.contact_id
        ? db.from("contacts").select("nome, email, telefone").eq("id", n.contact_id).maybeSingle()
        : Promise.resolve({ data: null }),
      n.contato_faturamento_id
        ? db.from("contacts").select("nome, email").eq("id", n.contato_faturamento_id).maybeSingle()
        : Promise.resolve({ data: null }),
      db
        .from("profiles")
        .select("id, full_name, email")
        .in("id", [responsavel, registradoPorId].filter(Boolean) as string[]),
      db.from("app_settings").select("value").eq("key", "faturamento_email_venda").maybeSingle(),
    ]);
    const perfil = new Map(
      (
        (pessoas.data ?? []) as Array<{
          id: string;
          full_name: string | null;
          email: string | null;
        }>
      ).map((p) => [p.id, p]),
    );
    const eu = perfil.get(registradoPorId);
    const bruto = Number(n.amount ?? 0);
    const impostos = Number(n.valor_impostos ?? 0);
    const liquido =
      n.valor_liquido != null ? Number(n.valor_liquido) : impostos > 0 ? bruto - impostos : bruto;
    const oc =
      n.oc_situacao === "nao_tem"
        ? "Cliente não emite"
        : n.oc_situacao === "anexo"
          ? `Anexo: ${txt(n.oc_anexo_url) ?? "—"}`
          : (txt(n.ordem_compra_numero) ?? "—");
    const c = contato.data as Row | null;
    const r = recebe.data as Row | null;
    const dados: DadosEmailVenda = {
      negocio: txt(n.nome) ?? "Negócio",
      empresa: emp?.nome ?? "",
      cnpj: txt(n.cnpj_faturamento) ?? emp?.cnpj ?? null,
      contato: c ? { nome: txt(c.nome), email: txt(c.email), telefone: txt(c.telefone) } : null,
      executivo: responsavel ? (perfil.get(responsavel)?.full_name ?? null) : null,
      registradoPor: eu?.full_name ?? eu?.email ?? null,
      itens: ((itens.data ?? []) as Row[]).map((i) => ({
        nome: String(i.nome ?? "Item"),
        quantidade: Number(i.quantidade ?? 1),
      })),
      valorBruto: bruto,
      valorLiquido: liquido,
      dataVenda: txt(n.ordem_compra_em),
      ordemCompra: oc,
      emissaoNf: txt(n.emissao_prevista_em),
      prazoPagamento: txt(n.prazo_pagamento),
      formaPagamento: txt(n.forma_pagamento),
      parcelas: n.parcelas != null ? Number(n.parcelas) : null,
      recebeNota: r ? { nome: txt(r.nome), email: txt(r.email) } : null,
      observacao: txt(n.observacao_adm),
      cortesia: !!n.cortesia,
      link: `${APP_URL}/negocio/${dealId}`,
    };
    const cfg = (config.data as { value?: { para?: unknown } } | null)?.value?.para;
    const para =
      Array.isArray(cfg) && cfg.every((x) => typeof x === "string") && cfg.length
        ? (cfg as string[])
        : PARA_PADRAO;
    const ok = await enviarEmailInterno({
      para,
      cc: eu?.email ? [eu.email] : [],
      responderPara: eu?.email ?? null,
      assunto: assuntoEmailVenda(dados),
      titulo: "",
      corpoHtml: "",
      htmlPronto: htmlEmailVenda(dados),
    });
    await db.from("integration_logs").insert({
      provider: "compass",
      action: "email_nova_venda",
      status: ok ? "ok" : "error",
      detail: { deal_id: dealId, para, cc: eu?.email ?? null },
    } as never);
  } catch (e) {
    console.error("[email-venda]", e);
  }
}
