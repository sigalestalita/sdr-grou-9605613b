import { describe, expect, it } from "vitest";
import {
  aplicarEventoNaLista,
  compactarChaves,
  filtroDaChaveSdr,
  filtroDaChaveV2,
  type ConversaNaLista,
  type EventoDaCaixa,
} from "./caixa-ao-vivo";

const conta = "conta-isac";
const outra = "conta-grou";

function conversa(parcial: Partial<ConversaNaLista> & { id: string }): ConversaNaLista {
  return {
    last_message_at: "2026-12-06T10:00:00.000Z",
    last_preview: "antiga",
    unread_count: 0,
    status: "open",
    assigned_user_id: null,
    area: "sdr",
    account_id: conta,
    ...parcial,
  };
}

function atualizar(id: string, nova: EventoDaCaixa["nova"]): EventoDaCaixa {
  return { tipo: "UPDATE", id, nova };
}

describe("aplicarEventoNaLista", () => {
  const filtro = filtroDaChaveSdr(["wa-conversations", "all", "all", false, "", "meu"], "user-1", [
    { id: conta, minha: true },
  ]);

  it("sobe a conversa para o topo com a prévia e as não lidas do evento", () => {
    const lista = [
      conversa({ id: "nova", last_message_at: "2026-12-06T12:00:00.000Z", last_preview: "topo" }),
      conversa({ id: "velha", last_message_at: "2026-12-06T09:00:00.000Z" }),
    ];
    const r = aplicarEventoNaLista(
      lista,
      atualizar("velha", {
        last_message_at: "2026-12-06T12:05:00.000Z",
        last_preview: "acabei de responder",
        unread_count: 1,
      }),
      filtro,
    );
    expect(r.precisaBuscar).toBe(false);
    expect(r.conversas.map((c) => c.id)).toEqual(["velha", "nova"]);
    expect(r.conversas[0]?.last_preview).toBe("acabei de responder");
    expect(r.conversas[0]?.unread_count).toBe(1);
    expect(r.conversas[0]?.leads).toBeUndefined();
  });

  it("mantém o lead que já estava na linha", () => {
    const lista = [
      conversa({
        id: "a",
        leads: { name: "Ana", company_name: "Ana Ltda" },
      }),
    ];
    const r = aplicarEventoNaLista(
      lista,
      atualizar("a", { last_preview: "oi", unread_count: 2 }),
      filtro,
    );
    expect(r.conversas[0]?.leads).toEqual({ name: "Ana", company_name: "Ana Ltda" });
  });

  it("tira da lista de não lidas quando zera", () => {
    const soNaoLidas = { ...filtro, unread: true };
    const lista = [conversa({ id: "a", unread_count: 3 })];
    const r = aplicarEventoNaLista(lista, atualizar("a", { unread_count: 0 }), soNaoLidas);
    expect(r.conversas).toEqual([]);
    expect(r.precisaBuscar).toBe(false);
  });

  it("conversa de outra área não pede refetch", () => {
    const lista = [conversa({ id: "a" })];
    const r = aplicarEventoNaLista(
      lista,
      atualizar("cs-1", {
        area: "cs",
        account_id: conta,
        last_message_at: "2026-12-06T13:00:00.000Z",
      }),
      filtro,
    );
    expect(r.conversas).toBe(lista);
    expect(r.precisaBuscar).toBe(false);
  });

  it("conversa nova do meu número pede uma busca, sem inventar a linha", () => {
    const lista = [conversa({ id: "a" })];
    const r = aplicarEventoNaLista(
      lista,
      {
        tipo: "INSERT",
        id: "b",
        nova: { area: "sdr", account_id: conta, last_message_at: "2026-12-06T13:00:00.000Z" },
      },
      filtro,
    );
    expect(r.conversas).toBe(lista);
    expect(r.precisaBuscar).toBe(true);
  });

  it("número de outra pessoa não pede busca", () => {
    const lista = [conversa({ id: "a" })];
    const r = aplicarEventoNaLista(
      lista,
      atualizar("b", { area: "sdr", account_id: outra, unread_count: 1 }),
      filtro,
    );
    expect(r.precisaBuscar).toBe(false);
  });

  it("apaga a conversa da lista", () => {
    const lista = [conversa({ id: "a" }), conversa({ id: "b" })];
    const r = aplicarEventoNaLista(lista, { tipo: "DELETE", id: "a", nova: null }, filtro);
    expect(r.conversas.map((c) => c.id)).toEqual(["b"]);
  });

  it("não mexe na lista se o evento não trouxe campo novo", () => {
    const lista = [conversa({ id: "a", unread_count: 1 })];
    const r = aplicarEventoNaLista(lista, atualizar("a", { unread_count: 1 }), filtro);
    expect(r.conversas).toBe(lista);
    expect(r.precisaBuscar).toBe(false);
  });
});

describe("filtroDaChaveV2", () => {
  it("separa a área e o número da caixa nova", () => {
    const filtro = filtroDaChaveV2(["wa-conversations", "v2", "cs", "conta-cs"], "user-1", [
      { id: "conta-cs", minha: true },
    ]);
    expect(filtro.area).toBe("cs");
    expect(filtro.accountId).toBe("conta-cs");

    const lista = [conversa({ id: "a", area: "cs", account_id: "conta-cs" })];
    const subiu = aplicarEventoNaLista(
      lista,
      atualizar("a", {
        last_message_at: "2026-12-06T13:00:00.000Z",
        area: "cs",
        account_id: "conta-cs",
      }),
      filtro,
    );
    expect(subiu.conversas.map((c) => c.id)).toEqual(["a"]);

    const saiu = aplicarEventoNaLista(
      lista,
      atualizar("a", {
        area: "sdr",
        account_id: "conta-cs",
        last_message_at: "2026-12-06T13:00:00.000Z",
      }),
      filtro,
    );
    expect(saiu.conversas).toHaveLength(0);
  });
});

describe("compactarChaves", () => {
  it("o prefixo da caixa cobre a chave com filtro", () => {
    expect(
      compactarChaves([
        ["wa-conversations", "all", "all", false, "", "meu"],
        ["wa-conversations"],
        ["cs-conversas"],
      ]),
    ).toEqual([["wa-conversations"], ["cs-conversas"]]);
  });
});
