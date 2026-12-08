/*
 * Regras da caixa nova, sem React e sem banco.
 *
 * A lista que chega já vem de listConversations (até 300, por número).
 * Daqui pra frente é só apresentação: caixas, busca, ordem, hora curta
 * e o "Você:" da prévia. Nada aqui grava conversa.
 */

import { nomeDaConversa, telefoneLegivel } from "@/lib/whatsapp/nome-da-conversa";
import { ROTULO_DE_QUEM_ATENDE, quemAtende, type QuemAtende } from "@/lib/whatsapp/quem-atende";
import { papelManualValido, type Papel } from "@/lib/whatsapp/papel-da-conversa";

export type AreaDaCaixa = "sdr" | "cs";

export type CaixaId = "todas" | "minhas" | "aguardando" | "sem_atribuicao" | "encerradas";

export type Ordenacao = "recentes" | "nao_lidas" | "antigas";

export type AbaDaLista = "todas" | "nao_lidas";

/** Quanto tempo a lista do servidor ainda sabe quem falou por último (janela de 25 h). */
export const JANELA_DO_REMETENTE_MS = 25 * 60 * 60 * 1000;

export type ConversaDaLista = {
  id: string;
  nome: string;
  empresa: string | null;
  telefone: string | null;
  preview: string | null;
  ultimaEm: string | null;
  naoLidas: number;
  status: string;
  atribuidaA: string | null;
  assumidaPor: string | null;
  assumedAt: string | null;
  quem: QuemAtende;
  leadId: string | null;
  clientUid: string | null;
  tipo: string | null;
  porte: string | null;
  /** true = a última foi nossa; false = foi do contato; null = a lista não sabe (mensagem antiga). */
  ultimaFoiNossa: boolean | null;
  aguardandoResposta: boolean;
  janelaEstado: string | null;
  janelaRotulo: string | null;
  /** Tipo da conversa (Prospect, Cliente, Lead...); null quando o servidor não soube. */
  papel: Papel | null;
  papelManual: boolean;
};

export type ConversaBruta = {
  id: string;
  status?: string | null;
  unread_count?: number | null;
  last_preview?: string | null;
  last_message_at?: string | null;
  assigned_user_id?: string | null;
  assumed_by_user_id?: string | null;
  assumed_at?: string | null;
  nome_exibicao?: string | null;
  tem_mensagem_humana?: boolean;
  sem_ia?: boolean;
  so_suporte?: boolean;
  client_uid?: string | null;
  papel?: Papel | null;
  papel_manual?: string | null;
  leads?: {
    id?: string;
    name?: string | null;
    company_name?: string | null;
    phone?: string | null;
    lead_type?: string | null;
    company_size?: string | null;
  } | null;
  contato?: { name?: string | null; phone?: string | null } | null;
};

export type JanelaBruta = {
  state: string;
  label: string;
  aguardandoResposta: boolean;
} | null;

export const CAIXAS: { id: CaixaId; rotulo: string }[] = [
  { id: "todas", rotulo: "Todas" },
  { id: "minhas", rotulo: "Minhas" },
  { id: "aguardando", rotulo: "Aguardando resposta" },
  { id: "sem_atribuicao", rotulo: "Sem atribuição" },
  { id: "encerradas", rotulo: "Encerradas" },
];

/** Bolinhas do trilho: quem está com a conversa. Encerrada já é uma caixa. */
export const PONTOS_DE_QUEM: QuemAtende[] = [
  "ia",
  "humano",
  "aguardando_humano",
  "pessoal",
  "suporte",
];

export const COR_DO_PONTO: Record<QuemAtende, string> = {
  ia: "bg-sky-500",
  aguardando_humano: "bg-amber-500",
  humano: "bg-emerald-500",
  encerrada: "bg-muted-foreground/40",
  pessoal: "bg-violet-500",
  suporte: "bg-sky-400",
};

export function statusEmPortugues(status: string | null | undefined): string {
  if (status === "open") return "Aberta";
  if (status === "pending") return "Pendente";
  if (status === "closed") return "Encerrada";
  const limpo = (status ?? "").trim();
  return limpo || "Aberta";
}

/** No CS o mesmo estado não se chama "SDR". O significado (quemAtende) não muda. */
export function rotuloDeQuem(quem: QuemAtende, area: AreaDaCaixa): string {
  if (area === "cs" && quem === "aguardando_humano") return "Aguardando CS";
  return ROTULO_DE_QUEM_ATENDE[quem];
}

export function iniciais(nome: string): string {
  const bruto = nome.trim();
  if (!bruto) return "?";
  const palavras = bruto.split(/\s+/).filter((p) => /[A-Za-zÀ-ÿ]/.test(p));
  if (palavras.length >= 2) {
    return `${palavras[0][0] ?? ""}${palavras[palavras.length - 1][0] ?? ""}`.toUpperCase();
  }
  if (palavras.length === 1) return palavras[0].slice(0, 2).toUpperCase();
  const digitos = bruto.replace(/\D+/g, "");
  return digitos.length >= 2 ? digitos.slice(-2) : "?";
}

