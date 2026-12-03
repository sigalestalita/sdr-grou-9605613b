/**
 * Movimentação semanal de créditos da sinaleira.
 *
 * Os números já estão em `cs_signal_snapshots.metadata` (e, se faltar o
 * campo de cima, nas strings pt-BR de `metadata.sheet`). A conta não consulta
 * o banco. A formatação pt-BR fica aqui para a ficha e os testes usarem o mesmo texto.
 *
 * A série entra em ordem de `week_start`. Cada semana compara com o snapshot
 * imediatamente anterior — inclusive a semana que fica fora das 8 bolinhas,
 * para a primeira delas também ter delta.
 */

export type SnapshotSinaleira = {
  week_start: string;
  signal?: string | null;
  consumo_pct?: number | null;
  health_score?: number | null;
  metadata?: unknown;
};

export type CreditosDaSemana = {
  saldoAtual: number | null;
  consumo30d: number | null;
  utilizados: number | null;
  metaMensal: number | null;
  mesesRestantes: number | null;
  dataExpiracaoCreditos: string | null;
  motivo: string | null;
  tab: string | null;
};

export type SemanaMovimento = CreditosDaSemana & {
  weekStart: string;
  /** Não havia snapshot nesta semana. */
  semSnapshot: boolean;
  signal: string;
  /** Conta ilimitada (sinaleira azul — Sicredi). */
  ilimitado: boolean;
  deltaSaldo: number | null;
  deltaConsumo30d: number | null;
  deltaUtilizados: number | null;
  /** Saldo subiu: recarga ou aporte. */
  recarga: boolean;
  /** Saldo caiu: consumo de créditos. */
  quedaSaldo: boolean;
  mudouCor: boolean;
  /** Ex.: "Verde → Amarelo". */
  transicaoCor: string | null;
};

const ROTULO_CURTO: Record<string, string> = {
  azul: "Azul",
  verde: "Verde",
  amarelo: "Amarelo",
  vermelho: "Vermelho",
  preto: "Preto",
  cinza: "Cinza",
  sem_dado: "Sem dado",
};

export function rotuloCor(signal: string | null | undefined): string {
  if (!signal) return "Sem dado";
  return ROTULO_CURTO[signal] ?? signal;
}

/** Rótulo da bolinha. Azul é ilimitado, não uma falha de saldo. */
export function rotuloCorLongo(signal: string | null | undefined): string {
  if (signal === "azul") return "Azul — Ilimitado";
  if (signal === "preto") return "Preto (vencido)";
  return rotuloCor(signal);
}

/**
 * Número solto do metadata: number finito ou string pt-BR ("1.234,56",
 * "R$ 2.456,10"). `null`, vazio e texto que não é número viram `null` —
 * nunca `NaN`.
 */
export function lerNumero(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  let limpo = raw
    .replace(/%/g, "")
    .replace(/r\$/gi, "")
    .replace(/[\s\u00a0]/g, "");
  if (!limpo || limpo === "-" || limpo === "—" || limpo === "–") return null;
  if (/^n\/?d$/i.test(limpo) || /^null$/i.test(limpo) || /^undefined$/i.test(limpo)) return null;
  if (limpo.includes(",")) {
    limpo = limpo.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(limpo)) {
    limpo = limpo.replace(/\./g, "");
  }
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

function normChave(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function comoObjeto(metadata: unknown): Record<string, unknown> {
  if (typeof metadata === "string") {
    try {
      return comoObjeto(JSON.parse(metadata));
    } catch {
      return {};
    }
  }
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return {};
  return metadata as Record<string, unknown>;
}

function texto(raw: unknown): string | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? String(raw) : null;
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || /^n\/?d$/i.test(s) || /^null$/i.test(s) || /^undefined$/i.test(s)) return null;
  return s;
}

