/*
 * Traduz uma frase em português para os filtros do pipeline.
 *
 * O leitor daqui é determinístico de propósito: a tela chama a IA do Compass
 * e, se a chave não existe ou a resposta vem torta, esta leitura ainda aplica
 * data, executivo, temperatura, valor e etapa. O que a frase não diz fica
 * de fora — um filtro antigo não entra na frase nova.
 */
import { hojeSP } from "@/lib/datas-sp";
import {
  chipsDoEstado,
  filtrosVazios,
  periodoDoMes,
  somarDiasIso,
  temFiltroEstruturado,
  type FiltrosPipeline,
} from "@/lib/comercial/filtros-pipeline";

export type PessoaFiltro = { id: string; nome: string };
export type EtapaFiltro = { id: string; nome: string; kind: string };

export type ContextoFiltro = {
  executivos: PessoaFiltro[];
  etapas: EtapaFiltro[];
  fontes: string[];
  meuId?: string | null;
};

export type CabecalhoFiltro = {
  /**
   * Só quando a frase cita alguém (uma ou mais pessoas), "sem responsável" ou
   * "todos" (lista vazia). "Negócios do Maicon e da Tais" traz os dois.
   */
  executivoIds?: string[];
  /** Só quando a frase fala de abertos, fechados, ganhos ou perdidos. */
  mostrarFechados?: boolean;
};

export type InterpretacaoFiltro = {
  filtros: FiltrosPipeline;
  cabecalho: CabecalhoFiltro;
  explicacao: string;
};

export type ParcialFiltro = {
  busca?: string;
  criadoDe?: string | null;
  criadoAte?: string | null;
  valorMin?: number | null;
  valorMax?: number | null;
  temperaturas?: string[];
  fontes?: string[];
  semFonte?: boolean;
  semValor?: boolean;
  semProximoPasso?: boolean;
  paradosDias?: number | null;
  proximoPassoVencido?: boolean;
  etapas?: string[];
  executivoIds?: string[];
  mostrarFechados?: boolean;
  explicacao?: string;
};

const STOP = new Set([
  "dos",
  "das",
  "del",
  "que",
  "com",
  "para",
  "por",
  "uma",
  "uns",
  "umas",
  "nao",
  "sim",
  "mais",
  "menos",
  "este",
  "esta",
  "esse",
  "essa",
  "pelo",
  "pela",
  "sem",
  "todos",
  "todas",
  "negocio",
  "negocios",
  "empresa",
  "criado",
  "criados",
  "quente",
  "quentes",
  "morno",
  "mornos",
  "frio",
  "frios",
  "acima",
  "abaixo",
  "valor",
  "etapa",
  "etapas",
  "origem",
  "fonte",
  "ganho",
  "ganhos",
  "perdido",
  "perdidos",
  "fechado",
  "fechados",
  "aberto",
  "abertos",
]);

const MESES: Record<string, number> = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12,
};
const NOMES_MES = Object.keys(MESES).join("|");

const NUM = String.raw`(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?)(?:\s*(milh(?:oes|ao)|mil|k))?`;
const DATA = String.raw`\d{1,2}\/\d{1,2}(?:\/\d{2,4})?`;

