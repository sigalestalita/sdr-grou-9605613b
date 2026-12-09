import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
const { remetente } = await import("./email-interno.server");

describe("remetente dos e-mails internos", () => {
  it("sai em nome de quem fez a ação, se for do domínio da Grou", () => {
    expect(remetente({ nome: "Tais Oliari", email: "tais.oliari@grougp.com.br" })).toBe(
      "Tais Oliari <tais.oliari@grougp.com.br>",
    );
  });
  it("e-mail de fora do domínio ou vazio usa o do Compass (nunca o sdr@)", () => {
    expect(remetente({ nome: "X", email: "x@gmail.com" })).toBe(
      "Compass Grou <compass@grougp.com.br>",
    );
    expect(remetente(null)).toBe("Compass Grou <compass@grougp.com.br>");
  });
  it("tira caracteres que quebrariam o cabeçalho", () => {
    expect(remetente({ nome: 'A <b> "c"', email: "a@grougp.com.br" })).toBe(
      "A b c <a@grougp.com.br>",
    );
  });
});
