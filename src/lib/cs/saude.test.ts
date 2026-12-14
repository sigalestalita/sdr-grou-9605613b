import { describe, expect, it } from "vitest";
import {
  DEFAULT_HEALTH_OPTIONS,
  DEFAULT_HEALTH_SIGNAL_POINTS,
  computeHealthScore,
  type HealthWeights,
} from "@/lib/cs-types";
import {
  montarEntradaDeSaude,
  clienteRespondeu,
  respondeuNoWhatsapp,
  sinalUsadoNaSaude,
  temSinaleira,
} from "./saude";

const PESOS: HealthWeights = {
  sinaleira: 40,
  agenda: 20,
  whatsapp: 10,
  proposta_aberta: 10,
  masterclass: 10,
  analista_pda: 10,
  plataforma_cs: 0,
};
const vazio = {
  eventos90d: [],
  propostaAberta: false,
  temParticipacaoMasterclass: false,
  tags: [],
  analistaPda: false,
};
const score = (e: Parameters<typeof montarEntradaDeSaude>[0]) =>
  computeHealthScore(
    montarEntradaDeSaude(e),
    PESOS,
    DEFAULT_HEALTH_SIGNAL_POINTS,
    DEFAULT_HEALTH_OPTIONS,
  );

describe("temSinaleira", () => {
  it("vale com login PDA ou com cor vinda da planilha", () => {
    expect(temSinaleira({ login_pda: "acme" }, "sem_dado")).toBe(true);
    expect(temSinaleira({ login_pda: null }, "verde")).toBe(true);
    expect(temSinaleira({ login_pda: "" }, "vermelho")).toBe(true);
    expect(temSinaleira({ login_pda: null }, "sem_dado")).toBe(false);
    expect(temSinaleira({ login_pda: null }, "preto")).toBe(false);
  });

  it("não vale para quem não é licença PDA", () => {
    expect(temSinaleira({ tipo_servico: "consultoria", login_pda: "x" }, "verde")).toBe(false);
  });

  it("não vale quando o tipo do lead é consultoria, nem se a cor for azul", () => {
    expect(temSinaleira({ tipo_lead: "consultoria", login_pda: "x" }, "verde")).toBe(false);
    expect(
      temSinaleira(
        { tipo_lead: "consultoria", tipo_servico: "licenca_pda", login_pda: "x" },
        "azul",
      ),
    ).toBe(false);
    expect(temSinaleira({ tipo_lead: "consultoria", login_pda: null }, "azul")).toBe(false);
  });

  it("empresa e azul continuam na sinaleira", () => {
    expect(temSinaleira({ tipo_lead: "empresa", login_pda: "x" }, "sem_dado")).toBe(true);
    expect(temSinaleira({ tipo_lead: "empresa", login_pda: null }, "azul")).toBe(true);
    expect(
      temSinaleira({ tipo_lead: "empresa", tipo_servico: null, login_pda: null }, "verde"),
    ).toBe(true);
    expect(temSinaleira({ login_pda: null }, "azul")).toBe(true);
  });
});

describe("sinal usado no recálculo", () => {
  it("consultoria não herda a cor da planilha de créditos", () => {
    expect(sinalUsadoNaSaude("consultoria", "sem_dado", "vermelho")).toBe("sem_dado");
    expect(sinalUsadoNaSaude("consultoria", "verde", "azul")).toBe("verde");
  });

  it("empresa usa o snapshot, e azul permanece azul", () => {
    expect(sinalUsadoNaSaude("empresa", "sem_dado", "azul")).toBe("azul");
    expect(sinalUsadoNaSaude("empresa", "verde", null)).toBe("verde");
    expect(sinalUsadoNaSaude(null, "amarelo", "vermelho")).toBe("vermelho");
  });
});

describe("clienteRespondeu", () => {
  it("e-mail do cliente que chegou conta como resposta; e-mail enviado não", () => {
    expect(
      clienteRespondeu([{ event_type: "email_recebido", channel: "email", metadata: {} }]),
    ).toBe(true);
    expect(
      clienteRespondeu([{ event_type: "email_enviado", channel: "email", metadata: {} }]),
    ).toBe(false);
  });
});

describe("respondeuNoWhatsapp", () => {
  it("mensagem do cliente que chegou conta como resposta", () => {
    expect(
      respondeuNoWhatsapp([{ event_type: "whatsapp_recebido", channel: "whatsapp", metadata: {} }]),
    ).toBe(true);
  });

  it("envio sem resposta não conta; registro manual respondido conta", () => {
    expect(
      respondeuNoWhatsapp([{ event_type: "whatsapp_enviado", channel: "whatsapp", metadata: {} }]),
    ).toBe(false);
    expect(
      respondeuNoWhatsapp([
        { event_type: "contato", channel: "whatsapp", metadata: { answered: true } },
      ]),
    ).toBe(true);
  });
});

describe("health score com as entradas novas", () => {
  it("consultoria não soma a sinaleira de créditos; o restante dos critérios continua", () => {
    const comWhatsapp = {
      ...vazio,
      eventos90d: [{ event_type: "whatsapp_recebido", channel: "whatsapp", metadata: null }],
    };
    const consultoria = score({
      ...comWhatsapp,
      cliente: { tipo_lead: "consultoria", login_pda: "x" },
      signal: "verde",
    });
    const semSinaleira = score({
      ...comWhatsapp,
      cliente: { login_pda: null },
      signal: "sem_dado",
    });
    // 10 de 60: os 40 da sinaleira saem da conta, como quem não tem sinaleira
    expect(consultoria).toBe(semSinaleira);
    expect(consultoria).toBe(17);
    expect(
      montarEntradaDeSaude({
        ...vazio,
        cliente: { tipo_lead: "consultoria", login_pda: "x" },
        signal: "azul",
      }).hasSinaleira,
    ).toBe(false);
  });

  it("cliente verde sem login PDA deixa de ficar zerado", () => {
    // 40 de 100 possíveis: a sinaleira agora entra na conta
    expect(score({ ...vazio, cliente: { login_pda: null }, signal: "verde" })).toBe(40);
  });

  it("sem sinaleira, renormaliza sobre o resto; o WhatsApp respondido pontua", () => {
    const s = score({
      ...vazio,
      cliente: { login_pda: null },
      signal: "sem_dado",
      eventos90d: [{ event_type: "whatsapp_recebido", channel: "whatsapp", metadata: null }],
    });
    // 10 de 60 (os 40 da sinaleira saem da conta)
    expect(s).toBe(17);
  });

  it("vermelho sem nenhum engajamento continua zero", () => {
    expect(score({ ...vazio, cliente: { login_pda: "x" }, signal: "vermelho" })).toBe(0);
  });

  it("uso da plataforma de CS pontua o peso dele", () => {
    const pesos = { ...PESOS, proposta_aberta: 0, plataforma_cs: 10 };
    const base = { ...vazio, cliente: { login_pda: "x" }, signal: "vermelho" as const };
    const sem = computeHealthScore(montarEntradaDeSaude(base), pesos);
    const com = computeHealthScore(montarEntradaDeSaude({ ...base, usaPlataforma: true }), pesos);
    expect(sem).toBe(0);
    expect(com).toBe(10);
  });
});
