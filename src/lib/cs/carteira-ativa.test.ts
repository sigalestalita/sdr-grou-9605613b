import { describe, expect, it } from "vitest";
import { cicloForaDaCarteira } from "./carteira-ativa.server";

describe("cicloForaDaCarteira", () => {
  it("tira do Kanban a empresa inativa, lead ou oportunidade", () => {
    expect(cicloForaDaCarteira("inativo")).toBe(true);
    expect(cicloForaDaCarteira("lead")).toBe(true);
    expect(cicloForaDaCarteira("oportunidade")).toBe(true);
  });
  it("mantém cliente e empresa sem ciclo", () => {
    expect(cicloForaDaCarteira("cliente")).toBe(false);
    expect(cicloForaDaCarteira(null)).toBe(false);
  });
});
