import { describe, expect, it } from "vitest";
import { ordenarPorParecenca } from "./parecenca";

describe("ordenarPorParecenca", () => {
  it("nome igual vem antes dos que só contêm o termo", () => {
    const r = ordenarPorParecenca(
      [{ nome: "DSL HR Group" }, { nome: "EBX Group" }, { nome: "Grou Talent" }, { nome: "Grou" }],
      "GROU",
    ).map((x) => x.nome);
    expect(r).toEqual(["Grou", "Grou Talent", "DSL HR Group", "EBX Group"]);
  });
  it("palavra inteira vem antes de pedaço de palavra", () => {
    const r = ordenarPorParecenca([{ nome: "Agrouppa" }, { nome: "Instituto Grou" }], "grou").map(
      (x) => x.nome,
    );
    expect(r).toEqual(["Instituto Grou", "Agrouppa"]);
  });
});
