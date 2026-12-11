import { describe, expect, it } from "vitest";
import {
  chipsDoEstado,
  filtrarNegocios,
  filtrosVazios,
  periodoAtalho,
  removerChip,
  temFiltroEstruturado,
  type FiltrosPipeline,
  type NegocioFiltravel,
} from "./filtros-pipeline";
import {
  combinarInterpretacao,
  interpretarComIa,
  interpretacaoVazia,
  normalizarRespostaIa,
  parsearFiltroNatural,
  pedidoParaIa,
  type ContextoFiltro,
} from "./filtros-pipeline-nl";

/** 03/12/2026 ao meio-dia em Brasília. */
const AGORA = new Date("2026-12-03T15:00:00.000Z");
const JANEIRO = new Date("2026-01-01T15:00:00.000Z");

const CTX: ContextoFiltro = {
  meuId: "eu",
  executivos: [
    { id: "mariana", nome: "Mariana Borges" },
    { id: "tais", nome: "Tais Oliani" },
    { id: "maicon", nome: "Maicon Pellizzaro" },
    { id: "maria-a", nome: "Maria Alves" },
    { id: "maria-b", nome: "Maria Souza" },
  ],
  etapas: [
    { id: "e-prop", nome: "Fazer proposta", kind: "open" },
    { id: "e-val", nome: "Validação com o decisor", kind: "open" },
    { id: "e-ganho", nome: "Ganho", kind: "won" },
    { id: "e-perd", nome: "Perdido", kind: "lost" },
  ],
  fontes: ["Indicação", "Carteira ativa", "Prospecção do executivo", "Evento", "Outro"],
};

function negocio(p: Partial<NegocioFiltravel> = {}): NegocioFiltravel {
  return {
    nome: "Negócio",
    amount: 1000,
    stage_id: "e-prop",
    temperatura: "morno",
    fonte: "Indicação",
    created_at: "2026-11-15T15:00:00.000Z",
    updated_at: "2026-12-01T15:00:00.000Z",
    proximo_passo: "Ligar",
    proximo_passo_em: "2026-12-20",
    companies: { nome: "Acme" },
    ...p,
  };
}

function ler(frase: string, agora = AGORA) {
  return parsearFiltroNatural(frase, CTX, agora);
}

describe("períodos", () => {
  it("calcula os atalhos no calendário de Brasília", () => {
    expect(periodoAtalho("7d", AGORA)).toEqual({ de: "2026-11-27", ate: "2026-12-03" });
    expect(periodoAtalho("30d", AGORA)).toEqual({ de: "2026-11-04", ate: "2026-12-03" });
    expect(periodoAtalho("mes", AGORA)).toEqual({ de: "2026-12-01", ate: "2026-12-31" });
    expect(periodoAtalho("mes_passado", AGORA)).toEqual({ de: "2026-11-01", ate: "2026-11-30" });
    expect(periodoAtalho("ano", AGORA)).toEqual({ de: "2026-01-01", ate: "2026-12-31" });
  });

  it("mês passado em janeiro cai no dezembro anterior", () => {
    expect(periodoAtalho("mes_passado", JANEIRO)).toEqual({ de: "2025-12-01", ate: "2025-12-31" });
  });
});

