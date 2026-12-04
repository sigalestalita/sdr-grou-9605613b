/*
 * Tickets do CS — andamento automático e métricas (parte pura).
 *
 * O ticket anda sozinho pelo que acontece nos canais ligados a ele:
 *  - a primeira mensagem de gente do time na conversa de WhatsApp do ticket
 *    (ou um e-mail enviado ao cliente pela caixa do Compass) depois da
 *    abertura é a PRIMEIRA RESPOSTA: o ticket "Aberto" passa a "Em andamento";
 *  - "Aguardando cliente" volta para "Em andamento" quando o cliente escreve;
 *  - a IA confere se o pedido foi resolvido (tickets-andamento.server.ts) e,
 *    com certeza, marca "Resolvido" com a solução que leu na conversa.
 * Mudar à mão continua valendo; a automação só avança, nunca reabre.
 */

export type EventoDoCanal = { de: "cliente" | "time"; em: string };

export type TicketParaAndar = {
  status: string;
  criadoEm: string;
  atualizadoEm: string;
  primeiraRespostaEm: string | null;
};

/** O que mudar no ticket a partir dos eventos dos canais (ou null). */
export function andamentoDoTicket(t: TicketParaAndar, eventos: EventoDoCanal[]) {
  const depois = eventos.filter((e) => e.em > t.criadoEm).sort((a, b) => a.em.localeCompare(b.em));
  const resposta = depois.find((e) => e.de === "time")?.em ?? null;
  const patch: { primeira_resposta_em?: string; status?: string } = {};
  if (!t.primeiraRespostaEm && resposta) patch.primeira_resposta_em = resposta;
  if (t.status === "aberto" && (t.primeiraRespostaEm || resposta)) patch.status = "em_andamento";
  if (
    t.status === "aguardando_cliente" &&
    depois.some((e) => e.de === "cliente" && e.em > t.atualizadoEm)
  )
    patch.status = "em_andamento";
  return Object.keys(patch).length ? patch : null;
}

export const PREFIXO_IA = "Resolvido pela IA: ";

/** Depois desse silêncio do cliente, a entrega do time conta como resolução. */
export const HORAS_SILENCIO = 24;

/**
 * Fecha pela IA com certeza alta; ou com certeza média quando a última
 * palavra é do time (entregou/fez o que foi pedido) e o cliente não voltou a
 * escrever em 24 h — como "Enviado, Larissa" no pedido de mandar por e-mail.
 */
export function fechaPelaIa(
  r: { resolvido: boolean; certeza: string },
  c: { horasDeSilencio: number; ultimaDoTime: boolean },
): boolean {
  if (!r.resolvido) return false;
  if (r.certeza === "alta") return true;
  return r.certeza === "media" && c.ultimaDoTime && c.horasDeSilencio >= HORAS_SILENCIO;
}
export const resolvidoPelaIa = (resolucao: string | null) =>
  !!resolucao && resolucao.startsWith(PREFIXO_IA);

/** Meta de primeira resposta (horas corridas). */
export const SLA_PRIMEIRA_RESPOSTA_H = 4;

export type TicketParaMetrica = {
  status: string;
  responsavelId: string | null;
  clientUid: string;
  empresa: string;
  categoria: string | null;
  abertoPelaIa: boolean;
  criadoEm: string;
  primeiraRespostaEm: string | null;
  resolvidoEm: string | null;
  atualizadoEm: string;
};

const horas = (de: string, ate: string) => (Date.parse(ate) - Date.parse(de)) / 3600_000;
export function mediana(v: number[]): number | null {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const ABERTOS = ["aberto", "em_andamento", "aguardando_cliente"];

/**
 * Métricas do período (tickets criados nos últimos `dias`) e da fila atual.
 * Tempos em horas.
 */
export function metricasDeTickets(tickets: TicketParaMetrica[], agora: Date, dias: number) {
  const desde = new Date(agora.getTime() - dias * 86400_000).toISOString();
  const doPeriodo = tickets.filter((t) => t.criadoEm >= desde);
  const parado = (t: TicketParaMetrica) =>
    ABERTOS.includes(t.status) && horas(t.atualizadoEm, agora.toISOString()) >= 72;
  const resumo = (lista: TicketParaMetrica[], periodo: TicketParaMetrica[]) => {
    const respostas = periodo
      .filter((t) => t.primeiraRespostaEm)
      .map((t) => horas(t.criadoEm, t.primeiraRespostaEm!));
    const resolucoes = periodo
      .filter((t) => t.status === "resolvido" && t.resolvidoEm)
      .map((t) => horas(t.criadoEm, t.resolvidoEm!));
    return {
      emAberto: lista.filter((t) => ABERTOS.includes(t.status)).length,
      semResposta: lista.filter((t) => ABERTOS.includes(t.status) && !t.primeiraRespostaEm).length,
      parados: lista.filter(parado).length,
      abertosNoPeriodo: periodo.length,
      resolvidosNoPeriodo: periodo.filter((t) => t.status === "resolvido").length,
      medianaPrimeiraResposta: mediana(respostas),
      medianaResolucao: mediana(resolucoes),
      dentroDoSla: respostas.length
        ? respostas.filter((h) => h <= SLA_PRIMEIRA_RESPOSTA_H).length / respostas.length
        : null,
      pelaIa: periodo.filter((t) => t.abertoPelaIa).length,
    };
  };
  const geral = resumo(tickets, doPeriodo);
  const pessoas = [...new Set(tickets.map((t) => t.responsavelId ?? ""))];
  const porResponsavel = pessoas
    .map((p) => ({
      responsavelId: p || null,
      ...resumo(
        tickets.filter((t) => (t.responsavelId ?? "") === p),
        doPeriodo.filter((t) => (t.responsavelId ?? "") === p),
      ),
    }))
    .filter((r) => r.emAberto || r.abertosNoPeriodo)
    .sort((a, b) => b.emAberto - a.emAberto || b.abertosNoPeriodo - a.abertosNoPeriodo);
  const conta = (chave: (t: TicketParaMetrica) => string) => {
    const m = new Map<string, number>();
    for (const t of doPeriodo) m.set(chave(t), (m.get(chave(t)) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  return {
    dias,
    geral,
    porResponsavel,
    clientes: conta((t) => t.empresa)
      .slice(0, 8)
      .map(([nome, n]) => ({ nome, n })),
    categorias: conta((t) => t.categoria ?? "Sem categoria").map(([nome, n]) => ({ nome, n })),
  };
}

/** "2 h", "35 min", "1,5 d" */
export function duracao(h: number | null): string {
  if (h === null) return "—";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${(Math.round(h * 10) / 10).toLocaleString("pt-BR")} h`;
  return `${(Math.round((h / 24) * 10) / 10).toLocaleString("pt-BR")} d`;
}
