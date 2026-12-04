import { describe, expect, it } from "vitest";
import { computeHealthBreakdown, DEFAULT_HEALTH_WEIGHTS, type HealthInput } from "@/lib/cs-types";
import { explicarSaude } from "./saude-explicada";

const base: HealthInput = {
  signal: "amarelo",
  hasSinaleira: true,
  agendaLast90d: 1,
  whatsappAnswered: true,
  propostaAberta: false,
  masterclass: false,
  analistaPda: true,
  usaPlataforma: false,
};

describe("explicarSaude", () => {
  it("lista cada critério com pontos, peso e o que falta", () => {
    const { breakdown, score } = computeHealthBreakdown(base, DEFAULT_HEALTH_WEIGHTS);
    const { criterios, totalAplicavel } = explicarSaude(base, breakdown);
    const agenda = criterios.find((c) => c.chave === "agenda")!;
    expect(agenda.completo).toBe(false);
    expect(agenda.comoPontuar).toContain("1 agenda");
    expect(criterios.find((c) => c.chave === "whatsapp")!.completo).toBe(true);
    expect(criterios.find((c) => c.chave === "whatsapp")!.comoPontuar).toBe("");
    // a soma dos pontos aplicáveis sobre o total dá a nota
    const soma = breakdown.filter((b) => b.applies).reduce((a, b) => a + b.points, 0);
    expect(Math.round((soma / totalAplicavel) * 100)).toBe(score);
  });

  it("sinaleira preta não se aplica", () => {
    const i = { ...base, signal: "preto" as const };
    const { breakdown } = computeHealthBreakdown(i, DEFAULT_HEALTH_WEIGHTS);
    const s = explicarSaude(i, breakdown).criterios.find((c) => c.chave === "sinaleira");
    if (s) {
      expect(s.seAplica).toBe(false);
      expect(s.situacao).toContain("Não se aplica");
    }
  });
});
