import { describe, expect, it } from "vitest";
import { REGRAS_PADRAO, type Cliente, type ItemCalculo } from "./calculo";
import {
  comEscolhaSemImposto,
  impostoDeCadaItem,
  impostoVeioDaCalculadora,
  posicoesSemImposto,
  repartirImposto,
} from "./por-item";

const cliente: Cliente = {
  tipoPessoa: "CNPJ",
  regime: "Lucro Presumido",
  municipio: "Curitiba",
  categoriaEspecialIss: false,
};
const devolutiva: ItemCalculo = {
  nome: "Devolutiva individual",
  classificacao: "treinamento",
  bruto: 19017.01,
};
const licenca: ItemCalculo = { nome: "Licença 30", classificacao: "licenciamento", bruto: 5995 };

describe("imposto de cada item", () => {
  it("a licença fica sem imposto em qualquer ordem da lista", () => {
    expect(impostoDeCadaItem([devolutiva, licenca], cliente, REGRAS_PADRAO)).toEqual([1246.19, 0]);
    expect(impostoDeCadaItem([licenca, devolutiva], cliente, REGRAS_PADRAO)).toEqual([0, 1246.19]);
  });
  it("cliente que não retém: nenhum item com imposto", () => {
    const cpf: Cliente = { ...cliente, tipoPessoa: "CPF", regime: null };
    expect(impostoDeCadaItem([devolutiva, licenca], cpf, REGRAS_PADRAO)).toEqual([0, 0]);
  });
});

describe("repartirImposto", () => {
  it("fecha o total nos centavos", () => {
    const p = repartirImposto(100, [1, 1, 1]) as number[];
    expect(Math.round(p.reduce((s, v) => s + v, 0) * 100)).toBe(10000);
  });
  it("sem item que gere imposto devolve null", () => {
    expect(repartirImposto(100, [0, 0])).toBeNull();
  });
});

describe("escolha sem imposto", () => {
  const calculo = {
    semImposto: [0],
    resultado: { itens: [{ nome: "Certificação" }, { nome: "Devolutiva" }] },
  };
  it("segue o item quando a ordem muda", () => {
    expect(posicoesSemImposto(calculo, ["Devolutiva", "Certificação"])).toEqual([1]);
  });
  it("item retirado some da escolha e não passa para outro", () => {
    expect(posicoesSemImposto(calculo, ["Devolutiva"])).toEqual([]);
  });
  it("nomes repetidos: prefere a mesma posição", () => {
    const c = { semImposto: [1], resultado: { itens: [{ nome: "Aula" }, { nome: "Aula" }] } };
    expect(posicoesSemImposto(c, ["Aula", "Aula"])).toEqual([1]);
  });
  it("marca os itens de agora", () => {
    const r = comEscolhaSemImposto(
      [
        { ...devolutiva, nome: "Devolutiva" },
        { ...devolutiva, nome: "Certificação" },
      ],
      calculo,
    );
    expect(r.map((i) => !!i.semImposto)).toEqual([false, true]);
  });
});

describe("impostoVeioDaCalculadora", () => {
  const calculo = { base: "liquido", cliente, resultado: { impostos: 1246.19 } };
  it("igual ao último cálculo: refaz quando os itens mudam", () => {
    expect(impostoVeioDaCalculadora(calculo, 1246.19)).toBe(true);
  });
  it("escrito à mão, apagado ou sem cálculo: não mexe", () => {
    expect(impostoVeioDaCalculadora(calculo, 1300)).toBe(false);
    expect(impostoVeioDaCalculadora(calculo, null)).toBe(false);
    expect(impostoVeioDaCalculadora(null, 1246.19)).toBe(false);
    expect(impostoVeioDaCalculadora({ ...calculo, base: undefined }, 1246.19)).toBe(false);
  });
});
