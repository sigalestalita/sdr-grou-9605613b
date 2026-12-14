/*
 * Regras puras do e-mail que chega por cópia das caixas (/api/public/cs/email-inbound).
 *
 * - Endereço da própria Grou nunca liga o e-mail a um cliente (havia uma ficha
 *   "Grou" com um contato @grougp.com.br, e todo e-mail interno ia parar em
 *   "De clientes").
 * - E-mail de lista (newsletter, com List-Unsubscribe) não liga a cliente: é
 *   divulgação, não conversa com o cliente.
 * - Convite de agenda do Outlook (Novo/Atualizado/Cancelado) costuma vir sem
 *   corpo: o conteúdo está só no anexo text/calendar. `lerConvite` tira dali
 *   título, horário, local, organizador e participantes.
 */

export const DOMINIOS_INTERNOS = ["grougp.com.br"];

export function dominioDoEmail(endereco: string | null | undefined): string | null {
  if (!endereco) return null;
  const at = endereco.lastIndexOf("@");
  return at === -1
    ? null
    : endereco
        .slice(at + 1)
        .trim()
        .toLowerCase();
}

export function ehEnderecoInterno(endereco: string | null | undefined): boolean {
  const d = dominioDoEmail(endereco);
  return !!d && DOMINIOS_INTERNOS.some((x) => d === x || d.endsWith(`.${x}`));
}

/** Cabeçalho List-Unsubscribe / List-Id / Precedence de lista → e-mail em massa. */
export function ehEmailDeLista(cabecalhos: {
  listUnsubscribe?: string | null;
  listId?: string | null;
  precedence?: string | null;
}): boolean {
  if ((cabecalhos.listUnsubscribe ?? "").trim()) return true;
  if ((cabecalhos.listId ?? "").trim()) return true;
  return /^(bulk|list|junk)$/i.test((cabecalhos.precedence ?? "").trim());
}

/*
 * Ruído que não é conversa com o cliente (14/12/2026: a ficha da PUCRS mostrava
 * newsletter do PUCRS Online e "Resposta automática"):
 * - resposta automática, ausência, aviso de entrega e caixa desativada;
 * - remetente de disparo (no-reply, mailer-daemon, newsletter, marketing…);
 * - e-mail de divulgação com link de descadastro que não é resposta (RE:/Fwd:)
 *   a uma conversa — a resposta do cliente costuma citar o e-mail da Grou, que
 *   tem o descadastro, e por isso continua valendo.
 * Ruído fica na caixa da pessoa, mas não liga a empresa/cliente nem conta para o CS.
 */
const ASSUNTO_AUTOMATICO =
  /^\s*(\[[^\]]*\]\s*)?(resposta autom[aá]tica|respuesta autom[aá]tica|automatic reply|auto[- ]?reply|autoreply|out of office|fora do escrit[oó]rio|aus[eê]ncia|ausente|undeliverable|n[aã]o (foi )?entregue|delivery status notification|mail delivery (failed|failure|subsystem)|returned mail|this mailbox is no longer available)\b/i;
const REMETENTE_DE_DISPARO =
  /^(no-?reply|do-?not-?reply|nao-?responda|naoresponda|mailer-daemon|postmaster|bounces?|newsletters?|news|marketing|mkt|comunicacao|notificacoes|notifications?|mailer)([._+-].*)?$/i;
const DESCADASTRO =
  /(unsubscribe|descadastr|cancelar (a )?inscri|n[aã]o deseja mais receber|sair da lista|remover (seu )?e-?mail da lista)/i;
const EH_RESPOSTA = /^\s*(re|res|ref|fw|fwd|enc|rv)\s*:/i;

export function emailEhRuido(e: {
  from?: string | null;
  subject?: string | null;
  text?: string | null;
  html?: string | null;
}): "automatico" | "disparo" | "divulgacao" | null {
  const assunto = e.subject ?? "";
  if (ASSUNTO_AUTOMATICO.test(assunto)) return "automatico";
  const local = (e.from ?? "").split("@")[0]?.trim() ?? "";
  if (local && REMETENTE_DE_DISPARO.test(local)) return "disparo";
  if (!EH_RESPOSTA.test(assunto) && DESCADASTRO.test(`${e.text ?? ""} ${e.html ?? ""}`))
    return "divulgacao";
  return null;
}

export type Convite = {
  metodo: "REQUEST" | "CANCEL" | "REPLY" | string | null;
  titulo: string | null;
  inicio: string | null;
  fim: string | null;
  diaInteiro: boolean;
  local: string | null;
  organizador: string | null;
  participantes: Array<{ email: string; nome: string | null; resposta: string | null }>;
  descricao: string | null;
};

