import { describe, expect, it } from "vitest";
import { ordenarLinhas } from "./ordenar";

describe("ordenarLinhas", () => {
  const linhas = [
    { id: "1", nome: "zeta", valor: 10 },
    { id: "2", nome: "alfa", valor: null },
    { id: "3", nome: "beta", valor: 2 },
  ];

  it("ordena texto e número, e manda o vazio para o fim", () => {
    expect(ordenarLinhas(linhas, (r) => r.nome, "asc").map((r) => r.id)).toEqual(["2", "3", "1"]);
    expect(ordenarLinhas(linhas, (r) => r.valor, "desc").map((r) => r.id)).toEqual(["1", "3", "2"]);
  });
});
