import { describe, expect, it } from "vitest";
import { gruposDasRegras, regrasComGrupos, RegrasSchema, type Grupo } from "./regras";

const c = (valor: string) => ({ campo: "cargo" as const, operador: "contem" as const, valor });
const vazias = () => RegrasSchema.parse({});

describe("grupos de regras (OU)", () => {
  it("segmentação antiga: as caixas e as condições são o grupo 1", () => {
    const r = RegrasSchema.parse({ cliente: "sim", condicoes: [c("rh")] });
    expect(gruposDasRegras(r)).toEqual([{ cliente: "sim", condicoes: [c("rh")] }]);
  });

  it("um grupo só continua nas regras de fora, como sempre", () => {
    const r = regrasComGrupos(vazias(), [{ cliente: "sim", condicoes: [c("rh")] }]);
    expect(r.cliente).toBe("sim");
    expect(r.condicoes).toEqual([c("rh")]);
    expect(r.grupos).toEqual([]);
  });

  it("dois grupos vão para grupos, sem caixa de fora, e o vazio sai", () => {
    const g: Grupo[] = [
      { cliente: "sim", condicoes: [] },
      { condicoes: [] },
      { condicoes: [{ campo: "ciclo_vida", operador: "igual", valor: "cliente" }] },
    ];
    const r = regrasComGrupos({ ...vazias(), cliente: "sim", excluir_nomes: ["sicredi"] }, g);
    expect(r.cliente).toBe("");
    expect(r.excluir_nomes).toEqual(["sicredi"]);
    expect(r.grupos).toEqual([
      { cliente: "sim", condicoes: [] },
      { condicoes: [{ campo: "ciclo_vida", operador: "igual", valor: "cliente" }] },
    ]);
  });

  it("caixa marcada fora dos grupos vale para todos (entra em cada grupo)", () => {
    const r = RegrasSchema.parse({
      tipos: ["consultoria"],
      grupos: [{ condicoes: [c("rh")] }, { etapas: ["novo"] }],
    });
    expect(gruposDasRegras(r)).toEqual([
      { tipos: ["consultoria"], condicoes: [c("rh")] },
      { tipos: ["consultoria"], etapas: ["novo"], condicoes: [] },
    ]);
  });

  it("o schema aceita regras antigas sem grupos", () => {
    expect(RegrasSchema.parse({ condicoes: [c("rh")] }).grupos).toEqual([]);
  });
});
