import { describe, expect, it } from "vitest";
import {
  composicaoIgual,
  mudancasDePrecoUnitario,
  podeMudarValorUnitario,
  precoUnitarioRecusado,
  type LinhaSalva,
} from "./preco-unitario";

describe("quem pode mudar o valor unitário", () => {
  it("admin muda mesmo fora do time Administrativo", () => {
    expect(podeMudarValorUnitario({ papeis: ["super_admin"], times: ["comercial"] })).toBe(true);
    expect(podeMudarValorUnitario({ papeis: ["super_admin"], times: [] })).toBe(true);
  });

  it("membro do time Administrativo muda, qualquer acesso", () => {
    expect(podeMudarValorUnitario({ papeis: ["trainer"], times: ["administrativo"] })).toBe(true);
    expect(podeMudarValorUnitario({ papeis: [], times: ["administrativo"] })).toBe(true);
  });

  it("gestão, executivo e o time Trainers não mudam", () => {
    expect(podeMudarValorUnitario({ papeis: ["gestao"], times: ["comercial"] })).toBe(false);
    expect(podeMudarValorUnitario({ papeis: ["gestao"], times: ["cs"] })).toBe(false);
    expect(podeMudarValorUnitario({ papeis: ["executivo"], times: ["comercial"] })).toBe(false);
    expect(podeMudarValorUnitario({ papeis: ["trainer"], times: ["trainers"] })).toBe(false);
    expect(podeMudarValorUnitario({ papeis: [], times: [] })).toBe(false);
  });
});

const tabela = new Map<string, number | null>([
  ["licenca", 10000],
  ["hora", null],
]);

const linha = (
  parcial: Partial<LinhaSalva> & Pick<LinhaSalva, "nome" | "valor_unitario">,
): LinhaSalva => ({
  product_id: null,
  quantidade: 1,
  desconto_tipo: "pct",
  desconto: 0,
  recorrencia: "unico",
  ...parcial,
});

describe("valor unitário travado no preço de tabela", () => {
  it("aceita item novo no preço de tabela e quantidade diferente", () => {
    expect(
      precoUnitarioRecusado(
        [{ product_id: "licenca", nome: "Licença", valor_unitario: 10000 }],
        [],
        tabela,
      ),
    ).toBeNull();
  });

  it("recusa valor unitário diferente da tabela", () => {
    expect(
      precoUnitarioRecusado(
        [{ product_id: "licenca", nome: "Licença", valor_unitario: 8000 }],
        [],
        tabela,
      ),
    ).toEqual({ nome: "Licença", pedido: 8000, esperado: 10000 });
  });

  it("mantém o preço que a linha já tinha e recusa trocá-lo", () => {
    const atual = [{ product_id: "licenca", nome: "Licença", valor_unitario: 8000 }];
    expect(
      precoUnitarioRecusado(
        [{ product_id: "licenca", nome: "Licença", valor_unitario: 8000 }],
        atual,
        tabela,
      ),
    ).toBeNull();
    expect(
      precoUnitarioRecusado(
        [{ product_id: "licenca", nome: "Licença", valor_unitario: 7500 }],
        atual,
        tabela,
      ),
    ).toEqual({ nome: "Licença", pedido: 7500, esperado: 10000 });
  });

  it("não usa o preço especial de uma linha para justificar duas", () => {
    const atual = [{ product_id: "licenca", nome: "Licença", valor_unitario: 8000 }];
    expect(
      precoUnitarioRecusado(
        [
          { product_id: "licenca", nome: "Licença", valor_unitario: 8000 },
          { product_id: "licenca", nome: "Licença", valor_unitario: 8000 },
        ],
        atual,
        tabela,
      ),
    ).toEqual({ nome: "Licença", pedido: 8000, esperado: 10000 });
  });

  it("preço de tabela vazio vale zero; item fora do catálogo não ganha preço novo", () => {
    expect(
      precoUnitarioRecusado([{ product_id: "hora", nome: "Hora", valor_unitario: 0 }], [], tabela),
    ).toBeNull();
    expect(
      precoUnitarioRecusado(
        [{ product_id: null, nome: "Avulso", valor_unitario: 500 }],
        [],
        tabela,
      ),
    ).toEqual({ nome: "Avulso", pedido: 500, esperado: 0 });
  });
});

describe("nota de quem pode alterar o preço", () => {
  it("só lista a linha cujo valor unitário mudou", () => {
    const atuais = [
      { product_id: "licenca", nome: "Licença", valor_unitario: 10000 },
      { product_id: "hora", nome: "Hora", valor_unitario: 200 },
    ];
    expect(
      mudancasDePrecoUnitario(atuais, [
        { product_id: "licenca", nome: "Licença", valor_unitario: 9000 },
        { product_id: "hora", nome: "Hora", valor_unitario: 200 },
      ]),
    ).toEqual([{ nome: "Licença", antes: 10000, depois: 9000 }]);
  });

  it("item novo não é troca de preço", () => {
    expect(
      mudancasDePrecoUnitario(
        [],
        [{ product_id: "licenca", nome: "Licença", valor_unitario: 9000 }],
      ),
    ).toEqual([]);
  });
});

describe("composição igual não gera gravação", () => {
  it("ignora diferença que não muda centavos nem quantidade", () => {
    const a = linha({
      product_id: "licenca",
      nome: "Licença",
      valor_unitario: 10000,
      quantidade: 2,
    });
    expect(composicaoIgual([a], [{ ...a, valor_unitario: 10000.001 }])).toBe(true);
  });

  it("quantidade, desconto e preço contam como mudança", () => {
    const a = linha({ product_id: "licenca", nome: "Licença", valor_unitario: 10000 });
    expect(composicaoIgual([a], [{ ...a, quantidade: 2 }])).toBe(false);
    expect(composicaoIgual([a], [{ ...a, desconto: 10 }])).toBe(false);
    expect(composicaoIgual([a], [{ ...a, valor_unitario: 9000 }])).toBe(false);
  });
});
