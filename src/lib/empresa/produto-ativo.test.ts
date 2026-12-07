import { describe, expect, it } from "vitest";
import { licencaNoTexto, produtoAtivo } from "./produto-ativo";

describe("produto ativo", () => {
  it("lê a licença dentro do nome do item", () => {
    expect(licencaNoTexto("Pacote Adicional 10 PDA - Licença PDA 15")).toBe("Licença PDA 15");
    expect(licencaNoTexto("Licença PDA 15, CERTIFICAÇÃO PDA")).toBe("Licença PDA 15");
    expect(licencaNoTexto("CERTIFICAÇÃO PDA")).toBeNull();
    expect(licencaNoTexto("licenca pda")).toBe("Licença PDA");
  });

  it("STATUM: a licença dos ganhos vence a certificação gravada no cadastro", () => {
    const r = produtoAtivo({
      itens: [
        { nome: "Licença PDA 15, CERTIFICAÇÃO PDA", quando: "2025-12-11" },
        { nome: "Pacote Adicional 10 PDA - Licença PDA 15", quando: "2026-02-11" },
        { nome: "Certificação PDA", quando: "2026-02-11" },
      ],
      produtosAtivos: ["Certificação PDA"],
      rotuloServico: "Certificação",
    });
    expect(r).toEqual({ nome: "Licença PDA 15", origem: "licenca" });
  });

  it("entre duas licenças, fica a do ganho mais recente", () => {
    const r = produtoAtivo({
      itens: [
        { nome: "Licença PDA 15", quando: "2025-01-01" },
        { nome: "Licença PDA 30", quando: "2026-06-01" },
      ],
    });
    expect(r?.nome).toBe("Licença PDA 30");
  });

  it("sem licença nos ganhos, usa o cadastro atual", () => {
    expect(
      produtoAtivo({
        itens: [{ nome: "Certificação PDA", quando: "2026-02-11" }],
        produtosAtivos: ["Certificação PDA"],
        rotuloServico: "Certificação",
      }),
    ).toEqual({ nome: "Certificação PDA", origem: "cadastro" });
    expect(
      produtoAtivo({ itens: [], produtosAtivos: [], rotuloServico: "Licença PDA" }),
    ).toEqual({ nome: "Licença PDA", origem: "cadastro" });
    expect(produtoAtivo({ itens: [], produtosAtivos: null, rotuloServico: null })).toBeNull();
  });
});
