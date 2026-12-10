import { describe, expect, it } from "vitest";
import { contextoDoMarco, notaDaAgenda, type MarcoAgenda } from "./marco-agenda";

describe("notaDaAgenda", () => {
  const a = (id: string, tipo: string, em: string, autor: string | null) => ({
    id,
    tipo,
    occurred_at: em,
    author_id: autor,
  });
  it("pega a primeira anotação da SDR", () => {
    const lista = [
      a("3", "nota", "2026-12-09T10:00:00Z", "sdr"),
      a("2", "nota", "2026-12-08T10:00:00Z", "exec"),
      a("1", "nota", "2026-12-07T10:00:00Z", "sdr"),
      a("0", "ligacao", "2026-12-06T10:00:00Z", "sdr"),
    ];
    expect(notaDaAgenda(lista, "sdr")?.id).toBe("1");
  });
  it("sem SDR no negócio, não há marco por anotação", () => {
    expect(notaDaAgenda([a("1", "nota", "2026-12-07", "x")], null)).toBeNull();
  });
});

describe("contextoDoMarco", () => {
  it("monta só o que existe", () => {
    const m: MarcoAgenda = {
      notaId: null,
      sdr: "Lisiane",
      marcadaEm: "2026-12-07T17:19:00Z",
      reuniaoEm: "2026-12-08T18:00:00Z",
      contato: "Eliza",
      cargo: null,
      origem: "Inbound - Site PDA",
      entrouEm: null,
      toques: 1,
      porte: null,
      segmento: null,
      leadId: null,
    };
    expect(contextoDoMarco(m, () => "08/12")).toEqual([
      "Reunião 08/12",
      "com Eliza",
      "Origem: Inbound - Site PDA",
      "1 toque na cadência",
    ]);
  });
});
