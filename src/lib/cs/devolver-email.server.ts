/*
 * Devolve à caixa da pessoa um e-mail que ficou retido no caminho para o
 * Compass (ex.: redirecionamento da CipNet sem "manter cópia": de 26/11 16h a
 * 30/11 10h22 os e-mails da Marcela foram só para o mailhook do Make).
 *
 * O e-mail sai pelo Resend do Compass para a própria pessoa, com o nome do
 * remetente original, "responder para" o remetente original, o texto/HTML
 * e os anexos. Cada e-mail é devolvido uma vez só (integration_logs, chave
 * de remetente + data + assunto), então o Make pode tentar de novo sem
 * duplicar.
 */
import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type EmailParaDevolver = {
  para: string;
  fromEmail: string | null;
  fromName: string | null;
  to: string[];
  cc: string[];
  subject: string | null;
  text: string | null;
  html: string | null;
  date: string | null;
  anexos: Array<{ nome: string; tipo: string | null; base64: string }>;
};

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Só para caixas da Grou: nunca devolve para fora. */
export function podeDevolverPara(email: string | null | undefined): email is string {
  return !!email && /^[^@\s]+@grougp\.com\.br$/i.test(email.trim());
}

export function chaveDoEmail(
  e: Pick<EmailParaDevolver, "fromEmail" | "date" | "subject" | "para">,
) {
  return createHash("sha256")
    .update([e.para, e.fromEmail ?? "", e.date ?? "", e.subject ?? ""].join("|").toLowerCase())
    .digest("hex")
    .slice(0, 32);
}

export function montarDevolucao(e: EmailParaDevolver) {
  const quando = e.date
    ? new Date(e.date).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })
    : "data desconhecida";
  const de = e.fromName
    ? `${e.fromName} <${e.fromEmail ?? ""}>`
    : (e.fromEmail ?? "remetente desconhecido");
  const aviso =
    `<div style="font-family:Arial,sans-serif;font-size:12px;color:#6b7280;border:1px solid #e5e7eb;border-radius:6px;padding:8px 10px;margin:0 0 16px">` +
    `E-mail recebido em <b>${esc(quando)}</b> de <b>${esc(de)}</b>` +
    (e.to.length ? `, para ${esc(e.to.join(", "))}` : "") +
    (e.cc.length ? `, cópia ${esc(e.cc.join(", "))}` : "") +
    `. Ele ficou retido no redirecionamento para o Compass e foi devolvido à sua caixa. ` +
    `"Responder" vai para o remetente original.</div>`;
  const corpoHtml =
    e.html && e.html.trim()
      ? e.html
      : `<div style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap">${esc(e.text ?? "")}</div>`;
  const nome = (e.fromName || e.fromEmail || "E-mail").replace(/["<>]/g, "").slice(0, 80);
  return {
    from: `"${nome} (via Compass)" <marketing@grougp.com.br>`,
    to: [e.para],
    replyTo: e.fromEmail,
    subject: e.subject?.trim() || "(sem assunto)",
    html: aviso + corpoHtml,
    text: `[E-mail recebido em ${quando} de ${de}, devolvido pelo Compass]\n\n${e.text ?? ""}`,
    attachments: e.anexos
      .filter((a) => a.base64)
      .map((a) => ({
        filename: a.nome || "anexo",
        content: a.base64,
        ...(a.tipo ? { content_type: a.tipo } : {}),
      })),
  };
}

/** Envia (uma vez só). Devolve "enviado", "ja_devolvido" ou lança o erro. */
export async function devolverEmail(e: EmailParaDevolver): Promise<"enviado" | "ja_devolvido"> {
  const chave = chaveDoEmail(e);
  const { data: ja } = await supabaseAdmin
    .from("integration_logs")
    .select("id")
    .eq("provider", "cs_email")
    .eq("action", "email_devolvido")
    .eq("detail->>chave", chave)
    .limit(1);
  if (ja?.length) return "ja_devolvido";
  const { sendEmail } = await import("@/lib/sdr/meeting-invite.server");
  const resendId = await sendEmail(montarDevolucao(e));
  await supabaseAdmin.from("integration_logs").insert({
    provider: "cs_email",
    action: "email_devolvido",
    status: "ok",
    detail: {
      chave,
      para: e.para,
      de: e.fromEmail,
      assunto: e.subject,
      data: e.date,
      anexos: e.anexos.map((a) => ({ nome: a.nome, bytes: Math.floor((a.base64.length * 3) / 4) })),
      resend_id: resendId,
    } as never,
  });
  return "enviado";
}
