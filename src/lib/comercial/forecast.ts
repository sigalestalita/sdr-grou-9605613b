/*
 * Previsão de vendas ponderada — regras puras, sem banco.
 *
 * O mês de cada negócio aberto é a data de previsão de fechamento. O peso é a
 * probabilidade da etapa do funil (pipeline_stages.probabilidade), que já vem
 * semeada (Agendamento 10% … Emissão de OC 90%). Negócio sem etapa usa 10%,
 * o mesmo piso da primeira etapa. Etapa sem número cai na tabela proposta
 * abaixo, a mesma da semente.
 *
 * Previsto do mês = o que já ganhou + pipeline aberto × probabilidade + ajuste
 * do gestor. Atingimento = previsto ÷ meta. Consultoria, negócio de exemplo,
 * perdido e aberto congelado ficam de fora: o Compass prevê empresa.
 */

export const TIME_ADMINISTRATIVO = "administrativo";

/** Sem etapa, o peso é o da primeira etapa do funil de novos negócios. */
export const PROBABILIDADE_SEM_ETAPA = 10;

/**
 * Proposta por slug, igual à semente de pipeline_stages. Só entra quando a
 * etapa não tem número. Quem pode ajustar a previsão edita o número da etapa
 * na própria tela — esse passa a ser o valor usado.
 */
export const PROBABILIDADE_PROPOSTA: Record<string, number> = {
  agendamento: 10,
  "validacao-influenciadores": 20,
  "validacao-decisor": 30,
  "fazer-proposta": 40,
  "envio-proposta": 50,
  "tomada-decisao": 70,
  "emissao-oc": 90,
  qualificacao: 20,
  negociacao: 60,
  "clientes-selecionados": 20,
  "agenda-necessidade": 30,
  pesquisa: 40,
  oportunidade: 60,
  avaliacao: 80,
  selecionados: 30,
  proposta: 60,
  indicado: 20,
  "em-contato": 50,
};

export type EtapaDeProbabilidade = {
  slug: string;
  kind: string;
  probabilidade: number | null;
};

export function limitarPct(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}

/** Probabilidade efetiva, de 0 a 100. */
export function probabilidadeDaEtapa(etapa: EtapaDeProbabilidade | null): number {
  if (!etapa) return PROBABILIDADE_SEM_ETAPA;
  if (etapa.kind === "won") return 100;
  if (etapa.kind === "lost" || etapa.kind === "closed") return 0;
  if (etapa.probabilidade != null && Number.isFinite(etapa.probabilidade)) {
    return limitarPct(etapa.probabilidade);
  }
  return PROBABILIDADE_PROPOSTA[etapa.slug] ?? PROBABILIDADE_SEM_ETAPA;
}

/** Valor × probabilidade, em reais com centavos. */
export function valorPonderado(amount: number, probabilidade: number): number {
  const p = limitarPct(probabilidade);
  const centavos = Math.round((Number(amount) || 0) * 100);
  return Math.round((centavos * p) / 100) / 100;
}

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Gestão (papel gestao), super_admin ou o time Administrativo (slug
 * `administrativo` em user_teams). É a mesma porta do preço unitário, mais a
 * gestão — o preço unitário não libera gestão; a previsão libera.
 */
export function podeAjustarPrevisao(opts: {
  papeis: readonly string[];
  times: readonly string[];
}): boolean {
  return (
    opts.papeis.includes("super_admin") ||
    opts.papeis.includes("gestao") ||
    opts.times.includes(TIME_ADMINISTRATIVO)
  );
}

/** Quem ajusta vê o time inteiro. O executivo vê só o próprio número. */
export function verTudoNaPrevisao(opts: {
  papeis: readonly string[];
  times: readonly string[];
}): boolean {
  return podeAjustarPrevisao(opts);
}

export type Recorte =
  | { tipo: "todos" }
  | { tipo: "pessoa"; id: string }
  | { tipo: "time"; ids: string[] };

/**
 * Executivo (e quem não ajusta) fica preso no próprio recorte, mesmo que a
 * tela peça outra pessoa ou um time. Gestão e Administrativo escolhem.
 */
