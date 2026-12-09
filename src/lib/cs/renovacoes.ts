/*
 * Central de renovações — regras puras (sem banco).
 *
 * Data: a expiração dos créditos da Sinaleira, a mesma da coluna "Exp.
 * créditos" do painel (`expiracaoDeCreditosDaSinaleira`). Semana mais recente
 * de cs_signal_snapshots. Não usa cs_clients.data_renovacao nem a expiração
 * da conta. Sem essa data, a linha fica "sem data".
 *
 * Azul é a licença ilimitada (Sicredi: as cooperativas compartilham a base).
 * A cor vem do snapshot, como no painel. A data, se houver, é a da própria
 * linha; se não houver, continua sem data — não se copia de outra conta.
 *
 * Saúde: o health score que a ficha já calcula. Faixas de healthLabel:
 * 70 ou mais saudável, 40 a 69 atenção, abaixo de 40 risco. Nota ausente
 * vale 0. A cor da sinaleira aparece ao lado e não entra numa nota nova.
 *
 * Empresas só. Consultoria fica de fora. Registro de exemplo também.
 * Ficha do CS já mesclada (mesclado_em) fica de fora. Empresa ou negócio
 * arquivado na mescla nova (absorvido_por / arquivado_em) também.
 *
 * Quem vê: a gestão vê todas as empresas. Quem não é gestão vê a própria
 * carteira — é o CS ou o executivo da ficha, ou cobre essa pessoa numa
 * delegação ativa.
 */
import { diasAte } from "@/lib/cs/consultorias";
import { healthLabel } from "@/lib/cs-types";

export const PERIODOS_DIAS = [30, 60, 90] as const;
export type PeriodoRenovacao = (typeof PERIODOS_DIAS)[number] | "vencidas" | "sem_data";
export type OrdemRenovacao = "data" | "risco";
export type FaixaDeSaude = "risco" | "atencao" | "saudavel";
export type FonteDoValor = "ficha" | "negocio" | "sem";

/** Filtro de pessoa: todos, sem responsável, ou o id. */
export type FiltroPessoa = "todos" | "sem" | string;

export type QuemVe = {
  gestao: boolean;
  /** Ids cuja carteira esta pessoa enxerga (ela mesma e quem ela cobre). */
  carteira: readonly string[];
};

export const ROTULO_FAIXA: Record<FaixaDeSaude, string> = {
  risco: "Risco",
  atencao: "Atenção",
  saudavel: "Saudável",
};

const PESO_FAIXA: Record<FaixaDeSaude, number> = { risco: 0, atencao: 1, saudavel: 2 };

