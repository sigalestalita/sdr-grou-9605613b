import { z } from "zod";

/** Etapas que o robô da Sinaleira PDA informa ao Compass. */
export const STATUS_DA_RODADA = [
  "coletando",
  "planejando",
  "publicando",
  "sincronizando",
  "concluida",
  "erro",
] as const;
export type StatusDaRodada = (typeof STATUS_DA_RODADA)[number];

export const STATUS_EM_ANDAMENTO: readonly StatusDaRodada[] = [
  "coletando",
  "planejando",
  "publicando",
  "sincronizando",
];

export function rodadaEmAndamento(status: string): boolean {
  return (STATUS_EM_ANDAMENTO as readonly string[]).includes(status);
}

export const STATUS_LABEL: Record<StatusDaRodada, string> = {
  coletando: "Coletando",
  planejando: "Planejando",
  publicando: "Publicando",
  sincronizando: "Sincronizando",
  concluida: "Concluída",
  erro: "Erro",
};

export const CORES_DA_RODADA = ["azul", "verde", "amarelo", "vermelho", "preto", "nd"] as const;
export type CorDaRodada = (typeof CORES_DA_RODADA)[number];

export type CoresDaRodada = Partial<Record<CorDaRodada, number>>;

/** JSON que o server function consegue devolver ao navegador (sem `unknown`). */
export type ValorJson =
  | string
  | number
  | boolean
  | null
  | ValorJson[]
  | { [key: string]: ValorJson };

export type SinaleiraRun = {
  run_id: string;
  data_rodada: string;
  status: StatusDaRodada;
  etapa_atual: string | null;
  progresso_pct: number;
  bases_coletadas: number;
  bases_total: number;
  contas_total: number;
  cores: CoresDaRodada;
  pendencias: ValorJson[];
  sheet_tab_name: string | null;
  sheet_url: string | null;
  sync_compass_status: ValorJson | null;
  started_at: string;
  updated_at: string;
  finished_at: string | null;
  error_message: string | null;
};

const DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

export function dataCalendario(s: string): boolean {
  const m = DATA.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

const inteiro = z.number().int().nonnegative().max(1_000_000);
const instante = z
  .string()
  .refine((s) => /^\d{4}-\d{2}-\d{2}T/.test(s) && !Number.isNaN(Date.parse(s)), {
    message: "use um instante ISO 8601",
  });

export const sinaleiraRunPingSchema = z
  .object({
    run_id: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[A-Za-z0-9._:-]+$/, "só aceita letras, números, ponto, _ : e -")
      .optional(),
    data_rodada: z
      .string()
      .regex(DATA, "use YYYY-MM-DD")
      .refine(dataCalendario, "data inválida")
      .optional(),
    status: z.enum(STATUS_DA_RODADA),
    etapa_atual: z.string().trim().max(500).nullable().optional(),
    progresso_pct: z.number().int().min(0).max(100).optional(),
    bases_coletadas: inteiro.optional(),
    bases_total: inteiro.optional(),
    contas_total: inteiro.optional(),
    cores: z
      .object({
        azul: inteiro.optional(),
        verde: inteiro.optional(),
        amarelo: inteiro.optional(),
        vermelho: inteiro.optional(),
        preto: inteiro.optional(),
        nd: inteiro.optional(),
      })
      .strict()
      .optional(),
    pendencias: z
      .array(z.union([z.string().max(500), z.record(z.unknown())]))
      .max(200)
      .optional(),
    sheet_tab_name: z.string().trim().max(200).nullable().optional(),
    sheet_url: z
      .string()
      .trim()
      .max(2000)
      .nullable()
      .optional()
      .refine((v) => v == null || v === "" || /^https?:\/\//i.test(v), "use um link http(s)"),
    sync_compass_status: z
      .union([z.string().max(4000), z.record(z.unknown()), z.null()])
      .optional(),
    started_at: instante.nullable().optional(),
    finished_at: instante.nullable().optional(),
    error_message: z.string().max(4000).nullable().optional(),
  })
  .strict();

export type SinaleiraRunPing = z.infer<typeof sinaleiraRunPingSchema>;

export class ErroDePing extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErroDePing";
  }
}

