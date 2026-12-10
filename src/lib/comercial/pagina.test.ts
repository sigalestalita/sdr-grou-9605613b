import { describe, expect, it } from "vitest";
import { acrescentarPorId } from "./pagina";

describe("acrescentarPorId", () => {
  it("não soma duas vezes a linha que a virada de página repetiu", () => {
    const out: Array<{ id: string; amount: number }> = [];
    const vistos = new Set<string>();
    acrescentarPorId(out, vistos, [
      { id: "a", amount: 10000 },
      { id: "unicred", amount: 60000 },
    ]);
    acrescentarPorId(out, vistos, [
      { id: "unicred", amount: 60000 },
      { id: "fiergs", amount: 9865.8 },
    ]);
    expect(out.map((r) => r.id)).toEqual(["a", "unicred", "fiergs"]);
    expect(out.reduce((s, r) => s + r.amount, 0)).toBe(79865.8);
  });
});
