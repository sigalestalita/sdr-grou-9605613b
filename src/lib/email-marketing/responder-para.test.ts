import { describe, expect, it } from "vitest";
import { donoResolvido, modoResponderPara, replyToDoDestinatario } from "./responder-para";

const FIXO = "marcela.vaz@grougp.com.br";
const DONO = "maicon.pellizzaro@grougp.com.br";
const DA_VARIAVEL = "tais.oliari@grougp.com.br";

describe("reply-to da campanha", () => {
  it("modo ausente ou desconhecido continua fixo", () => {
    expect(modoResponderPara(null)).toBe("fixo");
    expect(modoResponderPara(undefined)).toBe("fixo");
    expect(modoResponderPara("")).toBe("fixo");
    expect(modoResponderPara("outro")).toBe("fixo");
    expect(modoResponderPara("executivo")).toBe("executivo");
  });

  it("no modo fixo, a resposta vai para o endereço da campanha", () => {
    expect(replyToDoDestinatario({ modo: "fixo", fixo: FIXO, emailDoDono: DONO })).toBe(FIXO);
    expect(replyToDoDestinatario({ fixo: FIXO, emailDoDono: DONO })).toBe(FIXO);
    expect(replyToDoDestinatario({ modo: "fixo", fixo: null })).toBeNull();
  });

  it("no modo fixo, {{executivo}} continua mandando a resposta para o executivo da variável", () => {
    expect(
      replyToDoDestinatario({
        modo: "fixo",
        fixo: FIXO,
        emailDoDono: DONO,
        usaVariavelExecutivo: true,
        emailDaVariavelExecutivo: DA_VARIAVEL,
      }),
    ).toBe(DA_VARIAVEL);
  });

  it("no modo fixo, sem executivo da variável, volta ao endereço da campanha", () => {
    expect(
      replyToDoDestinatario({
        modo: "fixo",
        fixo: FIXO,
        usaVariavelExecutivo: true,
        emailDaVariavelExecutivo: null,
      }),
    ).toBe(FIXO);
    expect(
      replyToDoDestinatario({
        modo: "fixo",
        fixo: FIXO,
        usaVariavelExecutivo: true,
        emailDaVariavelExecutivo: "",
      }),
    ).toBe(FIXO);
  });

  it("no modo executivo, a resposta vai para o dono da empresa", () => {
    expect(
      replyToDoDestinatario({
        modo: "executivo",
        fixo: FIXO,
        emailDoDono: `  ${DONO}  `,
        usaVariavelExecutivo: true,
        emailDaVariavelExecutivo: DA_VARIAVEL,
      }),
    ).toBe(DONO);
  });

  it("no modo executivo, sem dono ou sem e-mail, cai no endereço fixo", () => {
    for (const emailDoDono of [null, undefined, "", "   ", "Maicon", "sem arroba"]) {
      expect(replyToDoDestinatario({ modo: "executivo", fixo: FIXO, emailDoDono })).toBe(FIXO);
    }
    expect(replyToDoDestinatario({ modo: "executivo", fixo: null, emailDoDono: null })).toBeNull();
    expect(donoResolvido("  maicon.pellizzaro@grougp.com.br ")).toBe(DONO);
    expect(donoResolvido("nome sobrenome")).toBeNull();
  });
});
