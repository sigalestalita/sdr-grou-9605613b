import { describe, expect, it } from "vitest";
import { contemTodas, ordemDaBusca, padraoDaPalavra, palavrasDaBusca } from "./termos";

describe("busca global", () => {
  it("separa as palavras e tira os curingas", () => {
    expect(palavrasDaBusca("  Milena   Goulart ")).toEqual(["Milena", "Goulart"]);
    expect(palavrasDaBusca("a%b_c, (x)")).toEqual(["b", "c", "x"].filter((p) => p.length >= 2));
    expect(palavrasDaBusca("Gente e Gestão")).toEqual(["Gente", "Gestão"]);
  });
  it("padrão sem acento", () => {
    expect(padraoDaPalavra("Gestão")).toBe("%g_st__%");
  });
  it("nome do meio e ordem trocada não atrapalham; acento também não", () => {
    const nome = "Milena Pimentel Fernandes Goulart";
    expect(contemTodas(nome, ["milena", "goulart"])).toBe(true);
    expect(contemTodas(nome, ["Goulart", "Milena"])).toBe(true);
    expect(contemTodas("PASSIONE GENTE E GESTÃO", ["gente", "gestao"])).toBe(true);
    expect(contemTodas(nome, ["milena", "souza"])).toBe(false);
  });
  it("quem começa com a busca vem antes", () => {
    expect(ordemDaBusca("Caoa", "caoa")).toBeLessThan(ordemDaBusca("Hyundai - CAOA", "caoa"));
  });
});