function norm(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isoDia(ano: number, mes: number, dia: number): string {
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

export function diaValido(s: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return s;
}

function segundaDaSemana(hoje: string): string {
  const dow = new Date(`${hoje}T12:00:00Z`).getUTCDay();
  const voltar = dow === 0 ? 6 : dow - 1;
  return somarDiasIso(hoje, -voltar);
}

function lerNumeroBr(digitos: string, unidade: string | undefined): number | null {
  let t = digitos.trim();
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else if (t.includes(",")) t = t.replace(",", ".");
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  const u = (unidade ?? "").toLowerCase();
  if (u === "mil" || u === "k") return n * 1000;
  if (u.startsWith("milh")) return n * 1_000_000;
  return n;
}

function parseDataBR(token: string, hoje: string): string | null {
  const m = token.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  let ano: number;
  if (!m[3]) ano = Number(hoje.slice(0, 4));
  else if (m[3].length === 2) ano = 2000 + Number(m[3]);
  else ano = Number(m[3]);
  return diaValido(isoDia(ano, mes, dia));
}

function aplicarDatas(texto: string, f: FiltrosPipeline, hoje: string): string {
  let travado = false;
  const fechar = (de: string, ate: string) => {
    if (travado) return;
    f.criadoDe = de;
    f.criadoAte = ate;
    travado = true;
  };
  const lado = (qual: "de" | "ate", dia: string | null) => {
    if (travado || !dia) return;
    if (qual === "de" && !f.criadoDe) f.criadoDe = dia;
    if (qual === "ate" && !f.criadoAte) f.criadoAte = dia;
  };
  const ocupar = () => f.criadoDe != null || f.criadoAte != null;

  const faixa = texto.match(
    new RegExp(String.raw`\b(?:de\s+|entre\s+)?(${DATA})\s+(?:a|ate|e)\s+(${DATA})\b`, "i"),
  );
  if (faixa) {
    const de = parseDataBR(faixa[1], hoje);
    const ate = parseDataBR(faixa[2], hoje);
    if (de && ate) fechar(de <= ate ? de : ate, de <= ate ? ate : de);
    else if (de) lado("de", de);
    else if (ate) lado("ate", ate);
    texto = texto.replace(faixa[0], " ");
  }

  const desde = texto.match(new RegExp(String.raw`\b(?:desde|a partir de)\s+(${DATA})\b`, "i"));
  if (desde) {
    lado("de", parseDataBR(desde[1], hoje));
    texto = texto.replace(desde[0], " ");
  }
  const ateData = texto.match(new RegExp(String.raw`\bate\s+(${DATA})\b`, "i"));
  if (ateData) {
    lado("ate", parseDataBR(ateData[1], hoje));
    texto = texto.replace(ateData[0], " ");
  }

  const reMes = new RegExp(
    String.raw`\b(?:em|no|mes de)\s+(${NOMES_MES})(?:\s+de\s+(\d{4}))?\b|\b(${NOMES_MES})\s+de\s+(\d{4})\b`,
    "i",
  );
  const mes = texto.match(reMes);
  if (mes) {
    const nome = mes[1] || mes[3];
    const anoTxt = mes[2] || mes[4];
    const n = MESES[nome];
    if (n && !ocupar()) {
      const anoHoje = Number(hoje.slice(0, 4));
      let ano = anoTxt ? Number(anoTxt) : anoHoje;
      if (!anoTxt && isoDia(ano, n, 1) > hoje) ano -= 1;
      const p = periodoDoMes(ano, n);
      fechar(p.de, p.ate);
    }
    texto = texto.replace(mes[0], " ");
  }

  const dias = texto.match(/\bultim[oa]s?\s+(\d+)\s+dias\b/);
  if (dias) {
    if (!ocupar()) {
      const n = Math.min(3650, Math.max(1, Math.round(Number(dias[1]))));
      fechar(somarDiasIso(hoje, -(n - 1)), hoje);
    }
    texto = texto.replace(dias[0], " ");
  }
  const [anoHoje, mesHoje] = hoje.split("-").map(Number);
  const mesAnterior = mesHoje === 1 ? 12 : mesHoje - 1;
  const anoAnterior = mesHoje === 1 ? anoHoje - 1 : anoHoje;
  const seg = segundaDaSemana(hoje);
  const atalhos: Array<{ re: RegExp; de: string; ate: string }> = [
    { re: /\bultima semana\b/, de: somarDiasIso(hoje, -6), ate: hoje },
    { re: /\bsemana passada\b/, de: somarDiasIso(seg, -7), ate: somarDiasIso(seg, -1) },
    { re: /\besta semana\b/, de: seg, ate: somarDiasIso(seg, 6) },
    { re: /\b(?:mes passado|ultimo mes)\b/, ...periodoDoMes(anoAnterior, mesAnterior) },
    { re: /\b(?:este|neste|nesse|deste)\s+mes\b/, ...periodoDoMes(anoHoje, mesHoje) },
    {
      re: /\bano passado\b/,
      de: `${anoHoje - 1}-01-01`,
      ate: `${anoHoje - 1}-12-31`,
    },
    { re: /\beste ano\b/, de: `${anoHoje}-01-01`, ate: `${anoHoje}-12-31` },
  ];
  for (const a of atalhos) {
    if (!a.re.test(texto)) continue;
    if (!ocupar()) fechar(a.de, a.ate);
    texto = texto.replace(a.re, " ");
  }

  // "hoje" solto não vira filtro. "criados hoje" e "de ontem" sim.
  const recencia = texto.match(/\b(?:criad[oa]s?\s+(hoje|ontem)|de\s+(hoje|ontem))\b/);
  if (recencia) {
    const qual = recencia[1] || recencia[2];
    if (!ocupar()) {
      const dia = qual === "ontem" ? somarDiasIso(hoje, -1) : hoje;
      fechar(dia, dia);
    }
    texto = texto.replace(recencia[0], " ");
  }

  return texto;
}

function aplicarValores(texto: string, f: FiltrosPipeline): string {
  const entre = texto.match(new RegExp(String.raw`\bentre\s+${NUM}\s+e\s+${NUM}\b`, "i"));
  if (entre) {
    const a = lerNumeroBr(entre[1], entre[2]);
    const b = lerNumeroBr(entre[3], entre[4]);
    if (a != null && b != null) {
      f.valorMin = Math.min(a, b);
      f.valorMax = Math.max(a, b);
      texto = texto.replace(entre[0], " ");
    }
  }
  const acima = texto.match(
    new RegExp(
      String.raw`\b(?:acima|maiores|maior|mais|superiores|superior)\s+(?:de|a|que)\s+${NUM}`,
      "i",
    ),
  );
  if (acima && f.valorMin == null) {
    const n = lerNumeroBr(acima[1], acima[2]);
    if (n != null) {
      f.valorMin = n;
      texto = texto.replace(acima[0], " ");
    }
  }
  const simbolosMaior = texto.match(new RegExp(String.raw`(?:>=|>)\s*${NUM}`, "i"));
  if (simbolosMaior && f.valorMin == null) {
    const n = lerNumeroBr(simbolosMaior[1], simbolosMaior[2]);
    if (n != null) {
      f.valorMin = n;
      texto = texto.replace(simbolosMaior[0], " ");
    }
  }
  const abaixo = texto.match(
    new RegExp(
      String.raw`\b(?:abaixo|menores|menor|menos|inferiores|inferior)\s+(?:de|a|que)\s+${NUM}`,
      "i",
    ),
  );
  if (abaixo && f.valorMax == null) {
    const n = lerNumeroBr(abaixo[1], abaixo[2]);
    if (n != null) {
      f.valorMax = n;
      texto = texto.replace(abaixo[0], " ");
    }
  }
  const simbolosMenor = texto.match(new RegExp(String.raw`(?:<=|<)\s*${NUM}`, "i"));
  if (simbolosMenor && f.valorMax == null) {
    const n = lerNumeroBr(simbolosMenor[1], simbolosMenor[2]);
    if (n != null) {
      f.valorMax = n;
      texto = texto.replace(simbolosMenor[0], " ");
    }
  }
  const partir = texto.match(new RegExp(String.raw`\ba partir de\s+${NUM}`, "i"));
  if (partir && f.valorMin == null) {
    const n = lerNumeroBr(partir[1], partir[2]);
    if (n != null) {
      f.valorMin = n;
      texto = texto.replace(partir[0], " ");
    }
  }
  const ate = texto.match(new RegExp(String.raw`\bate\s+(?!\d{1,2}\/)${NUM}`, "i"));
  if (ate && f.valorMax == null) {
    const n = lerNumeroBr(ate[1], ate[2]);
    if (n != null) {
      f.valorMax = n;
      texto = texto.replace(ate[0], " ");
    }
  }
  return texto;
}

function aplicarTemperaturas(texto: string, f: FiltrosPipeline): string {
  const temps = new Set<string>();
  if (/\b(?:muito|super|bem)\s+quentes?\b|\bquent[ei]ssim[oa]s?\b/.test(texto)) temps.add("quente");
  texto = texto.replace(/\b(?:muito|super|bem)\s+quentes?\b|\bquent[ei]ssim[oa]s?\b/g, " ");
  if (/\bquentes?\b/.test(texto)) temps.add("quente");
  if (/\bmorn[oa]s?\b/.test(texto)) temps.add("morno");
  if (/\bfri[oa]s?\b/.test(texto)) temps.add("frio");
  texto = texto.replace(/\bquentes?\b|\bmorn[oa]s?\b|\bfri[oa]s?\b/g, " ");
  f.temperaturas = [...temps];
  return texto;
}

function aplicarSituacao(texto: string, f: FiltrosPipeline): string {
  if (/\bsem\s+valor\b|\bsem\s+preco\b/.test(texto)) {
    f.semValor = true;
    texto = texto.replace(/\bsem\s+valor\b|\bsem\s+preco\b/g, " ");
  }
  if (
    /\bsem\s+proximo\s+passo\b|\bsem\s+follow\s*-?\s*up\b|\bsem\s+proximo\s+contato\b/.test(texto)
  ) {
    f.semProximoPasso = true;
    texto = texto.replace(
      /\bsem\s+proximo\s+passo\b|\bsem\s+follow\s*-?\s*up\b|\bsem\s+proximo\s+contato\b/g,
      " ",
    );
  }
  const parados = texto.match(
    /\b(?:parad[oa]s?|sem\s+(?:movimento|atualizacao|atividade))\s+(?:ha|a mais de|por mais de|por)\s+(\d+)\s+dias?\b/,
  );
  if (parados) {
    const n = Math.round(Number(parados[1]));
    if (n >= 1) f.paradosDias = Math.min(n, 3650);
    texto = texto.replace(parados[0], " ");
  }
  if (
    /\bproximo\s+passo\s+vencid[oa]\b|\bpasso\s+atrasad[oa]\b|\bfollow\s*-?\s*up\s+atrasad[oa]\b/.test(
      texto,
    )
  ) {
    f.proximoPassoVencido = true;
    texto = texto.replace(
      /\bproximo\s+passo\s+vencid[oa]\b|\bpasso\s+atrasad[oa]\b|\bfollow\s*-?\s*up\s+atrasad[oa]\b/g,
      " ",
    );
  }
  if (/\bsem\s+(origem|fonte)\b/.test(texto)) {
    f.semFonte = true;
    texto = texto.replace(/\bsem\s+(origem|fonte)\b/g, " ");
  }
  return texto;
}

function aplicarFontes(texto: string, f: FiltrosPipeline, fontes: string[]): string {
  const ordenadas = [...fontes].sort((a, b) => norm(b).length - norm(a).length);
  const achadas: string[] = [];
  const temDeixa = /\b(origem|fonte|canal|vind[oa]s?)\b/.test(texto);
  for (const fonte of ordenadas) {
    const nome = norm(fonte);
    if (nome.length < 4) continue;
    const padrao = nome.split(/\s+/).map(escapeRe).join("\\s+");
    const re = new RegExp(`\\b${padrao}\\b`, "i");
    if (!re.test(texto)) continue;
    const curta = nome.split(/\s+/).length === 1 && nome.length < 8;
    if (curta && !temDeixa) continue;
    achadas.push(fonte);
    texto = texto.replace(re, " ");
  }
  f.fontes = achadas;
  texto = texto.replace(/\b(origem|fonte|canal|vind[oa]s? de|vind[oa]s?)\b/g, " ");
  return texto;
}

type AchadoPessoa = { id: string; peso: number; termo: string };

/**
 * Acha as pessoas citadas, da mais certa para a menos. Nome completo pesa mais
 * que um pedaço. Um pedaço que serve para duas pessoas (duas "Maria") não
 * escolhe ninguém, mas não impede de achar as outras pessoas da frase.
 */
function acharExecutivos(texto: string, pessoas: PessoaFiltro[]): string[] {
  const ids: string[] = [];
  const ambiguos = new Set<string>();
  let resto = texto;
  for (let volta = 0; volta <= pessoas.length * 2; volta++) {
    const hits: AchadoPessoa[] = [];
    for (const p of pessoas) {
      if (ids.includes(p.id)) continue;
      const full = norm(p.nome);
      if (!full) continue;
      if (
        full.length >= 5 &&
        !ambiguos.has(full) &&
        new RegExp(`\\b${escapeRe(full)}\\b`).test(resto)
      ) {
        hits.push({ id: p.id, peso: 100 + full.length, termo: full });
        continue;
      }
      const partes = full.split(/\s+/).filter((x) => x.length >= 3 && !STOP.has(x));
      for (const parte of partes) {
        if (ambiguos.has(parte)) continue;
        if (new RegExp(`\\b${escapeRe(parte)}\\b`).test(resto)) {
          hits.push({ id: p.id, peso: parte.length, termo: parte });
          break;
        }
      }
    }
    if (hits.length === 0) break;
    hits.sort((a, b) => b.peso - a.peso);
    const melhor = hits[0];
    const empate = hits.some(
      (h) => h.id !== melhor.id && h.peso === melhor.peso && h.termo === melhor.termo,
    );
    if (empate) {
      ambiguos.add(melhor.termo);
      continue;
    }
    ids.push(melhor.id);
    resto = tirarNome(resto, pessoas.find((p) => p.id === melhor.id)?.nome ?? "");
  }
  return ids;
}

function tirarNome(texto: string, nome: string): string {
  const full = norm(nome);
  if (full.length >= 3) texto = texto.replace(new RegExp(`\\b${escapeRe(full)}\\b`, "g"), " ");
  for (const parte of full.split(/\s+/)) {
    if (parte.length >= 3 && !STOP.has(parte)) {
      texto = texto.replace(new RegExp(`\\b${escapeRe(parte)}\\b`, "g"), " ");
    }
  }
  return texto;
}

function aplicarPessoa(texto: string, cab: CabecalhoFiltro, ctx: ContextoFiltro): string {
  const ids = acharExecutivos(texto, ctx.executivos);
  for (const id of ids) {
    texto = tirarNome(texto, ctx.executivos.find((p) => p.id === id)?.nome ?? "");
  }
  if (/\bsem\s+(responsavel|dono|executivo)\b/.test(texto)) {
    ids.push("sem");
    texto = texto.replace(/\bsem\s+(responsavel|dono|executivo)\b/g, " ");
  }
  const meus =
    /\b(os meus|as minhas|meus negocios|minha carteira|so os meus|somente os meus|meus)\b/;
  if (ctx.meuId && meus.test(texto)) {
    if (!ids.includes(ctx.meuId)) ids.push(ctx.meuId);
    texto = texto.replace(new RegExp(meus.source, "g"), " ");
  }
  if (ids.length > 0) {
    cab.executivoIds = ids;
    return texto;
  }
  if (/\btodos\s+os\s+executivos\b/.test(texto)) {
    cab.executivoIds = [];
    return texto.replace(/\btodos\s+os\s+executivos\b/g, " ");
  }
  return texto;
}

function aplicarEtapas(
  texto: string,
  f: FiltrosPipeline,
  cab: CabecalhoFiltro,
  etapas: EtapaFiltro[],
): string {
  const ordenadas = [...etapas].sort((a, b) => norm(b.nome).length - norm(a.nome).length);
  const ids: string[] = [];
  for (const e of ordenadas) {
    const nome = norm(e.nome);
    if (nome.length < 4) continue;
    const padrao = nome.split(/\s+/).map(escapeRe).join("\\s+");
    const re = new RegExp(`\\b${padrao}\\b`, "i");
    if (!re.test(texto)) continue;
    ids.push(e.id);
    texto = texto.replace(re, " ");
  }
  const ganhos = /\bganhos?\b|\bvendas?\s+ganhas?\b/.test(texto);
  const perdidos = /\bperdidos?\b|\bperdas?\b/.test(texto);
  const fechados = /\bfechados?\b/.test(texto) || ganhos || perdidos;
  const abertos = /\babertos?\b/.test(texto);
  if (ids.length === 0) {
    if (ganhos) ids.push(...etapas.filter((e) => e.kind === "won").map((e) => e.id));
    if (perdidos) ids.push(...etapas.filter((e) => e.kind === "lost").map((e) => e.id));
  }
  f.etapas = [...new Set(ids)];
  const algumaFechada = f.etapas.some((id) => etapas.find((e) => e.id === id)?.kind !== "open");
  if (algumaFechada || fechados) cab.mostrarFechados = true;
  else if (abertos) cab.mostrarFechados = false;
  return texto.replace(
    /\bganhos?\b|\bvendas?\s+ganhas?\b|\bperdidos?\b|\bperdas?\b|\bfechados?\b|\babertos?\b|\bmostrar\s+fechados\b|\bna etapa\b|\betapa\b/g,
    " ",
  );
}

function apararBusca(s: string): string {
  let t = s.replace(/\s+/g, " ").trim();
  const borda = /^(?:de|da|do|das|dos|e|ou)\s+/i;
  const fim = /\s+(?:e|ou|de|da|do|das|dos)$/i;
  let antes = "";
  while (t && t !== antes) {
    antes = t;
    t = t.replace(borda, "").replace(fim, "").trim();
  }
  return t;
}

function buscaUtil(s: string): string {
  const t = apararBusca(s);
  if (t.length < 2) return "";
  if (/^(de|da|do|das|dos|e|ou|os|as|que|em|no|na|com|sem|por|para|um|uma)$/i.test(t)) return "";
  return t.slice(0, 80);
}

const CORTE_BUSCA = String.raw`criad\w*|acima|abaixo|entre|sem|origem|fonte|parad\w*|ultim\w*|este|neste|mes|ano|quent\w*|frio\w*|morn\w*|ganh\w*|perdid\w*|fechad\w*|abert\w*|na etapa|etapa`;

function aplicarBusca(texto: string, frase: string, f: FiltrosPipeline): void {
  const citado = frase.match(/"([^"]{2,80})"|'([^']{2,80})'/);
  if (citado) {
    f.busca = buscaUtil(citado[1] || citado[2] || "");
    return;
  }
  const re = new RegExp(
    String.raw`\b(?:empresas?|busca|buscar|chamad[oa]s?|contendo|nome)\s+(.+?)(?=\s+\b(?:${CORTE_BUSCA})\b|$)`,
    "i",
  );
  const m = texto.match(re);
  if (!m) return;
  const trecho = apararBusca(m[1]);
  if (!trecho) return;
  const noOriginal = frase.match(new RegExp(`\\b${escapeRe(trecho)}\\b`, "i"));
  f.busca = buscaUtil(noOriginal?.[0] ?? trecho);
}

export function explicarFiltros(
  filtros: FiltrosPipeline,
  cabecalho: CabecalhoFiltro,
  ctx: ContextoFiltro,
): string {
  return chipsDoEstado({
    filtros,
    executivoIds: (cabecalho.executivoIds ?? []).filter((id) => id !== "todos"),
    mostrarFechados: !!cabecalho.mostrarFechados,
    etapas: ctx.etapas,
    nomeExecutivo: (id) => ctx.executivos.find((p) => p.id === id)?.nome ?? id,
  })
    .map((c) => c.rotulo)
    .join(" · ");
}

export function parsearFiltroNatural(
  frase: string,
  ctx: ContextoFiltro,
  agora = new Date(),
): InterpretacaoFiltro {
  const hoje = hojeSP(agora);
  let texto = norm(frase);
  const filtros = filtrosVazios();
  const cabecalho: CabecalhoFiltro = {};
  texto = aplicarDatas(texto, filtros, hoje);
  // "parados a mais de 15 dias" precisa sair antes do "mais de 15" virar valor.
  texto = aplicarSituacao(texto, filtros);
  texto = aplicarValores(texto, filtros);
  texto = aplicarTemperaturas(texto, filtros);
  texto = aplicarFontes(texto, filtros, ctx.fontes);
  texto = aplicarPessoa(texto, cabecalho, ctx);
  texto = aplicarEtapas(texto, filtros, cabecalho, ctx.etapas);
  aplicarBusca(texto, frase, filtros);
  return { filtros, cabecalho, explicacao: explicarFiltros(filtros, cabecalho, ctx) };
}

export function interpretacaoVazia(r: {
  filtros: FiltrosPipeline;
  cabecalho: CabecalhoFiltro;
}): boolean {
  return (
    !temFiltroEstruturado(r.filtros) &&
    r.cabecalho.executivoIds == null &&
    r.cabecalho.mostrarFechados == null
  );
}

function numeroOuNull(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) {
    const n = Number(v);
    return n >= 0 ? n : null;
  }
  return null;
}

