import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashToken, revisorDeLinkAntigo } from "@/lib/marketing/revisao.server";

// Banco falso: guarda os filtros da consulta e devolve o evento que bate com o hash.
function banco(eventos: Array<{ revisor_id: string; tipo: string; hash: string }>) {
  return {
    from: () => {
      const f: { tipos?: string[]; hash?: string } = {};
      const q = {
        select: () => q,
        in: (_c: string, v: string[]) => ((f.tipos = v), q),
        eq: (_c: string, v: string) => ((f.hash = v), q),
        order: () => q,
        limit: () => q,
        maybeSingle: async () => ({
          data: eventos.find((e) => f.tipos?.includes(e.tipo) && e.hash === f.hash) ?? null,
        }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
}

describe("revisorDeLinkAntigo", () => {
  it("o primeiro link enviado continua abrindo depois de gerar outro", async () => {
    const db = banco([{ revisor_id: "r1", tipo: "novo_link", hash: hashToken("primeiro") }]);
    expect(await revisorDeLinkAntigo(db, "primeiro")).toBe("r1");
  });
  it("link que nunca existiu continua inválido", async () => {
    const db = banco([{ revisor_id: "r1", tipo: "novo_link", hash: hashToken("primeiro") }]);
    expect(await revisorDeLinkAntigo(db, "inventado")).toBeNull();
  });
});
