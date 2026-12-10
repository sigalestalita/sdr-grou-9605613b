import { z } from "zod";
import { BASES_IDS, baseDe, type Formato, type Spec } from "@/lib/relatorios/catalogo";

/*
 * OKRs por equipe. A gestão de cada time define os objetivos do período e, em
 * cada um, os resultados-chave (KRs): de onde o número sai do CRM (uma métrica
 * do construtor de relatórios, com filtros) ou valor lançado à mão, a meta e
 * quem responde por ele. O Início mostra o andamento para o time e para a gestão.
 * Guardado em app_settings (chave "okrs").
 */

export const CHAVE_OKRS = "okrs";
const DIA = /^\d{4}-\d{2}-\d{2}$/;

export const FiltroSchema = z.object({
  campo: z.string().max(60),
  operador: z.enum(["igual", "diferente", "contem"]),
  valor: z.string().trim().max(200),
});

export const FonteSchema = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("crm"),
    base: z.enum(BASES_IDS),
    metrica: z.string().max(40),
    /** Campo de data limitado ao período da OKR; null = situação atual (sem data). */
    data_campo: z.string().max(40).nullable(),
    filtros: z.array(FiltroSchema).max(6).default([]),
  }),
  z.object({
    tipo: z.literal("manual"),
    valor: z.number().nullable().default(null),
    atualizado_em: z.string().nullable().default(null),
    atualizado_por: z.string().uuid().nullable().default(null),
  }),
]);
export type Fonte = z.infer<typeof FonteSchema>;

export const KrSchema = z.object({
  id: z.string().min(1).max(40),
  nome: z.string().trim().min(1).max(160),
  responsavel_id: z.string().uuid().nullable(),
  fonte: FonteSchema,
  /** Ponto de partida (o progresso conta a partir dele). */
  inicio: z.number().default(0),
  alvo: z.number(),
  /** "maior": quanto mais, melhor; "menor": a meta é baixar (ex.: churn). */
  sentido: z.enum(["maior", "menor"]).default("maior"),
  formato: z.enum(["numero", "moeda", "decimal", "percentual"]).default("numero"),
});
export type Kr = z.infer<typeof KrSchema>;

export const OkrSchema = z
  .object({
    id: z.string().min(1).max(40),
    equipe: z.string().min(1).max(40),
    objetivo: z.string().trim().min(1).max(240),
    descricao: z.string().trim().max(1000).default(""),
    responsavel_id: z.string().uuid().nullable(),
    de: z.string().regex(DIA),
    ate: z.string().regex(DIA),
    ativa: z.boolean().default(true),
    krs: z.array(KrSchema).max(10),
  })
  .refine((o) => o.de <= o.ate, { message: "O fim do período vem antes do início" });
export type Okr = z.infer<typeof OkrSchema>;

export type ConfigOkrs = { okrs: Okr[] };

export function lerConfig(valor: unknown): ConfigOkrs {
  const lista = (valor as { okrs?: unknown[] } | null)?.okrs;
  if (!Array.isArray(lista)) return { okrs: [] };
  const okrs: Okr[] = [];
  for (const o of lista) {
    const p = OkrSchema.safeParse(o);
    if (p.success) okrs.push(p.data);
  }
  return { okrs };
}

export const novoId = () => Math.random().toString(36).slice(2, 10);

/** Trimestre que contém a data (padrão de período de uma OKR nova). */
export function trimestreDe(d: Date): { de: string; ate: string } {
  const q = Math.floor(d.getMonth() / 3);
  const de = new Date(d.getFullYear(), q * 3, 1);
  const ate = new Date(d.getFullYear(), q * 3 + 3, 0);
  const f = (x: Date) =>
    `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  return { de: f(de), ate: f(ate) };
}

/** Formato da métrica escolhida no catálogo (moeda, percentual…). */
export function formatoDaMetrica(base: string, metrica: string): Formato {
  return baseDe(base)?.metricas.find((m) => m.id === metrica)?.formato ?? "numero";
}

/** A métrica do KR como relatório do catálogo: um número só, no período da OKR. */
export function specDoKr(kr: Kr, okr: Pick<Okr, "de" | "ate">): Spec | null {
  if (kr.fonte.tipo !== "crm") return null;
  const f = kr.fonte;
  const base = baseDe(f.base);
  if (!base || !base.metricas.some((m) => m.id === f.metrica)) return null;
  const dataOk = f.data_campo && base.datas.some((d) => d.id === f.data_campo);
  return {
    base: f.base,
    titulo: kr.nome,
    dimensoes: [],
    metricas: [f.metrica],
    periodo: dataOk ? { campo: f.data_campo!, de: okr.de, ate: okr.ate } : null,
    filtros: f.filtros.filter((x) => base.dimensoes.some((d) => d.id === x.campo) && x.valor),
    ordenar_por: null,
    ordem: "desc",
    limite: 1,
    grafico: "tabela",
  };
}

/** Progresso de 0 a 1 entre o ponto de partida e a meta (sobe ou desce). */
export function progresso(kr: Pick<Kr, "inicio" | "alvo" | "sentido">, atual: number | null) {
  if (atual == null || !Number.isFinite(atual)) return null;
  const total = kr.sentido === "menor" ? kr.inicio - kr.alvo : kr.alvo - kr.inicio;
  if (total <= 0) {
    const bateu = kr.sentido === "menor" ? atual <= kr.alvo : atual >= kr.alvo;
    return bateu ? 1 : 0;
  }
  const andou = kr.sentido === "menor" ? kr.inicio - atual : atual - kr.inicio;
  return Math.max(0, Math.min(1, andou / total));
}

/** Quanto do período já passou (0 a 1). */
export function tempoDecorrido(de: string, ate: string, hoje: Date = new Date()) {
  const ini = new Date(`${de}T00:00:00`).getTime();
  const fim = new Date(`${ate}T23:59:59`).getTime();
  const t = hoje.getTime();
  if (t <= ini) return 0;
  if (t >= fim) return 1;
  return (t - ini) / (fim - ini);
}

export type Ritmo = "atingido" | "no_ritmo" | "atencao" | "atrasado" | "nao_atingido" | "sem_dado";

/** Compara o progresso com o tempo que passou do período. */
export function ritmo(p: number | null, decorrido: number): Ritmo {
  if (p == null) return "sem_dado";
  if (p >= 1) return "atingido";
  if (decorrido >= 1) return "nao_atingido";
  const esperado = Math.max(decorrido, 0.0001);
  if (p >= esperado * 0.9) return "no_ritmo";
  if (p >= esperado * 0.7) return "atencao";
  return "atrasado";
}

export const NOME_DO_RITMO: Record<Ritmo, string> = {
  atingido: "Atingido",
  no_ritmo: "No ritmo",
  atencao: "Atenção",
  atrasado: "Atrasado",
  nao_atingido: "Não atingido",
  sem_dado: "Sem dado",
};

/** Progresso do objetivo = média dos KRs que têm dado. */
export function progressoDoObjetivo(ps: Array<number | null>) {
  const v = ps.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function formatar(v: number | null, formato: Formato) {
  if (v == null) return "—";
  if (formato === "moeda")
    return v.toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  if (formato === "percentual")
    return `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  if (formato === "decimal") return v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}