/** Confere o JSON da IA contra pessoas, etapas, fontes e temperaturas reais. */
export function normalizarRespostaIa(bruto: unknown, ctx: ContextoFiltro): ParcialFiltro | null {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return null;
  const o = bruto as Record<string, unknown>;
  const out: ParcialFiltro = {};
  if (typeof o.busca === "string" && o.busca.trim()) out.busca = o.busca.trim().slice(0, 80);
  const de = typeof o.criadoDe === "string" ? diaValido(o.criadoDe.slice(0, 10)) : null;
  const ate = typeof o.criadoAte === "string" ? diaValido(o.criadoAte.slice(0, 10)) : null;
  if (de) out.criadoDe = de;
  if (ate) out.criadoAte = ate;
  if (out.criadoDe && out.criadoAte && out.criadoDe > out.criadoAte) {
    const tmp = out.criadoDe;
    out.criadoDe = out.criadoAte;
    out.criadoAte = tmp;
  }
  const min = numeroOuNull(o.valorMin);
  const max = numeroOuNull(o.valorMax);
  if (min != null) out.valorMin = min;
  if (max != null) out.valorMax = max;
  if (out.valorMin != null && out.valorMax != null && out.valorMin > out.valorMax) {
    const tmp = out.valorMin;
    out.valorMin = out.valorMax;
    out.valorMax = tmp;
  }
  if (Array.isArray(o.temperaturas)) {
    const temps = new Set<string>();
    for (const t of o.temperaturas) {
      if (typeof t !== "string") continue;
      const n = norm(t);
      if (n === "quente" || n === "muito quente" || n === "muito_quente") temps.add("quente");
      else if (n === "morno") temps.add("morno");
      else if (n === "frio") temps.add("frio");
    }
    if (temps.size) out.temperaturas = [...temps];
  }
  if (Array.isArray(o.fontes)) {
    const wanted = new Set(
      o.fontes.filter((t): t is string => typeof t === "string").map((t) => norm(t)),
    );
    const achadas = ctx.fontes.filter((fonte) => wanted.has(norm(fonte)));
    if (achadas.length) out.fontes = achadas;
  }
  if (o.semFonte === true) out.semFonte = true;
  if (o.semValor === true) out.semValor = true;
  if (o.semProximoPasso === true) out.semProximoPasso = true;
  if (o.proximoPassoVencido === true) out.proximoPassoVencido = true;
  const parados = numeroOuNull(o.paradosDias);
  if (parados != null && parados >= 1) out.paradosDias = Math.min(Math.round(parados), 3650);
  const idsBrutos = Array.isArray(o.etapas)
    ? o.etapas
    : Array.isArray(o.etapaIds)
      ? o.etapaIds
      : [];
  const ids = new Set(idsBrutos.filter((x): x is string => typeof x === "string"));
  const etapasOk = ctx.etapas.filter((e) => ids.has(e.id)).map((e) => e.id);
  if (etapasOk.length) out.etapas = etapasOk;
  // A IA pode mandar a lista nova (executivoIds) ou um id só (executivoId).
  const brutosExec = Array.isArray(o.executivoIds)
    ? o.executivoIds
    : typeof o.executivoId === "string"
      ? [o.executivoId]
      : null;
  if (brutosExec) {
    const validos: string[] = [];
    let todos = false;
    for (const x of brutosExec) {
      if (typeof x !== "string") continue;
      const id = x.trim();
      if (id === "todos") todos = true;
      else if ((id === "sem" || ctx.executivos.some((p) => p.id === id)) && !validos.includes(id))
        validos.push(id);
    }
    if (validos.length) out.executivoIds = validos;
    else if (todos || (Array.isArray(o.executivoIds) && o.executivoIds.length === 0))
      out.executivoIds = [];
  }
  if (o.mostrarFechados === true || o.mostrarFechados === false)
    out.mostrarFechados = o.mostrarFechados;
  if (typeof o.explicacao === "string" && o.explicacao.trim()) {
    out.explicacao = o.explicacao.trim().slice(0, 240);
  }
  return out;
}

