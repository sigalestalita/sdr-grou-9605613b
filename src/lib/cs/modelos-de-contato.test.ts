import { describe, expect, it } from "vitest";
import { MODELOS, camposEmAberto, modelosSugeridos, preencherModelo } from "./modelos-de-contato";

const base = {
  cor: "amarelo",
  semanasNaCor: 2,
  emCarencia: false,
  urgencia: "atencao",
  tagUso: null,
  mesDoContrato: 5,
};

describe("modelos do playbook v4 no card", () => {
  it("catálogo carregado do v4, com ids únicos", () => {
    expect(MODELOS.length).toBeGreaterThan(40);
    expect(new Set(MODELOS.map((m) => m.id)).size).toBe(MODELOS.length);
  });
  it("carência sugere só onboarding", () => {
    const s = modelosSugeridos({ ...base, emCarencia: true });
    expect(s.every((x) => x.modelo.grupo === "onboarding" || x.modelo.id === "biblioteca_cs")).toBe(
      true,
    );
  });
  it("vermelho começa pela pesquisa dos 4 motivos", () => {
    const s = modelosSugeridos({ ...base, cor: "vermelho", urgencia: "urgente" });
    expect(s[0].modelo.id).toBe("retencao_pesquisa");
    expect(s.map((x) => x.modelo.id)).not.toContain("cruzada_tendencias");
  });
  it("amarelo em recrutamento oferece Construção de Cargos, não PDI", () => {
    const ids = modelosSugeridos({ ...base, tagUso: "recrutamento" }).map((x) => x.modelo.id);
    expect(ids).toContain("convite_mc_cargos");
    expect(ids).not.toContain("convite_mc_pdi");
  });
  it("verde oferece expansão; azul segue o verde", () => {
    const v = modelosSugeridos({ ...base, cor: "verde" }).map((x) => x.modelo.id);
    expect(v).toContain("cruzada_combinado");
    expect(modelosSugeridos({ ...base, cor: "azul" }).map((x) => x.modelo.id)).toEqual(v);
  });
  it("preenche os nomes e aponta o que falta", () => {
    const t = preencherModelo("Olá, [Nome]! Sou a [Nome CS]. [Link da Agenda]", {
      nome: "Ana Paula Souza",
      cs: "Marcela Vaz",
    });
    expect(t).toBe("Olá, Ana! Sou a Marcela. [Link da Agenda]");
    expect(camposEmAberto(t)).toEqual(["[Link da Agenda]"]);
  });
});
