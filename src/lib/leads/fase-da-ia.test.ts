import { describe, expect, it } from "vitest";
import { faseDaIa, motivoForaDaIa } from "./fase-da-ia";

const agora = Date.parse("2026-12-21T12:00:00Z");
const h = (horas: number) => new Date(agora - horas * 3_600_000).toISOString();
const leadPequeno = {
  lead_type: "empresa",
  company_size: "11-50",
  linkedin_company_size: null,
};

describe("faseDaIa", () => {
  it("sem conversa e lead que a IA atende: sem selo", () => {
    expect(faseDaIa(null, leadPequeno, agora)).toBeNull();
  });

  it("IA mandou e o lead não respondeu: abordou", () => {
    expect(
      faseDaIa({ status: "open", assumed_at: null, ultima_ia: h(5) }, leadPequeno, agora),
    ).toBe("abordou");
  });

  it("lead respondeu depois da IA: conversando", () => {
    expect(
      faseDaIa(
        { status: "open", assumed_at: null, ultima_ia: h(5), ultima_resposta: h(1) },
        leadPequeno,
        agora,
      ),
    ).toBe("conversando");
  });

  it("IA escreveu por último há 3 dias: sem resposta", () => {
    expect(
      faseDaIa(
        { status: "open", assumed_at: null, ultima_ia: h(80), ultima_resposta: h(100) },
        leadPequeno,
        agora,
      ),
    ).toBe("sem_resposta");
  });

  it("bastão passado e ninguém assumiu", () => {
    expect(
      faseDaIa({ status: "pending", assumed_at: null, ultima_ia: h(1) }, leadPequeno, agora),
    ).toBe("bastao");
  });

  it("alguém assumiu: com a SDR", () => {
    expect(
      faseDaIa({ status: "open", assumed_at: h(2), ultima_ia: h(5) }, leadPequeno, agora),
    ).toBe("com_sdr");
  });

  it("conversa encerrada: sem selo", () => {
    expect(
      faseDaIa({ status: "closed", assumed_at: null, ultima_ia: h(5) }, leadPequeno, agora),
    ).toBeNull();
  });

  it("empresa grande sem mensagem da IA: fora da IA", () => {
    const grande = { ...leadPequeno, company_size: "201-500" };
    expect(faseDaIa(null, grande, agora)).toBe("fora_da_ia");
    expect(motivoForaDaIa(grande)).toMatch(/funcionários/);
  });

  it("origem sem IA automática: fora da IA", () => {
    expect(faseDaIa(null, { ...leadPequeno, sem_ia_automatica: true }, agora)).toBe("fora_da_ia");
  });
});
