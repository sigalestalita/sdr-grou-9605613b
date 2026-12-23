import { describe, expect, it } from "vitest";
import { arquivoDaPagina, caminhoPermitido, itensDaResposta } from "./copia-bruta";

describe("copia bruta do RD", () => {
  it("só aceita caminhos do próprio RD", () => {
    expect(caminhoPermitido("crm", "/activities")).toBe(true);
    expect(caminhoPermitido("crm", "/deals/6b0ead847316c6001f12d968/contacts")).toBe(true);
    expect(caminhoPermitido("mkt", "/platform/segmentations/18549907/contacts")).toBe(true);
    expect(caminhoPermitido("crm", "//evil.com/x")).toBe(false);
    expect(caminhoPermitido("crm", "/deals?token=x")).toBe(false);
    expect(caminhoPermitido("mkt", "/auth/token")).toBe(false);
    expect(caminhoPermitido("mkt", "/platform/../auth")).toBe(false);
  });
  it("acha a lista da resposta", () => {
    expect(itensDaResposta({ total: 2, tasks: [1, 2] })).toEqual({ chave: "tasks", itens: [1, 2] });
    expect(itensDaResposta([1]).itens).toEqual([1]);
    expect(itensDaResposta({ ok: true }).itens).toEqual([]);
  });
  it("nomeia a página sem repetir entre consultas", () => {
    expect(arquivoDaPagina("crm", "/tasks", { done: "true" }, 3)).toBe(
      "crm/tasks/done=true-p0003.json",
    );
    expect(arquivoDaPagina("mkt", "/platform/emails", {}, 1)).toBe(
      "mkt/platform/emails/p0001.json",
    );
  });
});
