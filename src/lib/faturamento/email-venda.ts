import { esc } from "@/lib/esc-html";

/*
 * E-mail de nova venda para o faturamento (substitui o que saía pelo RD).
 * Só a montagem do assunto e do HTML: sem banco, sem envio. Campo vazio
 * aparece como "—" de propósito: o faturamento precisa ver o que faltou.
 * HTML de e-mail: só tabelas e estilos inline (Outlook e Gmail).
 */

export const FATURAMENTO_EMAIL = "lauren.garcia@grougp.com.br";
/** Cortesia também vai para quem cria o acesso no Grou Academy. */
export const CORTESIA_EMAIL = "talita.sigales@grougp.com.br";

export type ItemDaVenda = { nome: string | null; quantidade: number | null; total: number | null };

export type DadosDaVenda = {
  nome: string | null;
  empresa: string | null;
  contatoNome: string | null;
  contatoEmail: string | null;
  contatoTelefone: string | null;
  executivo: string | null;
  /** CNPJ de faturamento; vazio, o da empresa. */
  cnpj: string | null;
  itens: ItemDaVenda[];
  /** Usado quando o negócio não tem itens de catálogo. */
  produtosTexto: string | null;
  /** Valor do negócio: o líquido (o que fica com a Grou). */
  valor: number | null;
  /** Impostos salvos nos itens; somados ao líquido formam o bruto (valor da nota). */
  impostos: number | null;
  ocSituacao: string | null;
  ocNumero: string | null;
  ocAnexoUrl: string | null;
  /** AAAA-MM-DD. */
  emissaoPrevistaEm: string | null;
  prazoPagamento: string | null;
  formaPagamento: string | null;
  parcelas: number | null;
  rhNome: string | null;
  /** Outros e-mails que recebem nota e boleto. */
  emailsExtras?: string[] | null;
  rhEmail: string | null;
  observacao: string | null;
  cortesia: boolean;
  fechadoPor: string | null;
  /** ISO (data e hora) ou AAAA-MM-DD. */
  fechadoEm: string | null;
};

const VAZIO = "—";

const texto = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t ? esc(t) : VAZIO;
};

/** R$ 1.234,56 (sem depender do idioma do servidor). */
export function reais(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(Number(v))) return VAZIO;
  const n = Math.round(Number(v) * 100) / 100;
  const [inteiro = "0", cent = "00"] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "-" : ""}R$ ${inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${cent}`;
}

/** dd/mm/aaaa. Data com hora é lida no horário de São Paulo. */
export function dataBr(v: string | null | undefined): string {
  const t = (v ?? "").trim();
  if (!t) return VAZIO;
  const soData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (soData) return `${soData[3]}/${soData[2]}/${soData[1]}`;
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return VAZIO;
  const sp = new Date(d.getTime() - 3 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(sp.getUTCDate())}/${p(sp.getUTCMonth() + 1)}/${sp.getUTCFullYear()}`;
}

