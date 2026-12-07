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
