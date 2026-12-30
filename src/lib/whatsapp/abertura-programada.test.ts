import { describe, expect, it } from "vitest";
import { ehDoPeriodo, estaNaHora, lerAberturaProgramada } from "./abertura-programada";

const p = lerAberturaProgramada({
  de: "2026-12-22T21:00:00Z",
  ate: "2026-12-30T03:00:00Z",
  em: "2026-12-30T12:00:00Z",
});

describe("abertura programada", () => {
  it("sem configuração ou com data inválida não muda nada", () => {
    expect(lerAberturaProgramada(null)).toBeNull();
    expect(lerAberturaProgramada({ de: "x", ate: "y", em: "z" })).toBeNull();
    expect(ehDoPeriodo(null, "2026-12-29T18:00:00Z")).toBe(false);
    expect(estaNaHora(null, Date.now())).toBe(false);
  });

  it("segura só quem converteu no período", () => {
    expect(ehDoPeriodo(p, "2026-12-29T18:18:43.000Z")).toBe(true);
    expect(ehDoPeriodo(p, "2026-12-30T03:00:00Z")).toBe(false);
    expect(ehDoPeriodo(p, "2026-12-22T18:03:17Z")).toBe(false);
  });

  it("libera às 9h de Brasília e vale por 24h", () => {
    expect(estaNaHora(p, Date.parse("2026-12-30T08:59:59-03:00"))).toBe(false);
    expect(estaNaHora(p, Date.parse("2026-12-30T09:00:00-03:00"))).toBe(true);
    expect(estaNaHora(p, Date.parse("2026-12-31T09:00:00-03:00"))).toBe(false);
  });
});
