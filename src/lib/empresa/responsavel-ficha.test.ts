import { describe, expect, it } from "vitest";
import {
  CAMPOS_RESPONSAVEL,
  ENTIDADES_RESPONSAVEL,
  campoPermitido,
  rotuloResponsavel,
} from "./responsavel-ficha";

describe("responsável na ficha", () => {
  it("não deixa trocar o nome original do RD", () => {
    for (const entidade of ENTIDADES_RESPONSAVEL) {
      expect(campoPermitido(entidade, "owner_original")).toBe(false);
      expect(campoPermitido(entidade, "rd_owner")).toBe(false);
      expect(campoPermitido(entidade, "sdr_original")).toBe(false);
    }
    expect(campoPermitido("negocio", "owner_user_id")).toBe(true);
    expect(campoPermitido("negocio", "cs_responsavel_id")).toBe(false);
    expect(campoPermitido("contato", "owner_user_id")).toBe(true);
    expect(campoPermitido("lead", "assigned_to")).toBe(true);
    expect(campoPermitido("cliente", "comercial_responsavel_id")).toBe(true);
  });

  it("a lista de campos não contém coluna original", () => {
    const todos = Object.values(CAMPOS_RESPONSAVEL).flat();
    expect(todos.some((c) => c.endsWith("_original") || c.startsWith("rd_"))).toBe(false);
  });

  it("sem usuário no Compass quando o RD tem dono e o Compass não", () => {
    expect(rotuloResponsavel({ userId: null, rd: "fabricio" })).toEqual({
      principal: "Sem usuário no Compass",
      rd: "No RD: fabricio",
    });
    expect(rotuloResponsavel({ userId: null, rd: null, vazio: "Sem SDR" })).toEqual({
      principal: "Sem SDR",
      rd: "No RD: sem dono",
    });
    expect(rotuloResponsavel({ userId: "u1", nome: "Isac Schardosim", rd: "fabricio" })).toEqual({
      principal: "Isac Schardosim",
      rd: "No RD: fabricio",
    });
  });
});

import { rotuloDoNegocio } from "./responsavel-ficha";

describe("rotuloDoNegocio", () => {
  it("sem executivo e com dono no Compass, mostra o dono e esconde o 'No RD'", () => {
    const r = rotuloDoNegocio("executivo_user_id", {
      userId: null,
      ownerUserId: "u1",
      ownerNome: "Maicon Pellizzaro",
      rd: "Maicon Pellizzaro",
    });
    expect(r).toEqual({
      vazio: "Maicon Pellizzaro (dono)",
      rd: null,
      nota: "Sem executivo próprio: vale o dono",
    });
  });
  it("SDR não repete o dono do RD", () => {
    expect(
      rotuloDoNegocio("sdr_user_id", { userId: null, ownerUserId: "u1", rd: "Maicon" }),
    ).toEqual({ vazio: "Sem SDR", rd: null, nota: "" });
  });
  it("dono continua com a linha do RD", () => {
    expect(
      rotuloDoNegocio("owner_user_id", { userId: "u1", ownerUserId: "u1", rd: "Maicon" }).rd,
    ).toBe("Maicon");
  });
  it("sem dono e sem executivo", () => {
    expect(rotuloDoNegocio("executivo_user_id", { userId: null, ownerUserId: null }).vazio).toBe(
      "Sem executivo",
    );
  });
});
