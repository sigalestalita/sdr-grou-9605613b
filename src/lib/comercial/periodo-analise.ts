/*
 * Período da análise comercial: atalhos de meses e intervalo livre.
 *
 * O gráfico e os totais usam a data do evento, nunca `created_at` (na carga
 * do RD isso é a data da importação). Ganho = ordem de compra, senão
 * fechamento. Perda = fechamento. Os dois calendários (atalho mensal e
 * intervalo) precisam concordar com a série que a tela desenha: a soma do
 * card "Valor ganho" é a soma das barras.
 *
 * Granularidade do intervalo livre, em dias corridos inclusivos:
 * - até 14 dias: um ponto por dia;
 * - de 15 a 62 dias (~2 meses): semana de segunda a domingo;
 * - acima de 62 dias: mês, com as pontas parciais (só contam os dias
 *   dentro do intervalo, mas o rótulo é o do mês inteiro).
 *
 * O atalho "Últimos N meses" continua mês a mês, do primeiro dia do mês
 * mais antigo até o mês corrente — a mesma janela de `porMes`.
 */
import type { NegocioAnalise, PontoMes } from "@/lib/comercial/analise";
import { MES_CURTO } from "@/lib/comercial/analise";
import { somarDiasIso } from "@/lib/comercial/filtros-pipeline";
import { dataSP } from "@/lib/datas-sp";

export type AtalhoDePeriodo = "hoje" | "semana" | "mes" | "mes_passado";

export type PeriodoAnalise =
  | { tipo: "meses"; meses: 3 | 6 | 12 | 24 }
  | { tipo: "atalho"; atalho: AtalhoDePeriodo }
  | { tipo: "personalizado"; de: string; ate: string };

export const ROTULO_DO_ATALHO: Record<AtalhoDePeriodo, string> = {
  hoje: "Hoje",
  semana: "Esta semana",
  mes: "Este mês",
  mes_passado: "Último mês",
};

/**
 * Datas (SP) de um atalho: hoje; esta semana = segunda até hoje; este mês =
 * dia 1 até hoje; último mês = o mês anterior inteiro (22/12/2026).
 */
export function intervaloDoAtalho(
  atalho: AtalhoDePeriodo,
  agora: Date = new Date(),
): { de: string; ate: string } {
  const hoje = dataSP(agora);
  const [ano, mes] = hoje.split("-").map(Number);
  if (atalho === "hoje") return { de: hoje, ate: hoje };
  if (atalho === "semana") {
    const semana = new Date(`${hoje}T12:00:00Z`).getUTCDay(); // 0 = domingo
    const voltar = semana === 0 ? 6 : semana - 1;
    return { de: somarDiasIso(hoje, -voltar), ate: hoje };
  }
  if (atalho === "mes") return { de: `${hoje.slice(0, 7)}-01`, ate: hoje };
  const ini = new Date(Date.UTC(ano, mes - 2, 1));
  const fim = new Date(Date.UTC(ano, mes - 1, 0));
  return { de: ini.toISOString().slice(0, 10), ate: fim.toISOString().slice(0, 10) };
}

/** O que vai para o servidor: atalho vira intervalo. */
export function periodoParaConsulta(
  p: PeriodoAnalise,
  agora: Date = new Date(),
): { meses: number } | { de: string; ate: string } {
  if (p.tipo === "meses") return { meses: p.meses };
  if (p.tipo === "atalho") return intervaloDoAtalho(p.atalho, agora);
  return { de: p.de, ate: p.ate };
}

export type Granularidade = "dia" | "semana" | "mes";

/** Até aqui o gráfico é diário. */
export const DIAS_SERIE_DIARIA = 14;
/** Até aqui (e acima do diário) o gráfico é semanal. Acima, mensal. */
export const DIAS_SERIE_SEMANAL = 62;
/** Teto do intervalo livre, para a consulta não varrer a base inteira. */
export const DIAS_MAXIMO = 3660;