/** Desfaz a dobra de linhas do iCalendar (linha que começa com espaço/tab continua a anterior). */
function desdobrar(ics: string): string[] {
  return ics
    .replace(/\r\n/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n");
}

function desescapar(v: string): string {
  return v
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

/** Converte DTSTART/DTEND (com TZID, UTC "Z", ou data) em ISO; horário com TZID vira horário de Brasília. */
function lerData(params: string, valor: string): { iso: string | null; diaInteiro: boolean } {
  const v = valor.trim();
  const soData = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (soData || /VALUE=DATE(?!-)/i.test(params)) {
    const m = soData ?? /^(\d{4})(\d{2})(\d{2})/.exec(v);
    return m
      ? { iso: `${m[1]}-${m[2]}-${m[3]}`, diaInteiro: true }
      : { iso: null, diaInteiro: true };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/.exec(v);
  if (!m) return { iso: null, diaInteiro: false };
  const base = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? "00"}`;
  if (m[7]) return { iso: `${base}Z`, diaInteiro: false };
  // Fuso declarado (TZID). Os convites do time vêm de São Paulo/Brasília; demais ficam como estão.
  const tz = /TZID=([^;:]+)/i.exec(params)?.[1] ?? "";
  if (/S[aã]o Paulo|Brasilia|E\. South America|America\/Sao_Paulo/i.test(tz))
    return { iso: `${base}-03:00`, diaInteiro: false };
  return { iso: base, diaInteiro: false };
}

function emailDoValor(v: string): string | null {
  const m = /mailto:([^\s;]+)/i.exec(v);
  return m ? m[1].toLowerCase() : null;
}

function cn(params: string): string | null {
  const m = /CN=("([^"]*)"|[^;:]*)/i.exec(params);
  const nome = (m?.[2] ?? m?.[1] ?? "").trim();
  return nome || null;
}

/** Lê o primeiro VEVENT de um anexo .ics. Devolve null se não houver evento. */
export function lerConvite(ics: string | null | undefined): Convite | null {
  if (!ics || !/BEGIN:VEVENT/i.test(ics)) return null;
  const linhas = desdobrar(ics);
  let metodo: string | null = null;
  let dentro = false;
  const c: Convite = {
    metodo: null,
    titulo: null,
    inicio: null,
    fim: null,
    diaInteiro: false,
    local: null,
    organizador: null,
    participantes: [],
    descricao: null,
  };
  for (const linha of linhas) {
    const i = linha.indexOf(":");
    if (i < 0) continue;
    const chaveCompleta = linha.slice(0, i);
    const valor = linha.slice(i + 1);
    const [nome, ...resto] = chaveCompleta.split(";");
    const params = resto.join(";");
    const chave = nome.toUpperCase();
    if (chave === "METHOD" && !dentro) metodo = valor.trim().toUpperCase();
    if (chave === "BEGIN" && /VEVENT/i.test(valor)) {
      dentro = true;
      continue;
    }
    if (chave === "END" && /VEVENT/i.test(valor)) break;
    if (!dentro) continue;
    if (chave === "SUMMARY") c.titulo = desescapar(valor) || null;
    else if (chave === "LOCATION") c.local = desescapar(valor) || null;
    else if (chave === "DESCRIPTION") c.descricao = desescapar(valor) || null;
    else if (chave === "DTSTART") {
      const d = lerData(params, valor);
      c.inicio = d.iso;
      c.diaInteiro = d.diaInteiro;
    } else if (chave === "DTEND") c.fim = lerData(params, valor).iso;
    else if (chave === "ORGANIZER") c.organizador = cn(params) ?? emailDoValor(valor);
    else if (chave === "ATTENDEE") {
      const email = emailDoValor(valor);
      if (email && !c.participantes.some((p) => p.email === email))
        c.participantes.push({
          email,
          nome: cn(params),
          resposta: /PARTSTAT=([^;:]+)/i.exec(params)?.[1]?.toUpperCase() ?? null,
        });
    }
  }
  c.metodo = metodo;
  if (!c.titulo && !c.inicio) return null;
  return c;
}

const RESPOSTA: Record<string, string> = {
  ACCEPTED: "aceitou",
  DECLINED: "recusou",
  TENTATIVE: "talvez",
  "NEEDS-ACTION": "sem resposta",
};

export function respostaLegivel(r: string | null): string | null {
  return r ? (RESPOSTA[r] ?? null) : null;
}

/** Quando do convite em texto curto (pt-BR, horário de Brasília). */
export function quandoDoConvite(c: Pick<Convite, "inicio" | "fim" | "diaInteiro">): string | null {
  if (!c.inicio) return null;
  if (c.diaInteiro) {
    const [a, m, d] = c.inicio.split("-");
    return `${d}/${m}/${a} (dia inteiro)`;
  }
  const fmt = (iso: string, comData: boolean) =>
    new Date(iso).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      ...(comData ? { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" } : {}),
      hour: "2-digit",
      minute: "2-digit",
    });
  const ini = fmt(c.inicio, true);
  if (!c.fim) return ini;
  const mesmoDia =
    new Date(c.inicio).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) ===
    new Date(c.fim).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  return `${ini} – ${fmt(c.fim, !mesmoDia)}`;
}

/** Texto do convite para servir de corpo/trecho quando o e-mail não tem corpo. */
export function textoDoConvite(c: Convite): string {
  const linhas: string[] = [];
  const tipo =
    c.metodo === "CANCEL"
      ? "Reunião cancelada"
      : c.metodo === "REPLY"
        ? "Resposta ao convite"
        : "Convite de reunião";
  linhas.push(`${tipo}: ${c.titulo ?? "(sem título)"}`);
  const quando = quandoDoConvite(c);
  if (quando) linhas.push(`Quando: ${quando}`);
  if (c.local) linhas.push(`Onde: ${c.local}`);
  if (c.organizador) linhas.push(`Organizador: ${c.organizador}`);
  if (c.participantes.length)
    linhas.push(
      `Participantes: ${c.participantes
        .map((p) => {
          const r = respostaLegivel(p.resposta);
          return `${p.nome ?? p.email}${r ? ` (${r})` : ""}`;
        })
        .join(", ")}`,
    );
  if (c.descricao) linhas.push("", c.descricao);
  return linhas.join("\n");
}

/** HTML do e-mail sem conteúdo visível (só espaços/quebras ou tags vazias). */
export function htmlVazio(html: string | null | undefined): boolean {
  if (!html) return true;
  if (/<img\b/i.test(html)) return false;
  return !html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .trim();
}
