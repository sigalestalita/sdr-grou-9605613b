import { describe, expect, it } from "vitest";
import { faixaDaConsultoria, vencimentoDaConsultoria } from "./consultorias";

const hoje = "2026-12-04";

describe("vencimento da consultoria", () => {
  it("manual vale sempre", () => {
    expect(
      vencimentoDaConsultoria(
        { data: "2025-12-15", origem: "manual" },
        { expConta: "11/12/2026" },
        hoje,
      ),
    ).toEqual({ data: "2025-12-15", origem: "manual" });
  });
  it("data do RD vencida perde para a expiração da conta na sinaleira", () => {
    expect(
      vencimentoDaConsultoria(
        { data: "2025-12-15", origem: "rd" },
        { expConta: "11/12/2026" },
        hoje,
      ),
    ).toEqual({ data: "2026-12-11", origem: "sinaleira" });
  });
  it("sem data na ficha: créditos antes da conta", () => {
    expect(
      vencimentoDaConsultoria(
        { data: null, origem: null },
        { expCreditos: "06/10/2026", expConta: "25/12/2026" },
        hoje,
      ),
    ).toEqual({ data: "2026-10-06", origem: "sinaleira" });
    expect(
      vencimentoDaConsultoria({ data: null, origem: null }, { expConta: "23/10/2027" }, hoje).data,
    ).toBe("2027-10-23");
  });
  it("data vigente da ficha fica", () => {
    expect(
      vencimentoDaConsultoria(
        { data: "2027-03-01", origem: "rd" },
        { expConta: "11/12/2026" },
        hoje,
      ),
    ).toEqual({ data: "2027-03-01", origem: "ficha" });
  });
  it("sem nada", () => {
    expect(vencimentoDaConsultoria({ data: null, origem: null }, null, hoje)).toEqual({
      data: null,
      origem: null,
    });
  });
  it("faixas", () => {
    expect(faixaDaConsultoria(null, hoje)).toBe("sem_data");
    expect(faixaDaConsultoria("2026-12-03", hoje)).toBe("vencida");
    expect(faixaDaConsultoria("2025-12-15", hoje)).toBe("vencida_antiga");
    expect(faixaDaConsultoria("2026-12-04", hoje)).toBe("ate30");
    expect(faixaDaConsultoria("2027-02-01", hoje)).toBe("ate90");
    expect(faixaDaConsultoria("2027-06-01", hoje)).toBe("depois");
  });
});
