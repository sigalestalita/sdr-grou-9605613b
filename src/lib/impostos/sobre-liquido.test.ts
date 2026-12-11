import { describe, expect, it } from "vitest";
import { calcularSobreLiquido, type Cliente } from "./calculo";

const presumido: Cliente = {
  tipoPessoa: "CNPJ",
  regime: "Lucro Presumido",
  municipio: "Caxias do Sul",
  categoriaEspecialIss: false,
};

describe("calcularSobreLiquido", () => {
  it("serviços 10.890 com 6,15% retidos → bruto 11.603,63 (exemplo do ADM)", () => {
    const r = calcularSobreLiquido(
      [{ nome: "Treinamento", classificacao: "treinamento", bruto: 10890 }],
      presumido,
    );
    expect(r.liquido).toBe(10890);
    expect(r.bruto).toBe(11603.63);
    expect(r.impostos).toBe(713.63);
  });
  it("cliente que não retém (CPF): imposto zero, bruto = líquido", () => {
    const r = calcularSobreLiquido(
      [{ nome: "Treinamento", classificacao: "treinamento", bruto: 10890 }],
      { ...presumido, tipoPessoa: "CPF", regime: null },
    );
    expect(r.impostos).toBe(0);
    expect(r.bruto).toBe(10890);
  });
});

describe("item sem imposto (escolha na calculadora)", () => {
  it("só a certificação retém; a licença marcada fica sem imposto", async () => {
    const { calcularSobreLiquido } = await import("./calculo");
    const cliente = {
      tipoPessoa: "CNPJ" as const,
      regime: "Lucro Presumido" as const,
      municipio: "São Paulo",
      categoriaEspecialIss: false,
    };
    const r = calcularSobreLiquido(
      [
        { nome: "LICENÇA 1.000", classificacao: "treinamento", bruto: 57000, semImposto: true },
        { nome: "CERTI PDA IN COMPANY", classificacao: "treinamento", bruto: 12880.1 },
      ],
      cliente,
    );
    expect(r.itens[0].total).toBe(0);
    expect(r.itens[0].bruto).toBe(57000);
    expect(r.itens[1].total).toBeGreaterThan(0);
    // 6,15% sobre o bruto da certificação, por dentro: 12.880,10 ÷ 0,9385, arredondado para cima
    expect(r.itens[1].bruto).toBe(13724.14);
    expect(r.impostos).toBe(844.04);
  });
});
