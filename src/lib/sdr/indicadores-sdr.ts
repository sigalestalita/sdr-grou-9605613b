/*
 * Indicadores da SDR além das agendas (pedido da Mariana Uebel, gestão da
 * Lisi, 21/12/2026): tempo de resposta ao lead (meta: até 30 min), contatos e
 * ligações realizadas e no-show (meta: menos de 10%). "Melhora na redação e
 * comunicação" é avaliação da gestão, não número, e não entra aqui.
 *
 * São dois tempos, separados de propósito (a Talita viu 1,8 min misturado e
 * não batia com "5 dias para começar"):
 *
 * 1. Primeiro contato: lead novo da SDR (criado no mês) até a primeira ação
 *    DELA — toque registrado na cadência (ligação, WhatsApp, e-mail, LinkedIn)
 *    ou mensagem escrita por ela no WhatsApp. IA e disparo automático de
 *    conversão não contam. É por lead.
 * 2. Resposta na conversa: no WhatsApp, cada vez que o lead escreve (uma ou
 *    várias mensagens seguidas), o tempo até a SDR responder. Se a IA ou um
 *    disparo responde antes, aquela vez não conta. Só conversa com lead (não
 *    contato pessoal do celular), sem consultoria e sem o histórico importado
 *    do celular. Separado por número (Grou Atendimento × celular da SDR).
 *
 * Os dois contam só o horário comercial (seg. a sex., 8h–18h de Brasília):
 * lead que chega às 22h começa a contar às 8h.
 */

import { dataSP } from "@/lib/datas-sp";
import { mesDoInstante, entraNaMeta, type LeadDaMeta } from "./metas-qualificacao";

export type MetasDosIndicadores = {
  /** Responder o lead em até N minutos (horário comercial). */
  respostaMinutos: number;
  /** No-show máximo, em % das reuniões que aconteceriam no mês. */
  noShowMaxPct: number;
};

export const METAS_INDICADORES_PADRAO: MetasDosIndicadores = {
  respostaMinutos: 30,
  noShowMaxPct: 10,
};

export const CHAVE_METAS_INDICADORES = "sdr_indicadores_metas";

export function lerMetasDosIndicadores(v: unknown): MetasDosIndicadores {
  const o = (v ?? {}) as Partial<MetasDosIndicadores>;
  const num = (x: unknown, padrao: number, max: number) => {
    const n = Number(x);
    return Number.isFinite(n) && n > 0 ? Math.min(max, n) : padrao;
  };
  return {
    respostaMinutos: num(o.respostaMinutos, METAS_INDICADORES_PADRAO.respostaMinutos, 1440),
    noShowMaxPct: num(o.noShowMaxPct, METAS_INDICADORES_PADRAO.noShowMaxPct, 100),
  };
}

/* ---------------------------- horário comercial --------------------------- */

const HORA_INICIO = 8;
const HORA_FIM = 18;
const DESLOCAMENTO_MS = 3 * 3_600_000; // Brasília, −03:00 fixo

/** Minutos de horário comercial (seg.–sex., 8h–18h em Brasília) entre dois instantes. */
export function minutosUteis(inicio: number, fim: number): number {
  if (!(fim > inicio)) return 0;
  let total = 0;
  // Trabalha no "relógio de Brasília" (UTC deslocado) para achar dias e horas.
  let t = inicio - DESLOCAMENTO_MS;
  const f = fim - DESLOCAMENTO_MS;
  while (t < f) {
    const d = new Date(t);
    const dia = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    const proximoDia = dia + 86_400_000;
    const semana = d.getUTCDay();
    if (semana !== 0 && semana !== 6) {
      const abre = dia + HORA_INICIO * 3_600_000;
      const fecha = dia + HORA_FIM * 3_600_000;
      const a = Math.max(t, abre);
      const b = Math.min(f, fecha);
      if (b > a) total += b - a;
    }
    t = proximoDia;
  }
  return total / 60_000;
}

/* ---------------------------- tempo de resposta --------------------------- */

export type MensagemParaResposta = {
  conversa: string;
  em: string;
  /** sender_type: lead, sdr (pessoa), bot (IA), automation (disparo). */
  tipo: string;
  autor: string | null;
};

export type TempoDeResposta = {
  /** Vezes em que o lead escreveu e a SDR respondeu. */
  respondidas: number;
  /** Dessas, quantas dentro da meta. */
  dentroDaMeta: number;
  /** Mediana, em minutos de horário comercial (null sem resposta). */
  medianaMin: number | null;
  /** Lead esperando a SDR há mais que a meta (conversa da SDR). */
  semResposta: number;
};

/**
 * @param conversasDaSdr conversas atribuídas à SDR (para contar "sem resposta").
 * Considera as vezes em que o lead começou a escrever dentro de [de, ate).
 */
export function tempoDeRespostaDaSdr(
  mensagens: MensagemParaResposta[],
  sdrId: string,
  conversasDaSdr: Set<string>,
  de: string,
  ate: string,
  metaMin: number,
  agora: number = Date.now(),
): TempoDeResposta {
  const porConversa = new Map<string, MensagemParaResposta[]>();
  for (const m of mensagens) {
    const lista = porConversa.get(m.conversa) ?? [];
    lista.push(m);
    porConversa.set(m.conversa, lista);
  }
  const ini = Date.parse(de);
  const fim = Date.parse(ate);
  const tempos: number[] = [];
  let semResposta = 0;

  for (const [conversa, lista] of porConversa) {
    lista.sort((a, b) => Date.parse(a.em) - Date.parse(b.em));
    let esperandoDesde: number | null = null;
    for (const m of lista) {
      const t = Date.parse(m.em);
      if (m.tipo === "lead") {
        if (esperandoDesde == null) esperandoDesde = t;
        continue;
      }
      if (esperandoDesde == null) continue;
      const dentro = esperandoDesde >= ini && esperandoDesde < fim;
      // Respondida pela SDR: conta. IA, disparo ou outra pessoa: não é dela.
      if (dentro && m.tipo === "sdr" && m.autor === sdrId) {
        tempos.push(minutosUteis(esperandoDesde, t));
      }
      esperandoDesde = null;
    }
    if (
      esperandoDesde != null &&
      esperandoDesde >= ini &&
      esperandoDesde < fim &&
      conversasDaSdr.has(conversa) &&
      minutosUteis(esperandoDesde, Math.min(agora, fim)) > metaMin
    ) {
      semResposta++;
    }
  }

  return {
    respondidas: tempos.length,
    dentroDaMeta: tempos.filter((x) => x <= metaMin).length,
    medianaMin: mediana(tempos),
    semResposta,
  };
}