/**
 * O leitor local ganha no que já entendeu. A IA só preenche o que ficou vazio,
 * e um id que não existe na lista é descartado antes disso.
 */
export function combinarInterpretacao(
  local: InterpretacaoFiltro,
  ia: ParcialFiltro,
  ctx: ContextoFiltro,
): InterpretacaoFiltro {
  const f = local.filtros;
  const filtros = filtrosVazios();
  filtros.busca = f.busca || ia.busca || "";
  filtros.criadoDe = f.criadoDe ?? ia.criadoDe ?? null;
  filtros.criadoAte = f.criadoAte ?? ia.criadoAte ?? null;
  filtros.valorMin = f.valorMin ?? ia.valorMin ?? null;
  filtros.valorMax = f.valorMax ?? ia.valorMax ?? null;
  filtros.temperaturas = f.temperaturas.length ? [...f.temperaturas] : [...(ia.temperaturas ?? [])];
  filtros.fontes = f.fontes.length ? [...f.fontes] : [...(ia.fontes ?? [])];
  filtros.semFonte = f.semFonte || !!ia.semFonte;
  filtros.semValor = f.semValor || !!ia.semValor;
  filtros.semProximoPasso = f.semProximoPasso || !!ia.semProximoPasso;
  filtros.paradosDias = f.paradosDias ?? ia.paradosDias ?? null;
  filtros.proximoPassoVencido = f.proximoPassoVencido || !!ia.proximoPassoVencido;
  filtros.etapas = f.etapas.length ? [...f.etapas] : [...(ia.etapas ?? [])];
  if (filtros.criadoDe && filtros.criadoAte && filtros.criadoDe > filtros.criadoAte) {
    const tmp = filtros.criadoDe;
    filtros.criadoDe = filtros.criadoAte;
    filtros.criadoAte = tmp;
  }
  const cabecalho: CabecalhoFiltro = {
    executivoIds: local.cabecalho.executivoIds ?? ia.executivoIds,
    mostrarFechados: local.cabecalho.mostrarFechados ?? ia.mostrarFechados,
  };
  if (filtros.etapas.some((id) => ctx.etapas.find((e) => e.id === id)?.kind !== "open")) {
    cabecalho.mostrarFechados = true;
  }
  return { filtros, cabecalho, explicacao: explicarFiltros(filtros, cabecalho, ctx) };
}

