import { describe, expect, it } from "vitest";
import {
  assuntoDaVenda,
  cnpjBr,
  dataBr,
  montarEmailDaVenda,
  reais,
  valoresDaVenda,
  type DadosDaVenda,
} from "./email-venda";

const vazio: DadosDaVenda = {
  nome: null,
  empresa: null,
  contatoNome: null,
  contatoEmail: null,
  contatoTelefone: null,
  executivo: null,
  cnpj: null,
  itens: [],
  produtosTexto: null,
  valor: null,
  impostos: null,
  ocSituacao: null,
  ocNumero: null,
  ocAnexoUrl: null,
  emissaoPrevistaEm: null,
  prazoPagamento: null,
  formaPagamento: null,
  parcelas: null,
  rhNome: null,
  rhEmail: null,
  observacao: null,
  cortesia: false,
  fechadoPor: null,
  fechadoEm: null,
};

const cheio: DadosDaVenda = {
  ...vazio,
  nome: "Licença 50 - Acme",
  empresa: "Acme S.A.",
  contatoNome: "Ana Souza",
  contatoEmail: "ana@acme.com",
  contatoTelefone: "51 99999-0000",
  executivo: "Tais",
  cnpj: "12345678000190",
  itens: [
    { nome: "LICENÇA 50", quantidade: 2, total: 2000 },
    { nome: "Capacitação PDA", quantidade: 1, total: 456.1 },
  ],
  valor: 2456.1,
  impostos: 150.5,
  ocSituacao: "numero",
  ocNumero: "OC-778",
  emissaoPrevistaEm: "2026-12-15",
  prazoPagamento: "30 dias",
  formaPagamento: "Boleto",
  parcelas: 3,
  rhNome: "Bia",
  rhEmail: "bia@acme.com",
  observacao: "Emitir em nome da matriz.\nEnviar para o RH.",
  fechadoPor: "Maicon",
  fechadoEm: "2026-12-09T17:00:00.000Z",
};

/** Valor da linha de duas colunas com esse rótulo. */
function valorDe(html: string, rotulo: string): string | undefined {
  return new RegExp(`>${rotulo}</td><td[^>]*>(.*?)</td>`).exec(html)?.[1];
}

describe("formatos", () => {
  it("valores em reais com separador brasileiro", () => {
    expect(reais(2456.1)).toBe("R$ 2.456,10");
    expect(reais(1234567)).toBe("R$ 1.234.567,00");
    expect(reais(0)).toBe("R$ 0,00");
    expect(reais(null)).toBe("—");
  });
  it("datas em dd/mm/aaaa", () => {
    expect(dataBr("2026-12-15")).toBe("15/12/2026");
    // 02h UTC ainda é o dia anterior em São Paulo.
    expect(dataBr("2026-12-10T02:00:00.000Z")).toBe("09/12/2026");
    expect(dataBr(null)).toBe("—");
  });
  it("CNPJ formatado", () => {
    expect(cnpjBr("12345678000190")).toBe("12.345.678/0001-90");
    expect(cnpjBr("")).toBe("—");
  });
  it("líquido é o valor do negócio; bruto soma os impostos salvos", () => {
    expect(valoresDaVenda({ valor: 2456.1, impostos: 150.5, cortesia: false })).toEqual({
      bruto: 2606.6,
      liquido: 2456.1,
    });
    expect(valoresDaVenda({ valor: 1000, impostos: null, cortesia: false })).toEqual({
      bruto: 1000,
      liquido: 1000,
    });
  });
});

