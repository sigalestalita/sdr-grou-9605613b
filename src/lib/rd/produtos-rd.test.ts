import { describe, expect, it } from "vitest";
import { totalItem } from "@/lib/catalogo/itens";
import {
  deveImportarItens,
  itensIguais,
  planejarCatalogo,
  resolverItem,
  type ItemProdutoRd,
  type ProdutoConhecido,
} from "./produtos-rd";

const item = (parcial: ItemProdutoRd): ItemProdutoRd => parcial;

describe("rd_product_id no catálogo", () => {
  const inativo: ProdutoConhecido = {
    id: "inativo",
    nome: "Licença PDA 350",
    ativo: false,
    rd_product_id: null,
  };
  const ativo: ProdutoConhecido = {
    id: "ativo",
    nome: "Licenca PDA 350",
    ativo: true,
    rd_product_id: null,
  };

  it("grava o id do RD no produto do mesmo nome e, se houver dois, no ativo", () => {
    const plano = planejarCatalogo(
      [item({ name: "Licença PDA 350", product_id: "rd-350", price: 38100, amount: 1 })],
      [inativo, ativo],
    );
    expect(plano.criar).toEqual([]);
    expect(plano.preencher).toEqual([{ id: "ativo", rd_product_id: "rd-350" }]);
  });

  it("prefere o rd_product_id antes do nome", () => {
    const produtos: ProdutoConhecido[] = [
      { id: "pelo-id", nome: "Outro nome", ativo: false, rd_product_id: "rd-350" },
      ativo,
    ];
    const linha = resolverItem(
      { name: "Licença PDA 350", product_id: "rd-350", price: 38100, quantity: 1, total: 38100 },
      produtos,
    );
    expect(linha).toMatchObject({
      nome: "Licença PDA 350",
      product_id: "pelo-id",
      quantidade: 1,
      valor_unitario: 38100,
      total: 38100,
    });
  });

  it("cria o produto com rd_product_id quando o nome ainda não existe", () => {
    const plano = planejarCatalogo(
      [item({ product: { id: "rd-novo", name: "Workshop PDA" }, price: 1000, quantity: 2 })],
      [ativo],
    );
    expect(plano.preencher).toEqual([]);
    expect(plano.criar).toEqual([{ nome: "Workshop PDA", rd_product_id: "rd-novo" }]);
  });

  it("não troca um rd_product_id que já está gravado", () => {
    const plano = planejarCatalogo(
      [item({ name: "Licenca PDA 350", product_id: "outro-id" })],
      [{ ...ativo, rd_product_id: "rd-350" }],
    );
    expect(plano.preencher).toEqual([]);
    expect(plano.criar).toEqual([]);
  });
});

describe("quantidade e preço do item do RD", () => {
  it("payload v1: amount é a quantidade e price é o valor unitário", () => {
    const linha = resolverItem(
      { name: "Unimed Vale do Sinos", price: 2066.7, amount: 7, total: 14466.9 },
      [],
    );
    expect(linha).toMatchObject({
      nome: "Unimed Vale do Sinos",
      quantidade: 7,
      valor_unitario: 2066.7,
      total: 14466.9,
    });
  });

  it("payload v1: amount_decimal vence amount e aceita string numérica", () => {
    const linha = resolverItem(
      { name: "Hora técnica", price: "200.50", amount: 1, amount_decimal: "2.5", total: "501.25" },
      [],
    );
    expect(linha).toMatchObject({
      quantidade: 2.5,
      valor_unitario: 200.5,
      total: 501.25,
    });
  });

  it("payload v2: quantity, price e total_price", () => {
    const linha = resolverItem(
      { name: "Workshop PDA", price: 1000, quantity: 2, total_price: 2000 },
      [],
    );
    expect(linha).toMatchObject({
      quantidade: 2,
      valor_unitario: 1000,
      total: 2000,
    });
  });

  it("quantity do v2 vence amount, e total vence total_price", () => {
    const linha = resolverItem(
      { name: "Workshop PDA", quantity: 3, amount: 9, price: 10, total: 25, total_price: 30 },
      [],
    );
    expect(linha).toMatchObject({ quantidade: 3, valor_unitario: 10, total: 25 });
  });

  it("sem quantidade, preço e total, cai em 1 × 0", () => {
    const linha = resolverItem({ name: "Sem valores" }, []);
    expect(linha).toMatchObject({ quantidade: 1, valor_unitario: 0, total: 0 });
  });

  it("quantidade inválida vira 1 e amount nunca entra como preço", () => {
    expect(resolverItem({ name: "A", quantity: 0, amount: 4, price: 15 }, [])).toMatchObject({
      quantidade: 1,
      valor_unitario: 15,
      total: 15,
    });
    expect(resolverItem({ name: "A", amount: -2, price: 10 }, [])).toMatchObject({
      quantidade: 1,
      valor_unitario: 10,
      total: 10,
    });
    expect(resolverItem({ name: "A", amount: "x", price: "y" }, [])).toMatchObject({
      quantidade: 1,
      valor_unitario: 0,
      total: 0,
    });
    expect(resolverItem({ name: "A", amount: 7 }, [])).toMatchObject({
      quantidade: 7,
      valor_unitario: 0,
      total: 0,
    });
  });

  it("sem total informado, multiplica quantidade pelo preço", () => {
    const linha = resolverItem({ name: "Licença", amount_decimal: 7, price: 10 }, []);
    expect(linha).toMatchObject({ quantidade: 7, valor_unitario: 10, total: 70 });
  });
});

