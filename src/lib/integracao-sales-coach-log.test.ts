import { describe, expect, it } from "vitest";
import { resumoDaChamada, resumoDaResposta } from "./integracao-sales-coach-log";

describe("registro das chamadas do Sales Coach", () => {
  it("guarda ação, reunião e negócio, sem o texto da nota", () => {
    const r = resumoDaChamada({
      action: "nota",
      id: "abc",
      texto: "conteúdo longo da nota",
      reuniao: {
        id: "r1",
        titulo: "Lupeon",
        conduzida_por: { email: "maicon@grougp.com.br" },
        participante: { email: "eliza@lupeon.com.br" },
      },
    });
    expect(r.negocio).toBe("abc");
    expect(r.nota_tamanho).toBe(22);
    expect(JSON.stringify(r)).not.toContain("conteúdo longo");
    expect((r.reuniao as Record<string, unknown>).participante).toBe("eliza@lupeon.com.br");
  });
  it("na busca, conta as opções devolvidas", () => {
    expect(resumoDaResposta({ negocios: [{ name: "Lupeon", status: "ongoing" }] })).toEqual({
      opcoes: 1,
      nomes: ["Lupeon (ongoing)"],
    });
  });
});
