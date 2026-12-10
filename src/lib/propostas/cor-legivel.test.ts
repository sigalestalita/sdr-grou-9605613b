import { describe, expect, it } from "vitest";
import { corLegivel, lerCor } from "./cor-legivel";

describe("corLegivel", () => {
  it("lê rgb, rgba e hex", () => {
    expect(lerCor("rgb(255, 255, 255)")).toEqual([255, 255, 255]);
    expect(lerCor("rgba(227, 235, 255, 0.78)")).toEqual([227, 235, 255]);
    expect(lerCor("#05104c")).toEqual([5, 16, 76]);
    expect(lerCor("#fff")).toEqual([255, 255, 255]);
  });
  it("branco sobre fundo claro vira azul", () => {
    expect(corLegivel("rgb(255, 255, 255)", [245, 246, 250])).toBe("#05104c");
  });
  it("branco sobre fundo escuro continua branco", () => {
    expect(corLegivel("rgb(255, 255, 255)", [10, 30, 100])).toBe("rgb(255, 255, 255)");
  });
  it("texto escuro sobre fundo escuro vira branco", () => {
    expect(corLegivel("#111111", [20, 20, 40])).toBe("#ffffff");
  });
});
