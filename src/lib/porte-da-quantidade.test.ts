import { describe, expect, it } from "vitest";
import { porteDaQuantidade } from "@/lib/cs-types";

describe("porteDaQuantidade", () => {
  it("põe o número na faixa do RD", () => {
    expect(porteDaQuantidade(1)).toBe("01");
    expect(porteDaQuantidade(10)).toBe("02 - 10");
    expect(porteDaQuantidade(11)).toBe("11 - 20");
    expect(porteDaQuantidade(350)).toBe("201 - 500");
    expect(porteDaQuantidade(2000)).toBe("501 - 2.000");
    expect(porteDaQuantidade(25000)).toBe("Acima de 20.001");
  });
  it("sem número não inventa faixa", () => {
    expect(porteDaQuantidade(null)).toBeNull();
    expect(porteDaQuantidade(0)).toBeNull();
  });
});
