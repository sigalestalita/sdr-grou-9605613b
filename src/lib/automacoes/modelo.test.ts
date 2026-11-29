import { describe, expect, it } from "vitest";
import {
  AutomacaoSchema,
  CENARIOS,
  passaNasCondicoes,
  preencher,
  problemasDaAutomacao,
  resumoDoGatilho,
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
