import { lastNWeeks, mondayOf, type CsSignal } from "@/lib/cs-types";
import {
  computeCadence,
  historicoDaCadencia,
  type CadencePlan,
  type CadenceSnapshot,
} from "./cadence";

/**
 * Cor, título e urgência gravados em cs_cadence_tasks.
 *
 * O kanban fixa o card na criação (ignoreDuplicates) para o dia não mudar.
 * A cor da ficha muda depois — sync da sinaleira ou mescla que traz o card
 * da ficha descartada — e estes campos acompanham o plano atual. Card
 * concluído e semana que não é a corrente ficam como estavam.
 */

const SEMANAS_DO_PLANO = 12;

export type CardDaCadencia = {
  id: string;
  clientUid: string;
  weekStart: string;
  color: string;
  title: string;
  urgency: string;
  done: boolean;
};

export type FichaParaCard = {
  clientUid: string;
  contractStart: string | null;
  renewal: string | null;
  currentSignal: string | null;
  consumoPct: number | null;
};

export type SnapshotParaCard = {
  clientUid: string;
  weekStart: string;
  signal: string;
  consumoPct: number | null;
};

export type AtualizacaoDeCard = {
  id: string;
  color: string;
  title: string;
  urgency: string;
};

function recorte(plan: CadencePlan): { color: string; title: string; urgency: string } {
  return {
    color: plan.color,
    title: plan.action.slice(0, 500),
    urgency: plan.urgency,
  };
}

function corDaFicha(signal: string | null | undefined): CsSignal | null {
  if (!signal || signal === "sem_dado") return null;
  return signal as CsSignal;
}

function planoDaFicha(
  weeks: string[],
  snaps: SnapshotParaCard[],
  ficha: FichaParaCard | undefined,
  agora: Date,
) {
  const cor = corDaFicha(ficha?.currentSignal);
  const historico = historicoDaCadencia(
    weeks,
    snaps.map((s) => ({
      week_start: s.weekStart,
      signal: s.signal,
      consumo_pct: s.consumoPct,
    })),
    cor ? { signal: cor, consumo_pct: ficha?.consumoPct ?? null } : null,
  );
  const entrada = {
    snapshots: historico,
    contractStart: ficha?.contractStart ?? null,
    renewal: ficha?.renewal ?? null,
    now: agora,
  };
  const plan = computeCadence(entrada);
  // Mescla: o snapshot da ficha descartada pode ser mais novo que o da que
  // ficou. O card aberto segue a cor da ficha sobrevivente.
  if (!cor || plan.color === cor || historico.length === 0) return recorte(plan);
  const ajustado: CadenceSnapshot[] = historico.map((s, i) =>
    i === historico.length - 1 ? { ...s, signal: cor } : s,
  );
  return recorte(computeCadence({ ...entrada, snapshots: ajustado }));
}

/** O que gravar nos cards abertos da semana de `agora`. O resto não entra. */
export function planejarAtualizacaoDosCards(input: {
  cards: CardDaCadencia[];
  fichas: FichaParaCard[];
  snapshots: SnapshotParaCard[];
  agora: Date;
}): AtualizacaoDeCard[] {
  const semana = mondayOf(input.agora);
  const weeks = lastNWeeks(SEMANAS_DO_PLANO, input.agora);
  const fichaDe = new Map(input.fichas.map((f) => [f.clientUid, f]));
  const snapsDe = new Map<string, SnapshotParaCard[]>();
  for (const s of input.snapshots) {
    const lista = snapsDe.get(s.clientUid) ?? [];
    lista.push(s);
    snapsDe.set(s.clientUid, lista);
  }
  const out: AtualizacaoDeCard[] = [];
  for (const card of input.cards) {
    if (card.done || card.weekStart !== semana) continue;
    const plano = planoDaFicha(
      weeks,
      snapsDe.get(card.clientUid) ?? [],
      fichaDe.get(card.clientUid),
      input.agora,
    );
    if (
      card.color === plano.color &&
      card.title === plano.title &&
      card.urgency === plano.urgency
    ) {
      continue;
    }
    out.push({ id: card.id, ...plano });
  }
  return out;
}
