import { describe, expect, it } from "vitest";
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
  it("10º mês do contrato (dia 305+) também sai, mesmo com renovação longe", () => {
    const p = computeCadence({
      snapshots: vermelho(4),
      contractStart: "2026-01-20",
      renewal: "2027-06-20",
      lastContactAt: null,
      now,
    });
    expect(p.naRenovacao).toBe(true);
    expect(p.due).toBe(false);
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
