import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { conteudoVazio, valorVazio } from "./campos-vazios";

describe("campos vazios da ficha", () => {
  it("trata travessão e vazio como sem valor, e mantém zero e Não", () => {
    expect(valorVazio(null)).toBe(true);
    expect(valorVazio(undefined)).toBe(true);
    expect(valorVazio("")).toBe(true);
    expect(valorVazio("  —  ")).toBe(true);
    expect(valorVazio("–")).toBe(true);
    expect(valorVazio("Não")).toBe(false);
    expect(valorVazio(0)).toBe(false);
    expect(valorVazio("R$ 0")).toBe(false);
    expect(valorVazio(false)).toBe(false);
  });

  it("esconde a linha quando o texto é só travessão, e mostra link e número ao lado", () => {
    expect(conteudoVazio("—")).toBe(true);
    expect(conteudoVazio(["—", ""])).toBe(true);
    expect(conteudoVazio(["—", " · "])).toBe(true);
    expect(conteudoVazio(["—", " · 40 funcionários"])).toBe(false);
    expect(conteudoVazio("Médio")).toBe(false);
    expect(conteudoVazio(createElement("a", { href: "https://grou.com" }, "site"))).toBe(false);
  });
});
