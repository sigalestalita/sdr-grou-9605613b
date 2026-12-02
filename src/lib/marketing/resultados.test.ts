import { describe, it, expect } from "vitest";
import {
  normalizarLink,
  agruparLinks,
  janelaDeAtribuicao,
  dentroDaJanela,
  testeDuasProporcoes,
  progressoDaMeta,
  argumentoDeAprendizado,
  AprendizadosSchema,
} from "./resultados";

describe("normalizarLink", () => {
  it("tira token e fragmento e mantém utm", () => {
    expect(normalizarLink("https://Grougp.com.br/natal/?token=abc&utm_content=e1#x")).toBe(
      "https://grougp.com.br/natal/?utm_content=e1",
    );
  });
  it("junta o mesmo destino com e sem barra final", () => {
    const r = agruparLinks([
      { campanha_id: "a", url: "https://x.com/p/", cliques: 2, unicos: 2 },
      { campanha_id: "a", url: "https://x.com/p?t=9", cliques: 1, unicos: 1 },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]?.cliques).toBe(3);
  });
});

describe("atribuição por janela", () => {
  const j = janelaDeAtribuicao(["2026-12-10T12:00:00Z", "2026-12-03T12:00:00Z"], "2026-12-21");
  it("começa no primeiro envio", () => expect(j?.ini).toBe("2026-12-03T12:00:00.000Z"));
  it("conta até 30 dias depois do fim do plano", () => {
    expect(dentroDaJanela("2027-01-20T12:00:00Z", j)).toBe(true);
    expect(dentroDaJanela("2027-01-23T12:00:00Z", j)).toBe(false);
  });
  it("antes do primeiro envio não conta", () =>
    expect(dentroDaJanela("2026-12-02T12:00:00Z", j)).toBe(false));
  it("sem envio não há janela", () => expect(janelaDeAtribuicao([], "2026-12-21")).toBeNull());
});

describe("teste de duas proporções", () => {
  it("diferença grande com amostra grande é significativa", () => {
    const t = testeDuasProporcoes(300, 1000, 200, 1000);
    expect(t.nivel).toBe("significativo");
    expect(t.lider).toBe("a");
    expect(t.diferenca_pp).toBeCloseTo(10);
  });
  it("avisa amostra pequena", () =>
    expect(testeDuasProporcoes(5, 40, 2, 40).nivel).toBe("amostra_pequena"));
  it("diferença mínima fica inconclusiva", () =>
    expect(testeDuasProporcoes(200, 1000, 205, 1000).nivel).toBe("inconclusivo"));
});

describe("metas e aprendizados", () => {
  it("meta em % compara com a taxa", () =>
    expect(progressoDaMeta("25% de abertura", 0.2)?.progresso).toBeCloseTo(0.8));
  it("meta a definir não tem barra", () => expect(progressoDaMeta("A definir", 3)).toBeNull());
  it("aprendizado vira argumento não aprovado com link do plano", () => {
    const a = argumentoDeAprendizado(
      {
        titulo: "Assunto concreto",
        texto: "Abriu mais que o institucional.",
        numeros: ["A 32% × B 24%"],
        amostra_pequena: true,
      },
      "p1",
      "https://compass.grougp.com/",
    );
    expect(a).toMatchObject({
      tipo: "aprendizado",
      aprovado: false,
      fonte: "https://compass.grougp.com/marketing/gerador/p1",
    });
    expect(a.texto).toContain("Amostra pequena");
  });
  it("exige de 3 a 5 aprendizados com números", () => {
    const um = { titulo: "abc", texto: "texto suficiente", numeros: ["1"], amostra_pequena: false };
    expect(AprendizadosSchema.safeParse({ aprendizados: [um, um] }).success).toBe(false);
    expect(AprendizadosSchema.safeParse({ aprendizados: [um, um, um] }).success).toBe(true);
    expect(
      AprendizadosSchema.safeParse({ aprendizados: [{ ...um, numeros: [] }, um, um] }).success,
    ).toBe(false);
  });
});