describe("filtrarNegocios", () => {
  const base = [
    negocio(),
    negocio({
      nome: "Ação Comercial",
      companies: { nome: "Sicredi" },
      amount: 20000,
      temperatura: "quente",
      fonte: "Carteira ativa",
      created_at: "2026-12-02T15:00:00.000Z",
      stage_id: "e-val",
      proximo_passo: "",
      updated_at: "2026-11-18T15:00:00.000Z",
    }),
    negocio({
      nome: "Sem preço",
      amount: 0,
      temperatura: null,
      fonte: null,
      created_at: "2026-12-01T02:30:00.000Z",
      proximo_passo: null,
      proximo_passo_em: "2026-12-02",
    }),
    negocio({
      nome: "Antigo",
      amount: null,
      temperatura: "frio",
      created_at: "2026-01-10T15:00:00.000Z",
      updated_at: "2026-11-19T15:00:00.000Z",
    }),
  ];

  it("sem filtro devolve a mesma lista", () => {
    expect(filtrarNegocios(base, filtrosVazios(), AGORA)).toBe(base);
    expect(temFiltroEstruturado(filtrosVazios())).toBe(false);
  });

  it("busca título e empresa sem acento", () => {
    const f = filtrosVazios();
    f.busca = "acao";
    expect(filtrarNegocios(base, f, AGORA).map((d) => d.nome)).toEqual(["Ação Comercial"]);
    f.busca = "sicredi";
    expect(
      filtrarNegocios(base, f, AGORA).map((d) =>
        d.companies && !Array.isArray(d.companies) ? d.companies.nome : "",
      ),
    ).toEqual(["Sicredi"]);
  });

  it("criação usa o dia em Brasília, com as bordas inclusas", () => {
    const f = filtrosVazios();
    f.criadoDe = "2026-11-01";
    f.criadoAte = "2026-11-30";
    const nomes = filtrarNegocios(base, f, AGORA).map((d) => d.nome);
    // 01/12 02:30 UTC ainda é 30/11 em Brasília.
    expect(nomes).toEqual(["Negócio", "Sem preço"]);
    f.criadoDe = "2026-12-01";
    f.criadoAte = "2026-12-31";
    expect(filtrarNegocios(base, f, AGORA).map((d) => d.nome)).toEqual(["Ação Comercial"]);
  });

  it("faixa de valor deixa de fora quem não tem preço", () => {
    const f = filtrosVazios();
    f.valorMin = 10000;
    f.valorMax = 25000;
    expect(filtrarNegocios(base, f, AGORA).map((d) => d.nome)).toEqual(["Ação Comercial"]);
  });

  it("sem valor pega nulo e zero", () => {
    const f = filtrosVazios();
    f.semValor = true;
    expect(
      filtrarNegocios(base, f, AGORA)
        .map((d) => d.nome)
        .sort(),
    ).toEqual(["Antigo", "Sem preço"]);
  });

  it("temperatura, origem e etapa combinam em E", () => {
    const f = filtrosVazios();
    f.temperaturas = ["quente"];
    f.fontes = ["Carteira ativa"];
    f.etapas = ["e-val"];
    f.busca = "sicredi";
    f.valorMin = 15000;
    expect(filtrarNegocios(base, f, AGORA).map((d) => d.nome)).toEqual(["Ação Comercial"]);
    f.temperaturas = ["frio"];
    expect(filtrarNegocios(base, f, AGORA)).toEqual([]);
  });

  it("origem casa sem acento e sem origem entra junto quando os dois estão ligados", () => {
    const f = filtrosVazios();
    f.fontes = ["indicação"];
    expect(
      filtrarNegocios(base, f, AGORA)
        .map((d) => d.nome)
        .sort(),
    ).toEqual(["Antigo", "Negócio"]);
    f.semFonte = true;
    expect(
      filtrarNegocios(base, f, AGORA)
        .map((d) => d.nome)
        .sort(),
    ).toEqual(["Antigo", "Negócio", "Sem preço"]);
    f.fontes = [];
    expect(filtrarNegocios(base, f, AGORA).map((d) => d.nome)).toEqual(["Sem preço"]);
  });

  it("sem próximo passo aceita vazio e nulo", () => {
    const f = filtrosVazios();
    f.semProximoPasso = true;
    expect(
      filtrarNegocios(base, f, AGORA)
        .map((d) => d.nome)
        .sort(),
    ).toEqual(["Ação Comercial", "Sem preço"]);
  });

  it("parados há N dias olha a última atualização, no limite", () => {
    const f = filtrosVazios();
    f.paradosDias = 15;
    expect(filtrarNegocios(base, f, AGORA).map((d) => d.nome)).toEqual(["Ação Comercial"]);
    f.paradosDias = 14;
    expect(
      filtrarNegocios(base, f, AGORA)
        .map((d) => d.nome)
        .sort((a, b) => (a ?? "").localeCompare(b ?? "", "pt-BR")),
    ).toEqual(["Ação Comercial", "Antigo"]);
  });

  it("próximo passo vencido é a data anterior a hoje", () => {
    const f = filtrosVazios();
    f.proximoPassoVencido = true;
    expect(filtrarNegocios(base, f, AGORA).map((d) => d.nome)).toEqual(["Sem preço"]);
  });
});

