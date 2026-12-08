import { describe, expect, it } from "vitest";
import { contarPorPapel, decidirPapel, passaNoFiltroDePapel } from "./papel-da-conversa";

const base = { negocioAberto: false, cliente: false, conhecido: false, interno: false };

describe("decidirPapel", () => {
  it("sem nada conhecido é sem vínculo", () => {
    expect(decidirPapel(base)).toBe("sem_vinculo");
  });
  it("negócio aberto vence cliente e lead", () => {
    expect(decidirPapel({ ...base, negocioAberto: true, cliente: true, conhecido: true })).toBe(
      "prospect",
    );
  });
  it("cliente sem negócio é CS", () => {
    expect(decidirPapel({ ...base, cliente: true, conhecido: true })).toBe("cs");
  });
  it("conhecido sem negócio nem ficha é lead", () => {
    expect(decidirPapel({ ...base, conhecido: true })).toBe("lead");
  });
  it("número do time é interno", () => {
    expect(decidirPapel({ ...base, interno: true, conhecido: true })).toBe("interno");
  });
  it("marca manual sempre vence", () => {
    expect(decidirPapel({ ...base, negocioAberto: true, manual: "pessoal" })).toBe("pessoal");
    expect(decidirPapel({ ...base, manual: "cs" })).toBe("cs");
  });
  it("marca manual inválida é ignorada", () => {
    expect(decidirPapel({ ...base, conhecido: true, manual: "qualquer" })).toBe("lead");
  });
});

describe("filtro e contagem", () => {
  it("trabalho esconde só as pessoais", () => {
    expect(passaNoFiltroDePapel("pessoal", "trabalho")).toBe(false);
    expect(passaNoFiltroDePapel("sem_vinculo", "trabalho")).toBe(true);
    expect(passaNoFiltroDePapel(null, "sem_vinculo")).toBe(true);
    expect(passaNoFiltroDePapel("lead", "prospect")).toBe(false);
  });
  it("conta cada papel, sem papel vira sem vínculo", () => {
    const n = contarPorPapel([{ papel: "lead" }, { papel: "lead" }, { papel: null }, {}]);
    expect(n.lead).toBe(2);
    expect(n.sem_vinculo).toBe(2);
    expect(n.prospect).toBe(0);
  });
});
