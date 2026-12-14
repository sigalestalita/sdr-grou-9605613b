import { describe, expect, it } from "vitest";
import { linhaDeEmailDaEmpresa } from "./empresa-unificada.functions";

const nome = new Map([["u1", "Taís Oliari"]]);
const base = {
  id: "e1",
  from_email: "ana@cliente.com.br",
  from_name: "Ana",
  to_emails: ["tais.oliari@grougp.com.br"],
  subject: "Proposta",
  snippet: "Podemos falar quinta?",
  received_at: "2026-12-14T19:52:10.463Z",
  owner_user_id: "u1",
};

describe("linhaDeEmailDaEmpresa", () => {
  it("recebido mostra quem mandou e de qual caixa", () => {
    const l = linhaDeEmailDaEmpresa({ ...base, direction: "inbound" }, nome);
    expect(l.tipo).toBe("email");
    expect(l.descricao).toBe("Recebido de Ana · Proposta\nPodemos falar quinta?");
    expect(l.autor).toBe("caixa de Taís Oliari");
  });

  it("enviado mostra para quem e quem enviou", () => {
    const l = linhaDeEmailDaEmpresa(
      { ...base, direction: "outbound", to_emails: ["ana@cliente.com.br"], subject: "" },
      nome,
    );
    expect(l.descricao.startsWith("Enviado para ana@cliente.com.br · (sem assunto)")).toBe(true);
    expect(l.autor).toBe("Taís Oliari");
  });
});