describe("montarEmailDaVenda", () => {
  it("assunto leva o nome do negócio", () => {
    expect(montarEmailDaVenda(cheio).assunto).toBe("Nova venda no Compass: Licença 50 - Acme");
  });

  it("mostra os campos preenchidos", () => {
    const { corpoHtml: h } = montarEmailDaVenda(cheio);
    expect(valorDe(h, "CNPJ")).toBe("12.345.678/0001-90");
    expect(valorDe(h, "Contato")).toBe("Ana Souza");
    expect(valorDe(h, "Ordem de compra")).toBe("OC-778");
    expect(valorDe(h, "Data de emissão da NF")).toBe("15/12/2026");
    expect(valorDe(h, "Parcelamento")).toBe("3x");
    expect(valorDe(h, "Contato do RH responsável pelo faturamento")).toBe(
      "Bia &middot; bia@acme.com",
    );
    expect(h).toContain("LICENÇA 50");
    expect(h).toContain("R$ 2.000,00");
    expect(h).toContain("R$ 2.606,60"); // bruto
    expect(h).toContain("R$ 2.456,10"); // líquido
    expect(h).toContain("Fechado por Maicon em 09/12/2026");
    expect(h).toContain("Executivo: Tais");
    expect(h).toContain("Emitir em nome da matriz.<br>Enviar para o RH.");
    expect(h).not.toContain("CORTESIA");
  });

  it("campo vazio aparece como — em vez de sumir", () => {
    const { corpoHtml: h, assunto } = montarEmailDaVenda(vazio);
    for (const rotulo of [
      "Empresa",
      "CNPJ",
      "Contato",
      "E-mail do contato",
      "Telefone do contato",
      "Contato do RH responsável pelo faturamento",
      "Ordem de compra",
      "Data de emissão da NF",
      "Data do pagamento / prazo",
      "Tipo de pagamento",
      "Parcelamento",
    ]) {
      expect(valorDe(h, rotulo), rotulo).toBe("—");
    }
    expect(h).toContain("Fechado por — em —");
    expect(assunto).toBe("Nova venda no Compass: negócio sem nome");
  });

  it("sem itens de catálogo usa o texto de produtos", () => {
    const { corpoHtml: h } = montarEmailDaVenda({ ...vazio, produtosTexto: "PDA avulso" });
    expect(h).toContain("PDA avulso");
  });

  it("ordem de compra conforme a situação", () => {
    expect(
      valorDe(montarEmailDaVenda({ ...vazio, ocSituacao: "nao_tem" }).corpoHtml, "Ordem de compra"),
    ).toBe("Cliente não emite OC");
    const anexo = montarEmailDaVenda({
      ...vazio,
      ocSituacao: "anexo",
      ocAnexoUrl: "https://exemplo.com/oc.pdf?a=1&b=2",
    }).corpoHtml;
    expect(anexo).toContain('href="https://exemplo.com/oc.pdf?a=1&amp;b=2"');
    // Endereço que não é http(s) nunca vira link.
    expect(
      valorDe(
        montarEmailDaVenda({ ...vazio, ocSituacao: "anexo", ocAnexoUrl: "javascript:alert(1)" })
          .corpoHtml,
        "Ordem de compra",
      ),
    ).toBe("—");
  });

  it("escapa o que vem do usuário", () => {
    const mal = '<script>alert("x")</script>';
    const { corpoHtml: h } = montarEmailDaVenda({
      ...cheio,
      nome: mal,
      empresa: mal,
      contatoNome: mal,
      contatoEmail: mal,
      contatoTelefone: mal,
      executivo: mal,
      cnpj: mal,
      itens: [{ nome: mal, quantidade: 1, total: 10 }],
      ocNumero: mal,
      prazoPagamento: mal,
      formaPagamento: mal,
      rhNome: mal,
      rhEmail: mal,
      observacao: mal,
      fechadoPor: mal,
    });
    expect(h).not.toContain("<script");
    expect(h).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  });

  it("cortesia: assunto, selo e valor zerado", () => {
    const e = montarEmailDaVenda({ ...cheio, cortesia: true, valor: 0 });
    expect(e.assunto).toBe("Nova venda no Compass (CORTESIA): Licença 50 - Acme");
    expect(assuntoDaVenda({ nome: "X", cortesia: true })).toBe(
      "Nova venda no Compass (CORTESIA): X",
    );
    expect(e.corpoHtml).toContain("CORTESIA — não emitir nota");
    expect(e.corpoHtml.indexOf("CORTESIA — não emitir nota")).toBeLessThan(
      e.corpoHtml.indexOf("Valor líquido"),
    );
    expect(e.corpoHtml).toContain("R$ 0,00");
  });
});
