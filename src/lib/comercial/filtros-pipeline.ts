/*
 * Filtros do kanban comercial. A conta é feita nos cards que o pipeline já
 * carregou (título, empresa, criação, valor, temperatura, origem, próximo
 * passo e última atualização), no calendário de Brasília.
 */
import { dataSP, hojeSP } from "@/lib/datas-sp";

/** Valores gravados em deals.temperatura. "Muito quente" na fala vira quente. */
export const TEMPERATURAS_NEGOCIO = ["quente", "morno", "frio"] as const;
export type TemperaturaNegocio = (typeof TEMPERATURAS_NEGOCIO)[number];

export type FiltrosPipeline = {
  busca: string;
  /** YYYY-MM-DD, inclusive, no calendário de Brasília. */
  criadoDe: string | null;
  criadoAte: string | null;
  /** Data da venda (ou da perda): closed_at, YYYY-MM-DD inclusive. Só negócios fechados. */
  fechadoDe: string | null;
  fechadoAte: string | null;
  valorMin: number | null;
  valorMax: number | null;
  temperaturas: string[];
  fontes: string[];
  semFonte: boolean;
  semValor: boolean;
  semProximoPasso: boolean;
  /** Sem atualização há pelo menos N dias (updated_at). */
  paradosDias: number | null;
  /** proximo_passo_em anterior a hoje. */
  proximoPassoVencido: boolean;
  etapas: string[];
};

export const FILTROS_VAZIOS: FiltrosPipeline = {
  busca: "",
  criadoDe: null,
  criadoAte: null,
  fechadoDe: null,
  fechadoAte: null,
  valorMin: null,
  valorMax: null,
  temperaturas: [],
  fontes: [],
  semFonte: false,
  semValor: false,
  semProximoPasso: false,
  paradosDias: null,
  proximoPassoVencido: false,
  etapas: [],
};

/** Cópia nova: o estado do React não pode compartilhar os arrays. */
export function filtrosVazios(): FiltrosPipeline {
  return { ...FILTROS_VAZIOS, temperaturas: [], fontes: [], etapas: [] };
}

export type NegocioFiltravel = {
  nome?: string | null;
  amount?: number | string | null;
  stage_id?: string | null;
  temperatura?: string | null;
  fonte?: string | null;
  created_at?: string | null;
  closed_at?: string | null;
  status?: string | null;
  updated_at?: string | null;
  proximo_passo?: string | null;
  proximo_passo_em?: string | null;
  companies?: { nome?: string | null } | Array<{ nome?: string | null }> | null;
};

export type AtalhoPeriodo = "7d" | "30d" | "mes" | "mes_passado" | "ano";

export const ATALHOS_PERIODO: Array<{ id: AtalhoPeriodo; rotulo: string }> = [
  { id: "7d", rotulo: "7 dias" },
  { id: "30d", rotulo: "30 dias" },
  { id: "mes", rotulo: "Este mês" },
  { id: "mes_passado", rotulo: "Mês passado" },
  { id: "ano", rotulo: "Este ano" },
];

export function rotuloTemperatura(v: string): string {
  if (v === "quente") return "Quente";
  if (v === "morno") return "Morno";
  if (v === "frio") return "Frio";
  return v;
}

export function temFiltroEstruturado(f: FiltrosPipeline): boolean {
  return (
    f.busca.trim() !== "" ||
    f.criadoDe != null ||
    f.criadoAte != null ||
    f.fechadoDe != null ||
    f.fechadoAte != null ||
    f.valorMin != null ||
    f.valorMax != null ||
    f.temperaturas.length > 0 ||
    f.fontes.length > 0 ||
    f.semFonte ||
    f.semValor ||
    f.semProximoPasso ||
    f.paradosDias != null ||
    f.proximoPassoVencido ||
    f.etapas.length > 0
  );
}

