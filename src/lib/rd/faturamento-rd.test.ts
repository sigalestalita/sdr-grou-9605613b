import { describe, expect, it } from "vitest";
import { faturamentoDoRd } from "./faturamento-rd";

describe("faturamentoDoRd", () => {
  it("leva os campos [ADM] para o negócio", () => {
    expect(
      faturamentoDoRd({
        "[ADM] CNPJ": "07.358.761/0041-56",
        "[ADM] Ordem de Compra:": "4524691431",
        "[ADM] Data de emissão da NF": "13/10/2026",
        "[ADM] Tipo de pagamento": "Depósito",
        "[ADM] Parcelamento": "1x",
        "[ADM] Valor líquido": "R$ 13.200,50",
      }),
    ).toEqual({
      cnpj_faturamento: "07358761004156",
      ordem_compra_numero: "4524691431",
      emissao_prevista_em: "2026-10-13",
      forma_pagamento: "Depósito",
      parcelas: 1,
      valor_liquido: 13200.5,
    });
  });
  it("ignora vazio e CNPJ incompleto; à vista vira 1 parcela", () => {
    expect(faturamentoDoRd({ "[ADM] CNPJ": "0735876", "[ADM] Parcelamento": "À vista" })).toEqual({
      parcelas: 1,
    });
    expect(faturamentoDoRd({})).toEqual({});
  });
});
