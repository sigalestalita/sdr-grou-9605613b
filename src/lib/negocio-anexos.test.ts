import { describe, expect, it } from "vitest";
import { nomeSeguro } from "./negocio-anexos.functions";

describe("nomeSeguro", () => {
  it("tira acento, espaço e barra", () => {
    expect(nomeSeguro("Proposta_Licença PDA 350 - PESA.pdf")).toBe(
      "Proposta_Licenca-PDA-350-PESA.pdf",
    );
    expect(nomeSeguro("../a/b.pdf")).toBe("..-a-b.pdf");
  });
  it("nome vazio vira arquivo", () => {
    expect(nomeSeguro("///")).toBe("arquivo");
  });
});
