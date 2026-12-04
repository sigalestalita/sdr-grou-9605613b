import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lastNWeeks, mondayOf } from "@/lib/cs-types";
import { computeCadence, historicoDaCadencia } from "./cadence";
import { planejarAtualizacaoDosCards, type CardDaCadencia } from "./cards-da-semana";
import { atualizarCardsAbertosDaSemana } from "./cards-da-semana.server";
import {
  planejarSnapshotsDaSinaleira,
  type ClienteDeSinaleira,
  type LinhaDeSinaleira,
} from "./sinaleira-sync";

const syncEm = new Date("2026-12-02T15:00:00Z");
const segunda = new Date("2026-11-30T12:00:00Z");
const semana = "2026-11-30";

function semanas(agora: Date) {
  return lastNWeeks(12, agora);
}

function snapsVermelhos(weeks: string[]) {
  return weeks
    .filter((w) => w < semana)
    .map((w) => ({ clientUid: "CRESOL", weekStart: w, signal: "vermelho", consumoPct: 0.1 }));
}

const fichaVerde = {
  clientUid: "CRESOL",
  contractStart: null,
  renewal: "2027-08-01",
  currentSignal: "verde",
  consumoPct: 0.82,
};

function card(
  id: string,
  extra: Partial<CardDaCadencia> & Pick<CardDaCadencia, "color" | "title" | "urgency">,
): CardDaCadencia {
  return {
    id,
    clientUid: "CRESOL",
    weekStart: semana,
    done: false,
    ...extra,
  };
}

describe("sync da sinaleira atualiza o card aberto", () => {
  it("card criado vermelho passa a verde, e concluído ou semana passada não mudam", () => {
    expect(mondayOf(syncEm)).toBe(semana);
    expect(mondayOf(segunda)).toBe(semana);

    const antes = computeCadence({
      snapshots: historicoDaCadencia(
        semanas(segunda),
        snapsVermelhos(semanas(segunda)).map((s) => ({
          week_start: s.weekStart,
          signal: s.signal,
          consumo_pct: s.consumoPct,
        })),
      ),
      renewal: "2027-08-01",
      now: segunda,
    });
    expect(antes.color).toBe("vermelho");

    const linha: LinhaDeSinaleira = {
      nome: "Cresol Amazônia",
      uid: "CRESOL",
      login: "",
      tipoRaw: "CreditsPlan",
      signal: "verde",
      consumo_pct: 0.82,
      metadata: {},
      cadastro: {},
    };
    const cliente: ClienteDeSinaleira = {
      client_uid: "CRESOL",
      nome_empresa: "Cresol Amazônia",
      login_pda: null,
      mesclado_em: null,
      tipo_lead: "empresa",
      company_id: null,
    };
    const gravado = planejarSnapshotsDaSinaleira({
      linhas: [linha],
      clientes: [cliente],
      empresas: [],
      apelidos: new Map(),
      weekStart: semana,
      source: "planilha:Sinaleira 2026-12-02",
    });
    expect(gravado.snapshots).toHaveLength(1);
    expect(gravado.snapshots[0]?.signal).toBe("verde");

    const snapshots = [
      ...snapsVermelhos(semanas(syncEm)),
      {
        clientUid: "CRESOL",
        weekStart: gravado.snapshots[0]!.week_start,
        signal: gravado.snapshots[0]!.signal,
        consumoPct: gravado.snapshots[0]!.consumo_pct,
      },
    ];
    const esperado = computeCadence({
      snapshots: historicoDaCadencia(
        semanas(syncEm),
        snapshots.map((s) => ({
          week_start: s.weekStart,
          signal: s.signal,
          consumo_pct: s.consumoPct,
        })),
      ),
      renewal: "2027-08-01",
      now: syncEm,
    });
    expect(esperado.color).toBe("verde");
    expect(esperado.action).not.toBe(antes.action);

    const aberto = card("aberto", {
      color: antes.color,
      title: antes.action,
      urgency: antes.urgency,
    });
    const concluido = card("concluido", {
      color: antes.color,
      title: antes.action,
      urgency: antes.urgency,
      done: true,
    });
    const passado = card("passado", {
      color: antes.color,
      title: antes.action,
      urgency: antes.urgency,
      weekStart: "2026-11-23",
    });

    const ups = planejarAtualizacaoDosCards({
      cards: [aberto, concluido, passado],
      fichas: [fichaVerde],
      snapshots,
      agora: syncEm,
    });

    expect(ups).toEqual([
      {
        id: "aberto",
        color: "verde",
        title: esperado.action.slice(0, 500),
        urgency: esperado.urgency,
      },
    ]);
    expect(concluido.color).toBe("vermelho");
    expect(passado).toMatchObject({
      color: "vermelho",
      weekStart: "2026-11-23",
      title: antes.action,
    });
  });

  it("card que já está na cor nova não é regravado", () => {
    const snapshots = [
      ...snapsVermelhos(semanas(syncEm)),
      { clientUid: "CRESOL", weekStart: semana, signal: "verde", consumoPct: 0.82 },
    ];
    const plan = computeCadence({
      snapshots: historicoDaCadencia(
        semanas(syncEm),
        snapshots.map((s) => ({
          week_start: s.weekStart,
          signal: s.signal,
          consumo_pct: s.consumoPct,
        })),
      ),
      renewal: "2027-08-01",
      now: syncEm,
    });
    const ups = planejarAtualizacaoDosCards({
      cards: [card("ok", { color: plan.color, title: plan.action, urgency: plan.urgency })],
      fichas: [fichaVerde],
      snapshots,
      agora: syncEm,
    });
    expect(ups).toEqual([]);
  });
});

