import { describe, expect, it } from "vitest";
import { podeApagarRascunhoNaLista } from "./apagar-rascunho";

describe("excluir campanha na lista", () => {
  it("só rascunho sem envio", () => {
    expect(podeApagarRascunhoNaLista("rascunho", 0)).toBe(true);
  });

  it("recusa rascunho que já tem envio", () => {
    expect(podeApagarRascunhoNaLista("rascunho", 1)).toBe(false);
  });

  it("recusa os outros status", () => {
    for (const status of ["agendada", "enviando", "pausada", "enviada", "cancelada", ""])
      expect(podeApagarRascunhoNaLista(status, 0)).toBe(false);
  });
});
