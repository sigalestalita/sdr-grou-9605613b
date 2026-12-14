/*
 * Painel da Sinaleira de Créditos PDA (aba "Sinaleira" em /cs-sinaleira) —
 * parte pura. Mesmo painel que existia em sinaleira.grougp.com, agora com os
 * dados que o robô já manda para o Compass toda segunda
 * (cs_signal_snapshots.metadata da semana mais recente).
 *
 * Cálculo da planilha: Meta Mensal = Saldo Atual ÷ Meses Restantes;
 * Comparativo = Consumo do Último Mês ÷ Meta Mensal.
 */

export const CORES_DA_SINALEIRA = [
  "verde",
  "amarelo",
  "vermelho",
  "preto",
  "azul",
  "sem_dado",
] as const;
export type CorDaSinaleira = (typeof CORES_DA_SINALEIRA)[number];

export type LinhaDaSinaleira = {
  clientUid: string;
  conta: string;
  login: string | null;
  cor: CorDaSinaleira;
  cs: string | null;
  responsavel: string | null;
  saldo: number | null;
  utilizados: number | null;
  ultimoMes: number | null;
  mesesRestantes: number | null;
  meta: number | null;
  comparativo: number | null;
  /** AAAA-MM-DD */
  expCreditos: string | null;
  expConta: string | null;
  tipo: string | null;
  motivo: string | null;
  /** Ficha do CS ou empresa ligada marcada como consultoria (mesma regra do Kanban do CS). */
  consultoria: boolean;
};

export type PublicoDaSinaleira = "empresa" | "consultoria" | "todas";

/** Filtro de público do painel: empresas (padrão), só consultorias ou todas. */
export function passaNoPublico(l: Pick<LinhaDaSinaleira, "consultoria">, p: PublicoDaSinaleira) {
  if (p === "todas") return true;
  return p === "consultoria" ? l.consultoria : !l.consultoria;
}

/** "1.234,5" / "861" / "" → número (ou null). */
export function numeroDaPlanilha(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !v.trim()) return null;
  const n = Number(v.trim().replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** "16/01/2027" → "2027-01-16" (ou null). */
export function dataDaPlanilha(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v.trim());
  if (!m) return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

/**
 * Expiração dos créditos de uma linha da Sinaleira — a coluna "Exp. créditos"
 * do painel. Lê `metadata.data_expiracao_creditos` e, se não vier, a coluna
 * "Data Expiracao dos Creditos" da planilha. Não usa a expiração da conta nem
 * a data da ficha. Conta azul (Sicredi, ilimitada) passa pela mesma leitura:
 * sem essa data, o resultado é null.
 */
export function expiracaoDeCreditosDaSinaleira(metadata: unknown): string | null {
  const m = (metadata && typeof metadata === "object" ? metadata : {}) as Record<string, unknown>;
  const sheet = (m.sheet && typeof m.sheet === "object" ? m.sheet : {}) as Record<string, unknown>;
  return dataDaPlanilha(m.data_expiracao_creditos ?? sheet["Data Expiracao dos Creditos"]);
}

export function corDaSinaleira(v: unknown): CorDaSinaleira {
  const s = String(v ?? "").toLowerCase();
  return (CORES_DA_SINALEIRA as readonly string[]).includes(s) ? (s as CorDaSinaleira) : "sem_dado";
}

export const FAIXAS_DE_VENCIMENTO = [
  { id: "vencido", rotulo: "Vencido" },
  { id: "menos1", rotulo: "Vence em < 1 mês" },
  ...Array.from({ length: 12 }, (_, i) => ({
    id: `m${i + 1}`,
    rotulo: `${i + 1} ${i === 0 ? "mês" : "meses"}`,
  })),
  { id: "mais1ano", rotulo: "> 1 ano" },
  { id: "sem_data", rotulo: "Sem data" },
] as const;
export type FaixaDeVencimento = (typeof FAIXAS_DE_VENCIMENTO)[number]["id"];

/** Em quantos meses (cheios) vencem os créditos, contando de `hoje`. */
export function faixaDeVencimento(exp: string | null, hoje: string): FaixaDeVencimento {
  if (!exp) return "sem_data";
  if (exp < hoje) return "vencido";
  const [ay, am, ad] = hoje.split("-").map(Number);
  const [by, bm, bd] = exp.split("-").map(Number);
  let meses = (by - ay) * 12 + (bm - am);
  if (bd < ad) meses--;
  if (meses < 1) return "menos1";
  if (meses > 12) return "mais1ano";
  return `m${meses}` as FaixaDeVencimento;
}

export function resumoDaSinaleira(linhas: LinhaDaSinaleira[], hoje: string) {
  const porCor = Object.fromEntries(CORES_DA_SINALEIRA.map((c) => [c, 0])) as Record<
    CorDaSinaleira,
    number
  >;
  const porFaixa = Object.fromEntries(FAIXAS_DE_VENCIMENTO.map((f) => [f.id, 0])) as Record<
    FaixaDeVencimento,
    number
  >;
  for (const l of linhas) {
    porCor[l.cor]++;
    porFaixa[faixaDeVencimento(l.expCreditos, hoje)]++;
  }
  return { total: linhas.length, porCor, porFaixa };
}
