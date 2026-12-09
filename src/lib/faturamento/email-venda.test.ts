import { describe, expect, it } from "vitest";
import {
  assuntoEmailVenda,
  htmlEmailVenda,
  linhasEmailVenda,
  type DadosEmailVenda,
} from "./email-venda";

const base: DadosEmailVenda = {
  negocio: "Licença PDA 100 + 30 créditos",
  empresa: "Zurich Santander",
  cnpj: "76590840000132",
  contato: { nome: "Maria Fernanda", email: "mm@zurich.com.mx", telefone: null },
  executivo: "Maicon Pellizzaro",
  registradoPor: "Maicon Pellizzaro",
  itens: [
    { nome: "Licença PDA 100", quantidade: 1 },
    { nome: "Pacote Adicional 10 PDA", quantidade: 3 },
  ],
  valorBruto: 22900,
  valorLiquido: 22900,
  dataVenda: "2026-12-09T13:45:00.000Z",
  ordemCompra: "Invoice",
  emissaoNf: "2026-12-18",
  prazoPagamento: "15 dias após a emissão",
  formaPagamento: "Depósito",
  parcelas: 1,
  recebeNota: { nome: "Maria Fernanda", email: "mm@zurich.com.mx" },
  observacao: "A Fabi enviou a Invoice <b>",
  cortesia: false,
  link: "https://exemplo.invalid/negocio/1",
};

describe("e-mail de nova venda", () => {
  it("tem os campos do e-mail do RD", () => {
    const l = Object.fromEntries(linhasEmailVenda(base));
    expect(l["Nome da empresa"]).toBe("Zurich Santander");
    expect(l["CNPJ"]).toBe("76.590.840/0001-32");
    expect(l["Produto/Serviço vendido"]).toBe("Licença PDA 100, Pacote Adicional 10 PDA");
    expect(l["Quantidade"]).toBe("1, 3");
    expect(l["Parcelamento"]).toBe("1x");
    expect(l["Data de emissão da NF"]).toBe("18/12/2026");
  });
  it("assunto com negócio e empresa, sem repetir", () => {
    expect(assuntoEmailVenda(base)).toBe(
      "Nova venda no Compass: Licença PDA 100 + 30 créditos - Zurich Santander",
    );
    expect(assuntoEmailVenda({ ...base, negocio: "Zurich Santander - PDA" })).toBe(
      "Nova venda no Compass: Zurich Santander - PDA",
    );
  });
  it("escapa o que vem de fora e marca cortesia", () => {
    expect(htmlEmailVenda(base)).not.toContain("<b>");
    const c = htmlEmailVenda({ ...base, cortesia: true, valorBruto: 0 });
    expect(c).toContain("não emitir nota fiscal");
    expect(assuntoEmailVenda({ ...base, cortesia: true })).toMatch(/^Nova cortesia/);
  });
});
