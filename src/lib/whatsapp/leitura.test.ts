import { describe, expect, it } from "vitest";
import { deveMarcarComoLida, deveRolarParaOFim, estaNoFim } from "./leitura";

describe("deveMarcarComoLida", () => {
  it("só marca com a aba visível, a janela em foco e o fim da conversa na tela", () => {
    expect(deveMarcarComoLida({ visivel: true, focado: true, noFim: true })).toBe(true);
  });

  it("aba em segundo plano não marca, mesmo no fim", () => {
    expect(deveMarcarComoLida({ visivel: false, focado: false, noFim: true })).toBe(false);
    expect(deveMarcarComoLida({ visivel: true, focado: false, noFim: true })).toBe(false);
  });

  it("lendo o histórico não marca", () => {
    expect(deveMarcarComoLida({ visivel: true, focado: true, noFim: false })).toBe(false);
  });
});

describe("estaNoFim", () => {
  it("conversa que cabe na tela está no fim", () => {
    expect(estaNoFim(0, 200, 400)).toBe(true);
  });

  it("folga pequena ainda conta como fim", () => {
    expect(estaNoFim(900, 1000, 80)).toBe(true);
    expect(estaNoFim(100, 1000, 80)).toBe(false);
  });
});

describe("deveRolarParaOFim", () => {
  it("a primeira carga desce, e carregar anteriores não", () => {
    expect(
      deveRolarParaOFim({ primeiraCarga: true, estavaNoFim: false, carregouAnteriores: false }),
    ).toBe(true);
    expect(
      deveRolarParaOFim({ primeiraCarga: false, estavaNoFim: true, carregouAnteriores: true }),
    ).toBe(false);
  });

  it("mensagem nova só desce se a pessoa já estava no fim", () => {
    expect(
      deveRolarParaOFim({ primeiraCarga: false, estavaNoFim: true, carregouAnteriores: false }),
    ).toBe(true);
    expect(
      deveRolarParaOFim({ primeiraCarga: false, estavaNoFim: false, carregouAnteriores: false }),
    ).toBe(false);
  });
});
