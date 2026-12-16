import { describe, expect, it } from "vitest";
import {
  alinharCreditos,
  alinharNomes,
  nomeParaCliente,
  aplicarBrutosDoCalculo,
  type ConteudoProposta,
  valorPorCredito,
  creditosDoItem,
  blocos,
  juntarSecoes,
  modelosDosItens,
  montarConteudo,
  trechos,
  trocarVariaveis,
  variaveisDesconhecidas,
  type ModeloTexto,
  valoresDosItens,
  valorDaProposta,
  moedaBr,
} from "./render";
import { descontoItem, totalItem } from "@/lib/catalogo/itens";

const licenca: ModeloTexto = {
  id: "m1",
  nome: "Licença PDA",
  versao: 2,
  cor: "#f08a24",
  titulo: "Proposta Comercial",
  introducao: "A/C: {{contato.nome}} | {{empresa.nome}}",
  condicoes: "Forma de pagamento: {{pagamento}}\nValidade da proposta: {{validade}}",
  secoes: [
    { titulo: "Objeto e Recursos", corpo: "Licença do PDA." },
    {
      titulo: "Termos de compra",
      corpo: "- Reajuste IPCA\n- Impostos retidos\n- Rescisão sem devolução",
    },
  ],
  rodape: "DADOS GROU\nCódigo NFS-e: 1.05",
  codigo_nfse: "1.05",
};
const capacitacao: ModeloTexto = {
  ...licenca,
  id: "m2",
  nome: "Capacitação PDA",
  versao: 1,
  secoes: [
    { titulo: "Objeto e Recursos", corpo: "Certificação PDA, 9 horas." },
    { titulo: "Termos de compra", corpo: "- Reajuste IPCA\n- Impostos retidos\n- Multa de 25%" },
  ],
  rodape: "DADOS GROU\nCódigo NFS-e: 1.07",
  codigo_nfse: "1.07",
};

describe("desconto do item", () => {
  it("em % e em R$, nunca maior que o bruto", () => {
    expect(
      descontoItem({ quantidade: 2, valor_unitario: 100, desconto_tipo: "pct", desconto: 10 }),
    ).toBe(20);
    expect(
      descontoItem({ quantidade: 1, valor_unitario: 100, desconto_tipo: "valor", desconto: 30 }),
    ).toBe(30);
    expect(
      descontoItem({ quantidade: 1, valor_unitario: 100, desconto_tipo: "valor", desconto: 500 }),
    ).toBe(100);
    expect(
      descontoItem({ quantidade: 1, valor_unitario: 100, desconto_tipo: "pct", desconto: 150 }),
    ).toBe(100);
    expect(totalItem({ quantidade: 3, valor_unitario: 10 })).toBe(30);
  });
});

describe("variáveis", () => {
  it("troca as conhecidas e deixa as desconhecidas à vista", () => {
    expect(trocarVariaveis("Oi {{contato.nome}}, {{xpto}}", { "contato.nome": "Ana" })).toBe(
      "Oi Ana, {{xpto}}",
    );
    expect(variaveisDesconhecidas("{{empresa.nome}} {{empresa.nomee}}")).toEqual(["empresa.nomee"]);
  });
});