export function extrairJson(texto: string): unknown {
  const limpo = texto.trim();
  const i = limpo.indexOf("{");
  const j = limpo.lastIndexOf("}");
  if (i < 0 || j <= i) throw new Error("sem json");
  return JSON.parse(limpo.slice(i, j + 1));
}

export function pedidoParaIa(frase: string, ctx: ContextoFiltro, hoje: string): string {
  const pessoas = ctx.executivos
    .slice(0, 120)
    .map((p) => `${p.id} = ${p.nome}`)
    .join("\n");
  const etapas = ctx.etapas
    .slice(0, 40)
    .map((e) => `${e.id} = ${e.nome} (${e.kind})`)
    .join("\n");
  const fontes = ctx.fontes.slice(0, 60).join(" | ");
  return [
    `Hoje é ${hoje} (Brasília). Converta o pedido em filtros do pipeline comercial. Responda só um JSON.`,
    `Chaves: busca (string ou null), criadoDe e criadoAte (AAAA-MM-DD ou null), valorMin e valorMax (número ou null),`,
    `temperaturas (array só com "quente", "morno" ou "frio"; "muito quente" é "quente"),`,
    `fontes (textos exatos da lista), semFonte, semValor, semProximoPasso, proximoPassoVencido (boolean),`,
    `paradosDias (número ou null), etapas (ids da lista),`,
    `executivoIds (array com os ids da lista e/ou "sem"; [] para todos; null se ninguém foi citado),`,
    `mostrarFechados (true, false ou null), explicacao (uma frase curta).`,
    `null significa que a frase não falou daquele filtro. Não invente id, etapa ou fonte.`,
    `Executivos:\n${pessoas || "(nenhum)"}`,
    `Etapas:\n${etapas || "(nenhuma)"}`,
    `Fontes: ${fontes || "(nenhuma)"}`,
    `Pedido: ${frase}`,
  ].join("\n");
}

export async function interpretarComIa(
  frase: string,
  ctx: ContextoFiltro,
  agora: Date,
  chamar?: (pedido: string) => Promise<string>,
): Promise<InterpretacaoFiltro & { origem: "ia" | "local" }> {
  const local = parsearFiltroNatural(frase, ctx, agora);
  if (!chamar) return { ...local, origem: "local" };
  try {
    const bruto = await chamar(pedidoParaIa(frase, ctx, hojeSP(agora)));
    const parcial = normalizarRespostaIa(extrairJson(bruto), ctx);
    if (!parcial) return { ...local, origem: "local" };
    return { ...combinarInterpretacao(local, parcial, ctx), origem: "ia" };
  } catch {
    return { ...local, origem: "local" };
  }
}
