import { describe, expect, it } from "vitest";
import { tipoPeloSegmento } from "./tipo-pelo-segmento";

describe("tipoPeloSegmento", () => {
  it("consultoria de RH vira consultoria", () => {
    expect(tipoPeloSegmento("Consultoria RH")).toBe("consultoria");
    expect(tipoPeloSegmento("Consultoria de RH e Treinamento")).toBe("consultoria");
    expect(tipoPeloSegmento("Consultoria em Recursos Humanos e Performance")).toBe("consultoria");
  });
  it("empresarial, outras consultorias e RH escrito de outro jeito não", () => {
    expect(tipoPeloSegmento("Consultoria Empresarial")).toBeNull();
    expect(tipoPeloSegmento("Consultoria Tributária")).toBeNull();
    expect(tipoPeloSegmento("Recursos Humanos / Consultoria de Gestão de Pessoas")).toBeNull();
    expect(tipoPeloSegmento(null)).toBeNull();
  });
});
