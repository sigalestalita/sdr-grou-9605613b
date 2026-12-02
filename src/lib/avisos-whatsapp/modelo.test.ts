import { describe, expect, it } from "vitest";
import {
  emPartes,
  escolherDestinatarios,
  lerConfigAvisos,
  normalizarTelefone,
  paraWhatsapp,
} from "./modelo";

const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const C = "00000000-0000-4000-8000-000000000003";

describe("normalizarTelefone", () => {
  it("põe o 55 e tira a máscara", () => {
    expect(normalizarTelefone("(51) 99999-8888")).toBe("5551999998888");
    expect(normalizarTelefone("+55 51 99999-8888")).toBe("5551999998888");
    expect(normalizarTelefone("5133334444")).toBe("555133334444");
  });
  it("recusa o que não é telefone do Brasil", () => {
    expect(normalizarTelefone("123")).toBeNull();
    expect(normalizarTelefone("+1 415 555 0100")).toBeNull();
  });
});

describe("paraWhatsapp", () => {
  it("troca o negrito, títulos, listas e links", () => {
    const t = paraWhatsapp(
      "## Novidades\n\n**OKRs** no Início\n- item um\n[Abrir](https://x.com/a)",
    );
    expect(t).toBe("*Novidades*\n\n*OKRs* no Início\n• item um\nAbrir: https://x.com/a");
  });
});

describe("emPartes", () => {
  it("texto curto fica inteiro e o longo quebra por parágrafo", () => {
    expect(emPartes("oi")).toEqual(["oi"]);
    const p = emPartes(["a".repeat(30), "b".repeat(30), "c".repeat(30)].join("\n\n"), 70);
    expect(p).toEqual([`${"a".repeat(30)}\n\n${"b".repeat(30)}`, "c".repeat(30)]);
    expect(emPartes("x".repeat(25), 10)).toEqual(["x".repeat(10), "x".repeat(10), "x".repeat(5)]);
  });
});

describe("escolherDestinatarios", () => {
  const config = lerConfigAvisos({
    destinatarios: [
      { user_id: A, telefone: "5551999990001" },
      { user_id: B, telefone: "5551999990002" },
      { user_id: C, telefone: "5551999990003", ativo: false },
    ],
  });
  const times: Record<string, string[]> = { [A]: ["cs"], [B]: ["comercial"], [C]: ["cs"] };
  const timesDe = (id: string) => times[id] ?? [];
  it("sem filtro vão todos os ativos", () => {
    expect(escolherDestinatarios(config, timesDe, {}).map((d) => d.user_id)).toEqual([A, B]);
  });
  it("filtra por time e por pessoa", () => {
    expect(
      escolherDestinatarios(config, timesDe, { equipes: ["cs"] }).map((d) => d.user_id),
    ).toEqual([A]);
    expect(escolherDestinatarios(config, timesDe, { userIds: [B] }).map((d) => d.user_id)).toEqual([
      B,
    ]);
  });
  it("config inválida vira vazia", () => {
    expect(lerConfigAvisos("lixo").destinatarios).toEqual([]);
  });
});