/* --------------------------------- no-show -------------------------------- */

export type NoShow = { noShow: number; aconteceram: number; pct: number | null };

/**
 * No-show do mês da reunião: no-shows ÷ (realizadas + no-shows) das agendas de
 * empresa da SDR. Cancelada não entra (a reunião não ia acontecer).
 */
export function noShowDaSdr(leads: LeadDaMeta[], sdrId: string, periodo: string): NoShow {
  let noShow = 0;
  let realizadas = 0;
  for (const l of leads) {
    if (l.sdrId !== sdrId || !entraNaMeta(l.leadType)) continue;
    if (mesDoInstante(l.meetingAt) !== periodo) continue;
    if (l.resultado === "no_show") noShow++;
    else if (l.resultado === "realizada") realizadas++;
  }
  const total = noShow + realizadas;
  return {
    noShow,
    aconteceram: total,
    pct: total ? Math.round((noShow / total) * 1000) / 10 : null,
  };
}

/* -------------------------------- contatos -------------------------------- */

export type ToqueParaContagem = {
  autor: string | null;
  canal: string | null;
  em: string;
  lead?: string | null;
};

export type Contatos = {
  total: number;
  ligacoes: number;
  whatsapp: number;
  email: number;
  linkedin: number;
  outros: number;
  /** Dias úteis do mês com algum contato registrado. */
  diasComContato: number;
  /** Leads diferentes contatados no mês. */
  leads: number;
  /** Toques marcados juntos (mesmo lead e canal no mesmo minuto) que contaram uma vez só. */
  emLote: number;
};

/**
 * Toques da cadência registrados pela SDR no mês (ligação, WhatsApp, e-mail,
 * LinkedIn). Várias etapas do mesmo lead e canal marcadas no mesmo minuto (a
 * SDR marca a cadência atrasada de uma vez) contam como um contato: em
 * 21/12/2026 eram até 6 "ligações" do mesmo lead no mesmo segundo.
 */
export function contatosDaSdr(toques: ToqueParaContagem[], sdrId: string): Contatos {
  const c: Contatos = {
    total: 0,
    ligacoes: 0,
    whatsapp: 0,
    email: 0,
    linkedin: 0,
    outros: 0,
    diasComContato: 0,
    leads: 0,
    emLote: 0,
  };
  const dias = new Set<string>();
  const leads = new Set<string>();
  const vistos = new Set<string>();
  for (const t of toques) {
    if (t.autor !== sdrId) continue;
    if (t.lead) {
      leads.add(t.lead);
      const chave = `${t.lead}|${t.canal ?? ""}|${Math.floor(Date.parse(t.em) / 60_000)}`;
      if (vistos.has(chave)) {
        c.emLote++;
        continue;
      }
      vistos.add(chave);
    }
    c.total++;
    dias.add(dataSP(t.em));
    if (t.canal === "ligacao") c.ligacoes++;
    else if (t.canal === "whatsapp") c.whatsapp++;
    else if (t.canal === "email") c.email++;
    else if (t.canal === "linkedin") c.linkedin++;
    else c.outros++;
  }
  c.diasComContato = dias.size;
  c.leads = leads.size;
  return c;
}

/* ----------------------------- primeiro contato ---------------------------- */

export type PrimeiroContato = {
  /** Leads novos da SDR no mês. */
  leads: number;
  /** Quantos já tiveram o primeiro contato dela. */
  contatados: number;
  dentroDaMeta: number;
  /** Mediana em minutos de horário comercial (null sem contato). */
  medianaMin: number | null;
  /** Sem contato da SDR e já passou da meta. */
  semContato: number;
};

function mediana(valores: number[]): number | null {
  if (valores.length === 0) return null;
  const v = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(v.length / 2);
  const m = v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
  return Math.round(m * 10) / 10;
}

/**
 * @param leads leads novos da SDR no mês (id e quando entrou)
 * @param primeiroDaSdr lead → primeira ação da SDR (toque ou mensagem dela)
 */
export function primeiroContatoDaSdr(
  leads: { id: string; criadoEm: string }[],
  primeiroDaSdr: Map<string, string>,
  metaMin: number,
  agora: number = Date.now(),
): PrimeiroContato {
  const tempos: number[] = [];
  let semContato = 0;
  for (const l of leads) {
    const ini = Date.parse(l.criadoEm);
    const p = primeiroDaSdr.get(l.id);
    const t = p ? Date.parse(p) : NaN;
    if (Number.isFinite(t) && t >= ini) tempos.push(minutosUteis(ini, t));
    else if (Number.isFinite(t)) tempos.push(0);
    else if (minutosUteis(ini, agora) > metaMin) semContato++;
  }
  return {
    leads: leads.length,
    contatados: tempos.length,
    dentroDaMeta: tempos.filter((x) => x <= metaMin).length,
    medianaMin: mediana(tempos),
    semContato,
  };
}
