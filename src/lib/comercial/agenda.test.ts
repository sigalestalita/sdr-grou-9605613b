import { describe, expect, it } from "vitest";
import {
  ehFaseAgenda,
  ehFechamentoDeAgenda,
  etapaDaOportunidade,
  etapaDePerda,
  precisaTemperatura,
} from "./agenda";

const novos = [
  { id: "ag", slug: "agendamento", ordem: 1 },
  { id: "vi", slug: "validacao-influenciadores", ordem: 2 },
  { id: "vd", slug: "validacao-decisor", ordem: 3 },
  { id: "ve", slug: "venda", ordem: 8 },
  { id: "pe", slug: "perda", ordem: 9 },
];
// Cross sell: a Agenda veio do RD e ficou no fim da ordem.
const cross = [
  { id: "cs", slug: "clientes-selecionados", ordem: 1 },
  { id: "pr", slug: "envio-de-proposta", ordem: 6 },
  { id: "ag", slug: "agendamento", ordem: 11 },
  { id: "vd", slug: "validacao-com-o-decisor", ordem: 12 },
  { id: "pe", slug: "perda", ordem: 7 },
];

describe("fase Agenda", () => {
  it("reconhece a etapa e os fechamentos de agenda", () => {
    expect(ehFaseAgenda("agendamento")).toBe(true);
    expect(ehFaseAgenda("envio-proposta")).toBe(false);
    expect(ehFechamentoDeAgenda("Agenda sem oportunidade")).toBe(true);
    expect(ehFechamentoDeAgenda("No-show")).toBe(true);
    expect(ehFechamentoDeAgenda("Preço")).toBe(false);
  });
  it("virou oportunidade: a etapa seguinte à Agenda", () => {
    expect(etapaDaOportunidade(novos)?.id).toBe("vi");
    expect(etapaDaOportunidade(cross)?.id).toBe("vd");
  });
  it("perda e temperatura", () => {
    expect(etapaDePerda(novos)?.id).toBe("pe");
    expect(precisaTemperatura("no_show")).toBe(false);
    expect(precisaTemperatura("sem_oportunidade")).toBe(true);
  });
});