describe("desconto e recorrência do RD", () => {
  it("percentual: 20% sobre 3 × 1.023 fecha em 2.455,20", () => {
    const linha = resolverItem(
      {
        name: "Pacote Adic. 10 PDA",
        price: 1023,
        amount: 3,
        discount: 20,
        discount_type: "percent",
        recurrence: "spare",
        total: 2455.2,
      },
      [],
    );
    expect(linha).toMatchObject({
      quantidade: 3,
      valor_unitario: 1023,
      desconto_tipo: "pct",
      desconto: 20,
      recorrencia: "unico",
      total: 2455.2,
    });
    expect(totalItem(linha!)).toBe(2455.2);
  });

  it("valor em R$: 8 × 294 menos 624 fecha em 1.728", () => {
    const linha = resolverItem(
      {
        name: "PDA AVULSO",
        price: 294,
        amount: 8,
        discount: 624,
        discount_type: "value",
        recurrence: "spare",
        total: 1728,
      },
      [],
    );
    expect(linha).toMatchObject({ desconto_tipo: "valor", desconto: 624, total: 1728 });
    expect(totalItem(linha!)).toBe(1728);
  });

  it("monthly vira mensal e yearly vira anual", () => {
    expect(
      resolverItem({ name: "Mensal", price: 10, quantity: 1, recurrence: "monthly" }, []),
    ).toMatchObject({ recorrencia: "mensal", desconto: 0 });
    expect(
      resolverItem({ name: "Anual", price: 10, quantity: 1, recurrence: "yearly" }, []),
    ).toMatchObject({ recorrencia: "anual" });
  });

  it("sem tipo de desconto, a diferença até o total do RD vira desconto em R$", () => {
    const linha = resolverItem({ name: "Licença", price: 100, amount: 1, total: 80 }, []);
    expect(linha).toMatchObject({ desconto_tipo: "valor", desconto: 20, total: 80 });
    expect(totalItem(linha!)).toBe(80);
  });

  it("desconto zero não inventa diferença", () => {
    const linha = resolverItem(
      { name: "Licença", price: 132, amount: 5, discount: 0, discount_type: "percent", total: 660 },
      [],
    );
    expect(linha).toMatchObject({ desconto_tipo: "pct", desconto: 0, total: 660 });
    expect(totalItem(linha!)).toBe(660);
  });
});

describe("itens na releitura", () => {
  const base = {
    releitura: true,
    marcarEdicoes: false,
    negocioExiste: true,
    temItensNoRd: true,
  };

  it("reescreve negócio que já tem item, sem proposta do Compass e sem valor manual", () => {
    expect(deveImportarItens({ ...base, temPropostaCompass: false, amountManual: false })).toBe(
      true,
    );
  });

  it("não mexe em proposta do Compass nem em valor manual (caso Roval)", () => {
    expect(deveImportarItens({ ...base, temPropostaCompass: true, amountManual: false })).toBe(
      false,
    );
    expect(deveImportarItens({ ...base, temPropostaCompass: false, amountManual: true })).toBe(
      false,
    );
    expect(deveImportarItens({ ...base, temPropostaCompass: true, amountManual: true })).toBe(
      false,
    );
  });

  it("não regrava na marcação inicial e não apaga quando o RD não tem item", () => {
    expect(deveImportarItens({ ...base, marcarEdicoes: true })).toBe(false);
    expect(deveImportarItens({ ...base, temItensNoRd: false })).toBe(false);
  });

  it("negócio novo continua recebendo os itens fora da releitura", () => {
    expect(
      deveImportarItens({
        releitura: false,
        marcarEdicoes: false,
        negocioExiste: false,
        temItensNoRd: true,
      }),
    ).toBe(true);
  });

  it("linhas iguais não são regravação; desconto diferente é", () => {
    const linha = {
      nome: "Licença",
      product_id: "p1",
      quantidade: 1,
      valor_unitario: 1000,
      desconto_tipo: "pct",
      desconto: 0,
      recorrencia: "unico",
      total: 1000,
    };
    expect(itensIguais([linha], [{ ...linha, valor_unitario: 1000.001 }])).toBe(true);
    expect(itensIguais([linha], [{ ...linha, desconto: 10, total: 900 }])).toBe(false);
    expect(itensIguais([linha], [])).toBe(false);
  });
});