/** 00.000.000/0000-00 (CNPJ) ou 000.000.000-00 (CPF); outro tamanho, mostra como veio. */
export function cnpjBr(v: string | null | undefined): string {
  const t = (v ?? "").trim();
  if (!t) return VAZIO;
  const d = t.replace(/\D/g, "");
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  if (d.length !== 14) return esc(t);
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

function quantidade(q: number | null | undefined): string {
  if (q == null || !Number.isFinite(Number(q))) return VAZIO;
  return String(Number(q)).replace(".", ",");
}

/** Líquido = valor do negócio; bruto = líquido + impostos salvos (sem impostos, igual). */
export function valoresDaVenda(d: Pick<DadosDaVenda, "valor" | "impostos" | "cortesia">) {
  if (d.cortesia) return { bruto: 0, liquido: 0 };
  if (d.valor == null) return { bruto: null, liquido: null };
  const liquido = Number(d.valor);
  const imp = Math.max(Number(d.impostos) || 0, 0);
  return { bruto: Math.round((liquido + imp) * 100) / 100, liquido };
}

function ordemDeCompra(d: DadosDaVenda): string {
  if (d.ocSituacao === "nao_tem") return "Cliente não emite OC";
  if (d.ocSituacao === "anexo") {
    const url = (d.ocAnexoUrl ?? "").trim();
    if (!/^https?:\/\//i.test(url)) return VAZIO;
    return `<a href="${esc(url)}" style="color:#1d4ed8;word-break:break-all;">${esc(url)}</a>`;
  }
  return texto(d.ocNumero);
}

const CINZA = "#6b7280";
const BORDA = "border-bottom:1px solid #e5e7eb;";

const secao = (titulo: string) =>
  `<p style="margin:22px 0 6px 0;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${CINZA};">${titulo}</p>`;

/** Linha de duas colunas; `valorHtml` já vem escapado. */
const linha = (rotulo: string, valorHtml: string) =>
  `<tr><td width="38%" valign="top" style="padding:8px 12px 8px 0;${BORDA}color:${CINZA};font-size:13px;">${rotulo}</td><td valign="top" style="padding:8px 0;${BORDA}color:#111827;font-size:14px;">${valorHtml}</td></tr>`;

const tabela = (linhas: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;border-top:1px solid #e5e7eb;">${linhas}</table>`;

export function assuntoDaVenda(d: Pick<DadosDaVenda, "nome" | "cortesia">): string {
  const nome = (d.nome ?? "").trim() || "negócio sem nome";
  return d.cortesia
    ? `Nova venda no Compass (CORTESIA): ${nome}`
    : `Nova venda no Compass: ${nome}`;
}

export function montarEmailDaVenda(d: DadosDaVenda): {
  assunto: string;
  titulo: string;
  corpoHtml: string;
} {
  const { bruto, liquido } = valoresDaVenda(d);

  const selo = d.cortesia
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px 0;"><tr><td style="background:#fef3c7;border:1px solid #f59e0b;color:#92400e;font-size:12px;font-weight:700;padding:6px 10px;border-radius:6px;">CORTESIA — não emitir nota</td></tr></table>`
    : "";

  const resumo = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f3f4f6;border:1px solid #e5e7eb;border-radius:8px;">
<tr>
<td valign="top" style="padding:16px;">
<div style="font-size:18px;font-weight:700;color:#111827;line-height:1.3;">${texto(d.empresa)}</div>
<div style="font-size:13px;color:#374151;margin-top:4px;">${texto(d.nome)}</div>
</td>
<td valign="top" align="right" style="padding:16px;white-space:nowrap;">
<div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${CINZA};">Valor líquido</div>
<div style="font-size:22px;font-weight:700;color:#111827;margin-top:2px;">${reais(liquido)}</div>
</td>
</tr>
<tr>
<td colspan="2" style="padding:0 16px 14px 16px;font-size:12px;color:${CINZA};">Fechado por ${texto(d.fechadoPor)} em ${dataBr(d.fechadoEm)} &middot; Executivo: ${texto(d.executivo)}</td>
</tr>
</table>`;

  const rh =
    (d.rhNome ?? "").trim() || (d.rhEmail ?? "").trim()
      ? [d.rhNome, d.rhEmail]
          .map((v) => (v ?? "").trim())
          .filter(Boolean)
          .map(esc)
          .join(" &middot; ")
      : VAZIO;

  const cliente = tabela(
    linha("Empresa", texto(d.empresa)) +
      linha(d.cnpj?.replace(/\D/g, "").length === 11 ? "CPF" : "CNPJ", cnpjBr(d.cnpj)) +
      linha("Contato", texto(d.contatoNome)) +
      linha("E-mail do contato", texto(d.contatoEmail)) +
      linha("Telefone do contato", texto(d.contatoTelefone)) +
      linha("Contato do RH responsável pelo faturamento", rh) +
      ((d.emailsExtras ?? []).length
        ? linha("Também recebem nota e boleto", (d.emailsExtras ?? []).map(esc).join(", "))
        : ""),
  );

  const th = `padding:8px 0;${BORDA}color:${CINZA};font-size:12px;font-weight:600;`;
  const td = `padding:8px 0;${BORDA}color:#111827;font-size:14px;`;
  const itens =
    d.itens.length > 0
      ? d.itens
          .map(
            (i) =>
              `<tr><td valign="top" style="${td}padding-right:12px;">${texto(i.nome)}</td><td valign="top" align="right" style="${td}padding-right:12px;white-space:nowrap;">${quantidade(i.quantidade)}</td><td valign="top" align="right" style="${td}white-space:nowrap;">${reais(i.total)}</td></tr>`,
          )
          .join("")
      : `<tr><td valign="top" style="${td}padding-right:12px;">${texto(d.produtosTexto)}</td><td valign="top" align="right" style="${td}padding-right:12px;">${VAZIO}</td><td valign="top" align="right" style="${td}">${VAZIO}</td></tr>`;
  const totalLinha = (rotulo: string, valor: string, forte: boolean) =>
    `<tr><td colspan="2" align="right" style="${td}padding-right:12px;color:${CINZA};font-size:13px;">${rotulo}</td><td align="right" style="${td}white-space:nowrap;${forte ? "font-weight:700;" : ""}">${valor}</td></tr>`;
  const produtos = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;border-top:1px solid #e5e7eb;">
<tr><td align="left" style="${th}">Produto/Serviço vendido</td><td align="right" style="${th}padding-right:12px;">Qtd</td><td align="right" style="${th}">Valor</td></tr>
${itens}
${totalLinha("Valor bruto", reais(bruto), false)}
${totalLinha("Valor líquido", reais(liquido), true)}
</table>`;

  const pagamento = tabela(
    linha("Ordem de compra", ordemDeCompra(d)) +
      linha("Data de emissão da NF", dataBr(d.emissaoPrevistaEm)) +
      linha("Data do pagamento / prazo", texto(d.prazoPagamento)) +
      linha("Tipo de pagamento", texto(d.formaPagamento)) +
      linha("Parcelamento", d.parcelas != null && d.parcelas > 0 ? `${d.parcelas}x` : VAZIO),
  );

  const observacao = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:#f3f4f6;border-radius:8px;padding:12px 14px;font-size:14px;color:#111827;line-height:1.5;">${texto(d.observacao).replace(/\r?\n/g, "<br>")}</td></tr></table>`;

  const corpoHtml =
    selo +
    resumo +
    secao("Cliente") +
    cliente +
    secao("Produtos") +
    produtos +
    secao("Faturamento e pagamento") +
    pagamento +
    secao("Observação") +
    observacao;

  return {
    assunto: assuntoDaVenda(d),
    titulo: d.cortesia ? "Nova venda (cortesia)" : "Nova venda",
    corpoHtml,
  };
}