export function validarPingSinaleira(
  body: unknown,
): { ok: true; ping: SinaleiraRunPing } | { ok: false; error: string; detalhes?: unknown } {
  if (body == null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "O corpo precisa ser um objeto JSON" };
  }
  const parsed = sinaleiraRunPingSchema.safeParse(body);
  if (!parsed.success) {
    const error = parsed.error.issues
      .map((i) => `${i.path.join(".") || "corpo"}: ${i.message}`)
      .join("; ");
    return { ok: false, error, detalhes: parsed.error.flatten() };
  }
  if (!parsed.data.run_id && !parsed.data.data_rodada) {
    return { ok: false, error: "Informe run_id ou data_rodada" };
  }
  return { ok: true, ping: parsed.data };
}

export function idDaRodada(ping: Pick<SinaleiraRunPing, "run_id" | "data_rodada">): string {
  return ping.run_id?.trim() || ping.data_rodada || "";
}

function textoOuNull(v: string | null | undefined): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  const t = v.trim();
  return t ? t : null;
}

function mesclarCores(base: CoresDaRodada, incoming: CoresDaRodada | undefined): CoresDaRodada {
  if (!incoming) return { ...base };
  const next: CoresDaRodada = { ...base };
  for (const k of CORES_DA_RODADA) {
    if (incoming[k] !== undefined) next[k] = incoming[k];
  }
  return next;
}

function dataDaRodada(ping: SinaleiraRunPing, existente: SinaleiraRun | null): string {
  if (ping.data_rodada) return ping.data_rodada;
  const id = idDaRodada(ping);
  if (DATA.test(id) && dataCalendario(id)) return id;
  if (existente?.data_rodada) return existente.data_rodada;
  throw new ErroDePing(
    "data_rodada é obrigatória na primeira mensagem quando run_id não é uma data",
  );
}

/**
 * Junta um ping parcial na rodada já gravada. O que não veio no corpo permanece:
 * um aviso de 30% não apaga started_at, a planilha nem as cores já enviadas.
 * `finished_at` é preenchido ao concluir ou falhar, se o robô não mandou.
 */
export function mesclarRun(
  existente: SinaleiraRun | null,
  ping: SinaleiraRunPing,
  agora: Date,
): SinaleiraRun {
  const iso = agora.toISOString();
  const run_id = idDaRodada(ping);
  const data_rodada = dataDaRodada(ping, existente);
  const base: SinaleiraRun = existente ?? {
    run_id,
    data_rodada,
    status: ping.status,
    etapa_atual: null,
    progresso_pct: 0,
    bases_coletadas: 0,
    bases_total: 0,
    contas_total: 0,
    cores: {},
    pendencias: [],
    sheet_tab_name: null,
    sheet_url: null,
    sync_compass_status: null,
    started_at: ping.started_at || iso,
    updated_at: iso,
    finished_at: null,
    error_message: null,
  };

  const next: SinaleiraRun = {
    ...base,
    run_id,
    data_rodada,
    status: ping.status,
    updated_at: iso,
    cores: mesclarCores(base.cores, ping.cores),
  };

  if (ping.etapa_atual !== undefined) next.etapa_atual = textoOuNull(ping.etapa_atual) ?? null;
  if (ping.progresso_pct !== undefined) next.progresso_pct = ping.progresso_pct;
  if (ping.bases_coletadas !== undefined) next.bases_coletadas = ping.bases_coletadas;
  if (ping.bases_total !== undefined) next.bases_total = ping.bases_total;
  if (ping.contas_total !== undefined) next.contas_total = ping.contas_total;
  if (ping.pendencias !== undefined) next.pendencias = ping.pendencias as ValorJson[];
  if (ping.sheet_tab_name !== undefined)
    next.sheet_tab_name = textoOuNull(ping.sheet_tab_name) ?? null;
  if (ping.sheet_url !== undefined) next.sheet_url = textoOuNull(ping.sheet_url) ?? null;
  if (ping.sync_compass_status !== undefined) {
    next.sync_compass_status = ping.sync_compass_status as ValorJson | null;
  }
  if (ping.error_message !== undefined)
    next.error_message = textoOuNull(ping.error_message) ?? null;
  if (ping.started_at) next.started_at = ping.started_at;

  if (ping.finished_at !== undefined) next.finished_at = ping.finished_at;
  else if ((ping.status === "concluida" || ping.status === "erro") && !next.finished_at) {
    next.finished_at = iso;
  }

  return next;
}

