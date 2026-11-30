import { describe, expect, it } from "vitest";
import {
  AutomacaoSchema,
  CENARIOS,
  passaNasCondicoes,
  preencher,
  problemasDaAutomacao,
  resumoDoGatilho,
  comIds,
  entrarNoRamo,
  listaNoCaminho,
  mudarLista,
  passoNoCursor,
  proximoCursor,
  todosOsPassos,
  problemasDasCondicoes,
  CAMPOS,
  OPERADORES_POR_TIPO,
  type Passo,
} from "./modelo";

describe("automações: regras puras", () => {
  it("todos os cenários prontos são válidos e coerentes", () => {
    for (const c of CENARIOS) {
      const a = AutomacaoSchema.parse(c.automacao);
      expect(problemasDaAutomacao(a), c.id).toEqual([]);
    }
  });

  it("condições: igual sem acento e caixa, em, maior, vazio", () => {
    const r = { current_signal: "Vermelho", health_score: 35, setor: "", tipo: "pessoa_fisica" };
    expect(
      passaNasCondicoes(r, [{ campo: "current_signal", op: "igual", valor: "vermelho" }]),
    ).toBe(true);
    expect(
      passaNasCondicoes(r, [{ campo: "current_signal", op: "em", valor: ["preto", "vermelho"] }]),
    ).toBe(true);
    expect(passaNasCondicoes(r, [{ campo: "health_score", op: "maior", valor: 40 }])).toBe(false);
    expect(passaNasCondicoes(r, [{ campo: "setor", op: "vazio" }])).toBe(true);
    expect(passaNasCondicoes(r, [{ campo: "tipo", op: "contem", valor: "física" }])).toBe(true);
    expect(passaNasCondicoes(r, [])).toBe(true);
  });

  it("acusa combinações que não fazem sentido", () => {
    const a = AutomacaoSchema.parse({
      nome: "Teste",
      gatilho: { tipo: "ganho", entidade: "cliente" },
      condicoes: [{ campo: "inexistente", op: "igual", valor: "x" }],
      passos: [{ tipo: "esperar", dias: 1, horas: 0 }],
    });
    const p = problemasDaAutomacao(a);
    expect(p.some((x) => x.includes("não vale para Cliente"))).toBe(true);
    expect(p.some((x) => x.includes("inexistente"))).toBe(true);
    expect(p.some((x) => x.includes("além de esperar"))).toBe(true);
  });

  it("mudar campo só nos campos permitidos", () => {
    const a = AutomacaoSchema.parse({
      nome: "Teste",
      gatilho: { tipo: "criado", entidade: "negocio" },
      passos: [{ tipo: "mudar_campo", campo: "amount", valor: "0" }],
    });
    expect(problemasDaAutomacao(a)[0]).toContain("não pode ser mudado");
  });

  it("webhook só https", () => {
    expect(
      AutomacaoSchema.safeParse({
        nome: "Teste",
        gatilho: { tipo: "criado", entidade: "lead" },
        passos: [{ tipo: "webhook", url: "http://x.com" }],
      }).success,
    ).toBe(false);
  });

  it("variáveis nos textos", () => {
    expect(
      preencher("Oi {{primeiro_nome}}, da {{ empresa }}{{x}}", {
        primeiro_nome: "Ana",
        empresa: "XPTO",
      }),
    ).toBe("Oi Ana, da XPTO");
  });

  it("resumo do gatilho", () => {
    expect(resumoDoGatilho({ tipo: "data", entidade: "cliente", dias: 60 })).toBe(
      "60 dia(s) antes de: Renovação do contrato",
    );
  });
});

