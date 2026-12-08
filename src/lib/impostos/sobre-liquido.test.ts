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
