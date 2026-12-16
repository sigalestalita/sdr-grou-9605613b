/*
 * Assinatura no fim do e-mail de campanha.
 *
 * O HTML segue o portal do Yago (tabelas, <font>, Arial, foto 76px, faixa
 * 440×41). As imagens ficam no Compass (public/assinaturas), nunca no site
 * de quem montou o portal.
 *
 * Quem assina é o remetente efetivo da resposta:
 *   fixo      → responder_para da campanha, ou marketing@ se estiver vazio
 *   executivo → e-mail do dono da empresa daquele destinatário; sem dono,
 *               o endereço fixo
 *   pessoa    → e-mail do usuário escolhido; sem e-mail, o endereço fixo
 * A variável {{executivo}} muda o reply-to no modo fixo, e não muda a
 * assinatura. Sem linha ativa, cai na assinatura de marketing@. Sem essa
 * também (ou sem a tabela), o e-mail sai sem assinatura.
 */
import { PUBLIC_SITE_URL } from "../propostas/site";
import {
  donoResolvido,
  enderecoFixo,
  modoResponderPara,
  RESPONDER_PARA_PADRAO,
} from "./responder-para";

export const BASE_ASSINATURA = `${PUBLIC_SITE_URL}/assinaturas`;

/** Marca o bloco para o render não colocar a assinatura duas vezes. */
export const MARCADOR_ASSINATURA = "<!-- grou-assinatura -->";

export type LinhaAssinatura = {
  email: string;
  nome_exibicao: string;
  cargo: string;
  telefone: string | null;
  foto_url: string | null;
  ativo: boolean;
};

export type PacoteAssinatura = { html: string; css: string; texto: string };

const FONTE = "Arial,Helvetica,sans-serif";
const COR_TEXTO = "#0C0A2E";
const COR_CARGO = "#5B5A78";
const COR_LINK = "#0584B9";
const COR_PONTO = "#EC5064";
const COR_LINK_ESCURO = "#3FC7D3";
const COR_DIVISOR = "#E6E7F0";
const COR_MOLDURA = "#0C0A2E";
const LEMA = "Um ecossistema de soluções para gestão de pessoas";

const J = 'cellpadding="0" cellspacing="0" border="0" role="presentation"';

const CLASSE: Record<string, string> = {
  [COR_TEXTO]: "grou-t",
  [COR_CARGO]: "grou-c",
  [COR_LINK]: "grou-o",
};

function escHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fonte(cor: string, miolo: string): string {
  const classe = CLASSE[cor] ? ` class="${CLASSE[cor]}"` : "";
  const tag = `<font color="${cor}" face="${FONTE}" style="color:${cor};font-family:${FONTE}">${miolo}</font>`;
  return classe ? `<span${classe}>${tag}</span>` : tag;
}

function espaco(px: number): string {
  return `<td width="${px}" style="width:${px}px;font-size:1px;line-height:1px">&nbsp;</td>`;
}

function altura(px: number): string {
  return `<tr><td height="${px}" style="height:${px}px;font-size:1px;line-height:1px">&nbsp;</td></tr>`;
}

export type DadosAssinatura = {
  nome: string;
  cargo: string;
  email: string;
  telefone?: string | null;
  fotoUrl?: string | null;
};

/** Foto só entra com https. O resto sai sem a coluna da foto (Fernanda, marketing@). */
function fotoHttps(url: string | null | undefined): string | null {
  const u = url?.trim() ?? "";
  return /^https:\/\/\S+$/i.test(u) ? u : null;
}