describe("mescla herda o card da ficha descartada", () => {
  it("card vermelho na ficha verde (ou preta) é recalculado, sem mexer no concluído", () => {
    const semanasAtuais = semanas(syncEm);
    const verdes = semanasAtuais.map((w) => ({
      clientUid: "CRESOL",
      weekStart: w,
      signal: "verde",
      consumoPct: 0.8,
    }));
    const vermelho = computeCadence({
      snapshots: historicoDaCadencia(semanasAtuais, [
        { week_start: semana, signal: "vermelho", consumo_pct: 0.1 },
      ]),
      renewal: "2027-08-01",
      now: syncEm,
    });
    expect(vermelho.color).toBe("vermelho");

    const aberto = card("herdado", {
      color: vermelho.color,
      title: vermelho.action,
      urgency: vermelho.urgency,
    });
    const concluido = card("feito", {
      color: vermelho.color,
      title: vermelho.action,
      urgency: vermelho.urgency,
      done: true,
    });
    const passado = card("antiga", {
      color: vermelho.color,
      title: vermelho.action,
      urgency: vermelho.urgency,
      weekStart: "2026-11-23",
    });

    const ups = planejarAtualizacaoDosCards({
      cards: [aberto, concluido, passado],
      fichas: [fichaVerde],
      snapshots: verdes,
      agora: syncEm,
    });
    expect(ups).toHaveLength(1);
    expect(ups[0]?.id).toBe("herdado");
    expect(ups[0]?.color).toBe("verde");
    expect(ups[0]?.title).not.toBe(vermelho.action);
    expect(concluido.title).toBe(vermelho.action);
    expect(passado.color).toBe("vermelho");

    const pretas = semanasAtuais.map((w) => ({
      clientUid: "CRESOL",
      weekStart: w,
      signal: "preto",
      consumoPct: null,
    }));
    const naPreta = planejarAtualizacaoDosCards({
      cards: [aberto],
      fichas: [{ ...fichaVerde, currentSignal: "preto", consumoPct: null }],
      snapshots: pretas,
      agora: syncEm,
    });
    expect(naPreta[0]?.color).toBe("preto");
    expect(naPreta[0]?.urgency).toBe("nenhuma");
  });

  it("snapshot vermelho trazido da duplicata não vence a cor da ficha que ficou", () => {
    const weeks = semanas(syncEm);
    const snaps = weeks.map((w, i) => ({
      clientUid: "CRESOL",
      weekStart: w,
      signal: i === weeks.length - 1 ? "vermelho" : "verde",
      consumoPct: 0.8,
    }));
    const ups = planejarAtualizacaoDosCards({
      cards: [
        card("herdado", {
          color: "vermelho",
          title: "Contato de diagnóstico em até 5 dias úteis — as 5 perguntas do vermelho.",
          urgency: "urgente",
        }),
      ],
      fichas: [fichaVerde],
      snapshots: snaps,
      agora: syncEm,
    });
    expect(ups[0]?.color).toBe("verde");
  });

  it("o SQL da mescla só realinha card aberto da semana corrente", () => {
    const sql = readFileSync(
      "supabase/migrations/20261203140000_cards_da_semana_acompanham_sinaleira.sql",
      "utf8",
    );
    const trechos = sql.split(/UPDATE (?:public\.)?cs_cadence_tasks/).slice(1);
    expect(trechos).toHaveLength(2);
    for (const trecho of trechos) {
      expect(trecho).toContain("NOT k.done");
      expect(trecho).toContain("date_trunc('week', timezone('America/Sao_Paulo', now()))");
      expect(trecho).toContain("k.color IS DISTINCT FROM");
    }
  });
});

