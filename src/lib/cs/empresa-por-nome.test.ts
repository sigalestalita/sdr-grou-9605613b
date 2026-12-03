import { describe, expect, it } from "vitest";
import { acharEmpresaPorNome, chaveDeNome, resolverEmpresaPorNome } from "./empresa-por-nome";

const empresas = [
  { id: "1", nome: "Bocchi Agrobios" },
  { id: "2", nome: "PGT CONSULTORIA E TREINAMENTO" },
  { id: "3", nome: "NETZSCH Bombas & Sistemas Brasil" },
  { id: "4", nome: "Netzsch do Brasil" },
  { id: "5", nome: "Dalmóbile Ltda" },
];

describe("acharEmpresaPorNome", () => {
  it("acha pelo nome igual, sem caixa nem acento nem sufixo", () => {
    expect(acharEmpresaPorNome("BOCCHI AGROBIOS", empresas)?.id).toBe("1");
    expect(acharEmpresaPorNome("DALMOBILE", empresas)?.id).toBe("5");
    expect(chaveDeNome("Empresa X S/A")).toBe("empresa x");
  });
  it("aceita começo do nome quando há um só candidato", () => {
    expect(acharEmpresaPorNome("PGT CONSULTORIA", empresas)?.id).toBe("2");
  });
  it("não escolhe quando há mais de um candidato", () => {
    expect(acharEmpresaPorNome("NETZSCH", empresas)).toBeNull();
  });
  it("não liga nomes diferentes", () => {
    expect(acharEmpresaPorNome("DAL MOBILE", empresas)).toBeNull();
    expect(acharEmpresaPorNome("Interblu", empresas)).toBeNull();
  });

  it("prefixo de uma palavra continua achando empresa", () => {
    expect(acharEmpresaPorNome("Bocchi", empresas)?.id).toBe("1");
  });

  it("prefixo curto não cola em consultoria", () => {
    const base = [
      ...empresas,
      { id: "9", nome: "RENATA MENEGHELO", tipo_lead: "consultoria" as const },
    ];
    expect(acharEmpresaPorNome("Renata", base)).toBeNull();
    expect(acharEmpresaPorNome("RENATA MENEGHELO", base)?.id).toBe("9");
    expect(resolverEmpresaPorNome("Renata", base)).toEqual({
      empresa: null,
      prefixoCurtoDeConsultoria: true,
    });
    // duas palavras ainda alcançam a consultoria; quem grava a sinaleira é que pula
    expect(acharEmpresaPorNome("Renata Meneghelo Consultoria", base)?.id).toBe("9");
  });
});