/** Tabelas do portal. O <style> de modo escuro não entra aqui: vai no <head>. */
export function htmlDaAssinatura(d: DadosAssinatura, base = BASE_ASSINATURA): string {
  const linha = (estilo: string, conteudo: string) =>
    `<tr><td nowrap style="font-family:${FONTE};white-space:nowrap;${estilo}">${conteudo}</td></tr>`;
  const foto = fotoHttps(d.fotoUrl);
  const colunaFoto = foto
    ? `<td valign="middle" width="76" style="width:76px"><img src="${escHtml(foto)}" width="76" height="76" alt="${escHtml(d.nome)}" style="display:block;width:76px;height:76px;border-radius:50%;border:0"></td>${espaco(18)}`
    : "";
  const tel = d.telefone?.trim()
    ? linha(
        `font-size:12.5px;line-height:18px;color:${COR_TEXTO}`,
        `<a href="tel:${escHtml(d.telefone.trim())}" style="color:${COR_TEXTO};text-decoration:none">${fonte(COR_TEXTO, escHtml(d.telefone.trim()))}</a>`,
      )
    : "";
  const bloco = `<table ${J} style="border-collapse:collapse">
${linha(`font-size:16px;line-height:20px;font-weight:600;color:${COR_TEXTO}`, fonte(COR_TEXTO, escHtml(d.nome)))}
${linha(`font-size:13px;line-height:18px;color:${COR_CARGO};padding-top:2px`, `${fonte(COR_CARGO, escHtml(d.cargo))}${fonte(COR_PONTO, "&nbsp;•&nbsp;")}${fonte(COR_CARGO, "Grou")}`)}
${altura(8)}
${linha(`font-size:12.5px;line-height:18px;color:${COR_TEXTO}`, `<a href="mailto:${escHtml(d.email)}" style="color:${COR_TEXTO};text-decoration:none">${fonte(COR_TEXTO, escHtml(d.email))}</a>`)}
${tel}</table>`;
  const marca = `<table ${J} style="border-collapse:collapse">
<tr><td><a href="https://grougp.com" style="text-decoration:none"><img class="grou-logo" src="${base}/logo-contorno.png" width="99" height="45" alt="Grou" style="display:block;width:99px;height:45px;border:0"></a></td></tr>
${altura(5)}
<tr><td><table ${J} style="border-collapse:collapse"><tr>${espaco(2)}<td nowrap style="font-family:${FONTE};font-size:12px;line-height:16px;font-weight:500;white-space:nowrap"><a href="https://grougp.com" style="color:${COR_LINK};text-decoration:none">${fonte(COR_LINK, "grougp.com")}</a></td></tr></table></td></tr>
</table>`;
  const faixa = `<tr><td style="font-family:${FONTE};font-size:13px;color:${COR_TEXTO}"><img class="grou-faixa" src="${base}/faixa-lema.png" width="440" height="41" alt="${escHtml(LEMA)}" border="0" style="display:block;width:440px;height:41px;border:0;font-family:${FONTE};font-size:13px;color:${COR_TEXTO}"></td></tr>`;
  return `${MARCADOR_ASSINATURA}<table class="grou-assinatura" ${J} style="border-collapse:collapse;max-width:100%"><tr><td class="grou-moldura">
<table ${J} style="border-collapse:collapse;font-family:${FONTE};color:${COR_TEXTO}">
<tr><td><table ${J} style="border-collapse:collapse"><tr>
${colunaFoto}<td valign="middle">${bloco}</td>
${espaco(22)}<td width="1" bgcolor="${COR_DIVISOR}" style="width:1px;background-color:${COR_DIVISOR};font-size:1px;line-height:1px">&nbsp;</td>${espaco(20)}
<td valign="middle">${marca}</td>
</tr></table></td></tr>
${altura(14)}
${faixa}
</table>
</td></tr></table>`;
}

/**
 * Modo escuro no <head>: Apple Mail (prefers-color-scheme) e Outlook.com
 * ([data-ogsc]). A faixa e o logo claros trocam por content:url. No celular
 * estreito a faixa encolhe e o nowrap cede, para o cartão de 600px não cortar.
 */
export function cssModoEscuro(base = BASE_ASSINATURA): string {
  const regras = `img.grou-logo { content: url("${base}/logo-branco.png") !important; } img.grou-faixa { content: url("${base}/faixa-lema-escuro.png") !important; } .grou-t font { color: #FFFFFF !important; } .grou-c font { color: #C9C8DC !important; } .grou-o font { color: ${COR_LINK_ESCURO} !important; } .grou-moldura { background-color: ${COR_MOLDURA} !important; padding: 16px 18px !important; border-radius: 12px !important; }`;
  const ogsc = regras.replace(/(^|\} )(img\.|\.)/g, "$1[data-ogsc] $2");
  const mobile =
    "@media only screen and (max-width: 480px) { table.grou-cartao { overflow: visible !important; } td.grou-miolo { padding: 20px 12px !important; } table.grou-assinatura { width: 100% !important; } img.grou-faixa { width: 100% !important; max-width: 440px !important; height: auto !important; } table.grou-assinatura td { white-space: normal !important; } }";
  return `<style>@media (prefers-color-scheme: dark) { ${regras} } ${ogsc} ${mobile}</style>`;
}

export function textoDaAssinatura(d: DadosAssinatura): string {
  const linhas = [d.nome.trim(), `${d.cargo.trim()} • Grou`, d.email.trim()];
  if (d.telefone?.trim()) linhas.push(d.telefone.trim());
  linhas.push("https://grougp.com");
  return linhas.join("\n");
}

