import { describe, expect, it } from "vitest";
import { origemDoLeadManual } from "./origem";

describe("origemDoLeadManual", () => {
  it("origem da lista vai como está", () => {
    expect(origemDoLeadManual("Busca Paga | Facebook Ads", "")).toBe("Busca Paga | Facebook Ads");
  });
  it("evento leva o nome", () => {
    expect(origemDoLeadManual("Evento", "NR-1 Estratégica")).toBe("Evento | NR-1 Estratégica");
    expect(origemDoLeadManual("Evento", " ")).toBe("Evento");
  });
  it("outra usa o texto escrito", () => {
    expect(origemDoLeadManual("Outra", "Feira X")).toBe("Feira X");
    expect(origemDoLeadManual("Outra", "")).toBe("manual");
  });
});
