import { describe, expect, it } from "vitest";
import { gruposDasRegras, regrasComGrupos, RegrasSchema } from "./regras";

const c = (valor: string) => ({ campo: "cargo" as const, operador: "contem" as const, valor });

describe("grupos de condições (OU)", () => {
  it("segmentação antiga: as condições são o grupo 1", () => {
    expect(gruposDasRegras({ condicoes: [c("rh")], grupos: [] })).toEqual([[c("rh")]]);
  });
  it("um grupo só continua em condicoes", () => {
    expect(regrasComGrupos([[c("rh")]])).toEqual({ condicoes: [c("rh")], grupos: [] });
  });
  it("dois grupos vão para grupos e descartam o vazio", () => {
    expect(regrasComGrupos([[c("rh")], [], [c("consult")]])).toEqual({
      condicoes: [],
      grupos: [{ condicoes: [c("rh")] }, { condicoes: [c("consult")] }],
    });
  });
  it("o schema aceita regras antigas sem grupos", () => {
    expect(RegrasSchema.parse({ condicoes: [c("rh")] }).grupos).toEqual([]);
  });
});