describe("montarConteudo", () => {
  const dados = {
    hoje: "2026-11-03",
    validadeDias: 10,
    pagamento: "Em até 2x sem juros",
    observacoes: "",
    impostos: 100,
    negocio: "Acme 2026",
    cliente: { empresa: "Acme", contato: "Ana", cargo: "RH", cnpj: null },
    executivo: { nome: "Talita", email: "t@grou" },
    itens: [
      {
        nome: "Licença PDA 15",
        quantidade: 1,
        valor_unitario: 3100,
        desconto_tipo: "pct" as const,
        desconto: 10,
        recorrencia: "unico" as const,
      },
      { nome: "Certificação PDA", quantidade: 1, valor_unitario: 1758 },
    ],
  };

  it("proposta de opções: marca sem total e troca as variáveis de valor", () => {
    const c = montarConteudo([licenca], { ...dados, semTotal: true });
    expect(c.semTotal).toBe(true);
    expect(valorDaProposta(c)).toBe("opções para escolha");
    expect(valorDaProposta(montarConteudo([licenca], dados))).toBe(moedaBr(4548));
  });

  it("nome e descrição que o cliente vê: guarda no item sem mexer no nome do catálogo", () => {
    const c = montarConteudo([licenca], {
      ...dados,
      nomesItens: [
        null,
        { nome: "Certificação PDA", rotulo: " Formação de analistas ", descricao: "Turma de 16h" },
      ],
    });
    expect(c.itens[0].rotulo).toBeUndefined();
    expect(nomeParaCliente(c.itens[0])).toBe("Licença PDA 15");
    expect(c.itens[1].nome).toBe("Certificação PDA");
    expect(nomeParaCliente(c.itens[1])).toBe("Formação de analistas");
    expect(c.itens[1].descricao).toBe("Turma de 16h");
    expect(c.nomesEditados).toEqual([
      { nome: "Certificação PDA", rotulo: "Formação de analistas", descricao: "Turma de 16h" },
    ]);
    // Sem nada editado, o conteúdo não ganha a chave.
    expect(montarConteudo([licenca], dados).nomesEditados).toBeUndefined();
  });

  it("alinharNomes: segue o item pelo nome do catálogo e ignora texto vazio ou igual", () => {
    const editados = [
      { nome: "FF PREMIUM", rotulo: "Coaching Executivo", descricao: null },
      { nome: "Licença PDA 15", rotulo: "licença pda 15", descricao: "  " },
    ];
    // A ordem dos itens mudou: o nome editado acompanha o produto.
    expect(alinharNomes(["Licença PDA 15", "FF PREMIUM"], editados)).toEqual([
      null,
      { nome: "FF PREMIUM", rotulo: "Coaching Executivo", descricao: null },
    ]);
    // Item que saiu da proposta leva o nome editado junto.
    expect(alinharNomes(["Certificação PDA"], editados)).toEqual([null]);
  });

  it("congela valores, variáveis e totais", () => {
    const c = montarConteudo([licenca], dados);
    expect(c.introducao).toBe("A/C: Ana | Acme");
    expect(c.condicoes).toContain("Em até 2x sem juros");
    expect(c.condicoes).toContain("13/11/2026 (10 dias)");
    expect(c.validadeAte).toBe("2026-11-13");
    expect(c.itens[0]).toMatchObject({ desconto: 310, desconto_rotulo: "10%", subtotal: 2790 });
    expect(c.totais).toEqual({
      bruto: 4858,
      desconto: 310,
      total: 4548,
      impostos: 100,
      // Desde 08/12/2026: líquido = serviços; bruto = serviços + impostos.
      final: 4548,
      comImpostos: 4648,
      impostosSomados: true,
    });
  });

  it("junta dois modelos sem repetir cláusula", () => {
    const c = montarConteudo([licenca, capacitacao], dados);
    expect(c.secoes.map((s) => s.titulo)).toEqual(["Objeto e Recursos", "Termos de compra"]);
    const termos = c.secoes[1].corpo;
    expect(termos.match(/Reajuste IPCA/g)).toHaveLength(1);
    expect(termos).toContain("Rescisão sem devolução");
    expect(termos).toContain("Multa de 25%");
    expect(c.rodape).toContain("1.05");
    expect(c.rodape).toContain("1.07");
    expect(c.rodape.match(/DADOS GROU/g)).toHaveLength(1);
    expect(c.codigosNfse).toEqual(["1.05", "1.07"]);
  });

  it("modelo dos itens, ou o padrão", () => {
    expect(modelosDosItens(["a", null, "b", "a"], "p")).toEqual(["a", "b"]);
    expect(modelosDosItens([null], "p")).toEqual(["p"]);
    expect(
      juntarSecoes([[{ titulo: "A", corpo: "x" }], [{ titulo: "a", corpo: "y" }]]),
    ).toHaveLength(1);
  });
});

