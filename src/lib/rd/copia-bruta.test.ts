import { describe, expect, it } from "vitest";
import {
  arquivoDaPagina,
  caminhoPermitido,
  converteuDepoisDaLeitura,
  cursorDaResposta,
  eventosAPedir,
  itensDaResposta,
} from "./copia-bruta";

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
  it("só usa o cursor dos negócios; número de página não é cursor", () => {
    expect(cursorDaResposta("i-1794133351129,s-6af0")).toBe("i-1794133351129,s-6af0");
    expect(cursorDaResposta(2)).toBeNull();
    expect(cursorDaResposta("2")).toBeNull();
    expect(cursorDaResposta(null)).toBeNull();
  });
  it("relê só quem converteu depois da leitura", () => {
    const lido = "2026-11-08T17:00:00Z";
    expect(converteuDepoisDaLeitura("2026-12-01T10:00:00.000-03:00", lido)).toBe(true);
    expect(converteuDepoisDaLeitura("2026-11-01T10:00:00.000-03:00", lido)).toBe(false);
    expect(converteuDepoisDaLeitura(null, lido)).toBe(false);
    expect(converteuDepoisDaLeitura("2026-12-01", null)).toBe(false);
  });
  it("pede conversões de quem converteu no período e tudo de quem não tem lead", () => {
    const base = [
      { uuid: "novo", last_conversion_date: "2026-03-01T10:00:00.000-03:00" },
      { uuid: "antigo", last_conversion_date: "2025-12-17T10:00:00.000-03:00" },
      { uuid: "nunca", last_conversion_date: null },
      { uuid: "semlead", last_conversion_date: "2025-12-17T10:00:00.000-03:00" },
    ];
    expect(eventosAPedir(base, ["novo", "antigo", "nunca", null], "2026-01-01")).toEqual([
      { uuid: "novo", tipo: "CONVERSION" },
      { uuid: "semlead", tipo: "CONVERSION" },
      { uuid: "semlead", tipo: "OPPORTUNITY" },
    ]);
  });
});
