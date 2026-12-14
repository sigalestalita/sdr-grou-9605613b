import { describe, expect, it } from "vitest";
import { cortarMensagem, LIMITE_MENSAGEM } from "./conversa";

describe("cortarMensagem", () => {
  it("mensagem curta fica igual", () => {
    expect(cortarMensagem("oi")).toBe("oi");
  });

  it("mensagem longa é cortada dentro do limite, com aviso", () => {
    const r = cortarMensagem("a".repeat(20000));
    expect(r.length).toBe(LIMITE_MENSAGEM);
    expect(r.endsWith("[…mensagem cortada por ser longa demais]")).toBe(true);
  });
});
