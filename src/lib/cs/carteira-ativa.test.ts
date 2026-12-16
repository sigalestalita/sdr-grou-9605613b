import { describe, expect, it } from "vitest";
import {
  cicloForaDaCarteira,
  foraPorProduto,
  renovacaoVencida,
  tipoForaDaCarteira,
} from "./carteira-ativa.server";

describe("tipoForaDaCarteira", () => {
  it("tira do Kanban e da agenda do CS consultoria e pessoa física", () => {
    expect(tipoForaDaCarteira("consultoria")).toBe(true);
    expect(tipoForaDaCarteira("pessoa_fisica")).toBe(true);
  });
  it("mantém empresa e ficha sem tipo", () => {
    expect(tipoForaDaCarteira("empresa")).toBe(false);
    expect(tipoForaDaCarteira(null)).toBe(false);
  });
});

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

describe("renovacaoVencida", () => {
  const hoje = "2026-12-07";
  it("vence quando a leitura mais recente traz data passada", () => {
    expect(
      renovacaoVencida(
        [
          { week_start: "2026-11-30", exp: "03/12/2026" },
          { week_start: "2026-11-16", exp: "03/12/2026" },
        ],
        hoje,
      ),
    ).toBe(true);
  });
  it("renovada: a leitura nova empurra a data para frente", () => {
    expect(
      renovacaoVencida(
        [
          { week_start: "2026-11-16", exp: "03/12/2026" },
          { week_start: "2026-11-30", exp: "03/12/2027" },
        ],
        hoje,
      ),
    ).toBe(false);
  });
  it("sem data (Sicredi, ilimitado) não conta como vencida", () => {
    expect(renovacaoVencida([{ week_start: "2026-11-30", exp: null }], hoje)).toBe(false);
    expect(renovacaoVencida([], hoje)).toBe(false);
  });
});

describe("foraPorProduto", () => {
  it("tira quem só comprou DG, QR ou capacitação e não tem base no PDA", () => {
    expect(foraPorProduto([["DG CRÉDITOS"], ["CAPACITAÇÃO PDA - ONLINE"]], false)).toBe(true);
  });

  it("mantém quem tem base no PDA, mesmo só com capacitação comprada", () => {
    expect(foraPorProduto([["CAPACITAÇÃO PDA - ONLINE"]], true)).toBe(false);
  });

  it("mantém quem comprou licença ou não tem venda nenhuma", () => {
    expect(foraPorProduto([["DG CRÉDITOS"], ["Licença PDA 30"]], false)).toBe(false);
    expect(foraPorProduto([], false)).toBe(false);
  });
});