export function pacoteDaAssinatura(
  linha: LinhaAssinatura,
  base = BASE_ASSINATURA,
): PacoteAssinatura {
  const dados: DadosAssinatura = {
    nome: linha.nome_exibicao,
    cargo: linha.cargo,
    email: linha.email.trim().toLowerCase(),
    telefone: linha.telefone,
    fotoUrl: linha.foto_url,
  };
  return {
    html: htmlDaAssinatura(dados, base),
    css: cssModoEscuro(base),
    texto: textoDaAssinatura(dados),
  };
}

/** E-mail cuja assinatura deve entrar, já em minúsculas. */
export function emailEfetivoDaAssinatura(opts: {
  modo?: string | null;
  fixo?: string | null;
  emailDoDono?: string | null;
  emailDaPessoa?: string | null;
}): string {
  const fixo = enderecoFixo(opts.fixo);
  const modo = modoResponderPara(opts.modo);
  const escolhido =
    modo === "executivo"
      ? donoResolvido(opts.emailDoDono)
      : modo === "pessoa"
        ? donoResolvido(opts.emailDaPessoa)
        : null;
  return (escolhido ?? fixo).toLowerCase();
}

/** Linha ativa daquele e-mail, ou a de marketing@. Sem nenhuma, null. */
export function escolherAssinatura(
  email: string,
  linhas: LinhaAssinatura[],
): LinhaAssinatura | null {
  const por = new Map(linhas.map((l) => [l.email.trim().toLowerCase(), l]));
  const direta = por.get(email.trim().toLowerCase());
  if (direta?.ativo) return direta;
  const padrao = por.get(RESPONDER_PARA_PADRAO);
  if (padrao?.ativo) return padrao;
  return null;
}

/**
 * Assinatura própria do remetente (15/12/2026): quem aparece no "De" assina o
 * e-mail, mesmo que as respostas vão para outro endereço (ex.: sai pela
 * Mariana e as respostas vão para marketing@). Só vale com linha ativa daquele
 * e-mail; marketing@ como remetente não conta, para o modo executivo/pessoa
 * continuar assinando por quem responde.
 */
export function assinaturaDoRemetente(
  remetente: string | null | undefined,
  linhas: LinhaAssinatura[],
): LinhaAssinatura | null {
  const email = (remetente ?? "").trim().toLowerCase();
  if (!email || email === RESPONDER_PARA_PADRAO) return null;
  const linha = linhas.find((l) => l.email.trim().toLowerCase() === email);
  return linha?.ativo ? linha : null;
}

/**
 * linhas null = a tabela ainda não existe (ou a leitura falhou de um jeito
 * que o envio trata como "sem assinatura"). Não inventa HTML.
 */
export function pacoteParaEnvio(opts: {
  modo?: string | null;
  fixo?: string | null;
  emailDoDono?: string | null;
  emailDaPessoa?: string | null;
  remetente?: string | null;
  linhas: LinhaAssinatura[] | null;
  /** Campanha marcada "Enviar sem assinatura" (16/12/2026). */
  semAssinatura?: boolean | null;
}): PacoteAssinatura | null {
  if (!opts.linhas || opts.semAssinatura) return null;
  const linha =
    assinaturaDoRemetente(opts.remetente, opts.linhas) ??
    escolherAssinatura(emailEfetivoDaAssinatura(opts), opts.linhas);
  return linha ? pacoteDaAssinatura(linha) : null;
}

export function corpoJaTemAssinatura(html: string): boolean {
  return html.includes(MARCADOR_ASSINATURA) || html.includes('class="grou-moldura"');
}

/** O que o render cola no e-mail. Corpo que já tem assinatura não ganha outra. */
export function encaixeDaAssinatura(
  corpo: string,
  assinatura: PacoteAssinatura | null | undefined,
): { html: string; css: string; texto: string } {
  if (!assinatura?.html) return { html: "", css: "", texto: "" };
  if (corpoJaTemAssinatura(corpo)) {
    return {
      html: "",
      css: corpo.includes("prefers-color-scheme") ? "" : assinatura.css,
      texto: "",
    };
  }
  return { html: assinatura.html, css: assinatura.css, texto: assinatura.texto };
}

/** A migração 0052 ainda não rodou: o envio segue sem assinatura. */
export function tabelaDeAssinaturaAusente(
  erro: { message?: string; code?: string } | string,
): boolean {
  const message = typeof erro === "string" ? erro : `${erro.code ?? ""} ${erro.message ?? ""}`;
  return /42P01|PGRST205|schema cache|does not exist|n[aã]o existe|Could not find the table/i.test(
    message,
  );
}