export function recorteDaPrevisao(opts: {
  userId: string;
  papeis: readonly string[];
  times: readonly string[];
  executivoId: string | null;
  timeIds: string[] | null;
}): Recorte {
  if (!verTudoNaPrevisao(opts)) return { tipo: "pessoa", id: opts.userId };
  if (opts.executivoId) return { tipo: "pessoa", id: opts.executivoId };
  if (opts.timeIds) return { tipo: "time", ids: opts.timeIds };
  return { tipo: "todos" };
}

export type NegocioDoForecast = {
  id: string;
  nome: string;
  status: string;
  amount: number;
  /** YYYY-MM-DD. Data, sem hora. */
  previsao: string | null;
  /** YYYY-MM-DD em Brasília. Só venda ganha. */
  ganhoEm: string | null;
  /** 0–100, já resolvida. */
  probabilidade: number;
  responsavelId: string | null;
  congelado: boolean;
  consultoria: boolean;
  exemplo: boolean;
  /** Fase Agenda (reunião marcada pela SDR): ainda não é oportunidade. */
  agenda?: boolean;
};

/** Recorte da previsão por tipo de cliente (seletor da tela). */
export const TIPOS_DA_PREVISAO = ["empresa", "consultoria", "tudo"] as const;
export type TipoDaPrevisao = (typeof TIPOS_DA_PREVISAO)[number];

/**
 * Negócios do tipo escolhido. "empresa" deixa a consultoria de fora (regra
 * antiga da tela); "consultoria" fica só com ela; "tudo" soma as duas — o
 * mesmo total do RD.
 */
export function negociosDoTipo(
  negocios: NegocioDoForecast[],
  tipo: TipoDaPrevisao,
): NegocioDoForecast[] {
  if (tipo === "empresa") return negocios;
  return negocios
    .filter((n) => tipo === "tudo" || n.consultoria)
    .map((n) => ({ ...n, consultoria: false }));
}

/** Aberto congelado, consultoria, exemplo e perdido não entram na previsão. */
export function entraNoForecast(n: NegocioDoForecast): boolean {
  if (n.exemplo || n.consultoria) return false;
  // Agenda ainda não é oportunidade: entra quando o executivo registra o resultado.
  if (n.status === "open" && n.agenda) return false;
  if (n.status === "lost") return false;
  if (n.status === "open" && n.congelado) return false;
  return n.status === "open" || n.status === "won";
}

export function mesDaData(iso: string | null | undefined): string | null {
  if (!iso || iso.length < 7) return null;
  const mes = iso.slice(0, 7);
  return /^\d{4}-\d{2}$/.test(mes) ? mes : null;
}

/** Meses YYYY-MM, do passado recente até alguns meses à frente. */
export function mesesDaJanela(hoje: string, atras = 1, frente = 5): string[] {
  const [ys, ms] = hoje.slice(0, 10).split("-");
  const y = Number(ys);
  const m = Number(ms);
  if (!y || !m) return [];
  const out: string[] = [];
  for (let i = -atras; i <= frente; i++) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    const yy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    out.push(`${yy}-${mm}`);
  }
  return out;
}

export type Totais = {
  bruto: number;
  ponderado: number;
  ganho: number;
  abertos: number;
  ganhos: number;
};

export function totaisVazios(): Totais {
  return { bruto: 0, ponderado: 0, ganho: 0, abertos: 0, ganhos: 0 };
}

function somar(t: Totais, campo: "bruto" | "ponderado" | "ganho", valor: number) {
  t[campo] = round2(t[campo] + valor);
}

export type ItemSemPrevisao = {
  id: string;
  nome: string;
  amount: number;
  probabilidade: number;
  responsavelId: string | null;
};

export type Agregado = {
  porMes: Map<string, Totais>;
  semPrevisao: Totais;
  semPrevisaoMaiores: ItemSemPrevisao[];
  foraDaJanela: { abertos: number; bruto: number };
  ganhosSemData: { ganhos: number; ganho: number };
};

const MAIORES = 15;

