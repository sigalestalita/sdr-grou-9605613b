import { describe, expect, it } from "vitest";
import { inicioDoDiaSP } from "@/lib/datas-sp";
import { computeCadence, type CadenceSnapshot } from "./cadence";

const now = new Date("2026-12-02T12:00:00Z");
const vermelho = (n: number): CadenceSnapshot[] =>
  Array.from({ length: n }, (_, i) => ({
    week_start: `2026-${String(9 + Math.floor(i / 4)).padStart(2, "0")}-0${(i % 4) + 1}`,
    signal: "vermelho",
  }));

describe("fase de renovação fica com o comercial", () => {
  it("vermelho a 40 dias da renovação não gera card do CS", () => {
    const p = computeCadence({
      snapshots: vermelho(4),
      renewal: "2027-01-11",
      lastContactAt: null,
      now,
    });
    expect(p.naRenovacao).toBe(true);
    expect(p.due).toBe(false);
    expect(p.urgency).toBe("nenhuma");
  });
  it("contrato de 24 meses no 10º mês continua com o CS (corte é pela renovação)", () => {
    const p = computeCadence({
      snapshots: vermelho(4),
      contractStart: "2026-01-20",
      renewal: "2028-01-20",
      lastContactAt: null,
      now,
    });
    expect(p.naRenovacao).toBeFalsy();
    expect(p.due).toBe(true);
  });
  it("vencida há até 30 dias é do comercial; há mais tempo volta para o CS (data velha)", () => {
    const recente = computeCadence({ snapshots: vermelho(4), renewal: "2026-11-10", now });
    expect(recente.naRenovacao).toBe(true);
    expect(recente.due).toBe(false);
    const velha = computeCadence({ snapshots: vermelho(4), renewal: "2026-05-10", now });
    expect(velha.naRenovacao).toBeFalsy();
  });
  it("vermelho no meio do contrato continua na cadência do CS", () => {
    const p = computeCadence({
      snapshots: vermelho(4),
      renewal: "2027-06-01",
      lastContactAt: null,
      now,
    });
    expect(p.naRenovacao).toBeFalsy();
    expect(p.due).toBe(true);
    expect(p.urgency).not.toBe("nenhuma");
  });
  it("carência de onboarding continua valendo", () => {
    const p = computeCadence({
      snapshots: vermelho(2),
      contractStart: "2026-11-01",
      renewal: "2027-11-01",
      lastContactAt: null,
      now,
    });
    expect(p.inGrace).toBe(true);
    expect(p.due).toBe(false);
  });
});

/** 1ª semana em vermelho: intervalo de 5 dias úteis. Fora da carência e da renovação. */
function prazo(lastContactAt: string | null, agora: string) {
  return computeCadence({
    snapshots: [{ week_start: "2026-11-02", signal: "vermelho" }],
    contractStart: "2025-01-01",
    renewal: "2027-06-01",
    lastContactAt,
    now: new Date(agora),
  });
}

function venceEm(iso: string) {
  return new Date(inicioDoDiaSP(iso)).toISOString();
}

describe("prazo da cadência em dias úteis", () => {
  it("sexta mais 5 dias úteis cai na sexta seguinte, não em dia corrido", () => {
    const p = prazo("2026-12-04T15:00:00Z", "2026-12-11T15:00:00Z");
    expect(p.intervalDays).toBe(5);
    expect(p.dueAt).toBe(venceEm("2026-12-11"));
    expect(p.due).toBe(true);
    expect(p.overdueDays).toBe(0);
  });

  it("20/11 no meio empurra o vencimento para a segunda", () => {
    const p = prazo("2026-11-13T15:00:00Z", "2026-11-20T15:00:00Z");
    expect(p.dueAt).toBe(venceEm("2026-11-23"));
    expect(p.due).toBe(false);
  });

  it("25/12 no meio não conta como dia do intervalo", () => {
    const p = prazo("2026-12-22T15:00:00Z", "2026-12-30T15:00:00Z");
    expect(p.dueAt).toBe(venceEm("2026-12-30"));
    expect(p.overdueDays).toBe(0);
  });

  it("conta o calendário de São Paulo na virada da meia-noite", () => {
    // Quinta 3/12 23h em SP (sexta 02h UTC). Cinco dias úteis vencem na quinta 10/12.
    const antes = prazo("2026-12-04T02:00:00Z", "2026-12-10T02:00:00Z");
    expect(antes.dueAt).toBe(venceEm("2026-12-10"));
    expect(antes.due).toBe(false);
    expect(antes.overdueDays).toBe(-1);

    const noDia = prazo("2026-12-04T02:00:00Z", "2026-12-10T03:00:00Z");
    expect(noDia.due).toBe(true);
    expect(noDia.overdueDays).toBe(0);

    const depois = prazo("2026-12-04T02:00:00Z", "2026-12-11T03:30:00Z");
    expect(depois.due).toBe(true);
    expect(depois.overdueDays).toBe(1);
  });

  it("sem contato anterior o intervalo inteiro já conta como atraso", () => {
    const p = prazo(null, "2026-12-02T15:00:00Z");
    expect(p.due).toBe(true);
    expect(p.overdueDays).toBe(p.intervalDays);
  });
});