describe("markdown simples", () => {
  it("títulos, listas e parágrafos", () => {
    const b = blocos("## Termos\n- um\n  continua\n- dois\n\nTexto **forte** em https://x.com/a");
    expect(b[0]).toEqual({ t: "h", texto: "Termos" });
    expect(b[1]).toEqual({ t: "ul", itens: ["um\ncontinua", "dois"] });
    expect(b[2].t).toBe("p");
    expect(trechos("Texto **forte** em https://x.com/a")).toEqual([
      { t: "txt", v: "Texto " },
      { t: "b", v: "forte" },
      { t: "txt", v: " em " },
      { t: "link", v: "https://x.com/a" },
    ]);
  });
});

describe("creditosDoItem", () => {
  it("lê os créditos pelo nome do produto", () => {
    expect(creditosDoItem("LICENÇA 50")).toBe(50);
    expect(creditosDoItem("Licença PDA 90.000")).toBe(90000);
    expect(creditosDoItem("LICENÇA OURO (50 créditos)")).toBe(50);
    expect(creditosDoItem("Pacote Adicional 10 PDA - Licença PDA 15")).toBe(10);
    expect(creditosDoItem("Pacote Adic. 10 PDA - Licença Prata (15)")).toBe(10);
    expect(creditosDoItem("Recarga 20", 2)).toBe(40);
  });
  it("faixa ou item sem número não mostra crédito", () => {
    expect(creditosDoItem("LICENÇA BRONZE (05 A 09)")).toBeNull();
    expect(creditosDoItem("CERTIFICAÇÃO PDA")).toBeNull();
    expect(creditosDoItem("DG CRÉDITOS (1 A 1.000)")).toBeNull();
  });
});

describe("créditos da tabela 2026 e editados", () => {
  it("lê pacote 10, Diamante e Partner sem número", () => {
    expect(creditosDoItem("PACOTE 10 - LIC. 50")).toBe(10);
    expect(creditosDoItem("PACOTE 10 - LIC. DIAMANTE 350")).toBe(10);
    expect(creditosDoItem("LICENÇA DIAMANTE 350")).toBe(350);
    expect(creditosDoItem("LICENÇA PRATA")).toBe(15);
    expect(creditosDoItem("LICENÇA OURO")).toBe(50);
    expect(creditosDoItem("LICENÇA BRONZE")).toBeNull();
  });
  it("casa o editado pelo nome e usa o valor escrito à mão", () => {
    const ed = alinharCreditos(
      ["LICENÇA 50", "CERTIFICAÇÃO PDA"],
      [null, { nome: "LICENÇA 50", creditos: 60, valorCredito: 150 }],
    );
    expect(ed[0]).toEqual({ nome: "LICENÇA 50", creditos: 60, valorCredito: 150 });
    expect(ed[1]).toBeNull();
    expect(valorPorCredito({ subtotal: 9702, creditos: 50 })).toBeCloseTo(194.04);
    expect(valorPorCredito({ subtotal: 9702, creditos: 50, valor_credito: 150 })).toBe(150);
  });
});