/** Hoje HH:mm, ontem "Ontem", o resto dd/MM. */
export function mesmoDia(a: string, b: string): boolean {
  const inicio = (iso: string) => {
    const d = new Date(iso);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  return inicio(a) === inicio(b);
}

export function horaCurta(iso: string | null | undefined, agora: Date = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const inicio = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((inicio(agora) - inicio(d)) / 86_400_000);
  if (dias <= 0) {
    return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  }
  if (dias === 1) return "Ontem";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}`;
}

/**
 * Data e hora da última mensagem na lista: "Hoje 14:32", "Ontem 09:10",
 * "05/12 14:32"; de outro ano, "05/12/25". Só a hora não dizia o dia.
 */
export function dataDaUltima(iso: string | null | undefined, agora: Date = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const inicio = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((inicio(agora) - inicio(d)) / 86_400_000);
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (dias <= 0) return `Hoje ${hora}`;
  if (dias === 1) return `Ontem ${hora}`;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  if (d.getFullYear() !== agora.getFullYear()) {
    return `${dd}/${mm}/${String(d.getFullYear()).slice(-2)}`;
  }
  return `${dd}/${mm} ${hora}`;
}

/**
 * A lista não tem coluna de remetente (isso seria migração).
 * Nas últimas 25 h o servidor já diz se o contato falou por último.
 * Fora dessa janela, não inventamos o "Você:".
 */
export function ultimaFoiNossa(
  ultimaEm: string | null | undefined,
  aguardandoResposta: boolean,
  agora = Date.now(),
): boolean | null {
  if (!ultimaEm) return null;
  if (aguardandoResposta) return false;
  const t = new Date(ultimaEm).getTime();
  if (Number.isNaN(t)) return null;
  if (agora - t <= JANELA_DO_REMETENTE_MS) return true;
  return null;
}

export function montarConversa(
  bruta: ConversaBruta,
  janela?: JanelaBruta,
  agora = Date.now(),
): ConversaDaLista {
  const lead = bruta.leads ?? null;
  const contato = bruta.contato ?? null;
  const telefone = contato?.phone ?? lead?.phone ?? null;
  const nome =
    (bruta.nome_exibicao ?? "").trim() ||
    nomeDaConversa(lead, contato ? { name: contato.name, phone: contato.phone } : null);
  const aguardando = !!janela?.aguardandoResposta;
  return {
    id: bruta.id,
    nome,
    empresa: (lead?.company_name ?? "").trim() || null,
    telefone,
    preview: bruta.last_preview ?? null,
    ultimaEm: bruta.last_message_at ?? null,
    naoLidas: bruta.unread_count ?? 0,
    status: bruta.status ?? "open",
    atribuidaA: bruta.assigned_user_id ?? null,
    assumidaPor: bruta.assumed_by_user_id ?? null,
    assumedAt: bruta.assumed_at ?? null,
    quem: quemAtende({
      status: bruta.status,
      assumedAt: bruta.assumed_at,
      temMensagemHumana: bruta.tem_mensagem_humana,
      semIa: bruta.sem_ia,
      soSuporte: bruta.so_suporte,
    }),
    leadId: lead?.id ?? null,
    clientUid: bruta.client_uid ?? null,
    tipo: lead?.lead_type ?? null,
    porte: lead?.company_size ?? null,
    ultimaFoiNossa: ultimaFoiNossa(bruta.last_message_at, aguardando, agora),
    aguardandoResposta: aguardando,
    janelaEstado: janela?.state ?? null,
    janelaRotulo: janela?.label ?? null,
    papel: bruta.papel ?? null,
    papelManual: papelManualValido(bruta.papel_manual),
  };
}

export function segundaLinha(c: ConversaDaLista): string {
  return c.empresa || telefoneLegivel(c.telefone) || "";
}

export function textoDaPrevia(c: ConversaDaLista): { nossa: boolean; texto: string } {
  const texto = (c.preview ?? "").replace(/\s+/g, " ").trim();
  return { nossa: c.ultimaFoiNossa === true, texto: texto || "Sem mensagens" };
}

export function naCaixa(c: ConversaDaLista, caixa: CaixaId, userId: string | null): boolean {
  if (caixa === "encerradas") return c.status === "closed";
  if (c.status === "closed") return false;
  if (caixa === "todas") return true;
  if (caixa === "minhas") return !!userId && c.atribuidaA === userId;
  if (caixa === "sem_atribuicao") return !c.atribuidaA;
  return c.aguardandoResposta;
}

export function casaBusca(c: ConversaDaLista, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  const digitos = s.replace(/\D+/g, "");
  const tel = (c.telefone ?? "").replace(/\D+/g, "");
  return (
    c.nome.toLowerCase().includes(s) ||
    (c.empresa ?? "").toLowerCase().includes(s) ||
    (digitos.length >= 3 && tel.includes(digitos))
  );
}

export function contagens(
  lista: ConversaDaLista[],
  userId: string | null,
): Record<CaixaId, number> {
  const z: Record<CaixaId, number> = {
    todas: 0,
    minhas: 0,
    aguardando: 0,
    sem_atribuicao: 0,
    encerradas: 0,
  };
  for (const c of lista) {
    for (const id of Object.keys(z) as CaixaId[]) {
      if (naCaixa(c, id, userId)) z[id] += 1;
    }
  }
  return z;
}

export function contagemPorQuem(lista: ConversaDaLista[]): Partial<Record<QuemAtende, number>> {
  const z: Partial<Record<QuemAtende, number>> = {};
  for (const c of lista) {
    if (c.status === "closed") continue;
    z[c.quem] = (z[c.quem] ?? 0) + 1;
  }
  return z;
}

function tempo(c: ConversaDaLista): number {
  if (!c.ultimaEm) return 0;
  const t = new Date(c.ultimaEm).getTime();
  return Number.isNaN(t) ? 0 : t;
}

export function ordenarConversas(lista: ConversaDaLista[], modo: Ordenacao): ConversaDaLista[] {
  return [...lista].sort((a, b) => {
    if (modo === "nao_lidas") {
      const ua = a.naoLidas > 0 ? 1 : 0;
      const ub = b.naoLidas > 0 ? 1 : 0;
      if (ua !== ub) return ub - ua;
    }
    const ta = tempo(a);
    const tb = tempo(b);
    if (ta === 0 && tb === 0) return 0;
    if (ta === 0) return 1;
    if (tb === 0) return -1;
    return modo === "antigas" ? ta - tb : tb - ta;
  });
}

export function aplicarLista(opts: {
  conversas: ConversaDaLista[];
  caixa: CaixaId;
  aba: AbaDaLista;
  busca: string;
  ordenacao: Ordenacao;
  atendente: QuemAtende | null;
  userId: string | null;
}): ConversaDaLista[] {
  const buscadas = opts.conversas.filter((c) => casaBusca(c, opts.busca));
  const na = buscadas.filter(
    (c) => naCaixa(c, opts.caixa, opts.userId) && (!opts.atendente || c.quem === opts.atendente),
  );
  const pelaAba = opts.aba === "nao_lidas" ? na.filter((c) => c.naoLidas > 0) : na;
  return ordenarConversas(pelaAba, opts.ordenacao);
}

/** IA, automação e gente do time são remetentes diferentes; dois SDRs seguidos são o mesmo "Time". */
export function chaveDoRemetente(sender: string): string {
  if (sender === "bot") return "ia";
  if (sender === "automation") return "automacao";
  if (sender === "lead") return "lead";
  return "time";
}

export function rotuloDoRemetente(sender: string, nomeLead: string | null | undefined): string {
  if (sender === "bot") return "IA";
  if (sender === "automation") return "Automação";
  if (sender === "lead") return nomeLead?.trim() || "Lead";
  return "Time";
}

export function exibirRemetente(opts: {
  remetente: string;
  anterior: string | null;
  mudouDeDia: boolean;
}): boolean {
  if (opts.mudouDeDia || !opts.anterior) return true;
  return opts.remetente !== opts.anterior;
}

export function eUltimaDoGrupo(opts: {
  remetente: string;
  proximo: string | null;
  proximoEmOutroDia: boolean;
}): boolean {
  if (opts.proximoEmOutroDia || !opts.proximo) return true;
  return opts.remetente !== opts.proximo;
}

/**
 * Rola sozinha só se a pessoa já estava no fim (ou é a primeira carga).
 * Se ela subiu para ler, as que chegam viram o contador "N novas".
 */
export function decidirRolagem(opts: {
  estavaNoFim: boolean;
  quantidadeAntes: number;
  quantidadeAgora: number;
}): { rolar: boolean; acrescentar: number } {
  const delta = opts.quantidadeAgora - opts.quantidadeAntes;
  if (opts.quantidadeAntes === 0) return { rolar: true, acrescentar: 0 };
  if (delta <= 0) return { rolar: false, acrescentar: 0 };
  if (opts.estavaNoFim) return { rolar: true, acrescentar: 0 };
  return { rolar: false, acrescentar: delta };
}

export function rotuloNovas(n: number): string {
  if (n <= 0) return "Ir para o fim";
  if (n === 1) return "1 nova";
  return `${n} novas`;
}
