import { describe, expect, it } from "vitest";
import { ehErroDeJanela, ordemDasContas } from "./conta-de-resposta";

describe("ordemDasContas", () => {
  it("janela aberta: primeiro o número em que o lead respondeu", () => {
    expect(
      ordemDasContas({
        daUltimaResposta: "grou",
        daConversa: "lisi",
        padrao: "grou",
        janelaAberta: true,
      }),
    ).toEqual(["grou", "lisi"]);
  });
  it("resposta antiga sem número gravado: conversa e depois o padrão", () => {
    expect(
      ordemDasContas({
        daUltimaResposta: null,
        daConversa: "lisi",
        padrao: "grou",
        janelaAberta: true,
      }),
    ).toEqual(["lisi", "grou"]);
  });
  it("janela fechada: só o número da conversa", () => {
    expect(
      ordemDasContas({
        daUltimaResposta: "grou",
        daConversa: "lisi",
        padrao: "grou",
        janelaAberta: false,
      }),
    ).toEqual(["lisi"]);
  });
});

describe("ehErroDeJanela", () => {
  it("reconhece o erro da Meta", () => {
    expect(ehErroDeJanela("Re-engagement message")).toBe(true);
    expect(ehErroDeJanela("(#131047) Message failed")).toBe(true);
    expect(ehErroDeJanela("Invalid parameter")).toBe(false);
  });
});
