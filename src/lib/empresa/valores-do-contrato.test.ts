import { describe, expect, it } from "vitest";
import { formatarValorContrato, valoresDoContrato } from "./valores-do-contrato";

describe("valores do contrato", () => {
  it("empresa sem negócios: os dois totais são R$ 0", () => {
    const t = valoresDoContrato([]);
    expect(t).toEqual({ vendido: 0, propostas: 0 });
    expect(formatarValorContrato(t.vendido)).toBe("R$ 0,00");
    expect(formatarValorContrato(t.propostas)).toBe("R$ 0,00");
  });

  it("vendido soma só ganhos com valor; propostas soma todos os status", () => {
    const t = valoresDoContrato([
      { status: "won", valor: 10_000 },
      { status: "won", valor: 2500.5 },
      { status: "won", valor: 0 },
      { status: "won", valor: null },
      { status: "open", valor: 4000 },
      { status: "open", valor: null },
      { status: "lost", valor: 1500 },
      { status: "lost", valor: 0 },
    ]);
    expect(t.vendido).toBe(12_500.5);
    expect(t.propostas).toBe(18_000.5);
    expect(formatarValorContrato(t.vendido)).toBe("R$ 12.500,50");
    expect(formatarValorContrato(t.propostas)).toBe("R$ 18.000,50");
  });

  it("aceita o amount numérico que o banco devolve como texto", () => {
    const t = valoresDoContrato([
      { status: "won", valor: "1500.25" },
      { status: "open", valor: "250" },
      { status: "lost", valor: "" },
    ]);
    expect(t.vendido).toBe(1500.25);
    expect(t.propostas).toBe(1750.25);
  });

  it("negócio arquivado não entra em nenhum total", () => {
    const t = valoresDoContrato([
      { status: "won", valor: 1879, arquivado: "2026-12-07T00:00:00Z" },
      { status: "won", valor: 500 },
      { status: "open", valor: 100, arquivado: true },
    ]);
    expect(t).toEqual({ vendido: 500, propostas: 500 });
  });

  it("negócio de exemplo não entra em nenhum total", () => {
    const t = valoresDoContrato([
      { status: "won", valor: 9000, exemplo: true },
      { status: "lost", valor: 1000, exemplo: true },
      { status: "won", valor: 500, exemplo: false },
    ]);
    expect(t).toEqual({ vendido: 500, propostas: 500 });
  });
});
