import { describe, expect, it } from "vitest";
import { impressaoDaPlanilha, podePularRodada, RODADA_COMPLETA_A_CADA_MS } from "./sheets-rodada";

const agora = Date.parse("2026-12-15T18:00:00Z");
const haPouco = new Date(agora - 5 * 60_000).toISOString();

describe("rodada da planilha de leads", () => {
  it("planilha igual, última rodada ok e recente: pula a leitura da base", () => {
    expect(
      podePularRodada({ sheet_hash: "a", status: "ok", last_full_at: haPouco }, "a", agora),
    ).toBe(true);
  });
  it("planilha mudou, rodada com erro ou rodada completa antiga: não pula", () => {
    expect(
      podePularRodada({ sheet_hash: "a", status: "ok", last_full_at: haPouco }, "b", agora),
    ).toBe(false);
    expect(
      podePularRodada({ sheet_hash: "a", status: "partial", last_full_at: haPouco }, "a", agora),
    ).toBe(false);
    const antiga = new Date(agora - RODADA_COMPLETA_A_CADA_MS - 1).toISOString();
    expect(
      podePularRodada({ sheet_hash: "a", status: "ok", last_full_at: antiga }, "a", agora),
    ).toBe(false);
    expect(podePularRodada({ sheet_hash: "a", status: "ok" }, "a", agora)).toBe(false);
    expect(podePularRodada(null, "a", agora)).toBe(false);
  });
  it("a impressão muda com uma linha nova e é estável para o mesmo conteúdo", async () => {
    const base = [{ row: ["1", "ana@x.com"] }, { row: ["2", "bia@y.com"] }];
    const igual = await impressaoDaPlanilha(base.map((r) => ({ ...r })));
    expect(await impressaoDaPlanilha(base)).toBe(igual);
    expect(await impressaoDaPlanilha([...base, { row: ["3", "caio@z.com"] }])).not.toBe(igual);
  });
});
