import { describe, expect, it } from "vitest";
import { conversaAvisa, conversasComNovidade, type QuemEstaOlhando } from "./aviso-do-inbox";

const EU = "eu";
const OUTRA = "outra";
const base: QuemEstaOlhando = {
  userId: EU,
  gestao: false,
  minhasContas: new Set(["meu-numero"]),
  espelhadas: new Set(["meu-numero", "celular-da-colega"]),
};

describe("conversaAvisa", () => {
  it("avisa da conversa atribuída ou assumida por mim", () => {
    expect(conversaAvisa({ assigned_user_id: EU, account_id: "compartilhado" }, base)).toBe(true);
    expect(
      conversaAvisa(
        { assigned_user_id: OUTRA, assumed_by_user_id: EU, account_id: "compartilhado" },
        base,
      ),
    ).toBe(true);
  });

  it("não avisa de conversa sem responsável no celular de uma colega", () => {
    expect(conversaAvisa({ assigned_user_id: null, account_id: "celular-da-colega" }, base)).toBe(
      false,
    );
    // Nem quando o lead é meu: quem atende ali é a dona do número.
    expect(
      conversaAvisa(
        { assigned_user_id: null, account_id: "celular-da-colega", dono_do_lead: EU },
        base,
      ),
    ).toBe(false);
  });

  it("não avisa de conversa sem responsável de lead que não é meu", () => {
    expect(
      conversaAvisa(
        { assigned_user_id: null, account_id: "compartilhado", dono_do_lead: OUTRA },
        base,
      ),
    ).toBe(false);
    expect(conversaAvisa({ assigned_user_id: null, account_id: "compartilhado" }, base)).toBe(
      false,
    );
  });

  it("avisa de conversa sem responsável no meu número ou de lead meu", () => {
    expect(conversaAvisa({ assigned_user_id: null, account_id: "meu-numero" }, base)).toBe(true);
    expect(
      conversaAvisa(
        { assigned_user_id: null, account_id: "compartilhado", dono_do_lead: EU },
        base,
      ),
    ).toBe(true);
  });

  it("gestão não é avisada do próprio celular espelhado", () => {
    const gestao = { ...base, gestao: true };
    expect(conversaAvisa({ assigned_user_id: EU, account_id: "meu-numero" }, gestao)).toBe(false);
    expect(conversaAvisa({ assigned_user_id: EU, account_id: "compartilhado" }, gestao)).toBe(true);
  });
});

describe("conversasComNovidade", () => {
  it("avisa quando a conversa entra na lista ou as não lidas sobem", () => {
    const antes = new Map([["a", 1]]);
    const agora = [
      { id: "a", unread: 2 },
      { id: "b", unread: 1 },
    ];
    expect(conversasComNovidade(antes, agora).map((c) => c.id)).toEqual(["a", "b"]);
  });

  it("não avisa quando só a hora mudou (mensagem enviada pela Grou)", () => {
    const antes = new Map([["a", 3]]);
    expect(conversasComNovidade(antes, [{ id: "a", unread: 3 }])).toEqual([]);
    expect(conversasComNovidade(antes, [{ id: "a", unread: 1 }])).toEqual([]);
  });
});