describe("linguagem natural", () => {
  it("lê o exemplo da barra: pessoa, mês, valor e temperatura", () => {
    const r = ler("negócios da Mariana criados em novembro acima de 10 mil quentes");
    expect(r.cabecalho.executivoIds).toEqual(["mariana"]);
    expect(r.filtros.criadoDe).toBe("2026-11-01");
    expect(r.filtros.criadoAte).toBe("2026-11-30");
    expect(r.filtros.valorMin).toBe(10000);
    expect(r.filtros.valorMax).toBeNull();
    expect(r.filtros.temperaturas).toEqual(["quente"]);
    expect(r.explicacao).toContain("Mariana Borges");
    expect(r.explicacao).toContain("Quente");
    expect(r.explicacao).toContain("R$ 10.000");
  });

  it("muito quente vira quente, que é o valor do cadastro", () => {
    expect(ler("muito quentes").filtros.temperaturas).toEqual(["quente"]);
    expect(ler("mornos e frios").filtros.temperaturas).toEqual(["morno", "frio"]);
  });

  it("entende os atalhos de data e um mês com ano", () => {
    expect(ler("últimos 7 dias").filtros).toMatchObject({
      criadoDe: "2026-11-27",
      criadoAte: "2026-12-03",
    });
    expect(ler("ultimos 30 dias").filtros).toMatchObject({
      criadoDe: "2026-11-04",
      criadoAte: "2026-12-03",
    });
    expect(ler("este mês").filtros).toMatchObject({
      criadoDe: "2026-12-01",
      criadoAte: "2026-12-31",
    });
    expect(ler("mês passado").filtros).toMatchObject({
      criadoDe: "2026-11-01",
      criadoAte: "2026-11-30",
    });
    expect(ler("este ano").filtros).toMatchObject({
      criadoDe: "2026-01-01",
      criadoAte: "2026-12-31",
    });
    expect(ler("em fevereiro de 2024").filtros).toMatchObject({
      criadoDe: "2024-02-01",
      criadoAte: "2024-02-29",
    });
    expect(ler("criados de 01/10/2026 a 15/10/2026").filtros).toMatchObject({
      criadoDe: "2026-10-01",
      criadoAte: "2026-10-15",
    });
    expect(ler("de 01/11 a 30/11").filtros).toMatchObject({
      criadoDe: "2026-11-01",
      criadoAte: "2026-11-30",
    });
    expect(ler("em dezembro", JANEIRO).filtros.criadoDe).toBe("2025-12-01");
  });

  it("não transforma uma data inválida nem os dias de 'parados' em valor", () => {
    expect(ler("criados em 31/02/2026").filtros.criadoDe).toBeNull();
    const parados = ler("parados a mais de 15 dias");
    expect(parados.filtros.paradosDias).toBe(15);
    expect(parados.filtros.valorMin).toBeNull();
    expect(ler("últimos 10 dias").filtros.valorMin).toBeNull();
  });

  it("lê faixa, moeda e milhão", () => {
    expect(ler("entre 2,5 mil e 10 mil").filtros).toMatchObject({
      valorMin: 2500,
      valorMax: 10000,
    });
    expect(ler("abaixo de R$ 8.500").filtros.valorMax).toBe(8500);
    expect(ler("acima de R$ 12.470,50").filtros.valorMin).toBe(12470.5);
    expect(ler("acima de 1 milhão").filtros.valorMin).toBe(1_000_000);
  });

  it("lê sem valor, sem próximo passo, passo vencido e empresa", () => {
    const r = ler("empresa Sicredi sem valor e sem próximo passo");
    expect(r.filtros.busca).toBe("Sicredi");
    expect(r.filtros.semValor).toBe(true);
    expect(r.filtros.semProximoPasso).toBe(true);
    expect(ler('empresa "Banco do Brasil"').filtros.busca).toBe("Banco do Brasil");
    expect(ler("próximo passo vencido").filtros.proximoPassoVencido).toBe(true);
  });

  it("acha etapa, ganhos e a origem cadastrada", () => {
    expect(ler("na etapa Fazer proposta").filtros.etapas).toEqual(["e-prop"]);
    expect(ler("na etapa Validação com o decisor").filtros.etapas).toEqual(["e-val"]);
    const ganhos = ler("ganhos da Tais");
    expect(ganhos.cabecalho).toMatchObject({ executivoIds: ["tais"], mostrarFechados: true });
    expect(ganhos.filtros.etapas).toEqual(["e-ganho"]);
    expect(ler("mostrar fechados").cabecalho.mostrarFechados).toBe(true);
    expect(ler("só abertos").cabecalho.mostrarFechados).toBe(false);
    expect(ler("origem Carteira ativa").filtros.fontes).toEqual(["Carteira ativa"]);
    expect(ler("negócios de indicação").filtros.fontes).toEqual(["Indicação"]);
    expect(ler("origem evento").filtros.fontes).toEqual(["Evento"]);
    expect(ler("um outro negócio").filtros.fontes).toEqual([]);
    expect(ler("sem origem").filtros.semFonte).toBe(true);
  });

  it("não chuta quando dois executivos têm o mesmo nome", () => {
    expect(ler("negócios da Maria").cabecalho.executivoIds).toBeUndefined();
    expect(ler("Maria Alves quentes").cabecalho.executivoIds).toEqual(["maria-a"]);
    const maicon = ler("negócios do Maicon em maio");
    expect(maicon.cabecalho.executivoIds).toEqual(["maicon"]);
    expect(maicon.filtros.criadoDe).toBe("2026-05-01");
  });

  it("meus e sem responsável", () => {
    expect(ler("os meus mornos").cabecalho.executivoIds).toEqual(["eu"]);
    expect(ler("os meus mornos").filtros.temperaturas).toEqual(["morno"]);
    expect(ler("sem responsável").cabecalho.executivoIds).toEqual(["sem"]);
    expect(interpretacaoVazia(ler("olá, tudo bem?"))).toBe(true);
  });

  it("lê mais de um executivo na mesma frase", () => {
    const dois = ler("negócios do Maicon e da Tais");
    expect(dois.cabecalho.executivoIds).toEqual(["maicon", "tais"]);
    expect(dois.explicacao).toContain("Executivo: Maicon Pellizzaro, Tais Oliani");
    expect(ler("quentes da Mariana e os meus").cabecalho.executivoIds).toEqual(["mariana", "eu"]);
    expect(ler("da Tais e sem responsável").cabecalho.executivoIds).toEqual(["tais", "sem"]);
    // A Maria ambígua fica de fora, o Maicon continua.
    expect(ler("do Maicon e da Maria").cabecalho.executivoIds).toEqual(["maicon"]);
  });

  it("esta semana começa na segunda", () => {
    expect(ler("esta semana").filtros).toMatchObject({
      criadoDe: "2026-11-30",
      criadoAte: "2026-12-06",
    });
  });
});

