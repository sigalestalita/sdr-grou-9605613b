import { describe, expect, it } from "vitest";
import { notaDaReleitura, notaDeItens, notaDePropostaGerada, notaDeValor } from "./notas-de-valor";

describe("nota só quando o valor muda", () => {
  it("não anota valor igual, inclusive centavos que arredondam igual", () => {
    expect(notaDeValor(63000, 63000)).toBeNull();
    expect(notaDeValor(10, 10.001)).toBeNull();
  });

  it("anota o antes e o depois em reais", () => {
    expect(notaDeValor(10000, 63000)).toBe("Valor alterado: R$ 10.000,00 → R$ 63.000,00");
  });

  it("não anota itens quando nada mudou", () => {
    expect(
      notaDeItens({ antes: 1000, depois: 1000, qtd: 1, linhasMudaram: false, unitarios: [] }),
    ).toBeNull();
  });

  it("anota itens e o valor unitário quando o preço da linha mudou", () => {
    expect(
      notaDeItens({
        antes: 10000,
        depois: 8000,
        qtd: 1,
        linhasMudaram: true,
        unitarios: [{ nome: "Licença PDA", antes: 10000, depois: 8000 }],
      }),
    ).toBe(
      "Itens atualizados (1 item(ns)): R$ 10.000,00 → R$ 8.000,00. Valor unitário: Licença PDA R$ 10.000,00 → R$ 8.000,00",
    );
  });

  it("anota mudança de quantidade sem repetir valor unitário", () => {
    expect(
      notaDeItens({
        antes: 10000,
        depois: 20000,
        qtd: 2,
        linhasMudaram: true,
        unitarios: [{ nome: "Licença PDA", antes: 10000, depois: 10000 }],
      }),
    ).toBe("Itens atualizados (2 item(ns)): R$ 10.000,00 → R$ 20.000,00");
  });
});

describe("nota da releitura do RD", () => {
  it("não anota quando valor e itens continuam iguais", () => {
    expect(notaDaReleitura({ antes: 2455.2, depois: 2455.2, itensMudaram: false })).toBeNull();
  });

  it("junta valor e itens no mesmo texto", () => {
    expect(notaDaReleitura({ antes: 1000, depois: 2455.2, itensMudaram: true })).toBe(
      "Valor/itens atualizados a partir do RD: R$ 1.000,00 → R$ 2.455,20",
    );
  });

  it("separa valor e itens quando só um dos dois mudou", () => {
    expect(notaDaReleitura({ antes: 1000, depois: 800, itensMudaram: false })).toBe(
      "Valor atualizado a partir do RD: R$ 1.000,00 → R$ 800,00",
    );
    expect(notaDaReleitura({ antes: 1000, depois: 1000, itensMudaram: true })).toBe(
      "Itens atualizados a partir do RD (valor permanece R$ 1.000,00)",
    );
  });
});

describe("proposta gerada", () => {
  it("segue o texto das outras notas de proposta", () => {
    expect(notaDePropostaGerada({ numero: 1018, versao: 2, itens: 1, valor: 63000 })).toBe(
      "Proposta nº 1018 gerada (v2, 1 item(ns), R$ 63.000,00)",
    );
  });
});