describe("valoresDosItens", () => {
  it("proposta antiga: reparte os impostos retidos e fecha no total líquido", () => {
    const r = valoresDosItens({
      itens: [
        { quantidade: 1, subtotal: 9702 },
        { quantidade: 3, subtotal: 3000 },
      ],
      totais: { bruto: 12702, desconto: 0, total: 12702, impostos: 1302, final: 11400 },
    });
    expect(r[0].liquido + r[1].liquido).toBeCloseTo(11400, 2);
    expect(r[0].liquido).toBeCloseTo(8707.51, 2);
    expect(r[1].liquidoUnit).toBeCloseTo(897.5, 2);
    expect(r[0].bruto).toBe(9702);
  });
  it("proposta nova: líquido é o serviço e o bruto soma os impostos", () => {
    const r = valoresDosItens({
      itens: [{ quantidade: 1, subtotal: 10890 }],
      totais: {
        bruto: 10890,
        desconto: 0,
        total: 10890,
        impostos: 713.63,
        final: 10890,
        comImpostos: 11603.63,
        impostosSomados: true,
      },
    });
    expect(r).toEqual([
      { liquidoUnit: 10890, liquido: 10890, brutoUnit: 11603.63, bruto: 11603.63 },
    ]);
  });
  it("sem impostos, líquido = bruto", () => {
    const r = valoresDosItens({
      itens: [{ quantidade: 2, subtotal: 500 }],
      totais: {
        bruto: 500,
        desconto: 0,
        total: 500,
        impostos: 0,
        final: 500,
        impostosSomados: true,
      },
    });
    expect(r).toEqual([{ liquidoUnit: 250, liquido: 500, brutoUnit: 250, bruto: 500 }]);
  });
});

describe("aplicarBrutosDoCalculo", () => {
  const base = {
    itens: [
      {
        nome: "Licença",
        quantidade: 1,
        valor_unitario: 5000,
        desconto: 0,
        desconto_rotulo: "",
        subtotal: 5000,
        recorrencia: "Único",
      },
      {
        nome: "Treinamento",
        quantidade: 1,
        valor_unitario: 5890,
        desconto: 0,
        desconto_rotulo: "",
        subtotal: 5890,
        recorrencia: "Único",
      },
    ],
    totais: {
      bruto: 10890,
      desconto: 0,
      total: 10890,
      impostos: 385.96,
      final: 10890,
      comImpostos: 11275.96,
      impostosSomados: true,
    },
  } as unknown as ConteudoProposta;
  it("licença sem retenção e treinamento com 6,15%: cada linha com o bruto dela", () => {
    const c = aplicarBrutosDoCalculo(base, {
      base: "liquido",
      resultado: {
        itens: [
          { bruto: 5000, liquido: 5000 },
          { bruto: 6275.96, liquido: 5890 },
        ],
      },
    });
    expect(valoresDosItens(c).map((v) => v.bruto)).toEqual([5000, 6275.96]);
  });
  it("cálculo que não bate com os itens: fica a divisão proporcional", () => {
    const c = aplicarBrutosDoCalculo(base, {
      base: "liquido",
      resultado: {
        itens: [
          { bruto: 4000, liquido: 4000 },
          { bruto: 6275.96, liquido: 5890 },
        ],
      },
    });
    expect(c.itens[0].bruto).toBeUndefined();
  });
});

describe("só a apresentação, sem itens", () => {
  it("o valor fica nos slides", () => {
    expect(
      valorDaProposta({
        soApresentacao: true,
        itens: [],
        semTotal: false,
        totais: { final: 0 } as never,
      }),
    ).toBe("valores na apresentação");
  });
});

describe("o que aparece nos valores", () => {
  it("guarda só o que foi desligado e o valor para o cliente fica no líquido sem o bruto", async () => {
    const r = await import("./render");
    expect(r.mostrarParaGuardar(r.MOSTRAR_TUDO)).toBeUndefined();
    expect(r.mostrarParaGuardar({ ...r.MOSTRAR_TUDO, unitBruto: false })).toEqual({
      unitBruto: false,
    });
    expect(r.mostrarDaProposta({ mostrar: { impostos: false } }).impostos).toBe(false);
    expect(r.mostrarDaProposta({}).total).toBe(true);
    const totais = {
      subtotal: 100,
      desconto: 0,
      total: 100,
      impostos: 10,
      final: 100,
      impostosSomados: true,
    };
    expect(r.valorParaCliente({ totais, itens: [] } as never)).toBe(r.moedaBr(110));
    expect(r.valorParaCliente({ totais, itens: [], mostrar: { impostos: false } } as never)).toBe(
      r.moedaBr(100),
    );
  });
});
