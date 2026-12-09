/*
 * E-mail "Nova venda" para o faturamento (substitui o do RD Station CRM).
 * Vai para o faturamento (Lauren) com quem registrou a venda em cópia, com os
 * mesmos dados do e-mail do RD, organizados em blocos.
 */

export type DadosEmailVenda = {
  negocio: string;
  empresa: string;
  cnpj: string | null;
  contato: { nome: string | null; email: string | null; telefone: string | null } | null;
  executivo: string | null;
  registradoPor: string | null;
  itens: Array<{ nome: string; quantidade: number }>;
  valorBruto: number;
  valorLiquido: number | null;
  dataVenda: string | null;
  ordemCompra: string;
  emissaoNf: string | null;
  prazoPagamento: string | null;
  formaPagamento: string | null;
  parcelas: number | null;
  recebeNota: { nome: string | null; email: string | null } | null;
  observacao: string | null;
  cortesia: boolean;
  link: string;
};

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const moeda = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** aaaa-mm-dd ou ISO → dd/mm/aaaa (no fuso de São Paulo para data e hora). */
export function dataBr(s: string | null): string | null {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.split("-").reverse().join("/");
  const d = new Date(s);
  return Number.isNaN(d.getTime())
    ? s
    : d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export function formatarCnpjEmail(c: string | null): string | null {
  const d = (c ?? "").replace(/\D/g, "");
  if (d.length !== 14) return c || null;
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}

export function assuntoEmailVenda(d: Pick<DadosEmailVenda, "negocio" | "empresa" | "cortesia">) {
  const nome =
    d.empresa && !d.negocio.includes(d.empresa) ? `${d.negocio} - ${d.empresa}` : d.negocio;
  return `${d.cortesia ? "Nova cortesia" : "Nova venda"} no Compass: ${nome}`;
}

/** O texto simples, linha a linha como o do RD (para leitura rápida e cópia). */
export function linhasEmailVenda(d: DadosEmailVenda): Array<[string, string]> {
  const v = (x: string | null | undefined) => (x && x.trim() ? x.trim() : "—");
  return [
    ["Nome da negociação", v(d.negocio)],
    ["Nome da empresa", v(d.empresa)],
    ["CNPJ", v(formatarCnpjEmail(d.cnpj))],
    ["Nome do contato", v(d.contato?.nome)],
    ["E-mail do contato", v(d.contato?.email)],
    ["Telefone do contato", v(d.contato?.telefone)],
    ["Executivo", v(d.executivo)],
    ["Produto/Serviço vendido", d.itens.map((i) => i.nome).join(", ") || "—"],
    ["Quantidade", d.itens.map((i) => String(i.quantidade)).join(", ") || "—"],
    ["Valor bruto", d.cortesia ? "R$ 0,00 (cortesia)" : moeda(d.valorBruto)],
    [
      "Valor líquido",
      d.cortesia ? "R$ 0,00 (cortesia)" : d.valorLiquido != null ? moeda(d.valorLiquido) : "—",
    ],
    ["Data da venda", v(dataBr(d.dataVenda))],
    ["Ordem de compra", v(d.ordemCompra)],
    ["Data de emissão da NF", d.cortesia ? "Não emitir (cortesia)" : v(dataBr(d.emissaoNf))],
    ["Prazo de pagamento", v(d.prazoPagamento)],
    ["Tipo de pagamento", v(d.formaPagamento)],
    ["Parcelamento", d.parcelas ? `${d.parcelas}x` : "—"],
    [
      "Contato do RH responsável (nome e e-mail)",
      d.recebeNota
        ? [d.recebeNota.nome, d.recebeNota.email].filter(Boolean).join(" · ") || "—"
        : "—",
    ],
    ["Observação", v(d.observacao)],
  ];
}

export function htmlEmailVenda(d: DadosEmailVenda): string {
  const linhas = linhasEmailVenda(d);
  const pega = (rotulo: string) => linhas.find(([r]) => r === rotulo)?.[1] ?? "—";
  const bloco = (titulo: string, campos: string[]) => `
      <tr><td style="padding:18px 28px 4px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#6b7280;">${esc(titulo)}</td></tr>
      <tr><td style="padding:0 28px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
          ${campos
            .map(
              (c) => `<tr>
            <td style="padding:7px 12px 7px 0;border-bottom:1px solid #eef0f3;color:#6b7280;font-size:13px;width:42%;vertical-align:top;">${esc(c.replace(" (nome e e-mail)", ""))}</td>
            <td style="padding:7px 0;border-bottom:1px solid #eef0f3;color:#111827;font-size:13px;font-weight:600;vertical-align:top;">${esc(pega(c))}</td>
          </tr>`,
            )
            .join("")}
        </table>
      </td></tr>`;
  const itens = d.itens.length
    ? d.itens
        .map(
          (i) =>
            `<tr><td style="padding:6px 0;border-bottom:1px solid #eef0f3;font-size:13px;color:#111827;">${esc(i.nome)}</td><td style="padding:6px 0;border-bottom:1px solid #eef0f3;font-size:13px;color:#111827;text-align:right;white-space:nowrap;">${i.quantidade}×</td></tr>`,
        )
        .join("")
    : `<tr><td style="padding:6px 0;font-size:13px;color:#6b7280;">Sem itens cadastrados</td></tr>`;
  const valor = d.cortesia ? "Cortesia · R$ 0,00" : moeda(d.valorBruto);
  return `<!doctype html><html><body style="margin:0;background:#f3f4f6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f4f6;padding:24px 12px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb;">
        <tr><td style="background:#05104c;padding:20px 28px;color:#ffffff;">
          <div style="font-size:12px;opacity:.75;letter-spacing:.04em;">COMPASS · GROU</div>
          <div style="font-size:20px;font-weight:700;margin-top:4px;">${d.cortesia ? "Nova cortesia registrada" : "Nova venda para faturar"}</div>
        </td></tr>
        <tr><td style="padding:22px 28px 6px;">
          <div style="font-size:17px;font-weight:700;color:#111827;">${esc(d.negocio)}</div>
          <div style="font-size:14px;color:#4b5563;margin-top:2px;">${esc(d.empresa)}${d.cnpj ? ` · CNPJ ${esc(formatarCnpjEmail(d.cnpj) ?? "")}` : ""}</div>
          <table role="presentation" cellspacing="0" cellpadding="0" style="margin-top:14px;"><tr>
            <td style="background:${d.cortesia ? "#fef3c7" : "#ecfdf5"};color:${d.cortesia ? "#92400e" : "#065f46"};border-radius:999px;padding:6px 14px;font-size:14px;font-weight:700;">${esc(valor)}</td>
            ${!d.cortesia && d.valorLiquido != null ? `<td style="padding-left:10px;font-size:12px;color:#6b7280;">líquido ${esc(moeda(d.valorLiquido))}</td>` : ""}
          </tr></table>
          ${d.cortesia ? `<p style="margin:12px 0 0;padding:10px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:13px;color:#92400e;"><strong>Cortesia:</strong> sem cobrança — não emitir nota fiscal.</p>` : ""}
        </td></tr>
        ${bloco("Cliente", ["Nome do contato", "E-mail do contato", "Telefone do contato", "Contato do RH responsável (nome e e-mail)"])}
        <tr><td style="padding:18px 28px 4px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#6b7280;">O que foi vendido</td></tr>
        <tr><td style="padding:0 28px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">${itens}</table></td></tr>
        ${bloco("Faturamento", ["Executivo", "Data da venda", "Ordem de compra", "Data de emissão da NF", "Prazo de pagamento", "Tipo de pagamento", "Parcelamento"])}
        ${d.observacao ? `<tr><td style="padding:18px 28px 0;"><div style="font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#6b7280;">Observação</div><div style="margin-top:6px;padding:12px;background:#f9fafb;border-radius:8px;font-size:13px;color:#111827;white-space:pre-wrap;">${esc(d.observacao)}</div></td></tr>` : ""}
        <tr><td style="padding:22px 28px 26px;">
          <a href="${esc(d.link)}" style="display:inline-block;background:#05104c;color:#ffffff;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:600;font-size:14px;">Abrir a venda no Compass</a>
          <div style="margin-top:14px;font-size:12px;color:#9ca3af;">Registrada${d.registradoPor ? ` por ${esc(d.registradoPor)}` : ""} no Compass. Responda este e-mail para falar com quem registrou.</div>
        </td></tr>
      </table>
    </td></tr>
  </table></body></html>`;
}
