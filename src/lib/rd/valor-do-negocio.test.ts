import { describe, expect, it } from "vitest";
import { valorDoNegocioRd, valorUnicoRd } from "./valor-do-negocio";

describe("valor único do RD", () => {
  it("zero fica zero e não usa reserva", () => {
    expect(valorUnicoRd(0)).toBe(0);
    expect(valorUnicoRd("0")).toBe(0);
    expect(valorUnicoRd(null)).toBe(0);
    expect(valorUnicoRd("")).toBe(0);
    expect(valorDoNegocioRd({ unico: 0 })).toEqual({ amount: 0, fonte: "unico" });
    expect(valorDoNegocioRd({ unico: null })).toEqual({ amount: 0, fonte: "nenhum" });
  });

  it("guarda o único mesmo quando o total da recorrência é outro", () => {
    expect(valorUnicoRd("1142.7")).toBe(1142.7);
    expect(valorDoNegocioRd({ unico: 600 })).toEqual({ amount: 600, fonte: "unico" });
  });
});
