import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { estimarBaseSeguro } from "@/lib/marketing/revisao.server";
import type { Plano } from "@/lib/marketing/modelo";

// Banco que sempre estoura o tempo no cálculo da base.
const bancoLento = {
  rpc: async () => ({
    data: null,
    error: { message: "canceling statement due to statement timeout" },
  }),
} as unknown as SupabaseClient;

const plano = {
  publicos: [{ chave: "sicredi", nome: "Sicredi", regras: [] }],
  regua: [{ chave: "e1", canal: "email", publico: "sicredi" }],
} as unknown as Plano;

describe("estimarBaseSeguro", () => {
  it("não derruba a revisão quando o cálculo da base estoura o tempo", async () => {
    const est = await estimarBaseSeguro(bancoLento, plano);
    expect(est.indisponivel).toBe(true);
    expect(est.pecas).toEqual([
      { chave: "e1", canal: "email", publico: "sicredi", base: 0, reenvio: null },
    ]);
    expect(est.publicos[0]).toMatchObject({ chave: "sicredi", contatos: 0 });
  });
});