/** Agrupa abertos pelo mês da previsão e ganhos pelo mês da venda. */
export function agregarForecast(negocios: NegocioDoForecast[], meses: string[]): Agregado {
  const porMes = new Map<string, Totais>();
  for (const m of meses) porMes.set(m, totaisVazios());
  const semPrevisao = totaisVazios();
  const maiores: ItemSemPrevisao[] = [];
  const foraDaJanela = { abertos: 0, bruto: 0 };
  const ganhosSemData = { ganhos: 0, ganho: 0 };

  for (const n of negocios) {
    if (!entraNoForecast(n)) continue;
    const valor = round2(Math.max(0, Number(n.amount) || 0));
    if (n.status === "won") {
      const mes = mesDaData(n.ganhoEm);
      if (!mes) {
        ganhosSemData.ganhos += 1;
        ganhosSemData.ganho = round2(ganhosSemData.ganho + valor);
        continue;
      }
      const alvo = porMes.get(mes);
      if (!alvo) continue;
      somar(alvo, "ganho", valor);
      alvo.ganhos += 1;
      continue;
    }
    const pond = valorPonderado(valor, n.probabilidade);
    const mes = mesDaData(n.previsao);
    if (!mes) {
      somar(semPrevisao, "bruto", valor);
      somar(semPrevisao, "ponderado", pond);
      semPrevisao.abertos += 1;
      maiores.push({
        id: n.id,
        nome: n.nome,
        amount: valor,
        probabilidade: limitarPct(n.probabilidade),
        responsavelId: n.responsavelId,
      });
      continue;
    }
    const alvo = porMes.get(mes);
    if (!alvo) {
      foraDaJanela.abertos += 1;
      foraDaJanela.bruto = round2(foraDaJanela.bruto + valor);
      continue;
    }
    somar(alvo, "bruto", valor);
    somar(alvo, "ponderado", pond);
    alvo.abertos += 1;
  }

  maiores.sort((a, b) => b.amount - a.amount);
  return {
    porMes,
    semPrevisao,
    semPrevisaoMaiores: maiores.slice(0, MAIORES),
    foraDaJanela,
    ganhosSemData,
  };
}

export function negociosDoRecorte(
  negocios: NegocioDoForecast[],
  recorte: Recorte,
): NegocioDoForecast[] {
  if (recorte.tipo === "todos") return negocios;
  if (recorte.tipo === "pessoa") {
    return negocios.filter((n) => n.responsavelId === recorte.id);
  }
  const ids = new Set(recorte.ids);
  return negocios.filter((n) => n.responsavelId != null && ids.has(n.responsavelId));
}

export type MetaLinha = {
  /** null = meta do time (novos clientes). */
  userId: string | null;
  /** YYYY-MM ou YYYY-MM-01. */
  periodo: string;
  escopo: string;
  pipelineId: string | null;
  valor: number;
};

/**
 * Meta da pessoa no mês. "ambos" sozinho vale a meta (não soma de novo com
 * novos/carteira). Sem "ambos", soma os escopos. Empresas, consultorias e
 * Sicredi são metas à parte e sempre somam. Meta de um funil específico
 * não entra: a previsão usa a meta geral (pipeline vazio).
 */
export function metaDaPessoa(metas: MetaLinha[], userId: string, mes: string): number | null {
  const delas = metas.filter(
    (m) => m.userId === userId && m.periodo.slice(0, 7) === mes && !m.pipelineId,
  );
  if (delas.length === 0) return null;
  const ambos = delas.find((m) => m.escopo === "ambos" && Number(m.valor) > 0);
  const contam = ambos
    ? delas.filter((m) => m.escopo !== "novos" && m.escopo !== "carteira")
    : delas;
  const soma = contam.reduce((a, m) => a + (Number(m.valor) || 0), 0);
  return soma > 0 ? round2(soma) : null;
}

/**
 * Metas que valem para o tipo de cliente da tela: em "empresa" sai a meta de
 * consultorias; em "consultoria", quem tem essa meta fica só com ela.
 */
export function metasDoTipo(metas: MetaLinha[], tipo: TipoDaPrevisao): MetaLinha[] {
  if (tipo === "tudo") return metas;
  if (tipo === "empresa") return metas.filter((m) => m.escopo !== "consultorias");
  const chave = (m: MetaLinha) => `${m.userId}|${m.periodo.slice(0, 7)}`;
  const comMeta = new Set(metas.filter((m) => m.escopo === "consultorias").map(chave));
  return metas.filter((m) => m.escopo === "consultorias" || !comMeta.has(chave(m)));
}

