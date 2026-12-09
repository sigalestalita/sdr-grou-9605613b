import { describe, expect, it } from "vitest";
import { desfechoDaProposta, nomeDeExibicao, tituloDaProposta } from "./titulo";

describe("tituloDaProposta", () => {
  it("junta os itens e deixa legível o que vem em caixa alta", () => {
    expect(tituloDaProposta([{ nome: "LICENÇA 15" }, { nome: "CERTIFICAÇÃO PDA" }])).toBe(
      "Licença 15 + Certificação PDA",
    );
  });
  it("mantém o nome como está quando não é todo maiúsculo, e mostra a quantidade", () => {
    expect(tituloDaProposta([{ nome: "Workshop PDI com o PDA", quantidade: 2 }])).toBe(
      "2× Workshop PDI com o PDA",
    );
  });
  it("mais de 3 itens: os 3 primeiros e quantos faltam", () => {
    expect(
      tituloDaProposta([{ nome: "A" }, { nome: "B" }, { nome: "C" }, { nome: "D" }, { nome: "E" }]),
    ).toBe("A + B + C + 2");
  });
  it("sem itens: reserva", () => {
    expect(tituloDaProposta([], "Licença e Capacitação PDA")).toBe("Licença e Capacitação PDA");
  });
});

describe("desfechoDaProposta", () => {
  it("negócio ganho/perdido marca a versão que valia", () => {
    expect(desfechoDaProposta("enviada", { status: "won" })).toEqual({
      tipo: "ganha",
      motivo: null,
    });
    expect(desfechoDaProposta("visualizada", { status: "lost", lost_reason: "Preço" })).toEqual({
      tipo: "perdida",
      motivo: "Preço",
    });
  });
  it("versão substituída ou cancelada não leva o resultado; aberto não tem", () => {
    expect(desfechoDaProposta("substituida", { status: "won" })).toBe(null);
    expect(desfechoDaProposta("cancelada", { status: "lost" })).toBe(null);
    expect(desfechoDaProposta("enviada", { status: "open" })).toBe(null);
  });
});

describe("nomeDeExibicao", () => {
  it("usa o nome dado à mão e ignora vazio", () => {
    expect(nomeDeExibicao({ nome_exibicao: "  Licença 30 Essor  " })).toBe("Licença 30 Essor");
    expect(nomeDeExibicao({ nome_exibicao: "  " })).toBeNull();
    expect(nomeDeExibicao({})).toBeNull();
    expect(nomeDeExibicao(null)).toBeNull();
  });
});
