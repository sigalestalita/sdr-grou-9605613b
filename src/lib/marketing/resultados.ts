import { z } from "zod";

/* Regras puras do painel de resultados (etapa 3). Só leitura e sugestões. */

const PARAMS_DE_TOKEN = new Set(["token", "t", "tk", "_t", "envio", "e", "mc_eid", "mc_cid"]);

/** Destino do clique sem token, sem fragmento e sem barra final, para agrupar. */
export function normalizarLink(url: string): string {
  try {
    const u = new URL(url.trim());
    u.hash = "";
    u.hostname = u.hostname.toLowerCase();
    for (const k of [...u.searchParams.keys()])
      if (PARAMS_DE_TOKEN.has(k.toLowerCase())) u.searchParams.delete(k);
    u.searchParams.sort();
    let s = u.toString();
    if (u.pathname !== "/" && s.endsWith("/") && !u.search) s = s.slice(0, -1);
    if (u.pathname === "/" && !u.search) s = s.replace(/\/$/, "");
    return s;
  } catch {
    return url.trim();
  }
}

export function utmContent(url: string): string | null {
  try {
    return new URL(url).searchParams.get("utm_content");
  } catch {
    return null;
  }
}

export type LinhaLink = {
  campanha_id: string;
  url: string;
  cliques: number;
  unicos: number;
  /** Pessoas que clicaram, sem os robôs dos filtros de segurança. */
  humanos?: number;
};
export function agruparLinks(linhas: LinhaLink[]) {
  const m = new Map<
    string,
    LinhaLink & { humanos: number; utm_content: string | null; rotulo: string }
  >();
  for (const l of linhas) {
    const url = normalizarLink(l.url);
    const k = `${l.campanha_id}|${url}`;
    const a = m.get(k);
    if (a) {
      a.cliques += l.cliques;
      a.unicos += l.unicos;
      a.humanos += l.humanos ?? l.unicos;
    } else
      m.set(k, {
        campanha_id: l.campanha_id,
        url,
        cliques: l.cliques,
        unicos: l.unicos,
        humanos: l.humanos ?? l.unicos,
        utm_content: utmContent(url),
        rotulo: rotuloDoLink(url),
      });
  }
  return [...m.values()].sort((a, b) => b.humanos - a.humanos || b.cliques - a.cliques);
}

/** Nome legível do destino, sem parâmetros (para relatório de quem é de fora). */
export function rotuloDoLink(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "wa.me" || host.endsWith("whatsapp.com")) return "WhatsApp";
    const caminho = u.pathname.replace(/\/$/, "");
    return caminho && caminho !== "/" ? `${host}${caminho}` : host;
  } catch {
    return "Link";
  }
}

export const DIAS_DE_ATRIBUICAO = 30;
/** Janela: do primeiro envio até o fim do plano (ou último envio, o que vier depois) + 30 dias. */
export function janelaDeAtribuicao(envios: string[], fimDoPlano: string | null) {
  const ts = envios.map((e) => new Date(e).getTime()).filter((n) => !Number.isNaN(n));
  if (!ts.length) return null;
  const fimPlano = fimDoPlano ? new Date(`${fimDoPlano}T00:00:00-03:00`).getTime() + 86_400_000 : 0;
  const fim = Math.max(Math.max(...ts), fimPlano) + DIAS_DE_ATRIBUICAO * 86_400_000;
  return { ini: new Date(Math.min(...ts)).toISOString(), fim: new Date(fim).toISOString() };
}
export function dentroDaJanela(quando: string, janela: { ini: string; fim: string } | null) {
  if (!janela) return false;
  const t = new Date(quando).getTime();
  return t >= new Date(janela.ini).getTime() && t <= new Date(janela.fim).getTime();
}

export const taxa = (n: number, d: number) => (d > 0 ? n / d : 0);

