import { describe, expect, it } from "vitest";
import { cicloForaDaCarteira, renovacaoVencida } from "./carteira-ativa.server";

describe("cicloForaDaCarteira", () => {
  it("tira do Kanban a empresa inativa, lead ou oportunidade", () => {
    expect(cicloForaDaCarteira("inativo")).toBe(true);
    expect(cicloForaDaCarteira("lead")).toBe(true);
    expect(cicloForaDaCarteira("oportunidade")).toBe(true);
  });
  it("mantém cliente e empresa sem ciclo", () => {
    expect(cicloForaDaCarteira("cliente")).toBe(false);
    expect(cicloForaDaCarteira(null)).toBe(false);
  });
});

describe("renovacaoVencida", () => {
  const hoje = "2026-12-07";
  it("vence quando a leitura mais recente traz data passada", () => {
    expect(
      renovacaoVencida(
        [
          { week_start: "2026-11-30", exp: "03/12/2026" },
          { week_start: "2026-11-16", exp: "03/12/2026" },
        ],
        hoje,
      ),
    ).toBe(true);
  });
  it("renovada: a leitura nova empurra a data para frente", () => {
    expect(
      renovacaoVencida(
        [
          { week_start: "2026-11-16", exp: "03/12/2026" },
          { week_start: "2026-11-30", exp: "03/12/2027" },
        ],
        hoje,
      ),
    ).toBe(false);
  });
  it("sem data (Sicredi, ilimitado) não conta como vencida", () => {
    expect(renovacaoVencida([{ week_start: "2026-11-30", exp: null }], hoje)).toBe(false);
    expect(renovacaoVencida([], hoje)).toBe(false);
  });
});
