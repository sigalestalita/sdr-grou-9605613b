import { describe, expect, it } from "vitest";
import {
  cacheAindaVale,
  chaveDaCadencia,
  IDADE_MAXIMA_DO_CACHE_MS,
  marcaDoCache,
} from "./cadencia-cache";

const agora = new Date("2026-12-15T18:00:00Z");

describe("cache da cadência do CS", () => {
  it("vale com a mesma marca e dentro da idade máxima", () => {
    const marca = marcaDoCache("abc", agora);
    const recente = new Date(agora.getTime() - 60_000).toISOString();
    expect(cacheAindaVale({ impressao: marca, atualizado_em: recente }, marca, agora)).toBe(true);
  });
  it("não vale quando algo mudou, quando envelheceu ou quando não existe", () => {
    const marca = marcaDoCache("abc", agora);
    const recente = new Date(agora.getTime() - 60_000).toISOString();
    const velho = new Date(agora.getTime() - IDADE_MAXIMA_DO_CACHE_MS - 1).toISOString();
    expect(
      cacheAindaVale(
        { impressao: marca, atualizado_em: recente },
        marcaDoCache("xyz", agora),
        agora,
      ),
    ).toBe(false);
    expect(cacheAindaVale({ impressao: marca, atualizado_em: velho }, marca, agora)).toBe(false);
    expect(cacheAindaVale(null, marca, agora)).toBe(false);
  });
  it("o dia entra na marca: virou o dia em São Paulo, recalcula", () => {
    // 02:59 UTC ainda é dia 15 em São Paulo; 03:01 UTC já é dia 16.
    const antes = marcaDoCache("abc", new Date("2026-12-16T02:59:00Z"));
    const depois = marcaDoCache("abc", new Date("2026-12-16T03:01:00Z"));
    expect(antes).toBe("2026-12-15:abc");
    expect(depois).toBe("2026-12-16:abc");
  });
  it("uma chave por combinação de filtros do servidor", () => {
    expect(chaveDaCadencia({ tipo: "all", weeks: 12 })).toBe("cs_cadencia:all:12:todos");
    expect(chaveDaCadencia({ tipo: "empresa", weeks: 12, ownerId: "u1" })).toBe(
      "cs_cadencia:empresa:12:u1",
    );
  });
});