export function diasInclusivos(de: string, ate: string): number {
  const ms = Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

export function granularidadeDoPeriodo(de: string, ate: string): Granularidade {
  const n = diasInclusivos(de, ate);
  if (n <= DIAS_SERIE_DIARIA) return "dia";
  if (n <= DIAS_SERIE_SEMANAL) return "semana";
  return "mes";
}

export function diaIsoValido(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (ano < 1990 || ano > 2100 || mes < 1 || mes > 12) return false;
  const dt = new Date(Date.UTC(ano, mes - 1, dia));
  return dt.getUTCFullYear() === ano && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === dia;
}

/** "2026-03-01" → "01/03/2026". */
export function dataPtDeIso(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

/** "2026-03-01" → "01/03/26", o que o botão mostra. */
export function rotuloCurto(iso: string): string {
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano.slice(2)}`;
}

export function rotuloDoPeriodo(p: PeriodoAnalise): string {
  if (p.tipo === "meses") return `Últimos ${p.meses} meses`;
  if (p.tipo === "atalho") return ROTULO_DO_ATALHO[p.atalho];
  return `${rotuloCurto(p.de)} – ${rotuloCurto(p.ate)}`;
}

/** Máscara dd/mm/aaaa. Aceita cola de aaaa-mm-dd. */
export function mascaraData(bruto: string): string {
  const limpo = bruto.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(limpo);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const digitos = limpo.replace(/\D/g, "").slice(0, 8);
  const dd = digitos.slice(0, 2);
  const mm = digitos.slice(2, 4);
  const aaaa = digitos.slice(4, 8);
  return [dd, mm, aaaa].filter((p) => p.length > 0).join("/");
}

export function isoDeDataPt(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return diaIsoValido(iso) ? iso : null;
}

export type DatasValidadas =
  | { estado: "incompleto" }
  | { estado: "invalido"; erro: string }
  | { estado: "ok"; de: string; ate: string };

export function validarDatasPt(deTxt: string, ateTxt: string): DatasValidadas {
  if (deTxt.length < 10 || ateTxt.length < 10) return { estado: "incompleto" };
  const de = isoDeDataPt(deTxt);
  const ate = isoDeDataPt(ateTxt);
  if (!de || !ate) return { estado: "invalido", erro: "Data inválida. Use dd/mm/aaaa." };
  if (ate < de) {
    return { estado: "invalido", erro: "A data final não pode ser anterior à inicial." };
  }
  if (diasInclusivos(de, ate) > DIAS_MAXIMO) {
    return { estado: "invalido", erro: "O período pode ter no máximo 10 anos." };
  }
  return { estado: "ok", de, ate };
}

export function tituloDaSerie(g: Granularidade): string {
  if (g === "dia") return "Vendas por dia";
  if (g === "semana") return "Vendas por semana";
  return "Vendas por mês";
}

export function subtituloDaSerie(g: Granularidade, personalizado: boolean): string {
  const qtd = "O número embaixo é a quantidade de vendas.";
  if (g === "dia") return `Valor fechado a cada dia. ${qtd}`;
  if (g === "semana") {
    return `Valor fechado a cada semana, de segunda a domingo. ${qtd}`;
  }
  if (personalizado) {
    return `Valor fechado a cada mês. Meses parciais nas pontas entram no mês. ${qtd}`;
  }
  return `Valor fechado a cada mês. ${qtd}`;
}

/** Dia de calendário em Brasília dentro do intervalo, inclusive. */
export function diaNoPeriodo(iso: string | null | undefined, de: string, ate: string): boolean {
  if (!iso) return false;
  const dia = dataSP(iso);
  return dia >= de && dia <= ate;
}

/**
 * Recorte do intervalo livre. Ganho pela data do ganho, perda pelo
 * fechamento, aberto pelo dia em que entrou (ainda aberto hoje — não há
 * histórico de etapa).
 */
export function recortarNoPeriodo(
  negocios: NegocioAnalise[],
  de: string,
  ate: string,
): NegocioAnalise[] {
  return negocios.filter((n) => {
    if (n.status === "open") return diaNoPeriodo(n.created_at, de, ate);
    if (n.ganho_em) return diaNoPeriodo(n.ganho_em, de, ate);
    if (n.status === "lost") return diaNoPeriodo(n.closed_at, de, ate);
    return false;
  });
}

function segundaDaSemana(iso: string): string {
  const [ano, mes, dia] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(ano, mes - 1, dia));
  const wd = dt.getUTCDay();
  const delta = wd === 0 ? -6 : 1 - wd;
  dt.setUTCDate(dt.getUTCDate() + delta);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function rotuloDia(iso: string, comAno: boolean): string {
  const [, mes, dia] = iso.split("-");
  const base = `${dia}/${mes}`;
  return comAno ? `${base}/${iso.slice(2, 4)}` : base;
}

function chaveDoDia(dia: string, g: Granularidade): string {
  if (g === "dia") return dia;
  if (g === "semana") return segundaDaSemana(dia);
  return dia.slice(0, 7);
}

function pontosDoPeriodo(de: string, ate: string, g: Granularidade): PontoMes[] {
  const comAno = de.slice(0, 4) !== ate.slice(0, 4);
  const pontos: PontoMes[] = [];
  const vistos = new Set<string>();
  for (let dia = de; dia <= ate; dia = somarDiasIso(dia, 1)) {
    const chave = chaveDoDia(dia, g);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const rotulo =
      g === "mes"
        ? `${MES_CURTO[Number(dia.slice(5, 7)) - 1]}/${dia.slice(2, 4)}`
        : rotuloDia(dia, comAno);
    pontos.push({ chave, rotulo, valor: 0, quantidade: 0, perdidos: 0 });
  }
  return pontos;
}

/**
 * Série do intervalo livre. Conta só o dia (Brasília) dentro de [de, ate],
 * mesmo quando o ponto é o mês ou a semana inteira.
 */
export function serieNoPeriodo(negocios: NegocioAnalise[], de: string, ate: string): PontoMes[] {
  const g = granularidadeDoPeriodo(de, ate);
  const pontos = pontosDoPeriodo(de, ate, g);
  const serie = new Map(pontos.map((p) => [p.chave, p]));
  for (const n of negocios) {
    if (n.ganho_em) {
      const dia = dataSP(n.ganho_em);
      const p = dia >= de && dia <= ate ? serie.get(chaveDoDia(dia, g)) : undefined;
      if (p) {
        p.valor += Number(n.amount ?? 0);
        p.quantidade += 1;
      }
    } else if (n.status === "lost" && n.closed_at) {
      const dia = dataSP(n.closed_at);
      const p = dia >= de && dia <= ate ? serie.get(chaveDoDia(dia, g)) : undefined;
      if (p) p.perdidos += 1;
    }
  }
  return pontos;
}
