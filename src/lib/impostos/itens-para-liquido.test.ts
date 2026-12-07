import { describe, expect, it } from "vitest";
import { calcular, itensParaLiquido, simular, type Cliente } from "@/lib/impostos/calculo";

const presumido: Cliente = {
  tipoPessoa: "CNPJ",
  regime: "Lucro Presumido",
  municipio: "São Paulo",
  categoriaEspecialIss: false,
};

describe("itensParaLiquido", () => {
  it("o valor digitado é o líquido do item: o bruto sobe para cobrir a retenção", () => {
    const [t] = itensParaLiquido(
      [{ nome: "T", classificacao: "treinamento", bruto: 10000 }],
      presumido,
    );
    expect(t.bruto).toBeGreaterThan(10000);
    expect(calcular([t], presumido).liquido).toBeCloseTo(10000, 1);
  });

  it("licença sem retenção não sobe junto com o treinamento", () => {
    const [l, t] = itensParaLiquido(
      [
        { nome: "L", classificacao: "licenciamento", bruto: 3100 },
        { nome: "T", classificacao: "treinamento", bruto: 2000 },
      ],
      presumido,
    );
    expect(l.bruto).toBe(3100);
    expect(calcular([t], presumido).liquido).toBeCloseTo(2000, 1);
  });

  it("no simulador, o líquido final é a soma dos líquidos digitados", () => {
    const base = [
      { nome: "L", classificacao: "licenciamento" as const, bruto: 3100 },
      { nome: "T", classificacao: "treinamento" as const, bruto: 2000 },
    ];
    const r = simular(itensParaLiquido(base, presumido), presumido, {
      modo: "liquido",
      liquidoAlvo: 5100,
    });
    expect(r.liquidoFinal).toBeCloseTo(5100, 1);
    expect(r.bruto).toBeGreaterThan(5100);
  });
});
