import { describe, expect, it } from "vitest";
import { passaNoPublico } from "./sinaleira-painel";

describe("passaNoPublico", () => {
  const empresa = { consultoria: false };
  const consultoria = { consultoria: true };

  it("por padrão (empresas) esconde consultorias", () => {
    expect(passaNoPublico(empresa, "empresa")).toBe(true);
    expect(passaNoPublico(consultoria, "empresa")).toBe(false);
  });

  it("consultorias mostra só consultorias", () => {
    expect(passaNoPublico(consultoria, "consultoria")).toBe(true);
    expect(passaNoPublico(empresa, "consultoria")).toBe(false);
  });

  it("todas mostra as duas", () => {
    expect(passaNoPublico(empresa, "todas")).toBe(true);
    expect(passaNoPublico(consultoria, "todas")).toBe(true);
  });
});
