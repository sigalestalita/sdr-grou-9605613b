import { describe, expect, it } from "vitest";
import { podeMudarValorUnitario, precoUnitarioRecusado } from "@/lib/catalogo/preco-unitario";
import {
  aplicarPrecoUnitario,
  diasDeValidade,
  executarCriacao,
  executivoDaProposta,
  herdarCondicoes,
  itemAPartirDoValor,
  itensMudaram,
  ItensNovosSchema,
  lerRascunhoProposta,
  linhasDaPropostaAnterior,
  nomeDoNovoNegocio,
  nomePadraoDoNegocio,
  resolverAjuste,
} from "./fluxo-proposta";

const ITEM = "11111111-1111-4111-8111-111111111111";

describe("item obrigatório ao criar", () => {
  it("recusa negócio novo sem item de catálogo", () => {
    expect(ItensNovosSchema.safeParse([]).success).toBe(false);
    expect(
      ItensNovosSchema.safeParse([
        { product_id: null, nome: "Avulso", quantidade: 1, valor_unitario: 10 },
      ]).success,
    ).toBe(false);
  });

  it("aceita um item do catálogo", () => {
    const r = ItensNovosSchema.safeParse([
      { product_id: ITEM, nome: "Licença PDA", quantidade: 1, valor_unitario: 1000 },
    ]);
    expect(r.success).toBe(true);
  });
});

describe("nome padrão", () => {
  it("junta o primeiro item e a empresa", () => {
    expect(nomePadraoDoNegocio("Licença PDA", "UX Group")).toBe("Licença PDA - UX Group");
  });

  it("usa o padrão quando o nome veio em branco e preserva o que foi digitado", () => {
    expect(nomeDoNovoNegocio("", "Licença PDA", "UX Group")).toBe("Licença PDA - UX Group");
    expect(nomeDoNovoNegocio("  Proposta especial  ", "Licença PDA", "UX Group")).toBe(
      "Proposta especial",
    );
    expect(nomeDoNovoNegocio("", "", "UX Group")).toBe("UX Group");
  });
});

describe("executivo da proposta", () => {
  it("é o dono do negócio, nunca quem clicou em gerar", () => {
    const clicou = "quem-clicou";
    expect(executivoDaProposta({ executivo_user_id: "dono", owner_user_id: "outro" }, clicou)).toBe(
      "dono",
    );
    expect(executivoDaProposta({ executivo_user_id: null, owner_user_id: "dono" }, clicou)).toBe(
      "dono",
    );
    expect(
      executivoDaProposta({ executivo_user_id: null, owner_user_id: null }, clicou),
    ).toBeNull();
    expect(executivoDaProposta({ executivo_user_id: "dono" }, clicou)).not.toBe(clicou);
  });
});

describe("criar e gerar em um passo", () => {
  it("devolve a proposta quando os três passos passam", async () => {
    const r = await executarCriacao({
      criar: async () => ({ dealId: "d1", itensErro: null }),
      gerar: async (dealId) => ({ id: "p", token: "t", numero: 4, dealId }),
    });
    expect(r).toEqual({
      ok: true,
      dealId: "d1",
      proposta: { id: "p", token: "t", numero: 4, dealId: "d1" },
    });
  });

  it("só criar não chama a geração", async () => {
    const r = await executarCriacao({
      criar: async () => ({ dealId: "d1", itensErro: null }),
    });
    expect(r).toEqual({ ok: true, dealId: "d1", proposta: null });
  });

  it("falha nos itens devolve o negócio para a ficha continuar", async () => {
    let gerou = false;
    const r = await executarCriacao({
      criar: async () => ({ dealId: "d1", itensErro: "catálogo fora" }),
      gerar: async () => {
        gerou = true;
        return { id: "p" };
      },
    });
    expect(gerou).toBe(false);
    expect(r).toEqual({ ok: false, dealId: "d1", etapa: "itens", erro: "catálogo fora" });
  });

  it("falha na proposta devolve o negócio com os itens já gravados", async () => {
    const r = await executarCriacao({
      criar: async () => ({ dealId: "d1", itensErro: null }),
      gerar: async () => {
        throw new Error("Modelo não encontrado");
      },
    });
    expect(r).toEqual({
      ok: false,
      dealId: "d1",
      etapa: "proposta",
      erro: "Modelo não encontrado",
    });
  });
});