describe("chips", () => {
  it("monta e remove um filtro sem mexer nos outros", () => {
    const filtros: FiltrosPipeline = {
      ...filtrosVazios(),
      busca: "Sicredi",
      valorMin: 10000,
      temperaturas: ["quente", "morno"],
      paradosDias: 15,
    };
    const estado = {
      filtros,
      executivoIds: ["mariana"],
      mostrarFechados: true,
      etapas: CTX.etapas,
      nomeExecutivo: (id: string) => CTX.executivos.find((p) => p.id === id)?.nome ?? id,
    };
    const chips = chipsDoEstado(estado);
    expect(chips.map((c) => c.rotulo)).toEqual([
      "Busca: Sicredi",
      "Acima de R$ 10.000",
      "Quente",
      "Morno",
      "Parados há 15 dias",
      "Executivo: Mariana Borges",
      "Com ganhos e perdas",
    ]);
    const semQuente = removerChip(estado, chips.find((c) => c.rotulo === "Quente")!.id);
    expect(semQuente.filtros.temperaturas).toEqual(["morno"]);
    expect(semQuente.filtros.valorMin).toBe(10000);
    expect(semQuente.executivoIds).toEqual(["mariana"]);
    const limpo = removerChip(semQuente, "executivo");
    expect(limpo.executivoIds).toEqual([]);
    expect(removerChip(limpo, "fechados").mostrarFechados).toBe(false);
    expect(removerChip(limpo, "periodo").filtros.criadoDe).toBeNull();
  });
});

describe("chips com vários executivos", () => {
  it("mostra os nomes juntos e remover limpa todos", () => {
    const estado = {
      filtros: filtrosVazios(),
      executivoIds: ["maicon", "tais"],
      mostrarFechados: false,
      etapas: CTX.etapas,
      nomeExecutivo: (id: string) => CTX.executivos.find((p) => p.id === id)?.nome ?? id,
    };
    expect(chipsDoEstado(estado).map((c) => c.rotulo)).toEqual([
      "Executivo: Maicon Pellizzaro, Tais Oliani",
    ]);
    expect(chipsDoEstado({ ...estado, executivoIds: ["sem"] }).map((c) => c.rotulo)).toEqual([
      "Sem responsável",
    ]);
    expect(removerChip(estado, "executivo").executivoIds).toEqual([]);
  });
});

