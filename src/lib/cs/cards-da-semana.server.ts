import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { lastNWeeks, mondayOf } from "@/lib/cs-types";
import { fetchAllRows } from "./cs-core.server";
import {
  planejarAtualizacaoDosCards,
  type CardDaCadencia,
  type FichaParaCard,
  type SnapshotParaCard,
} from "./cards-da-semana";

type DB = SupabaseClient<Database>;

const LOTE = 100;

function lotes(ids: string[]): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += LOTE) out.push(ids.slice(i, i + LOTE));
  return out;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Regrava cor, título e urgência dos cards abertos da semana corrente para
 * bater com a ficha. Semana passada e card concluído não são lidos para
 * atualização. `clientUids` limita a quem o sync (ou a mescla) acabou de
 * mexer; sem a lista, vale a semana inteira (gancho diário de saúde).
 */
export async function atualizarCardsAbertosDaSemana(
  db: DB,
  opts: { clientUids?: string[]; agora?: Date } = {},
): Promise<{ atualizados: number }> {
  const agora = opts.agora ?? new Date();
  const semana = mondayOf(agora);
  const desde = lastNWeeks(12, agora)[0];
  const pedidos = opts.clientUids ? [...new Set(opts.clientUids.filter(Boolean))] : null;
  if (pedidos && pedidos.length === 0) return { atualizados: 0 };

  const grupos = pedidos ? lotes(pedidos) : [null];
  const cards: CardDaCadencia[] = [];
  for (const grupo of grupos) {
    const page = await fetchAllRows<{
      id: string;
      client_uid: string;
      week_start: string;
      color: string | null;
      title: string | null;
      urgency: string | null;
      done: boolean | null;
    }>((from, to) => {
      let q = db
        .from("cs_cadence_tasks")
        .select("id, client_uid, week_start, color, title, urgency, done")
        .eq("week_start", semana);
      if (grupo) q = q.in("client_uid", grupo);
      return q.order("id").range(from, to);
    });
    for (const r of page) {
      cards.push({
        id: r.id,
        clientUid: r.client_uid,
        weekStart: String(r.week_start).slice(0, 10),
        color: r.color ?? "sem_dado",
        title: r.title ?? "",
        urgency: r.urgency ?? "normal",
        done: Boolean(r.done),
      });
    }
  }
  const uids = [...new Set(cards.map((c) => c.clientUid))];
  if (uids.length === 0) return { atualizados: 0 };

  const fichas: FichaParaCard[] = [];
  const snapshots: SnapshotParaCard[] = [];
  for (const grupo of lotes(uids)) {
    const [fs, ss] = await Promise.all([
      fetchAllRows<{
        client_uid: string;
        data_inicio_contrato: string | null;
        data_renovacao: string | null;
        current_signal: string | null;
        pda_consumo_pct: number | null;
      }>((from, to) =>
        db
          .from("cs_clients")
          .select(
            "client_uid, data_inicio_contrato, data_renovacao, current_signal, pda_consumo_pct",
          )
          .in("client_uid", grupo)
          .order("client_uid")
          .range(from, to),
      ),
      fetchAllRows<{
        client_uid: string;
        week_start: string;
        signal: string;
        consumo_pct: number | null;
      }>((from, to) =>
        db
          .from("cs_signal_snapshots")
          .select("client_uid, week_start, signal, consumo_pct")
          .in("client_uid", grupo)
          .gte("week_start", desde)
          .order("client_uid")
          .order("week_start")
          .range(from, to),
      ),
    ]);
    for (const f of fs) {
      fichas.push({
        clientUid: f.client_uid,
        contractStart: f.data_inicio_contrato,
        renewal: f.data_renovacao,
        currentSignal: f.current_signal,
        consumoPct: num(f.pda_consumo_pct),
      });
    }
    for (const s of ss) {
      snapshots.push({
        clientUid: s.client_uid,
        weekStart: String(s.week_start).slice(0, 10),
        signal: s.signal,
        consumoPct: num(s.consumo_pct),
      });
    }
  }

  const atualizacoes = planejarAtualizacaoDosCards({ cards, fichas, snapshots, agora });
  const CONCURRENCY = 40;
  for (let i = 0; i < atualizacoes.length; i += CONCURRENCY) {
    const res = await Promise.all(
      atualizacoes
        .slice(i, i + CONCURRENCY)
        .map((a) =>
          db
            .from("cs_cadence_tasks")
            .update({ color: a.color, title: a.title, urgency: a.urgency })
            .eq("id", a.id),
        ),
    );
    const erro = res.find((r) => r.error);
    if (erro?.error) throw new Error(erro.error.message);
  }
  return { atualizados: atualizacoes.length };
}
