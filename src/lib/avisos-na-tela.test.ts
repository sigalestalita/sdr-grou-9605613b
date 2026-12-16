import { describe, expect, it } from "vitest";
import { podeTocar, resumoDosAvisos } from "./avisos-na-tela";

const texto = {
  um: (nome: string) => `${nome} respondeu`,
  varios: (n: number) => `${n} conversas com resposta nova`,
};

describe("resumoDosAvisos", () => {
  it("uma novidade: nome no título e a mensagem embaixo", () => {
    expect(resumoDosAvisos([{ nome: "Ana", detalhe: "Oi, tudo bem?" }], texto)).toEqual({
      titulo: "Ana respondeu",
      descricao: "Oi, tudo bem?",
    });
  });

  it("várias novidades viram um balão só", () => {
    const r = resumoDosAvisos(
      ["Ana", "Bia", "Caio", "Duda", "Edu"].map((nome) => ({ nome })),
      texto,
    );
    expect(r.titulo).toBe("5 conversas com resposta nova");
    expect(r.descricao).toBe("Ana, Bia, Caio e mais 2");
  });
});

describe("podeTocar", () => {
  it("toca uma vez e segura as próximas por 30 segundos", () => {
    expect(podeTocar("teste", 100000)).toBe(true);
    expect(podeTocar("teste", 110000)).toBe(false);
    expect(podeTocar("outro", 110000)).toBe(true);
    expect(podeTocar("teste", 131000)).toBe(true);
  });
});