describe("IA com fallback", () => {
  it("sem chamada usa só o leitor local", async () => {
    const r = await interpretarComIa("quentes acima de 10 mil", CTX, AGORA);
    expect(r.origem).toBe("local");
    expect(r.filtros.temperaturas).toEqual(["quente"]);
    expect(r.filtros.valorMin).toBe(10000);
  });

  it("se a IA falha ou responde lixo, o leitor local segura o filtro", async () => {
    const falha = await interpretarComIa("quentes acima de 10 mil", CTX, AGORA, async () => {
      throw new Error("sem chave");
    });
    expect(falha.origem).toBe("local");
    expect(falha.filtros.valorMin).toBe(10000);
    const lixo = await interpretarComIa("mornos", CTX, AGORA, async () => "não sei");
    expect(lixo.origem).toBe("local");
    expect(lixo.filtros.temperaturas).toEqual(["morno"]);
  });

  it("a IA preenche o que o leitor não viu e não apaga o que ele já acertou", async () => {
    const r = await interpretarComIa("quentes acima de 10 mil", CTX, AGORA, async () =>
      JSON.stringify({
        busca: "Sicredi",
        temperaturas: ["frio"],
        valorMin: 1,
        executivoId: "pessoa-que-nao-existe",
        explicacao: "ignore",
      }),
    );
    expect(r.origem).toBe("ia");
    expect(r.filtros.temperaturas).toEqual(["quente"]);
    expect(r.filtros.valorMin).toBe(10000);
    expect(r.filtros.busca).toBe("Sicredi");
    expect(r.cabecalho.executivoIds).toBeUndefined();
  });

  it("normaliza a resposta e troca a faixa invertida", () => {
    const n = normalizarRespostaIa(
      {
        valorMin: 50,
        valorMax: 10,
        temperaturas: ["muito quente", "gelado"],
        executivoId: "mariana",
        etapas: ["e-prop", "inventada"],
        fontes: ["carteira ativa", "Fantasia"],
        criadoDe: "2026-02-31",
        criadoAte: "2026-11-01",
        mostrarFechados: false,
      },
      CTX,
    );
    expect(n).toMatchObject({
      valorMin: 10,
      valorMax: 50,
      temperaturas: ["quente"],
      executivoIds: ["mariana"],
      etapas: ["e-prop"],
      fontes: ["Carteira ativa"],
      criadoAte: "2026-11-01",
      mostrarFechados: false,
    });
    expect(n?.criadoDe).toBeUndefined();
  });

  it("a IA pode mandar vários executivos; id inventado sai", () => {
    expect(
      normalizarRespostaIa({ executivoIds: ["maicon", "inventado", "sem", "maicon"] }, CTX)
        ?.executivoIds,
    ).toEqual(["maicon", "sem"]);
    expect(normalizarRespostaIa({ executivoIds: [] }, CTX)?.executivoIds).toEqual([]);
    expect(normalizarRespostaIa({ executivoId: "todos" }, CTX)?.executivoIds).toEqual([]);
  });

  it("combina etapa fechada da IA com mostrar fechados", () => {
    const local = parsearFiltroNatural("olá", CTX, AGORA);
    const junto = combinarInterpretacao(local, { etapas: ["e-ganho"], busca: "Sicredi" }, CTX);
    expect(junto.filtros.etapas).toEqual(["e-ganho"]);
    expect(junto.filtros.busca).toBe("Sicredi");
    expect(junto.cabecalho.mostrarFechados).toBe(true);
  });

  it("o pedido para a IA leva a data e as listas, sem segredo", () => {
    const pedido = pedidoParaIa("quentes", CTX, "2026-12-03");
    expect(pedido).toContain("2026-12-03");
    expect(pedido).toContain("Mariana Borges");
    expect(pedido).toContain("Fazer proposta");
    expect(pedido).toContain("quente");
    expect(pedido).not.toMatch(/LOVABLE|api_key|sk-/i);
  });
});

describe("data da venda", () => {
  it("filtra só os fechados pelo dia do fechamento", async () => {
    const { filtrarNegocios, filtrosVazios } = await import("./filtros-pipeline");
    const f = { ...filtrosVazios(), fechadoDe: "2026-12-01", fechadoAte: "2026-12-31" };
    const lista = [
      { nome: "aberto", status: "open", created_at: "2026-12-05T12:00:00Z", closed_at: null },
      {
        nome: "ganho dez",
        status: "won",
        created_at: "2026-10-01T12:00:00Z",
        closed_at: "2026-12-03T15:00:00Z",
      },
      {
        nome: "ganho nov",
        status: "won",
        created_at: "2026-12-02T12:00:00Z",
        closed_at: "2026-11-28T15:00:00Z",
      },
      {
        nome: "perda dez",
        status: "lost",
        created_at: "2026-09-01T12:00:00Z",
        closed_at: "2026-12-10T15:00:00Z",
      },
    ];
    expect(filtrarNegocios(lista, f).map((d) => d.nome)).toEqual(["ganho dez", "perda dez"]);
  });
});