describe("preço unitário travado", () => {
  it("modal, gerador, item avulso e cópia de proposta usam podeMudarValorUnitario", () => {
    expect(podeMudarValorUnitario({ papeis: ["super_admin"], times: ["comercial"] })).toBe(true);
    expect(podeMudarValorUnitario({ papeis: [], times: ["administrativo"] })).toBe(true);
    expect(podeMudarValorUnitario({ papeis: ["gestao"], times: ["comercial"] })).toBe(false);
    expect(podeMudarValorUnitario({ papeis: ["trainer"], times: ["trainers"] })).toBe(false);
  });

  it("quem não pode alterar não muda o valor digitado", () => {
    expect(aplicarPrecoUnitario(false, 1000, 1)).toBe(1000);
    expect(aplicarPrecoUnitario(true, 1000, 1)).toBe(1);
  });

  it("na criação, preço diferente da tabela é recusado pela mesma regra do salvar itens", () => {
    const tabela = new Map<string, number | null>([[ITEM, 1000]]);
    const fora = precoUnitarioRecusado(
      [{ product_id: ITEM, nome: "Licença PDA", valor_unitario: 1 }],
      [],
      tabela,
    );
    expect(fora).toMatchObject({ nome: "Licença PDA", pedido: 1, esperado: 1000 });
    expect(
      precoUnitarioRecusado(
        [{ product_id: ITEM, nome: "Licença PDA", valor_unitario: 1000 }],
        [],
        tabela,
      ),
    ).toBeNull();
  });
});

describe("negócio que já existe", () => {
  it("herda pagamento e validade da proposta anterior", () => {
    expect(
      herdarCondicoes(
        { pagamento: "30 dias", validadeDias: 15 },
        { pagamento: "À vista", validadeDias: 10 },
      ),
    ).toEqual({ pagamento: "30 dias", validadeDias: 15, herdado: true });
    expect(herdarCondicoes(null, { pagamento: "À vista", validadeDias: 10 }).herdado).toBe(false);
  });

  it("completa modelo e pagamento quando o formulário veio vazio", () => {
    expect(
      resolverAjuste(
        { modeloIds: [], pagamento: "", validadeDias: 10, observacoes: "obs" },
        { modeloIds: ["m1"], pagamento: "28 dias", validadeDias: 20 },
      ),
    ).toEqual({ modeloIds: ["m1"], pagamento: "28 dias", validadeDias: 10, observacoes: "obs" });
  });

  it("avisa quando os itens mudaram desde a versão congelada", () => {
    const atual = [{ nome: "Licença PDA", quantidade: 1, valor_unitario: 1000, total: 1000 }];
    expect(
      itensMudaram(atual, [
        { nome: "Licença PDA", quantidade: 1, valor_unitario: 1000, subtotal: 1000 },
      ]),
    ).toBe(false);
    expect(
      itensMudaram(atual, [
        { nome: "Licença PDA", quantidade: 2, valor_unitario: 1000, subtotal: 2000 },
      ]),
    ).toBe(true);
    expect(itensMudaram(atual, [])).toBe(true);
  });

  it("cria uma linha a partir do valor quando o negócio não tem itens", () => {
    expect(itemAPartirDoValor(0)).toBeNull();
    expect(itemAPartirDoValor(4500)).toMatchObject({
      product_id: null,
      nome: "Valor do negócio",
      quantidade: 1,
      valor_unitario: 4500,
    });
  });

  it("copia a proposta anterior e trava o preço de tabela de quem não pode alterar", () => {
    const mapa = new Map([["licença pda", { id: ITEM, tipo: "produto" as const, preco: 1000 }]]);
    const congelado = [
      {
        nome: "Licença PDA",
        quantidade: 2,
        valor_unitario: 800,
        desconto: 0,
        desconto_rotulo: "10%",
        recorrencia: "Único",
      },
    ];
    expect(linhasDaPropostaAnterior(congelado, mapa, false)[0]).toMatchObject({
      product_id: ITEM,
      valor_unitario: 1000,
      desconto_tipo: "pct",
      desconto: 10,
      quantidade: 2,
    });
    expect(linhasDaPropostaAnterior(congelado, mapa, true)[0]?.valor_unitario).toBe(800);
  });

  it("conta os dias de validade entre a emissão e o vencimento", () => {
    expect(diasDeValidade("2026-12-01", "2026-12-11", 10)).toBe(10);
    expect(diasDeValidade("2026-12-01", null, 7)).toBe(7);
  });
});

describe("rascunho da proposta", () => {
  it("lê o que foi guardado quando a geração falhou e ignora lixo", () => {
    const bruto = JSON.stringify({
      itens: [
        {
          product_id: ITEM,
          nome: "Licença PDA",
          quantidade: 1,
          valor_unitario: 1000,
          tipo: "produto",
          ativo: true,
          desconto_tipo: "pct",
          desconto: 0,
          recorrencia: "unico",
        },
      ],
      modeloIds: ["m1"],
      pagamento: "À vista",
      validadeDias: 10,
      observacoes: "",
      contactId: null,
    });
    expect(lerRascunhoProposta(bruto)?.pagamento).toBe("À vista");
    expect(lerRascunhoProposta("não é json")).toBeNull();
    expect(lerRascunhoProposta(null)).toBeNull();
  });
});