describe("ramos e caminho", () => {
  const fluxo: Passo[] = [
    {
      id: "mail",
      tipo: "enviar_email",
      para: "contato",
      remetente: "grou",
      assunto: "Oi",
      corpo: "x",
    },
    { id: "esp", tipo: "esperar", dias: 2, horas: 0 },
    {
      id: "se",
      tipo: "se",
      condicao: { tipo: "abriu_email", passo: "mail" },
      entao: [{ id: "a1", tipo: "notificar", para: "sdr", titulo: "Abriu" }],
      senao: [
        { id: "b1", tipo: "esperar", dias: 1, horas: 0 },
        { id: "b2", tipo: "adicionar_tag", tag: "frio" },
      ],
    },
    { id: "fim", tipo: "adicionar_tag", tag: "nutrido" },
  ];

  it("anda pelo sim e volta para depois do se", () => {
    expect(passoNoCursor(fluxo, [2])?.id).toBe("se");
    const sim = entrarNoRamo(fluxo, [2], "entao")!;
    expect(passoNoCursor(fluxo, sim)?.id).toBe("a1");
    expect(proximoCursor(fluxo, sim)).toEqual([3]);
    expect(proximoCursor(fluxo, [3])).toBeNull();
  });

  it("anda pelo não até o fim do ramo", () => {
    const nao = entrarNoRamo(fluxo, [2], "senao")!;
    expect(nao).toEqual([2, "senao", 0]);
    const seg = proximoCursor(fluxo, nao)!;
    expect(passoNoCursor(fluxo, seg)?.id).toBe("b2");
    expect(proximoCursor(fluxo, seg)).toEqual([3]);
  });

  it("ramo vazio pula o se", () => {
    const f: Passo[] = [
      { tipo: "se", condicao: { tipo: "abriu_email", passo: "x" }, entao: [], senao: [] },
      { tipo: "adicionar_tag", tag: "t" },
    ];
    expect(entrarNoRamo(f, [0], "entao")).toEqual([1]);
  });

  it("se aninhado volta dois níveis", () => {
    const f: Passo[] = [
      {
        tipo: "se",
        condicao: { tipo: "abriu_email", passo: "x" },
        entao: [
          {
            tipo: "se",
            condicao: { tipo: "clicou_email", passo: "x" },
            entao: [{ tipo: "adicionar_tag", tag: "a" }],
            senao: [],
          },
        ],
        senao: [],
      },
      { tipo: "adicionar_tag", tag: "fim" },
    ];
    expect(proximoCursor(f, [0, "entao", 0, "entao", 0])).toEqual([1]);
  });

  it("ids, listas e validação dos ramos", () => {
    const semIds = comIds(
      fluxo.map((p) => ({ ...p, id: p.id === "esp" ? undefined : p.id })) as Passo[],
    );
    const ids = todosOsPassos(semIds).map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("mail");
    expect(listaNoCaminho(fluxo, [2, "senao"]).map((p) => p.id)).toEqual(["b1", "b2"]);
    const novo = mudarLista(fluxo, [2, "entao"], (l) => [
      ...l,
      { tipo: "adicionar_tag", tag: "z" },
    ]);
    expect(listaNoCaminho(novo, [2, "entao"])).toHaveLength(2);
    expect(listaNoCaminho(fluxo, [2, "entao"])).toHaveLength(1);
    const a = {
      nome: "Teste",
      descricao: "",
      gatilho: { tipo: "criado" as const, entidade: "cliente" as const },
      condicoes: [],
      passos: fluxo,
      limite_diario: 10,
    };
    expect(AutomacaoSchema.safeParse(a).success).toBe(true);
    expect(problemasDaAutomacao(a)).toEqual([]);
    const ruim = {
      ...a,
      passos: [{ ...fluxo[2], condicao: { tipo: "abriu_email", passo: "nao_existe" } }] as Passo[],
    };
    expect(problemasDaAutomacao(ruim).length).toBeGreaterThan(0);
  });

  it("cenários continuam válidos", () => {
    for (const c of CENARIOS) expect(problemasDaAutomacao(c.automacao)).toEqual([]);
  });
});

describe("filtros por qualquer campo", () => {
  it("todo campo tem tipo com operadores e chaves únicas", () => {
    for (const [ent, campos] of Object.entries(CAMPOS)) {
      const chaves = campos.map((c) => c.campo);
      expect(new Set(chaves).size, ent).toBe(chaves.length);
      for (const c of campos) expect(OPERADORES_POR_TIPO[c.tipo].length).toBeGreaterThan(0);
    }
  });

  it("valida operador, período e valor", () => {
    expect(
      problemasDasCondicoes("negocio", [
        { campo: "status", op: "igual", valor: "won" },
        { campo: "closed_at", op: "entre", de: "2026-10-01", ate: "2026-10-31" },
      ]),
    ).toEqual([]);
    expect(problemasDasCondicoes("negocio", [{ campo: "closed_at", op: "entre" }])[0]).toContain(
      "período",
    );
    expect(problemasDasCondicoes("negocio", [{ campo: "status", op: "entre" }])[0]).toContain(
      "não aceita",
    );
    expect(problemasDasCondicoes("lead", [{ campo: "inexistente", op: "igual" }])[0]).toContain(
      "não existe",
    );
    expect(
      problemasDasCondicoes("lead", [
        {
          campo: "email.abriu",
          op: "aconteceu",
          ref: "00000000-0000-4000-8000-000000000000",
          dias: 30,
        },
      ]),
    ).toEqual([]);
  });

  it("público precisa de filtro", () => {
    const a = {
      nome: "Teste",
      descricao: "",
      gatilho: { tipo: "publico" as const, entidade: "negocio" as const },
      condicoes: [],
      passos: [{ tipo: "notificar" as const, para: "gestao", titulo: "x" }],
      limite_diario: 10,
    };
    expect(problemasDaAutomacao(a).join(" ")).toContain("ao menos um filtro");
  });
});
