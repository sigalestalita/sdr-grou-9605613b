import { describe, expect, it } from "vitest";
import { camposAlterados } from "./editar-dados-do-lead";

const lead = {
  name: "Leia Morooka",
  position: null,
  company_name: "Rumolog",
  email: "leia@rumolog.com",
  phone: null,
};

describe("camposAlterados", () => {
  it("manda só o que mudou, com o texto aparado", () => {
    expect(
      camposAlterados(lead, { ...lead, position: " Gerente de RH ", phone: "11999990000" }),
    ).toEqual({ position: "Gerente de RH", phone: "11999990000" });
  });

  it("nada mudou: espaços e vazio no lugar de nulo não contam", () => {
    expect(camposAlterados(lead, { ...lead, position: "", name: "Leia Morooka " })).toEqual({});
  });

  it("apagar um campo manda vazio", () => {
    expect(camposAlterados(lead, { ...lead, email: "" })).toEqual({ email: "" });
  });
});