function isoDia(ano: number, mes: number, dia: number): string {
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function partes(dia: string): { y: number; m: number; d: number } {
  const [y, m, d] = dia.split("-").map(Number);
  return { y, m, d };
}

export function somarDiasIso(dia: string, delta: number): string {
  const t = Date.parse(`${dia}T12:00:00Z`) + delta * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

export function ultimoDiaDoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

/** Últimos N dias corridos, com hoje incluso. 7 dias em 03/12 começa em 27/11. */
export function periodoUltimosDias(dias: number, agora = new Date()): { de: string; ate: string } {
  const n = Math.min(3650, Math.max(1, Math.round(dias)));
  const hoje = hojeSP(agora);
  return { de: somarDiasIso(hoje, -(n - 1)), ate: hoje };
}

export function periodoDoMes(ano: number, mes: number): { de: string; ate: string } {
  return { de: isoDia(ano, mes, 1), ate: isoDia(ano, mes, ultimoDiaDoMes(ano, mes)) };
}

export function periodoAtalho(
  atalho: AtalhoPeriodo,
  agora = new Date(),
): { de: string; ate: string } {
  const hoje = hojeSP(agora);
  const { y, m } = partes(hoje);
  if (atalho === "7d") return periodoUltimosDias(7, agora);
  if (atalho === "30d") return periodoUltimosDias(30, agora);
  if (atalho === "mes") return periodoDoMes(y, m);
  if (atalho === "mes_passado") {
    const pm = m === 1 ? 12 : m - 1;
    const py = m === 1 ? y - 1 : y;
    return periodoDoMes(py, pm);
  }
  return { de: isoDia(y, 1, 1), ate: isoDia(y, 12, 31) };
}

function reais(n: number): string {
  const inteiro = Math.round(n);
  const s = String(Math.abs(inteiro)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${inteiro < 0 ? "-" : ""}R$ ${s}`;
}

function dataBR(dia: string): string {
  const [y, m, d] = dia.split("-");
  if (!y || !m || !d) return dia;
  return `${d}/${m}/${y}`;
}

export type ChipFiltro = { id: string; rotulo: string };

export type EstadoFiltros = {
  filtros: FiltrosPipeline;
  /** Executivos marcados (ids, ou "sem" para sem responsável). Vazio = todos. */
  executivoIds: string[];
  mostrarFechados: boolean;
};

export function chipsDoEstado(
  estado: EstadoFiltros & {
    etapas: Array<{ id: string; nome: string }>;
    nomeExecutivo: (id: string) => string;
  },
): ChipFiltro[] {
  const f = estado.filtros;
  const chips: ChipFiltro[] = [];
  if (f.busca.trim()) chips.push({ id: "busca", rotulo: `Busca: ${f.busca.trim()}` });
  if (f.criadoDe && f.criadoAte) {
    chips.push({ id: "periodo", rotulo: `Criado: ${dataBR(f.criadoDe)} – ${dataBR(f.criadoAte)}` });
  } else if (f.criadoDe) {
    chips.push({ id: "periodo", rotulo: `Criado a partir de ${dataBR(f.criadoDe)}` });
  } else if (f.criadoAte) {
    chips.push({ id: "periodo", rotulo: `Criado até ${dataBR(f.criadoAte)}` });
  }
  if (f.fechadoDe && f.fechadoAte) {
    chips.push({
      id: "fechado",
      rotulo: `Venda/perda: ${dataBR(f.fechadoDe)} – ${dataBR(f.fechadoAte)}`,
    });
  } else if (f.fechadoDe) {
    chips.push({ id: "fechado", rotulo: `Venda/perda a partir de ${dataBR(f.fechadoDe)}` });
  } else if (f.fechadoAte) {
    chips.push({ id: "fechado", rotulo: `Venda/perda até ${dataBR(f.fechadoAte)}` });
  }
  if (f.valorMin != null && f.valorMax != null) {
    chips.push({ id: "valor", rotulo: `Valor: ${reais(f.valorMin)} – ${reais(f.valorMax)}` });
  } else if (f.valorMin != null) {
    chips.push({ id: "valor", rotulo: `Acima de ${reais(f.valorMin)}` });
  } else if (f.valorMax != null) {
    chips.push({ id: "valor", rotulo: `Até ${reais(f.valorMax)}` });
  }
  for (const t of f.temperaturas) {
    chips.push({ id: `temp:${encodeURIComponent(t)}`, rotulo: rotuloTemperatura(t) });
  }
  for (const fonte of f.fontes) {
    chips.push({ id: `fonte:${encodeURIComponent(fonte)}`, rotulo: `Origem: ${fonte}` });
  }
  if (f.semFonte) chips.push({ id: "sem-fonte", rotulo: "Sem origem" });
  if (f.semValor) chips.push({ id: "sem-valor", rotulo: "Sem valor" });
  if (f.semProximoPasso) chips.push({ id: "sem-passo", rotulo: "Sem próximo passo" });
  if (f.paradosDias != null) {
    chips.push({
      id: "parados",
      rotulo: `Parados há ${f.paradosDias} ${f.paradosDias === 1 ? "dia" : "dias"}`,
    });
  }
  if (f.proximoPassoVencido) chips.push({ id: "passo-vencido", rotulo: "Próximo passo vencido" });
  for (const id of f.etapas) {
    const nome = estado.etapas.find((e) => e.id === id)?.nome ?? "Etapa";
    chips.push({ id: `etapa:${encodeURIComponent(id)}`, rotulo: `Etapa: ${nome}` });
  }
  const executivos = estado.executivoIds.filter((id) => id !== "todos");
  if (executivos.length > 0) {
    const soSem = executivos.length === 1 && executivos[0] === "sem";
    chips.push({
      id: "executivo",
      rotulo: soSem
        ? "Sem responsável"
        : `Executivo: ${executivos
            .map((id) => (id === "sem" ? "sem responsável" : estado.nomeExecutivo(id)))
            .join(", ")}`,
    });
  }
  if (estado.mostrarFechados) chips.push({ id: "fechados", rotulo: "Com ganhos e perdas" });
  return chips;
}

export function removerChip(estado: EstadoFiltros, id: string): EstadoFiltros {
  const filtros: FiltrosPipeline = { ...estado.filtros };
  let executivoIds = estado.executivoIds;
  let mostrarFechados = estado.mostrarFechados;
  if (id === "busca") filtros.busca = "";
  else if (id === "periodo") {
    filtros.criadoDe = null;
    filtros.criadoAte = null;
  } else if (id === "fechado") {
    filtros.fechadoDe = null;
    filtros.fechadoAte = null;
  } else if (id === "valor") {
    filtros.valorMin = null;
    filtros.valorMax = null;
  } else if (id.startsWith("temp:")) {
    const v = decodeURIComponent(id.slice(5));
    filtros.temperaturas = filtros.temperaturas.filter((t) => t !== v);
  } else if (id.startsWith("fonte:")) {
    const v = decodeURIComponent(id.slice(6));
    filtros.fontes = filtros.fontes.filter((t) => t !== v);
  } else if (id === "sem-fonte") filtros.semFonte = false;
  else if (id === "sem-valor") filtros.semValor = false;
  else if (id === "sem-passo") filtros.semProximoPasso = false;
  else if (id === "parados") filtros.paradosDias = null;
  else if (id === "passo-vencido") filtros.proximoPassoVencido = false;
  else if (id.startsWith("etapa:")) {
    const v = decodeURIComponent(id.slice(6));
    filtros.etapas = filtros.etapas.filter((t) => t !== v);
  } else if (id === "executivo") executivoIds = [];
  else if (id === "fechados") mostrarFechados = false;
  return { filtros, executivoIds, mostrarFechados };
}

function textoComparavel(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function valorDe(v: number | string | null | undefined): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function nomeEmpresa(d: NegocioFiltravel): string {
  const c = d.companies;
  if (!c) return "";
  if (Array.isArray(c)) return c.map((x) => x?.nome ?? "").join(" ");
  return c.nome ?? "";
}

function diaSolto(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const s = iso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const t = Date.parse(s);
  if (Number.isNaN(t)) return null;
  return dataSP(s);
}

function diasDesde(dia: string, hoje: string): number {
  const a = Date.parse(`${dia}T12:00:00Z`);
  const b = Date.parse(`${hoje}T12:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/**
 * Mantém a ordem. Sem filtro estruturado devolve o mesmo array, para o quadro
 * não piscar quando a pessoa só troca o funil ou o executivo.
 */
export function filtrarNegocios<T extends NegocioFiltravel>(
  negocios: T[],
  filtros: FiltrosPipeline,
  agora = new Date(),
): T[] {
  if (!temFiltroEstruturado(filtros)) return negocios;
  const hoje = hojeSP(agora);
  const busca = textoComparavel(filtros.busca);
  const temps = new Set(filtros.temperaturas.map(textoComparavel).filter(Boolean));
  const fontes = new Set(filtros.fontes.map(textoComparavel).filter(Boolean));
  const etapas = new Set(filtros.etapas);
  return negocios.filter((d) => {
    if (busca) {
      const alvo = textoComparavel(`${d.nome ?? ""} ${nomeEmpresa(d)}`);
      if (!alvo.includes(busca)) return false;
    }
    if (filtros.criadoDe || filtros.criadoAte) {
      const dia = d.created_at ? dataSP(d.created_at) : null;
      if (!dia) return false;
      if (filtros.criadoDe && dia < filtros.criadoDe) return false;
      if (filtros.criadoAte && dia > filtros.criadoAte) return false;
    }
    // Data da venda: só fechados (ganhos ou perdidos), pelo dia do fechamento.
    if (filtros.fechadoDe || filtros.fechadoAte) {
      if ((d.status ?? "open") === "open") return false;
      const dia = d.closed_at ? dataSP(d.closed_at) : null;
      if (!dia) return false;
      if (filtros.fechadoDe && dia < filtros.fechadoDe) return false;
      if (filtros.fechadoAte && dia > filtros.fechadoAte) return false;
    }
    const valor = valorDe(d.amount);
    if (filtros.semValor) {
      if (valor != null && valor !== 0) return false;
    } else {
      if (filtros.valorMin != null && (valor == null || valor < filtros.valorMin)) return false;
      if (filtros.valorMax != null && (valor == null || valor > filtros.valorMax)) return false;
    }
    if (temps.size > 0 && !temps.has(textoComparavel(d.temperatura ?? ""))) return false;
    if (fontes.size > 0 || filtros.semFonte) {
      const fonte = textoComparavel(d.fonte ?? "");
      const casaFonte =
        (fontes.size > 0 && fontes.has(fonte)) || (filtros.semFonte && fonte === "");
      if (!casaFonte) return false;
    }
    if (filtros.semProximoPasso && (d.proximo_passo ?? "").trim() !== "") return false;
    if (filtros.paradosDias != null) {
      const dia = d.updated_at ? dataSP(d.updated_at) : null;
      if (!dia || diasDesde(dia, hoje) < filtros.paradosDias) return false;
    }
    if (filtros.proximoPassoVencido) {
      const dia = diaSolto(d.proximo_passo_em);
      if (!dia || dia >= hoje) return false;
    }
    if (etapas.size > 0 && !etapas.has(d.stage_id ?? "")) return false;
    return true;
  });
}
