import { describe, expect, it } from "vitest";
import { cardSemContato, contatoDoCard } from "./lead-sem-contato.server";

describe("lead de card do RD sem contato", () => {
  it("card sem contatos não tem pessoa", () => {
    expect(contatoDoCard({ contacts: [] })).toBeNull();
    expect(cardSemContato(null, null)).toBe(true);
    expect(cardSemContato("", " ")).toBe(true);
  });
  it("lê nome, e-mail e telefone do primeiro contato", () => {
    const c = contatoDoCard({
      contacts: [
        {
          name: "Eliza Rodriguez",
          emails: [{ email: "eliza.rodriguez@lupeon.com.br" }],
          phones: [{ phone: "+5511989322041" }],
        },
      ],
    });
    expect(c).toEqual({
      nome: "Eliza Rodriguez",
      email: "eliza.rodriguez@lupeon.com.br",
      telefone: "+5511989322041",
      cargo: null,
    });
    expect(cardSemContato(c!.email, c!.telefone)).toBe(false);
  });
});
