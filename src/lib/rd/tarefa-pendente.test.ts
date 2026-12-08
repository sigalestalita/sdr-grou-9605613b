import { describe, expect, it } from "vitest";
import { escolherTarefaPendente } from "./historico-do-negocio.server";

const agora = new Date("2026-12-08T18:00:00Z").getTime();

describe("escolherTarefaPendente", () => {
  it("a primeira a partir de hoje", () => {
    const t = escolherTarefaPendente(
      [
        { _id: "a", subject: "Antiga", date: "2026-11-20T11:00:00Z" },
        { _id: "b", subject: "Fup proposta para 2027", date: "2026-12-15T11:00:00Z" },
        { _id: "c", subject: "Mais longe", date: "2027-01-10T11:00:00Z" },
      ],
      agora,
    );
    expect(t?.id).toBe("b");
  });
  it("todas no passado: a mais recente; nenhuma: null", () => {
    expect(
      escolherTarefaPendente(
        [
          { _id: "a", subject: "A", date: "2026-11-20T11:00:00Z" },
          { _id: "b", subject: "B", date: "2026-12-01T11:00:00Z" },
        ],
        agora,
      )?.id,
    ).toBe("b");
    expect(escolherTarefaPendente([], agora)).toBeNull();
  });
});