export type RespostaDoPing =
  | { status: 200; body: { ok: true; run: SinaleiraRun } }
  | { status: 400; body: { ok: false; error: string; detalhes?: unknown } }
  | { status: 401; body: { ok: false; error: "Unauthorized" } }
  | { status: 500; body: { ok: false; error: string } };

/** Autentica, valida e aplica o ping. A gravação entra por `aplicar` (banco ou teste). */
export async function responderPingSinaleira(opts: {
  token: string;
  expected: string | null;
  body: unknown;
  agora?: Date;
  aplicar: (ping: SinaleiraRunPing, agora: Date) => Promise<SinaleiraRun>;
}): Promise<RespostaDoPing> {
  if (!opts.expected || opts.token !== opts.expected) {
    return { status: 401, body: { ok: false, error: "Unauthorized" } };
  }
  const validado = validarPingSinaleira(opts.body);
  if (!validado.ok) {
    return { status: 400, body: { ok: false, error: validado.error, detalhes: validado.detalhes } };
  }
  const agora = opts.agora ?? new Date();
  try {
    const run = await opts.aplicar(validado.ping, agora);
    return { status: 200, body: { ok: true, run } };
  } catch (e) {
    if (e instanceof ErroDePing) return { status: 400, body: { ok: false, error: e.message } };
    const error = e instanceof Error ? e.message : "Falha ao gravar a rodada";
    return { status: 500, body: { ok: false, error } };
  }
}

export function textoDoSync(v: ValorJson | null): string {
  if (v == null || v === "") return "—";
  if (typeof v === "string") return v;
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.resumo === "string" && o.resumo.trim()) return o.resumo;
    if (typeof o.status === "string" && o.status.trim()) return o.status;
    if (typeof o.erro === "string" && o.erro.trim()) return o.erro;
    if (typeof o.error === "string" && o.error.trim()) return o.error;
    if (o.ok === true) return "Sincronizado";
    if (o.ok === false) return "Falhou";
  }
  try {
    return JSON.stringify(v);
  } catch {
    return "—";
  }
}

export function textoDaPendencia(p: ValorJson): string {
  if (typeof p === "string") return p;
  if (p && typeof p === "object") {
    const o = p as Record<string, unknown>;
    const msg = [o.mensagem, o.message, o.texto, o.erro, o.error].find(
      (x) => typeof x === "string" && x.trim(),
    ) as string | undefined;
    const tipo = typeof o.tipo === "string" ? o.tipo : typeof o.nivel === "string" ? o.nivel : "";
    if (msg) return tipo ? `${tipo}: ${msg}` : msg;
  }
  try {
    return JSON.stringify(p);
  } catch {
    return "Pendência";
  }
}

/** Aplica vários pings em ordem sobre um mapa em memória (o upsert do webhook). */
export function aplicarEmMemoria(inicial: SinaleiraRun[] = []) {
  const rows = new Map(inicial.map((r) => [r.run_id, r]));
  return {
    rows,
    aplicar: async (ping: SinaleiraRunPing, agora: Date) => {
      const id = idDaRodada(ping);
      const run = mesclarRun(rows.get(id) ?? null, ping, agora);
      rows.set(run.run_id, run);
      return run;
    },
  };
}
