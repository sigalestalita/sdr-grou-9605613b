import { describe, expect, it } from "vitest";
import { reconversaoNaJanela } from "./reconversao";

describe("reconversaoNaJanela", () => {
  const desde = Date.parse("2026-12-03T12:00:00Z");
  const ate = Date.parse("2026-12-04T12:00:00Z");
  it("pega a mais recente dentro da janela", () => {
    const fp = {
      reconversoes: [
        { em: "2026-11-20T10:00:00Z" },
        { em: "2026-12-03T18:00:00Z" },
        { em: "2026-12-04T09:00:00.000Z" },
        { em: "2026-12-04T13:00:00Z" },
      ],
    };
    expect(reconversaoNaJanela(fp, desde, ate)).toBe("2026-12-04T09:00:00.000Z");
  });
  it("ignora formato estranho e ausência", () => {
    expect(reconversaoNaJanela(null, desde, ate)).toBeNull();
    expect(reconversaoNaJanela({ reconversoes: [{ em: "1,4E+15" }, {}] }, desde, ate)).toBeNull();
    expect(reconversaoNaJanela({}, desde, ate)).toBeNull();
  });
});
