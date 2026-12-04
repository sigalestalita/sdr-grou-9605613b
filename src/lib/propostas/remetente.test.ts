import { describe, expect, it } from "vitest";
import { remetenteDaProposta } from "./remetente";

describe("remetenteDaProposta", () => {
  it("sai do e-mail da Grou de quem envia", () => {
    expect(remetenteDaProposta({ full_name: "Tais Oliari", email: "Tais@GrouGP.com.br" })).toBe(
      "Tais Oliari · Grou <tais@grougp.com.br>",
    );
  });
  it("sem e-mail da Grou, cai no noreply com o nome", () => {
    expect(remetenteDaProposta({ full_name: "Fulano", email: "fulano@gmail.com" })).toBe(
      "Fulano · Grou <noreply@grougp.com.br>",
    );
    expect(remetenteDaProposta(null)).toBe("Grou · Grou <noreply@grougp.com.br>");
  });
  it("tira caracteres que quebrariam o cabeçalho", () => {
    expect(remetenteDaProposta({ full_name: 'A<b>"c', email: "a@grougp.com.br" })).toBe(
      "Abc · Grou <a@grougp.com.br>",
    );
  });
});