export type FonteDaMeta = "empresa" | "pessoas" | "pessoa" | "time";

export function metaDoMes(
  metas: MetaLinha[],
  metaEmpresa: number,
  recorte: Recorte,
  mes: string,
): { valor: number | null; fonte: FonteDaMeta } {
  if (recorte.tipo === "pessoa") {
    return { valor: metaDaPessoa(metas, recorte.id, mes), fonte: "pessoa" };
  }
  if (recorte.tipo === "time") {
    const soma = recorte.ids.reduce((a, id) => a + (metaDaPessoa(metas, id, mes) ?? 0), 0);
    return { valor: soma > 0 ? round2(soma) : null, fonte: "time" };
  }
  if (metaEmpresa > 0) return { valor: round2(metaEmpresa), fonte: "empresa" };
  const doMes = metas.filter((m) => m.periodo.slice(0, 7) === mes && !m.pipelineId);
  const ids = new Set(doMes.map((m) => m.userId));
  let soma = 0;
  for (const id of ids) {
    soma += id
      ? (metaDaPessoa(metas, id, mes) ?? 0)
      : doMes.filter((m) => !m.userId).reduce((a, m) => a + (Number(m.valor) || 0), 0);
  }
  return { valor: soma > 0 ? round2(soma) : null, fonte: "pessoas" };
}

export type AjusteLinha = {
  /** YYYY-MM ou YYYY-MM-01. */
  periodo: string;
  executivoId: string | null;
  valor: number;
  por: string | null;
  em: string | null;
};

export type AjusteAplicado = {
  valor: number;
  por: string | null;
  em: string | null;
  varios: boolean;
};

/**
 * Visão geral: o ajuste do mês, sem pessoa. Uma pessoa: o ajuste dela.
 * Um time: a soma dos ajustes das pessoas do time (o ajuste geral não entra,
 * para não contar duas vezes).
 */
export function ajusteDoMes(ajustes: AjusteLinha[], mes: string, recorte: Recorte): AjusteAplicado {
  const doMes = ajustes.filter((a) => a.periodo.slice(0, 7) === mes);
  if (recorte.tipo === "todos") {
    const linha = doMes.find((a) => a.executivoId == null);
    return {
      valor: round2(linha?.valor ?? 0),
      por: linha?.por ?? null,
      em: linha?.em ?? null,
      varios: false,
    };
  }
  if (recorte.tipo === "pessoa") {
    const linha = doMes.find((a) => a.executivoId === recorte.id);
    return {
      valor: round2(linha?.valor ?? 0),
      por: linha?.por ?? null,
      em: linha?.em ?? null,
      varios: false,
    };
  }
  const ids = new Set(recorte.ids);
  const linhas = doMes.filter((a) => a.executivoId != null && ids.has(a.executivoId));
  const recente = [...linhas].sort((a, b) => (b.em ?? "").localeCompare(a.em ?? ""))[0];
  return {
    valor: round2(linhas.reduce((s, a) => s + (Number(a.valor) || 0), 0)),
    por: linhas.length === 1 ? (recente?.por ?? null) : null,
    em: recente?.em ?? null,
    varios: linhas.length > 1,
  };
}

/** (ganho + ponderado + ajuste) ÷ meta, em %. Sem meta, null. Passa de 100. */
export function atingimentoPct(previsto: number, meta: number | null): number | null {
  if (meta == null || meta <= 0) return null;
  return Math.round((previsto / meta) * 100);
}

export function previstoDoMes(t: Totais, ajuste: number): number {
  return round2(t.ganho + t.ponderado + ajuste);
}

export type LinhaMes = Totais & {
  chave: string;
  ajuste: number;
  ajustadoPor: string | null;
  ajustadoEm: string | null;
  ajusteVarios: boolean;
  previsto: number;
  meta: number | null;
  fonteMeta: FonteDaMeta;
  atingimento: number | null;
};

export type LinhaPessoa = {
  id: string;
  meses: LinhaMes[];
};