type Linha = Record<string, unknown>;

function banco(tabelas: Record<string, Linha[]>) {
  const updates: Array<{ id: string; patch: Linha }> = [];
  const db = {
    updates,
    from(table: string) {
      const filters: Array<(row: Linha) => boolean> = [];
      const api = {
        select() {
          return api;
        },
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return api;
        },
        in(col: string, vals: unknown[]) {
          const set = new Set(vals);
          filters.push((r) => set.has(r[col]));
          return api;
        },
        gte(col: string, val: unknown) {
          filters.push((r) => String(r[col]) >= String(val));
          return api;
        },
        order() {
          return api;
        },
        range(from: number, to: number) {
          const rows = (tabelas[table] ?? []).filter((r) => filters.every((f) => f(r)));
          return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
        },
        update(patch: Linha) {
          return {
            eq(col: string, val: unknown) {
              const row = (tabelas[table] ?? []).find((r) => r[col] === val);
              if (row) Object.assign(row, patch);
              updates.push({ id: String(val), patch });
              return Promise.resolve({ error: null });
            },
          };
        },
      };
      return api;
    },
  };
  return db;
}

describe("gravar a atualização do sync", () => {
  it("só regrava o card aberto da semana corrente", async () => {
    const weeks = semanas(syncEm);
    const tarefas = [
      {
        id: "aberto",
        client_uid: "CRESOL",
        week_start: semana,
        color: "vermelho",
        title: "Contato de diagnóstico em até 5 dias úteis — as 5 perguntas do vermelho.",
        urgency: "urgente",
        done: false,
      },
      {
        id: "concluido",
        client_uid: "CRESOL",
        week_start: semana,
        color: "vermelho",
        title: "já feito",
        urgency: "urgente",
        done: true,
      },
      {
        id: "passado",
        client_uid: "CRESOL",
        week_start: "2026-11-23",
        color: "vermelho",
        title: "semana antiga",
        urgency: "urgente",
        done: false,
      },
    ];
    const db = banco({
      cs_cadence_tasks: tarefas,
      cs_clients: [
        {
          client_uid: "CRESOL",
          data_inicio_contrato: null,
          data_renovacao: "2027-08-01",
          current_signal: "verde",
          pda_consumo_pct: 0.82,
        },
      ],
      cs_signal_snapshots: [
        ...weeks
          .filter((w) => w < semana)
          .map((w) => ({
            client_uid: "CRESOL",
            week_start: w,
            signal: "vermelho",
            consumo_pct: 0.1,
          })),
        { client_uid: "CRESOL", week_start: semana, signal: "verde", consumo_pct: 0.82 },
      ],
    });

    const r = await atualizarCardsAbertosDaSemana(db as never, {
      agora: syncEm,
      clientUids: ["CRESOL"],
    });

    expect(r.atualizados).toBe(1);
    expect(db.updates.map((u) => u.id)).toEqual(["aberto"]);
    expect(tarefas.find((t) => t.id === "aberto")).toMatchObject({
      color: "verde",
      urgency: "normal", // v4: verde tem contato desde a 1ª semana (45 dias)
    });
    expect(tarefas.find((t) => t.id === "aberto")?.title).not.toContain("vermelho");
    expect(tarefas.find((t) => t.id === "concluido")).toMatchObject({
      color: "vermelho",
      title: "já feito",
      done: true,
    });
    expect(tarefas.find((t) => t.id === "passado")).toMatchObject({
      color: "vermelho",
      title: "semana antiga",
      week_start: "2026-11-23",
    });
  });
});
