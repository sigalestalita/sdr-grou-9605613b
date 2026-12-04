import { describe, expect, it } from "vitest";
import { etapaAoEnviarProposta, type EtapaDoFunil } from "./etapa-proposta";

const novos: EtapaDoFunil[] = [
  { id: "ag", slug: "agendamento", nome: "Agendamento", kind: "open" },
  { id: "fp", slug: "fazer-proposta", nome: "Fazer proposta", kind: "open" },
  { id: "ep", slug: "envio-proposta", nome: "Envio de proposta", kind: "open" },
  { id: "td", slug: "tomada-decisao", nome: "Em tomada de decisão", kind: "open" },
  { id: "oc", slug: "emissao-oc", nome: "Emissão de OC/Contrato", kind: "open" },
  { id: "v", slug: "venda", nome: "Venda", kind: "won" },
];

describe("etapaAoEnviarProposta", () => {
  it("de Fazer proposta (ou antes) vai para Envio de proposta", () => {
    expect(etapaAoEnviarProposta(novos, "fp")).toBe("ep");
    expect(etapaAoEnviarProposta(novos, "ag")).toBe("ep");
    expect(etapaAoEnviarProposta(novos, null)).toBe("ep");
  });
  it("não volta quem já passou do envio nem quem fechou", () => {
    expect(etapaAoEnviarProposta(novos, "ep")).toBe(null);
    expect(etapaAoEnviarProposta(novos, "td")).toBe(null);
    expect(etapaAoEnviarProposta(novos, "oc")).toBe(null);
    expect(etapaAoEnviarProposta(novos, "v")).toBe(null);
  });
  it("acha a etapa nos outros funis", () => {
    expect(
      etapaAoEnviarProposta(
        [
          { id: "s", slug: "selecionados", nome: "Selecionados", kind: "open" },
          { id: "p", slug: "proposta", nome: "Proposta", kind: "open" },
        ],
        "s",
      ),
    ).toBe("p");
    expect(
      etapaAoEnviarProposta(
        [
          { id: "q", slug: "qualificacao", nome: "Qualificação", kind: "open" },
          { id: "e", slug: "envio-de-proposta", nome: "Envio de Proposta", kind: "open" },
          { id: "d", slug: "em-tomada-de-decisao", nome: "Em tomada de decisão", kind: "open" },
        ],
        "d",
      ),
    ).toBe(null);
  });
  it("funil sem etapa de envio: não mexe", () => {
    expect(
      etapaAoEnviarProposta([{ id: "i", slug: "indicado", nome: "Indicado", kind: "open" }], "i"),
    ).toBe(null);
  });
});