export type Painel = {
  meses: LinhaMes[];
  semPrevisao: Totais;
  semPrevisaoMaiores: ItemSemPrevisao[];
  foraDaJanela: { abertos: number; bruto: number };
  ganhosSemData: { ganhos: number; ganho: number };
  pessoas: LinhaPessoa[];
  fonteMetaGeral: FonteDaMeta;
};

function linhaDoMes(
  chave: string,
  t: Totais,
  ajuste: AjusteAplicado,
  meta: { valor: number | null; fonte: FonteDaMeta },
): LinhaMes {
  const previsto = previstoDoMes(t, ajuste.valor);
  return {
    chave,
    ...t,
    ajuste: ajuste.valor,
    ajustadoPor: ajuste.por,
    ajustadoEm: ajuste.em,
    ajusteVarios: ajuste.varios,
    previsto,
    meta: meta.valor,
    fonteMeta: meta.fonte,
    atingimento: atingimentoPct(previsto, meta.valor),
  };
}

function idsDePessoas(
  negocios: NegocioDoForecast[],
  metas: MetaLinha[],
  ajustes: AjusteLinha[],
  meses: string[],
  recorte: Recorte,
): string[] {
  const permitidos = recorte.tipo === "time" ? new Set(recorte.ids) : null;
  const cabe = (id: string) => (permitidos ? permitidos.has(id) : true);
  const ids = new Set<string>();
  for (const n of negocios) {
    if (!entraNoForecast(n)) continue;
    const id = n.responsavelId ?? "";
    if (id === "" || cabe(id)) ids.add(id);
  }
  const janela = new Set(meses);
  for (const m of metas) {
    if (m.pipelineId || !m.userId || !cabe(m.userId)) continue;
    if (!janela.has(m.periodo.slice(0, 7))) continue;
    ids.add(m.userId);
  }
  for (const a of ajustes) {
    if (!a.executivoId || !cabe(a.executivoId)) continue;
    if (!janela.has(a.periodo.slice(0, 7))) continue;
    ids.add(a.executivoId);
  }
  return [...ids];
}

/** Monta o painel já recortado (a tela filtra antes, ou passa o recorte aqui). */
export function montarPainel(opts: {
  negocios: NegocioDoForecast[];
  meses: string[];
  ajustes: AjusteLinha[];
  metas: MetaLinha[];
  /** Meta mensal da empresa; muda por ano, então recebe o mês (YYYY-MM). */
  metaEmpresa: number | ((mes: string) => number);
  recorte: Recorte;
}): Painel {
  const negocios = negociosDoRecorte(opts.negocios, opts.recorte);
  const agregado = agregarForecast(negocios, opts.meses);
  const { metaEmpresa } = opts;
  const metaDaEmpresa = (mes: string) =>
    typeof metaEmpresa === "function" ? metaEmpresa(mes) : metaEmpresa;
  const meses = opts.meses.map((chave) =>
    linhaDoMes(
      chave,
      agregado.porMes.get(chave) ?? totaisVazios(),
      ajusteDoMes(opts.ajustes, chave, opts.recorte),
      metaDoMes(opts.metas, metaDaEmpresa(chave), opts.recorte, chave),
    ),
  );
  const fonteMetaGeral = meses[0]?.fonteMeta ?? "pessoas";

  const pessoas =
    opts.recorte.tipo === "pessoa"
      ? []
      : idsDePessoas(negocios, opts.metas, opts.ajustes, opts.meses, opts.recorte).map((id) => {
          const recortePessoa: Recorte = { tipo: "pessoa", id };
          const deles = agregarForecast(
            negocios.filter((n) => (n.responsavelId ?? "") === id),
            opts.meses,
          );
          return {
            id,
            meses: opts.meses.map((chave) =>
              linhaDoMes(
                chave,
                deles.porMes.get(chave) ?? totaisVazios(),
                ajusteDoMes(opts.ajustes, chave, recortePessoa),
                metaDoMes(opts.metas, 0, recortePessoa, chave),
              ),
            ),
          };
        });

  return {
    meses,
    semPrevisao: agregado.semPrevisao,
    semPrevisaoMaiores: agregado.semPrevisaoMaiores,
    foraDaJanela: agregado.foraDaJanela,
    ganhosSemData: agregado.ganhosSemData,
    pessoas,
    fonteMetaGeral,
  };
}
