import { describe, expect, it } from "vitest";
import { escolherExecutivo, usaExecutivo, variaveisDoExecutivo, whatsappNormalizado } from "./executivo";
import { renderEmail, variaveisDesconhecidas } from "./render";

const maicon = { id: "m", nome: "Maicon Pellizzaro", email: "maicon@exemplo.invalid", whatsapp: "5551991915875" };

describe("executivo da conta no e-mail", () => {
  it("ordem: CS, dono da empresa, dono no RD; só quem tem WhatsApp", () => {
    const cad = new Map([["m", maicon]]);
    expect(escolherExecutivo([null, "x", "m"], cad)?.id).toBe("m");
    expect(escolherExecutivo(["x", null], cad)).toBeNull();
  });
  it("normaliza o WhatsApp", () => {
    expect(whatsappNormalizado("51 99191-5875")).toBe("5551991915875");
    expect(whatsappNormalizado("+55 (51) 99191-5875")).toBe("5551991915875");
    expect(whatsappNormalizado("123")).toBeNull();
  });
  it("variáveis entram no link; sem executivo vale o padrão do texto", () => {
    const corpo = "[[Falar com {{executivo_primeiro_nome|a Grou}}|https://wa.me/{{executivo_whatsapp|5551991892049}}]]";
    const com = renderEmail({ assunto: "x", corpo, formato: "texto", contato: { email: "a@exemplo.invalid" }, urlDescadastro: "#", extras: variaveisDoExecutivo(maicon) });
    expect(com.html).toContain("wa.me/5551991915875");
    expect(com.html).toContain("Falar com Maicon");
    const sem = renderEmail({ assunto: "x", corpo, formato: "texto", contato: { email: "a@exemplo.invalid" }, urlDescadastro: "#" });
    expect(sem.html).toContain("wa.me/5551991892049");
    expect(sem.html).toContain("Falar com a Grou");
    expect(usaExecutivo(corpo)).toBe(true);
    expect(variaveisDesconhecidas(corpo)).toEqual([]);
  });
});
