import { describe, expect, it } from "vitest";
import {
  avisoDataImportada,
  dataCriacaoDoNegocio,
  dataFechamentoDoNegocio,
  marcosDoNegocio,
} from "./data-original";

describe("data original do negócio", () => {
  it("prefere created_at_original, depois a data do espelho do RD, depois a importação", () => {
    expect(
      dataCriacaoDoNegocio({
        created_at_original: "2026-02-11T23:55:00Z",
        rd_created_at: "2026-02-11T23:55:00Z",
        created_at: "2026-10-19T18:00:00Z",
      }),
    ).toBe("2026-02-11T23:55:00Z");
    expect(
      dataCriacaoDoNegocio({
        created_at_original: null,
        rd_created_at: "2026-02-11T23:55:00Z",
        created_at: "2026-10-19T18:00:00Z",
      }),
    ).toBe("2026-02-11T23:55:00Z");
    expect(
      dataCriacaoDoNegocio({
        created_at_original: "  ",
        rd_created_at: null,
        created_at: "2026-10-19T18:00:00Z",
      }),
    ).toBe("2026-10-19T18:00:00Z");
  });

  it("fechamento usa closed_at_original e cai para closed_at", () => {
    expect(
      dataFechamentoDoNegocio({
        closed_at_original: "2026-02-11T23:57:00Z",
        closed_at: "2026-10-19T18:00:00Z",
      }),
    ).toBe("2026-02-11T23:57:00Z");
    expect(
      dataFechamentoDoNegocio({ closed_at_original: null, closed_at: "2026-10-19T18:00:00Z" }),
    ).toBe("2026-10-19T18:00:00Z");
    expect(dataFechamentoDoNegocio({ closed_at_original: null, closed_at: null })).toBeNull();
  });

  it("o caso Statum mostra 11/02/2026 e avisa que antes aparecia a importação", () => {
    const aviso = avisoDataImportada("2026-02-11T23:55:00Z", "2026-10-19T18:00:00Z");
    expect(aviso).toContain("11/02/2026");
    expect(aviso).toContain("19/10/2026");
    expect(aviso).toMatch(/importação/);
    expect(avisoDataImportada("2026-02-11T12:00:00Z", "2026-02-11T18:00:00Z")).toBeNull();
  });

  it("marcos da linha do tempo usam a data original no ganho e na criação", () => {
    const marcos = marcosDoNegocio({
      id: "d1",
      nome: "Statum | Recarga PDA Fev 26",
      status: "won",
      valor: 1879,
      ownerOriginal: "fabricio",
      created_at_original: "2026-02-11T23:55:00Z",
      created_at: "2026-10-19T18:00:00Z",
      closed_at_original: "2026-02-11T23:57:00Z",
      closed_at: "2026-10-19T18:00:00Z",
    });
    expect(marcos.map((m) => m.titulo)).toEqual([
      "Negócio criado · Statum | Recarga PDA Fev 26",
      "Negócio ganho · Statum | Recarga PDA Fev 26",
    ]);
    expect(marcos[0]?.quando).toBe("2026-02-11T23:55:00Z");
    expect(marcos[0]?.detalhe).toContain("Dono no RD: fabricio");
    expect(marcos[0]?.detalhe).toContain("19/10/2026");
    expect(marcos[1]?.quando).toBe("2026-02-11T23:57:00Z");
  });
});
