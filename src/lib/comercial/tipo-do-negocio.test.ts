import { describe, expect, it } from "vitest";
import { passaNoFiltroDeTipo, tipoDoNegocio } from "./tipo-do-negocio";

describe("tipoDoNegocio", () => {
  it("o funil decide primeiro", () => {
    expect(tipoDoNegocio({ slugDoFunil: "up-sell-recompra", tipoVenda: null })).toBe("upsell");
    expect(tipoDoNegocio({ slugDoFunil: "cross-sell-cliente", tipoVenda: "Recompra" })).toBe(
      "cross_sell",
    );
    expect(tipoDoNegocio({ slugDoFunil: "novos-negocios", tipoVenda: "novos" })).toBe("novo");
    expect(tipoDoNegocio({ slugDoFunil: "indicacao", tipoVenda: "indicacao" })).toBe("novo");
  });
  it("em Novos Negócios, quem já é cliente é carteira", () => {
    expect(tipoDoNegocio({ slugDoFunil: "novos-negocios", tipoVenda: "Recompra" })).toBe("upsell");
    expect(tipoDoNegocio({ slugDoFunil: "novos-negocios", tipoVenda: "upsell" })).toBe("upsell");
    expect(tipoDoNegocio({ slugDoFunil: "novos-negocios", tipoVenda: "Cross sell" })).toBe(
      "cross_sell",
    );
    expect(tipoDoNegocio({ slugDoFunil: "novos-negocios", tipoVenda: "Cliente novo" })).toBe(
      "novo",
    );
  });
  it("sem funil nem tipo é novo", () => {
    expect(tipoDoNegocio({})).toBe("novo");
  });
});

describe("passaNoFiltroDeTipo", () => {
  it("carteira junta up-sell e cross-sell", () => {
    expect(passaNoFiltroDeTipo("upsell", "carteira")).toBe(true);
    expect(passaNoFiltroDeTipo("cross_sell", "carteira")).toBe(true);
    expect(passaNoFiltroDeTipo("novo", "carteira")).toBe(false);
    expect(passaNoFiltroDeTipo("novo", "todos")).toBe(true);
    expect(passaNoFiltroDeTipo("upsell", "cross_sell")).toBe(false);
  });
});
