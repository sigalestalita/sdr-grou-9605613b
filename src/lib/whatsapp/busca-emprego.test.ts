import { describe, expect, it } from "vitest";
import { EMAIL_DE_RH, procuraEmprego, respostaParaCandidato } from "./busca-emprego";

describe("procuraEmprego", () => {
  it("reconhece o caso real que chegou pelo anúncio", () => {
    expect(procuraEmprego("Bom dia, vocês estão contratando?")).toBe(true);
  });

  it("reconhece as outras formas de pedir vaga", () => {
    for (const t of [
      "tem vaga de analista?",
      "gostaria de enviar meu currículo",
      "posso mandar meu CV?",
      "estou procurando emprego",
      "queria trabalhar com vocês",
      "como faço para me candidatar?",
      "vocês têm processo seletivo aberto?",
    ]) {
      expect(procuraEmprego(t), t).toBe(true);
    }
  });

  it("não confunde com quem quer comprar", () => {
    for (const t of [
      "quero contratar o PDA para minha equipe",
      "como faço para contratar a licença?",
      "quero contratar vocês para um treinamento",
      "quanto custa a licença PDA?",
      "quero mais informações sobre a Black September",
    ]) {
      expect(procuraEmprego(t), t).toBe(false);
    }
  });

  it("não confunde quem trabalha com recrutamento (o cliente da Grou) com candidato", () => {
    for (const t of [
      "hoje sou Co-founder e Head de Recrutamento e Seleção",
      "Perfeito, eu sou psicóloga e sou sócia da quero talentos, empresa de recrutamento e seleção",
      "Para desenvolvimento e recrutamento e seleção",
      "Já vi para recrutamento, não sabia que poderia usar para clientes,",
      "Olá tudo bem \nFaço recrutamento para várias empresas e gostaria de entender para fazer recrutamento",
      "Estou entrando na área de recrutamento e Seleção",
      "usamos no nosso processo seletivo",
      "quero usar o PDA no recrutamento",
    ]) {
      expect(procuraEmprego(t), t).toBe(false);
    }
  });

  it("não confunde resposta automática de outra empresa com candidato", () => {
    for (const t of [
      "Olá, seja bem-vindo(a)! 👋\n\nEste é o canal exclusivo para envio de currículos.",
      "Olá! 😊\nSomos a RH Solutions,\nAgradecemos o seu contato!\n\nSe você é candidato(a), envie por e-mail",
    ]) {
      expect(procuraEmprego(t), t).toBe(false);
    }
  });

  it("aguenta vazio", () => {
    expect(procuraEmprego("")).toBe(false);
    expect(procuraEmprego(null)).toBe(false);
  });
});

describe("respostaParaCandidato", () => {
  it("usa o primeiro nome e manda para o RH", () => {
    const r = respostaParaCandidato("Eduardo Lima");
    expect(r.startsWith("Oi Eduardo!")).toBe(true);
    expect(r).toContain(EMAIL_DE_RH);
  });

  it("funciona sem nome", () => {
    expect(respostaParaCandidato(null).startsWith("Oi!")).toBe(true);
  });

  it("não promete retorno que a gente não vai dar", () => {
    const r = respostaParaCandidato("Ana");
    expect(r.toLowerCase()).not.toContain("entraremos em contato");
    expect(r.toLowerCase()).not.toContain("retornamos");
  });
});