/** Data civil em Brasília (UTC−3, sem horário de verão). */
export function hojeEmBrasilia(agora = new Date()): string {
  return new Date(agora.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Faixa do health score já usado na ficha. Não cria nota nova: só lê o
 * rótulo de healthLabel.
 */
export function faixaDeSaude(score: number | null | undefined): FaixaDeSaude {
  const rotulo = healthLabel(score ?? 0).label;
  if (rotulo === "Saudável") return "saudavel";
  if (rotulo === "Atenção") return "atencao";
  return "risco";
}

/** dias < 0 é vencida. 0 é hoje e entra em 30, 60 e 90. "sem_data" não é janela de dias. */
export function dentroDoPeriodo(
  dias: number,
  periodo: Exclude<PeriodoRenovacao, "sem_data">,
): boolean {
  if (!Number.isFinite(dias)) return false;
  if (periodo === "vencidas") return dias < 0;
  return dias >= 0 && dias <= periodo;
}

export function rotuloDosDias(dias: number): string {
  if (dias < 0) return `venceu há ${Math.abs(dias)} d`;
  if (dias === 0) return "vence hoje";
  return `faltam ${dias} d`;
}

/**
 * Aporte da ficha (o valor da licença). Se estiver vazio e houver negócio de
 * renovação aberto, usa o valor desse negócio.
 */
export function valorDaRenovacao(
  aporte: number | null | undefined,
  negocio: number | null | undefined,
): { valor: number; fonte: FonteDoValor } {
  const a = Number(aporte);
  if (Number.isFinite(a) && a > 0) return { valor: a, fonte: "ficha" };
  const n = Number(negocio);
  if (Number.isFinite(n) && n > 0) return { valor: n, fonte: "negocio" };
  return { valor: 0, fonte: "sem" };
}

export function visivelNaCarteira(
  f: { csId: string | null; executivoId: string | null },
  quem: QuemVe,
): boolean {
  if (quem.gestao) return true;
  const ids = new Set(quem.carteira);
  return (!!f.csId && ids.has(f.csId)) || (!!f.executivoId && ids.has(f.executivoId));
}

export function delegacaoAtiva(
  d: { starts_at: string; ends_at: string | null },
  hoje: string,
): boolean {
  const ini = d.starts_at.slice(0, 10);
  const fim = d.ends_at ? d.ends_at.slice(0, 10) : null;
  return ini <= hoje && (fim == null || fim >= hoje);
}

export type EntradaRenovacao = {
  clientUid: string;
  nome: string;
  companyId: string | null;
  tipoLead: string | null;
  empresaConsultoria: boolean;
  ativo: boolean;
  mesclado: boolean;
  exemplo: boolean;
  /** Empresa arquivada na mescla (absorvido_por ou arquivado_em). */
  arquivada: boolean;
  /** Expiração dos créditos na Sinaleira. Null = a Sinaleira não tem essa data. */
  data: string | null;
  aporte: number | null;
  negocioId: string | null;
  negocioValor: number | null;
  csId: string | null;
  csNome: string | null;
  executivoId: string | null;
  executivoNome: string | null;
  saude: number | null;
  sinal: string | null;
  ultimoContato: string | null;
};

export type LinhaRenovacao = {
  clientUid: string;
  nome: string;
  companyId: string | null;
  /** Null quando a Sinaleira não tem expiração de créditos. */
  data: string | null;
  dias: number | null;
  valor: number;
  valorFonte: FonteDoValor;
  csId: string | null;
  csNome: string | null;
  executivoId: string | null;
  executivoNome: string | null;
  saude: number;
  faixa: FaixaDeSaude;
  sinal: string;
  ultimoContato: string | null;
  negocioId: string | null;
};

/**
 * Empresas ativas da central. Com data da Sinaleira: vencidas ou nos próximos
 * 90 dias. Sem data na Sinaleira: entram com data nula, para a tela mostrar
 * "sem data". Data mais longe que 90 dias fica de fora.
 */
export function prepararRenovacoes(
  entradas: readonly EntradaRenovacao[],
  opts: { hoje: string; quem: QuemVe },
): { linhas: LinhaRenovacao[]; semData: number } {
  let semData = 0;
  const linhas: LinhaRenovacao[] = [];
  for (const e of entradas) {
    if (!e.ativo || e.mesclado || e.exemplo || e.arquivada) continue;
    if (e.tipoLead === "consultoria" || e.empresaConsultoria) continue;
    if (!visivelNaCarteira(e, opts.quem)) continue;
    const valor = valorDaRenovacao(e.aporte, e.negocioValor);
    const base = {
      clientUid: e.clientUid,
      nome: e.nome,
      companyId: e.companyId,
      valor: valor.valor,
      valorFonte: valor.fonte,
      csId: e.csId,
      csNome: e.csNome,
      executivoId: e.executivoId,
      executivoNome: e.executivoNome,
      saude: e.saude ?? 0,
      faixa: faixaDeSaude(e.saude),
      sinal: e.sinal || "sem_dado",
      ultimoContato: e.ultimoContato,
      negocioId: e.negocioId,
    };
    const data = e.data?.slice(0, 10) || null;
    const dias = data ? diasAte(data, opts.hoje) : Number.NaN;
    if (!data || !Number.isFinite(dias)) {
      semData++;
      linhas.push({ ...base, data: null, dias: null });
      continue;
    }
    if (dias > 90) continue;
    linhas.push({ ...base, data, dias });
  }
  linhas.sort((a, b) => compararRenovacoes(a, b, "data"));
  return { linhas, semData };
}

function compararData(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b);
}

export function compararRenovacoes(
  a: { data: string | null; saude: number | null },
  b: { data: string | null; saude: number | null },
  ordem: OrdemRenovacao,
): number {
  if (ordem === "risco") {
    const faixa = PESO_FAIXA[faixaDeSaude(a.saude)] - PESO_FAIXA[faixaDeSaude(b.saude)];
    if (faixa !== 0) return faixa;
    const nota = (a.saude ?? 0) - (b.saude ?? 0);
    if (nota !== 0) return nota;
  }
  const data = compararData(a.data, b.data);
  if (data !== 0) return data;
  return (a.saude ?? 0) - (b.saude ?? 0);
}

/** Um filtro ("todos", "sem", um id) ou vários marcados (lista; vazia = todos). */
function pessoaBate(id: string | null, filtro: FiltroPessoa | readonly string[]): boolean {
  if (typeof filtro !== "string") {
    if (filtro.length === 0) return true;
    return id ? filtro.includes(id) : filtro.includes("sem");
  }
  if (filtro === "todos") return true;
  if (filtro === "sem") return !id;
  return id === filtro;
}

/** Recorta o período, filtra CS e executivo e ordena. */
export function selecionarRenovacoes<T extends LinhaRenovacao>(
  linhas: readonly T[],
  opts: {
    periodo: PeriodoRenovacao;
    ordem: OrdemRenovacao;
    cs?: FiltroPessoa | readonly string[];
    responsavel?: FiltroPessoa | readonly string[];
  },
): T[] {
  const cs = opts.cs ?? "todos";
  const responsavel = opts.responsavel ?? "todos";
  return linhas
    .filter((l) => {
      const noPeriodo =
        opts.periodo === "sem_data"
          ? l.dias == null
          : l.dias != null && dentroDoPeriodo(l.dias, opts.periodo);
      return noPeriodo && pessoaBate(l.csId, cs) && pessoaBate(l.executivoId, responsavel);
    })
    .slice()
    .sort((a, b) => compararRenovacoes(a, b, opts.ordem));
}
