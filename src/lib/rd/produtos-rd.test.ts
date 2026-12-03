import { describe, expect, it } from "vitest";
import {
  deveImportarItens,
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

describe("itens na releitura", () => {
  it("importa quando o negócio existe e ainda não tem item", () => {
    expect(
      deveImportarItens({
        releitura: true,
        marcarEdicoes: false,
        negocioExiste: true,
        compassTemItens: false,
        temItensNoRd: true,
      }),
    ).toBe(true);
  });

  it("não regrava negócio que já tem item, nem a marcação inicial", () => {
    expect(
      deveImportarItens({
        releitura: true,
        marcarEdicoes: false,
        negocioExiste: true,
        compassTemItens: true,
        temItensNoRd: true,
      }),
    ).toBe(false);
    expect(
      deveImportarItens({
        releitura: true,
        marcarEdicoes: true,
        negocioExiste: true,
        compassTemItens: false,
        temItensNoRd: true,
      }),
    ).toBe(false);
  });

  it("negócio novo continua recebendo os itens fora da releitura", () => {
    expect(
      deveImportarItens({
        releitura: false,
        marcarEdicoes: false,
        negocioExiste: false,
        compassTemItens: false,
        temItensNoRd: true,
      }),
    ).toBe(true);
  });
});
