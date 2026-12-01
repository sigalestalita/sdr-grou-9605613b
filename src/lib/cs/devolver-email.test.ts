import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
const { chaveDoEmail, montarDevolucao, podeDevolverPara } = await import("./devolver-email.server");

const base = {
  para: "marcela.vaz@grougp.com.br",
  fromEmail: "cliente@empresa.com",
  fromName: "Cliente <Teste>",
  to: ["marcela.vaz@grougp.com.br"],
  cc: [],
  subject: "Proposta",
  text: "Olá",
  html: null,
  date: "2026-11-27T14:45:22.328Z",
  anexos: [{ nome: "a.pdf", tipo: "application/pdf", base64: "SGVsbG8=" }],
};

describe("devolver e-mail retido", () => {
  it("só devolve para caixas da Grou", () => {
    expect(podeDevolverPara("marcela.vaz@grougp.com.br")).toBe(true);
    expect(podeDevolverPara("alguem@gmail.com")).toBe(false);
    expect(podeDevolverPara(null)).toBe(false);
  });
  it("monta o e-mail com responder-para do remetente e anexos", () => {
    const m = montarDevolucao(base);
    expect(m.to).toEqual(["marcela.vaz@grougp.com.br"]);
    expect(m.replyTo).toBe("cliente@empresa.com");
    expect(m.from).toBe('"Cliente Teste (via Compass)" <marketing@grougp.com.br>');
    expect(m.attachments).toEqual([
      { filename: "a.pdf", content: "SGVsbG8=", content_type: "application/pdf" },
    ]);
    expect(m.html).toContain("27/11/2026");
    expect(m.html).toContain("Olá");
  });
  it("mesma mensagem, mesma chave", () => {
    expect(chaveDoEmail(base)).toBe(chaveDoEmail({ ...base }));
    expect(chaveDoEmail(base)).not.toBe(chaveDoEmail({ ...base, subject: "Outro" }));
  });
});
