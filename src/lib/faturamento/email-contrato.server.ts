import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { enviarEmailInterno } from "@/lib/email-interno.server";
import { esc } from "@/lib/esc-html";
import { CORTESIA_EMAIL } from "@/lib/faturamento/email-venda";

/** Quem recebe os pedidos de contrato (app_settings.contrato_email_para.para). */
export const CONTRATO_EMAIL_PADRAO = ["fabiana@grougp.com.br"];

const TIPO: Record<string, string> = {
  minuta: "Minuta",
  aditivo: "Aditivo",
  minuta_geral: "Minuta geral",
};

type Row = Record<string, unknown>;

/** O pedido envolve cortesia: o negócio é cortesia ou o texto do pedido cita cortesia. */
export function temCortesia(s: Row): boolean {
  if ((s.deals as { cortesia?: boolean } | null)?.cortesia) return true;
  return [s.compra, s.modelo_compra, s.observacoes].some(
    (v) => typeof v === "string" && /cortesia/i.test(v),
  );
}
const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * E-mail do pedido de contrato para quem faz o contrato (Fabiana), com quem
 * pediu em cópia e como "responder para". Além do aviso no sino do ADM.
 * Nunca derruba o pedido: erro só vai para o log.
 */
export async function enviarEmailPedidoContrato(solicitacaoId: string): Promise<boolean> {
  const db = supabaseAdmin as unknown as SupabaseClient;
  try {
    const { data } = await db
      .from("contrato_solicitacoes")
      .select(
        "id, deal_id, tipo, compra, vencimento, regras_parcelamento, valor_bruto, contato_envio, modelo_compra, observacoes, ficha_url, proposta_url, solicitado_por, created_at, deals:deal_id(nome, cortesia), companies:company_id(nome, cnpj)",
      )
      .eq("id", solicitacaoId)
      .maybeSingle();
    const s = data as Row | null;
    if (!s) return false;
    const [{ data: quem }, { data: cfg }] = await Promise.all([
      db.from("profiles").select("full_name, email").eq("id", s.solicitado_por).maybeSingle(),
      db.from("app_settings").select("value").eq("key", "contrato_email_para").maybeSingle(),
    ]);
    const pedinte = quem as { full_name: string | null; email: string | null } | null;
    const lista = (cfg as { value?: { para?: unknown } } | null)?.value?.para;
    const base =
      Array.isArray(lista) && lista.length && lista.every((x) => typeof x === "string")
        ? (lista as string[])
        : CONTRATO_EMAIL_PADRAO;
    // Com cortesia, a Talita também recebe (ela cria o acesso no Grou Academy).
    const para =
      temCortesia(s) && !base.includes(CORTESIA_EMAIL) ? [...base, CORTESIA_EMAIL] : base;
    const negocio = (s.deals as { nome?: string } | null)?.nome ?? "Negócio";
    const empresa = (s.companies as { nome?: string; cnpj?: string } | null) ?? null;
    const tipo = TIPO[String(s.tipo)] ?? String(s.tipo);
    const valor =
      s.valor_bruto != null
        ? Number(s.valor_bruto).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
        : null;
    const venc = txt(s.vencimento)?.split("-").reverse().join("/") ?? null;
    const linha = (rotulo: string, v: string | null, link = false) =>
      v
        ? `<tr><td style="padding:6px 12px 6px 0;color:#6b7280;font-size:13px;width:38%;vertical-align:top;border-bottom:1px solid #eef0f3;">${esc(rotulo)}</td><td style="padding:6px 0;font-size:13px;font-weight:600;vertical-align:top;border-bottom:1px solid #eef0f3;white-space:pre-wrap;">${link ? `<a href="${esc(v)}" style="color:#05104c;">${esc(v)}</a>` : esc(v)}</td></tr>`
        : "";
    const corpo = `
      <p style="margin:0 0 14px;color:#374151;">${esc(pedinte?.full_name ?? "O comercial")} pediu ${esc(tipo.toLowerCase())} de contrato para <strong>${esc(negocio)}</strong>${empresa?.nome ? ` (${esc(empresa.nome)})` : ""}.</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
        ${linha("Tipo", tipo)}
        ${linha("Empresa", empresa?.nome ?? null)}
        ${linha("CNPJ", empresa?.cnpj ?? null)}
        ${linha("O que foi comprado", txt(s.compra))}
        ${linha("Valor bruto", valor)}
        ${linha("Vencimento", venc)}
        ${linha("Parcelamento", txt(s.regras_parcelamento))}
        ${linha("Modelo de compra", txt(s.modelo_compra))}
        ${linha("Enviar o contrato para", txt(s.contato_envio))}
        ${linha("Ficha cadastral", txt(s.ficha_url), true)}
        ${linha("Proposta", txt(s.proposta_url), true)}
        ${linha("Observações", txt(s.observacoes))}
      </table>`;
    const ok = await enviarEmailInterno({
      para,
      assunto: `Pedido de ${tipo.toLowerCase()}: ${negocio}${empresa?.nome && !negocio.includes(empresa.nome) ? ` - ${empresa.nome}` : ""}`,
      titulo: `Pedido de ${tipo.toLowerCase()} de contrato`,
      corpoHtml: corpo,
      link: "/faturamento",
      botao: "Abrir os contratos no Compass",
      // Sai em nome de quem pediu o contrato.
      de: { nome: pedinte?.full_name ?? null, email: pedinte?.email ?? null },
      ...(pedinte?.email && !para.includes(pedinte.email)
        ? { cc: [pedinte.email], replyTo: pedinte.email }
        : pedinte?.email
          ? { replyTo: pedinte.email }
          : {}),
    });
    await db.from("integration_logs").insert({
      provider: "compass",
      action: "email_pedido_contrato",
      status: ok ? "ok" : "error",
      detail: { solicitacao_id: solicitacaoId, para, cc: pedinte?.email ?? null },
    } as never);
    return ok;
  } catch (e) {
    console.error("[email-contrato]", e);
    return false;
  }
}
