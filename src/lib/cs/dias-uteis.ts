const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Carnaval (segunda e terça) e Corpus Christi não são feriados nacionais:
 * são pontos facultativos. A Grou não conta esses dias como dia útil — a
 * cadência e a agenda de tarefas já os tratavam assim.
 */
export const INCLUIR_PONTOS_FACULTATIVOS = true;

const FERIADOS_FIXOS: Array<{ mesDia: string; nome: string }> = [
  { mesDia: "01-01", nome: "Confraternização Universal" },
  { mesDia: "04-21", nome: "Tiradentes" },
  { mesDia: "05-01", nome: "Dia do Trabalho" },
  { mesDia: "09-07", nome: "Independência" },
  { mesDia: "10-12", nome: "Nossa Senhora Aparecida" },
  { mesDia: "11-02", nome: "Finados" },
  { mesDia: "11-15", nome: "Proclamação da República" },
  { mesDia: "11-20", nome: "Consciência Negra" },
  { mesDia: "12-25", nome: "Natal" },
];

export type Feriado = { data: string; nome: string };

function somarDias(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Domingo de Páscoa no calendário gregoriano (algoritmo de Meeus). */
export function pascoa(ano: number): string {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia, 12)).toISOString().slice(0, 10);
}

/** Feriados nacionais do ano, mais os pontos facultativos quando o constante pede. */
export function feriadosDoAno(
  ano: number,
  incluirPontosFacultativos = INCLUIR_PONTOS_FACULTATIVOS,
): Feriado[] {
  const pas = pascoa(ano);
  const moveis: Feriado[] = [{ data: somarDias(pas, -2), nome: "Sexta-feira Santa" }];
  if (incluirPontosFacultativos) {
    moveis.push(
      { data: somarDias(pas, -48), nome: "Carnaval" },
      { data: somarDias(pas, -47), nome: "Carnaval" },
      { data: somarDias(pas, 60), nome: "Corpus Christi" },
    );
  }
  const fixos = FERIADOS_FIXOS.map((f) => ({ data: `${ano}-${f.mesDia}`, nome: f.nome }));
  return [...fixos, ...moveis].sort((a, b) => a.data.localeCompare(b.data));
}

const cache = new Map<string, Set<string>>();

function datasDeFeriado(ano: number): Set<string> {
  const chave = `${ano}:${INCLUIR_PONTOS_FACULTATIVOS ? 1 : 0}`;
  let set = cache.get(chave);
  if (!set) {
    set = new Set(feriadosDoAno(ano).map((f) => f.data));
    cache.set(chave, set);
  }
  return set;
}

/** Segunda a sexta que não é feriado nacional (nem ponto facultativo, se ligado). */
export function ehDiaUtil(ymd: string): boolean {
  if (!DIA.test(ymd)) return false;
  const dow = new Date(`${ymd}T12:00:00Z`).getUTCDay();
  if (dow === 0 || dow === 6) return false;
  return !datasDeFeriado(Number(ymd.slice(0, 4))).has(ymd);
}

/**
 * Soma dias úteis depois de `ymd`. O próprio dia não conta: sexta + 1 = segunda.
 * Zero devolve o mesmo dia.
 */
export function somarDiasUteis(ymd: string, dias: number): string {
  if (!DIA.test(ymd) || !Number.isInteger(dias) || dias <= 0) return ymd;
  let cursor = ymd;
  let faltam = dias;
  for (let i = 0; faltam > 0 && i < 366 * 3; i++) {
    cursor = somarDias(cursor, 1);
    if (ehDiaUtil(cursor)) faltam--;
  }
  return cursor;
}

/**
 * Dias úteis estritamente depois de `de`, até `ate` inclusive.
 * Negativo quando `ate` vem antes. Fim de semana e feriado no meio não contam.
 */
export function diasUteisEntre(de: string, ate: string): number {
  if (!DIA.test(de) || !DIA.test(ate) || de === ate) return 0;
  const passo = ate > de ? 1 : -1;
  let cursor = de;
  let n = 0;
  for (let i = 0; cursor !== ate && i < 366 * 5; i++) {
    cursor = somarDias(cursor, passo);
    if (ehDiaUtil(cursor)) n++;
  }
  return passo * n;
}

/** Dia de calendário (AAAA-MM-DD) em America/Sao_Paulo. */
export function diaEmSaoPaulo(agora: Date): string {
  if (Number.isNaN(agora.getTime())) return "";
  const dia = agora.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return DIA.test(dia) ? dia : "";
}

/** Lista usada pela agenda de tarefas e pelo calendário de marketing. */
export function feriadosNacionais(deAno: number, ateAno: number): Feriado[] {
  const out: Feriado[] = [];
  for (let ano = deAno; ano <= ateAno; ano++) out.push(...feriadosDoAno(ano));
  return out;
}
