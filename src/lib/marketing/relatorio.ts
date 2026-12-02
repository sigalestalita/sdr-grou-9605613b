import { z } from "zod";
import { rotuloDoLink, testeDuasProporcoes } from "./resultados";

/*
 * Relatório compartilhável de campanha (link público, sem login). Regras puras.
 * O relatório leva só números agregados e o conteúdo das peças: nunca nome,
 * e-mail, telefone ou empresa de contato. Aberturas e cliques são os de gente
 * (sem os robôs dos filtros de segurança, ver migração 0038).
 */

export const MARCAS = ["grou", "lumi", "neutra"] as const;
export type Marca = (typeof MARCAS)[number];
export const VALIDADES = [7, 30, 90, 0] as const; // 0 = sem prazo

export const CriarRelatorioSchema = z.object({
  tipo: z.enum(["campanha", "plano", "comparacao"]),
  titulo: z.string().trim().min(1).max(160),
  plano_id: z.string().uuid().nullable().default(null),
  email_ids: z.array(z.string().uuid()).max(8).default([]),
  whatsapp_ids: z.array(z.string().uuid()).max(4).default([]),
  marca: z.enum(MARCAS).default("grou"),
  modo: z.enum(["ao_vivo", "foto"]).default("ao_vivo"),
  validade_dias: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(0)]).default(30),
  senha: z.string().trim().max(60).default(""),
});
export type CriarRelatorio = z.infer<typeof CriarRelatorioSchema>;

export function expiracao(validadeDias: number, agora = new Date()): string | null {
  if (!validadeDias) return null;
  return new Date(agora.getTime() + validadeDias * 86_400_000).toISOString();
}

export type EstadoLink = "ok" | "revogado" | "expirado" | "invalido";
export function validadeDoRelatorio(
  r: { revogado_em: string | null; expira_em: string | null } | null,
  agora = new Date(),
): EstadoLink {
  if (!r) return "invalido";
  if (r.revogado_em) return "revogado";
  if (r.expira_em && new Date(r.expira_em).getTime() < agora.getTime()) return "expirado";
  return "ok";
}

export const TOKEN_RELATORIO = /^[A-Za-z0-9_-]{43}$/;

export type EmailNumeros = {
  campanha_id: string;
  nome: string;
  assunto: string;
  enviados: number;
  falhas: number;
  aberturas: number;
  cliques: number;
  descadastros: number;
  respostas: number;
  aberturas_brutas: number;
  cliques_brutos: number;
};

export type PecaEmail = {
  campanha_id: string;
  remetente: string;
  assunto: string;
  preheader: string;
  html: string;
  publico: string;
  publico_qtd: number | null;
  iniciada_em: string | null;
};

const tx = (n: number, d: number) => (d > 0 ? n / d : 0);

/** Teste A/B entre a primeira campanha e cada uma das outras. */
export function testesAb(emails: EmailNumeros[]) {
  const [a, ...resto] = emails;
  if (!a) return [];
  return resto.map((b) => ({
    a: a.nome,
    b: b.nome,
    na: a.enviados,
    nb: b.enviados,
    abertura: testeDuasProporcoes(a.aberturas, a.enviados, b.aberturas, b.enviados),
    clique: testeDuasProporcoes(a.cliques, a.enviados, b.cliques, b.enviados),
  }));
}

export function totais(emails: EmailNumeros[]) {
  const s = (k: keyof EmailNumeros) => emails.reduce((t, e) => t + Number(e[k] ?? 0), 0);
  const enviados = s("enviados");
  return {
    enviados,
    falhas: s("falhas"),
    entregues: enviados,
    aberturas: s("aberturas"),
    cliques: s("cliques"),
    respostas: s("respostas"),
    descadastros: s("descadastros"),
    taxa_abertura: tx(s("aberturas"), enviados),
    taxa_clique: tx(s("cliques"), enviados),
    clique_por_abertura: tx(s("cliques"), s("aberturas")),
    robos_aberturas: Math.max(0, s("aberturas_brutas") - s("aberturas")),
    robos_cliques: Math.max(0, s("cliques_brutos") - s("cliques")),
  };
}

/** Links por campanha com rótulo legível; a URL completa não vai para fora. */
export function linksPublicos(
  links: Array<{ campanha_id: string; url: string; humanos: number; cliques: number }>,
) {
  const m = new Map<string, { campanha_id: string; rotulo: string; pessoas: number }>();
  for (const l of links) {
    const rotulo = rotuloDoLink(l.url);
    const k = `${l.campanha_id}|${rotulo}`;
    const a = m.get(k);
    if (a) a.pessoas += l.humanos;
    else m.set(k, { campanha_id: l.campanha_id, rotulo, pessoas: l.humanos });
  }
  return [...m.values()].filter((l) => l.pessoas > 0).sort((a, b) => b.pessoas - a.pessoas);
}

/** Só os totais do funil; a lista de empresas nunca vai para o relatório público. */
export function funilPublico(totaisFunil: Record<string, unknown> | null | undefined) {
  const n = (k: string) => Number(totaisFunil?.[k] ?? 0) || 0;
  return {
    empresas: n("empresas"),
    leads: n("leads"),
    negocios: n("negocios"),
    reunioes: n("reunioes"),
    propostas: n("propostas"),
    ganhos: n("ganhos"),
    valor: n("valor"),
  };
}

/** Tira do HTML do e-mail tudo o que leva a fora (links ficam inertes) e pixels. */
export function htmlSemRastreio(html: string) {
  return html
    .replace(/href="[^"]*"/gi, 'href="#"')
    .replace(/<img[^>]+width="1"[^>]*>/gi, "");
}

type Hora = { hora: string; envios: number; aberturas: number; cliques: number };
/** Série contínua de hora em hora (a consulta só traz as horas com atividade). */
export function horasContinuas(horas: Hora[]): Hora[] {
  if (!horas.length) return [];
  const m = new Map(horas.map((h) => [new Date(h.hora).getTime(), h]));
  const ts = [...m.keys()].sort((a, b) => a - b);
  const out: Hora[] = [];
  for (let t = ts[0]; t <= ts[ts.length - 1] && out.length < 49; t += 3_600_000) {
    const h = m.get(t);
    out.push(h ?? { hora: new Date(t).toISOString(), envios: 0, aberturas: 0, cliques: 0 });
  }
  return out;
}

/** "Lumi by Grou · Clientes +200 · dez/26 · A (tecnologia)" vira "A (tecnologia)". */
export function nomeCurto(nome: string) {
  const partes = nome.split(" · ").map((p) => p.trim()).filter(Boolean);
  return partes.length > 1 ? partes[partes.length - 1] : nome;
}
