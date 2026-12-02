import { expect, it } from "vitest";
import { colunaDoEngajamento, negocioInterrompeNutricao } from "./campanha";
it("duas aberturas usam o horário da última para não perder a segunda após a rodada", () =>
  expect(colunaDoEngajamento({ tipo: "email_aberto", entidade: "lead", min_aberturas: 2 })).toBe(
    "ultima_abertura_em",
  ));
it("uma abertura preserva o gatilho antigo", () =>
  expect(colunaDoEngajamento({ tipo: "email_aberto", entidade: "lead" })).toBe("aberto_em"));
it("clique preserva seu horário", () =>
  expect(colunaDoEngajamento({ tipo: "email_clicado", entidade: "lead" })).toBe("clicado_em"));
it("negócio aberto para nutrição", () =>
  expect(negocioInterrompeNutricao("open", null, "2026-12-03T12:00:00Z")).toBe(true));
it("compra depois da entrada para nutrição", () =>
  expect(negocioInterrompeNutricao("won", "2026-12-04T12:00:00Z", "2026-12-03T12:00:00Z")).toBe(
    true,
  ));
it("compra anterior não impede nutrir clientes ativos", () =>
  expect(negocioInterrompeNutricao("won", "2026-11-01T12:00:00Z", "2026-12-03T12:00:00Z")).toBe(
    false,
  ));
it("negócio perdido não para nutrição", () =>
  expect(negocioInterrompeNutricao("lost", null, "2026-12-03T12:00:00Z")).toBe(false));
