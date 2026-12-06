import { describe, expect, it, vi } from "vitest";
import { valorDoNegocioRd } from "./valor-do-negocio";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
const { toNumber } = await import("./rd-transform.server");

describe("valor do negócio na releitura", () => {
  it("o backup inteiro (vírgula perdida) não vence itens nem o valor do ADM", () => {
    const backup = toNumber("32748");
    const certo = toNumber("3.274,80");
    expect(backup).toBe(32748);
    expect(certo).toBe(3274.8);

    expect(
      valorDoNegocioRd({
        nativo: null,
        totalItens: certo,
        admBruto: null,
        admLiquido: null,
        backup,
      }),
    ).toEqual({ amount: 3274.8, fonte: "itens" });

    expect(
      valorDoNegocioRd({
        nativo: 0,
        totalItens: null,
        admBruto: toNumber("R$ 3.274,80"),
        admLiquido: null,
        backup,
      }),
    ).toEqual({ amount: 3274.8, fonte: "adm_bruto" });

    expect(
      valorDoNegocioRd({
        nativo: null,
        totalItens: null,
        admBruto: null,
        admLiquido: toNumber("3.274,80"),
        backup,
      }),
    ).toEqual({ amount: 3274.8, fonte: "adm_liquido" });
  });

  it("item que soma zero também bloqueia o backup", () => {
    expect(
      valorDoNegocioRd({
        nativo: null,
        totalItens: 0,
        admBruto: null,
        admLiquido: null,
        backup: 32748,
      }),
    ).toEqual({ amount: 0, fonte: "itens" });
  });

  it("o valor nativo do RD vence o backup, e o backup só entra sozinho", () => {
    expect(
      valorDoNegocioRd({
        nativo: 3274.8,
        totalItens: 100,
        admBruto: 50,
        admLiquido: 40,
        backup: 32748,
      }),
    ).toEqual({ amount: 3274.8, fonte: "nativo" });

    expect(
      valorDoNegocioRd({
        nativo: null,
        totalItens: null,
        admBruto: null,
        admLiquido: null,
        backup: 32748,
      }),
    ).toEqual({ amount: 32748, fonte: "backup" });

    expect(
      valorDoNegocioRd({
        nativo: null,
        totalItens: null,
        admBruto: null,
        admLiquido: null,
        backup: null,
      }),
    ).toEqual({ amount: 0, fonte: "nenhum" });
  });
});