/** Erro de 2 lados da normal padrão (aproximação de Abramowitz-Stegun). */
function cdfNormal(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p =
    d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

export const AMOSTRA_MINIMA = 100;
/** Teste z de duas proporções; amostra pequena quando um grupo tem < 100 ou < 5 sucessos/fracassos. */
export function testeDuasProporcoes(xa: number, na: number, xb: number, nb: number) {
  const pa = taxa(xa, na);
  const pb = taxa(xb, nb);
  const amostraPequena =
    na < AMOSTRA_MINIMA || nb < AMOSTRA_MINIMA || Math.min(xa, xb, na - xa, nb - xb) < 5;
  const pc = taxa(xa + xb, na + nb);
  const se = Math.sqrt(pc * (1 - pc) * (1 / Math.max(na, 1) + 1 / Math.max(nb, 1)));
  const z = se > 0 ? (pa - pb) / se : 0;
  const p = se > 0 ? 2 * (1 - cdfNormal(Math.abs(z))) : 1;
  const confianca = 1 - p;
  const nivel = amostraPequena
    ? "amostra_pequena"
    : p < 0.05
      ? "significativo"
      : p < 0.1
        ? "indicio"
        : "inconclusivo";
  return {
    pa,
    pb,
    diferenca_pp: (pa - pb) * 100,
    z,
    p,
    confianca,
    nivel: nivel as "amostra_pequena" | "significativo" | "indicio" | "inconclusivo",
    lider: pa === pb ? null : pa > pb ? ("a" as const) : ("b" as const),
  };
}

/** Meta numérica a partir do texto ("25%", "30 reuniões"); "A definir" não tem barra. */
export function alvoDaMeta(texto: string): { valor: number; pct: boolean } | null {
  const m = texto.replace(/\./g, "").match(/(\d+(?:,\d+)?)\s*(%)?/);
  if (!m?.[1]) return null;
  return { valor: Number(m[1].replace(",", ".")), pct: Boolean(m[2]) };
}
export function progressoDaMeta(texto: string, atual: number) {
  const alvo = alvoDaMeta(texto);
  if (!alvo || alvo.valor <= 0) return null;
  const valor = alvo.pct ? atual * 100 : atual;
  return {
    alvo: alvo.valor,
    atual: valor,
    pct: alvo.pct,
    progresso: Math.min(1, valor / alvo.valor),
  };
}

export const AprendizadoSchema = z.object({
  titulo: z.string().min(3).max(140),
  texto: z.string().min(10).max(800),
  numeros: z.array(z.string().max(200)).min(1).max(8),
  amostra_pequena: z.boolean(),
});
export const AprendizadosSchema = z.object({
  aprendizados: z.array(AprendizadoSchema).min(3).max(5),
});
export type Aprendizado = z.infer<typeof AprendizadoSchema>;

/** Converte um aprendizado num argumento sugerido (gestão aprova depois). */
export function argumentoDeAprendizado(a: Aprendizado, planoId: string, origem: string) {
  const aviso = a.amostra_pequena ? " Amostra pequena: confirmar antes de usar como regra." : "";
  return {
    tipo: "aprendizado" as const,
    titulo: a.titulo.slice(0, 140),
    texto: `${a.texto}${aviso}\nNúmeros: ${a.numeros.join("; ")}`.slice(0, 4000),
    fonte: `${origem.replace(/\/$/, "")}/marketing/gerador/${planoId}`,
    aprovado: false,
    produto_id: null,
    turma_id: null,
    valido_ate: null,
  };
}

export type NumerosEmail = {
  campanha_id: string;
  nome: string;
  assunto: string;
  enviados: number;
  falhas: number;
  aberturas: number;
  cliques: number;
  descadastros: number;
  respostas: number;
};
/** Resumo enxuto e com taxas para a IA citar números reais. */
export function numerosParaIa(emails: NumerosEmail[], extras: Record<string, unknown>) {
  return {
    emails: emails.map((e) => ({
      nome: e.nome,
      assunto: e.assunto,
      enviados: e.enviados,
      abertura_pct: +(taxa(e.aberturas, e.enviados) * 100).toFixed(1),
      clique_pct: +(taxa(e.cliques, e.enviados) * 100).toFixed(1),
      respostas: e.respostas,
      descadastros: e.descadastros,
      amostra_pequena: e.enviados < AMOSTRA_MINIMA,
    })),
    ...extras,
  };
}