function sheetDe(meta: Record<string, unknown>): Map<string, unknown> {
  const sheet = meta.sheet;
  const map = new Map<string, unknown>();
  if (!sheet || typeof sheet !== "object" || Array.isArray(sheet)) return map;
  for (const [k, v] of Object.entries(sheet as Record<string, unknown>)) {
    map.set(normChave(k), v);
  }
  return map;
}

function noSheet(sheet: Map<string, unknown>, padroes: RegExp[]): unknown {
  for (const p of padroes) {
    for (const [k, v] of sheet) {
      if (p.test(k) && v != null && v !== "") return v;
    }
  }
  return undefined;
}

/** Topo do metadata vence. Se estiver vazio ou ilegível, usa a planilha. */
function numeroCampo(top: unknown, sheetVal: unknown): number | null {
  if (top != null && top !== "") {
    const n = lerNumero(top);
    if (n != null) return n;
  }
  return lerNumero(sheetVal);
}

function textoCampo(top: unknown, sheetVal: unknown): string | null {
  return texto(top) ?? texto(sheetVal);
}

const CREDITOS_VAZIOS: CreditosDaSemana = {
  saldoAtual: null,
  consumo30d: null,
  utilizados: null,
  metaMensal: null,
  mesesRestantes: null,
  dataExpiracaoCreditos: null,
  motivo: null,
  tab: null,
};

export function extrairCreditos(metadata: unknown): CreditosDaSemana {
  const meta = comoObjeto(metadata);
  if (Object.keys(meta).length === 0) return { ...CREDITOS_VAZIOS };
  const sheet = sheetDe(meta);
  return {
    saldoAtual: numeroCampo(meta.saldo_atual, noSheet(sheet, [/^saldo atual\b|^saldo$/])),
    consumo30d: numeroCampo(
      meta.consumo_ultimo_mes,
      noSheet(sheet, [/consumo ultimo mes/, /consumo 30/, /ultimos 30 dias/]),
    ),
    utilizados: numeroCampo(
      meta.creditos_utilizados,
      noSheet(sheet, [/creditos utilizados/, /creditos usados/, /^total usado$/]),
    ),
    metaMensal: numeroCampo(meta.meta_mensal, noSheet(sheet, [/meta mensal/])),
    mesesRestantes: numeroCampo(meta.meses_restantes, noSheet(sheet, [/meses restantes/])),
    dataExpiracaoCreditos: textoCampo(
      meta.data_expiracao_creditos,
      noSheet(sheet, [/expiracao dos creditos/]),
    ),
    motivo: textoCampo(meta.motivo, noSheet(sheet, [/^motivo\b/])),
    tab: texto(meta.tab) ?? texto(meta.aba),
  };
}

function subtrair(atual: number | null, anterior: number | null): number | null {
  if (atual == null || anterior == null) return null;
  const d = Math.round((atual - anterior) * 1000) / 1000;
  if (!Number.isFinite(d)) return null;
  return Object.is(d, -0) ? 0 : d;
}

function chaveSemana(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(v.trim());
  return m ? m[1] : null;
}

function signalDe(v: string | null | undefined): string {
  const s = v?.trim();
  return s || "sem_dado";
}

function montar(
  atual: SnapshotSinaleira,
  anterior: SnapshotSinaleira | null,
  week: string,
): SemanaMovimento {
  const signal = signalDe(atual.signal);
  const creditos = extrairCreditos(atual.metadata);
  const prev = anterior ? extrairCreditos(anterior.metadata) : null;
  const prevSignal = anterior ? signalDe(anterior.signal) : null;
  const deltaSaldo = prev ? subtrair(creditos.saldoAtual, prev.saldoAtual) : null;
  const deltaConsumo30d = prev ? subtrair(creditos.consumo30d, prev.consumo30d) : null;
  const deltaUtilizados = prev ? subtrair(creditos.utilizados, prev.utilizados) : null;
  const mudouCor = prevSignal != null && prevSignal !== signal;
  return {
    weekStart: week,
    semSnapshot: false,
    signal,
    ilimitado: signal === "azul",
    ...creditos,
    deltaSaldo,
    deltaConsumo30d,
    deltaUtilizados,
    recarga: deltaSaldo != null && deltaSaldo > 0,
    quedaSaldo: deltaSaldo != null && deltaSaldo < 0,
    mudouCor,
    transicaoCor: mudouCor && prevSignal ? `${rotuloCor(prevSignal)} → ${rotuloCor(signal)}` : null,
  };
}

