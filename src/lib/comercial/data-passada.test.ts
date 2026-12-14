import { describe, expect, it } from "vitest";
import { dataPassada } from "./data-passada";

describe("dataPassada", () => {
  const hoje = "2026-12-14";

  it("data futura ou de hoje não avisa", () => {
    expect(dataPassada("2026-12-14", hoje)).toEqual({ passou: false });
    expect(dataPassada("2027-02-17", hoje)).toEqual({ passou: false });
    expect(dataPassada("", hoje)).toEqual({ passou: false });
  });

  it("ano digitado errado sugere o ano seguinte", () => {
    expect(dataPassada("2026-02-17", hoje)).toEqual({ passou: true, sugestao: "2027-02-17" });
    expect(dataPassada("2026-01-05T10:00", hoje)).toEqual({
      passou: true,
      sugestao: "2027-01-05T10:00",
    });
  });

  it("data antiga demais avisa sem sugestão", () => {
    expect(dataPassada("2025-03-01", hoje)).toEqual({ passou: true, sugestao: null });
  });

  it("ontem avisa, mas a sugestão de um ano depois continua válida", () => {
    expect(dataPassada("2026-12-13", hoje)).toEqual({ passou: true, sugestao: "2027-12-13" });
  });
});
