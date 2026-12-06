import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Json } from "@/integrations/supabase/types";
import {
  CORES_DA_RODADA,
  idDaRodada,
  mesclarRun,
  type CoresDaRodada,
  type SinaleiraRun,
  type SinaleiraRunPing,
  type StatusDaRodada,
  type ValorJson,
} from "@/lib/cs/sinaleira-runs";

type Linha = {
  run_id: string;
  data_rodada: string;
  status: string;
  etapa_atual: string | null;
  progresso_pct: number;
  bases_coletadas: number;
  bases_total: number;
  contas_total: number;
  cores: Json;
  pendencias: Json;
  sheet_tab_name: string | null;
  sheet_url: string | null;
  sync_compass_status: Json | null;
  started_at: string;
  updated_at: string;
  finished_at: string | null;
  error_message: string | null;
};

function coresDe(raw: Json): CoresDaRodada {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: CoresDaRodada = {};
  for (const k of CORES_DA_RODADA) {
    const n = raw[k];
    if (typeof n === "number" && Number.isFinite(n)) out[k] = n;
  }
  return out;
}

export function linhaParaRun(r: Linha): SinaleiraRun {
  return {
    run_id: r.run_id,
    data_rodada: String(r.data_rodada).slice(0, 10),
    status: r.status as StatusDaRodada,
    etapa_atual: r.etapa_atual,
    progresso_pct: r.progresso_pct,
    bases_coletadas: r.bases_coletadas,
    bases_total: r.bases_total,
    contas_total: r.contas_total,
    cores: coresDe(r.cores),
    pendencias: Array.isArray(r.pendencias) ? (r.pendencias as ValorJson[]) : [],
    sheet_tab_name: r.sheet_tab_name,
    sheet_url: r.sheet_url,
    sync_compass_status: (r.sync_compass_status ?? null) as ValorJson | null,
    started_at: r.started_at,
    updated_at: r.updated_at,
    finished_at: r.finished_at,
    error_message: r.error_message,
  };
}

function runParaLinha(run: SinaleiraRun) {
  return {
    run_id: run.run_id,
    data_rodada: run.data_rodada,
    status: run.status,
    etapa_atual: run.etapa_atual,
    progresso_pct: run.progresso_pct,
    bases_coletadas: run.bases_coletadas,
    bases_total: run.bases_total,
    contas_total: run.contas_total,
    cores: run.cores as NonNullable<Json>,
    pendencias: run.pendencias as NonNullable<Json>,
    sheet_tab_name: run.sheet_tab_name,
    sheet_url: run.sheet_url,
    sync_compass_status: (run.sync_compass_status ?? null) as Json | null,
    started_at: run.started_at,
    updated_at: run.updated_at,
    finished_at: run.finished_at,
    error_message: run.error_message,
  };
}

/** Lê a rodada, mescla o ping e grava de volta (upsert por run_id). */
export async function aplicarPingNoBanco(
  ping: SinaleiraRunPing,
  agora: Date,
): Promise<SinaleiraRun> {
  const runId = idDaRodada(ping);
  const { data, error } = await supabaseAdmin
    .from("sinaleira_runs")
    .select(
      "run_id, data_rodada, status, etapa_atual, progresso_pct, bases_coletadas, bases_total, contas_total, cores, pendencias, sheet_tab_name, sheet_url, sync_compass_status, started_at, updated_at, finished_at, error_message",
    )
    .eq("run_id", runId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const run = mesclarRun(data ? linhaParaRun(data as Linha) : null, ping, agora);
  const { error: upErr } = await supabaseAdmin
    .from("sinaleira_runs")
    .upsert(runParaLinha(run), { onConflict: "run_id" });
  if (upErr) throw new Error(upErr.message);
  return run;
}

export async function listarRodadasNoBanco(limite = 60): Promise<SinaleiraRun[]> {
  const { data, error } = await supabaseAdmin
    .from("sinaleira_runs")
    .select(
      "run_id, data_rodada, status, etapa_atual, progresso_pct, bases_coletadas, bases_total, contas_total, cores, pendencias, sheet_tab_name, sheet_url, sync_compass_status, started_at, updated_at, finished_at, error_message",
    )
    .order("data_rodada", { ascending: false })
    .order("started_at", { ascending: false })
    .limit(limite);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => linhaParaRun(r as Linha));
}
