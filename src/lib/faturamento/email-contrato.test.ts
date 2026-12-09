import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
const { temCortesia } = await import("./email-contrato.server");

describe("pedido de contrato com cortesia", () => {
  it("o texto do pedido cita cortesia", () => {
    expect(temCortesia({ compra: "3 Certificações, sendo uma delas como Cortesia" })).toBe(true);
  });
  it("o negócio é cortesia", () => {
    expect(temCortesia({ deals: { cortesia: true } })).toBe(true);
  });
  it("sem cortesia", () => {
    expect(temCortesia({ compra: "Licença PDA 50", observacoes: "urgente" })).toBe(false);
  });
});
