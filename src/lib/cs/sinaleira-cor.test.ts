import { describe, expect, it } from "vitest";
import { corFinalDaSinaleira } from "./sinaleira-cor";

const hoje = "2026-12-15";
const base = { desabilitada: false, expConta: "2027-06-01", expCreditos: "2027-06-01", hoje };

describe("corFinalDaSinaleira", () => {
  it("saldo zerado com conta válida fica verde", () => {
    expect(corFinalDaSinaleira({ ...base, daPlanilha: "preto" })).toBe("verde");
  });
  it("preto só quando expirou (conta, créditos ou desabilitada)", () => {
    expect(corFinalDaSinaleira({ ...base, daPlanilha: "verde", expConta: "2026-12-01" })).toBe(
      "preto",
    );
    expect(corFinalDaSinaleira({ ...base, daPlanilha: "preto", expCreditos: "2026-11-30" })).toBe(
      "preto",
    );
    expect(corFinalDaSinaleira({ ...base, daPlanilha: "amarelo", desabilitada: true })).toBe(
      "preto",
    );
  });
  it("as outras cores seguem a planilha", () => {
    expect(corFinalDaSinaleira({ ...base, daPlanilha: "vermelho" })).toBe("vermelho");
    expect(corFinalDaSinaleira({ ...base, daPlanilha: "azul", expConta: null })).toBe("azul");
  });
});