function semanaVazia(week: string): SemanaMovimento {
  return {
    weekStart: week,
    semSnapshot: true,
    signal: "sem_dado",
    ilimitado: false,
    ...CREDITOS_VAZIOS,
    deltaSaldo: null,
    deltaConsumo30d: null,
    deltaUtilizados: null,
    recarga: false,
    quedaSaldo: false,
    mudouCor: false,
    transicaoCor: null,
  };
}

/**
 * Semanas da mais antiga para a mais recente.
 * `semanas` recorta o que a ficha mostra (as 8 bolinhas) sem descartar o
 * snapshot anterior usado no delta da primeira.
 */
export function movimentacaoSemanal(
  snapshots: readonly (SnapshotSinaleira | null | undefined)[] | null | undefined,
  semanas?: readonly string[],
): SemanaMovimento[] {
  const porSemana = new Map<string, SnapshotSinaleira>();
  for (const s of snapshots ?? []) {
    if (!s || typeof s !== "object") continue;
    const chave = chaveSemana(s.week_start);
    if (!chave) continue;
    porSemana.set(chave, s);
  }
  const chaves = [...porSemana.keys()].sort();
  const serie = new Map<string, SemanaMovimento>();
  chaves.forEach((week, i) => {
    const anterior = i > 0 ? (porSemana.get(chaves[i - 1]) ?? null) : null;
    const atual = porSemana.get(week);
    if (!atual) return;
    serie.set(week, montar(atual, anterior, week));
  });
  if (!semanas) return chaves.map((week) => serie.get(week)!);
  return semanas.map((week) => {
    const chave = chaveSemana(week) ?? week;
    return serie.get(chave) ?? semanaVazia(chave);
  });
}

/** Há número, motivo, troca de cor ou conta ilimitada para mostrar na ficha. */
export function temMovimentoUtil(linhas: readonly SemanaMovimento[]): boolean {
  return linhas.some(
    (l) =>
      !l.semSnapshot &&
      (l.saldoAtual != null ||
        l.consumo30d != null ||
        l.utilizados != null ||
        l.metaMensal != null ||
        l.motivo != null ||
        l.mudouCor ||
        l.ilimitado),
  );
}

export function formatarSemana(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/** Inteiro em pt-BR; uma casa só quando o valor não é inteiro. */
export function formatarCredito(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const neg = n < 0;
  const arred = Math.round(Math.abs(n) * 10) / 10;
  const inteiro = Math.trunc(arred);
  const dec = Math.round((arred - inteiro) * 10);
  const milhar = String(inteiro).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const corpo = dec === 0 ? milhar : `${milhar},${dec}`;
  return neg ? `−${corpo}` : corpo;
}

export function formatarDelta(n: number | null): string | null {
  if (n == null || !Number.isFinite(n)) return null;
  if (n > 0) return `+${formatarCredito(n)}`;
  if (n < 0) return formatarCredito(n);
  return "0";
}

export function textoNumero(n: number | null): string {
  return n == null ? "—" : formatarCredito(n);
}

/**
 * Saldo da célula. Conta azul sem número é "Ilimitado" — não é saldo ausente
 * nem erro. Número gravado (inclusive 0) aparece como número.
 */
export function textoSaldo(l: { saldoAtual: number | null; ilimitado: boolean }): string {
  if (l.saldoAtual != null) return formatarCredito(l.saldoAtual);
  if (l.ilimitado) return "Ilimitado";
  return "—";
}
