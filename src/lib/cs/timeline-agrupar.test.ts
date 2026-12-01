import { describe, expect, it } from "vitest";
import { agruparWhatsapp, ehGrupo, resumoDoGrupo, type ItemBase } from "./timeline-agrupar";

const wa = (
  id: string,
  at: string,
  lado: "cliente" | "time" = "cliente",
  contato = "5551",
): ItemBase => ({
  id,
  kind: "whatsapp",
  at,
  whatsapp: { contato, mensagem: { id, at, lado, texto: id, autor: null } },
});
const outro = (id: string, at: string): ItemBase => ({ id, kind: "sistema", at });

describe("agruparWhatsapp", () => {
  it("junta mensagens seguidas do mesmo contato no mesmo dia", () => {
    const r = agruparWhatsapp([
      wa("c", "2026-12-01T17:19:00Z", "time"),
      wa("b", "2026-12-01T17:16:00Z"),
      wa("a", "2026-12-01T13:50:00Z", "time"),
      outro("s", "2026-10-22T17:30:00Z"),
    ]);
    expect(r).toHaveLength(2);
    expect(ehGrupo(r[0])).toBe(true);
    if (ehGrupo(r[0])) {
      expect(r[0].mensagens.map((m) => m.id)).toEqual(["c", "b", "a"]);
      expect(r[0].at).toBe("2026-12-01T17:19:00Z");
      expect(r[0].inicio).toBe("2026-12-01T13:50:00Z");
      expect(resumoDoGrupo(r[0].mensagens)).toBe("1 do cliente · 2 do time");
    }
    expect(ehGrupo(r[1])).toBe(false);
  });

  it("separa por outro evento no meio, outro contato, outro dia ou intervalo longo", () => {
    const r = agruparWhatsapp([
      wa("f", "2026-12-02T12:00:00Z"),
      wa("e", "2026-12-01T20:00:00Z"), // outro dia em SP (01/12 17h vs 02/12 9h)
      outro("s", "2026-12-01T19:00:00Z"),
      wa("d", "2026-12-01T18:00:00Z"),
      wa("c", "2026-12-01T17:00:00Z", "time", "5599"),
      wa("b", "2026-12-01T16:00:00Z"),
      wa("a", "2026-12-01T09:00:00Z"), // 7 h antes
    ]);
    expect(r.map((x) => (ehGrupo(x) ? x.mensagens.length : 1))).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  it("uma mensagem sozinha continua sendo o item original", () => {
    const item = wa("a", "2026-12-01T17:00:00Z");
    expect(agruparWhatsapp([item])[0]).toBe(item);
  });
});
