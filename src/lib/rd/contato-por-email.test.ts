import { describe, expect, it } from "vitest";
import { adotarPorEmail, indicePorEmail } from "./contato-por-email";

describe("contato do RD adota o contato do Compass pelo e-mail", () => {
  const contatos = [
    { id: "lead", email: "Beatriz.Durand@ccmgroup.com.br ", rd_contact_id: null },
    { id: "rd", email: "outra@x.com", rd_contact_id: "6abe" },
    { id: "mesclado", email: "m@x.com", rd_contact_id: null, absorvido_por: "lead" },
  ];

  it("indexa só quem não tem id do RD nem foi mesclado", () => {
    const idx = indicePorEmail(contatos);
    expect([...idx.keys()]).toEqual(["beatriz.durand@ccmgroup.com.br"]);
  });

  it("acha pelo e-mail sem diferenciar maiúscula e espaço, e não adota duas vezes", () => {
    const idx = indicePorEmail(contatos);
    expect(adotarPorEmail(idx, [null, "beatriz.durand@CCMGROUP.com.br"])?.id).toBe("lead");
    expect(adotarPorEmail(idx, ["beatriz.durand@ccmgroup.com.br"])).toBeNull();
  });

  it("sem e-mail ou sem par, cria normalmente", () => {
    const idx = indicePorEmail(contatos);
    expect(adotarPorEmail(idx, [])).toBeNull();
    expect(adotarPorEmail(idx, ["ninguem@x.com"])).toBeNull();
  });
});
