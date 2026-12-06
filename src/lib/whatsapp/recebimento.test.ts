import { describe, expect, it } from "vitest";
import {
  complementoDepoisDoAviso,
  incrementarNaoLidas,
  patchDoRecebimento,
  previaDaMensagem,
  statusAoReceber,
} from "./recebimento";

describe("statusAoReceber", () => {
  it("pendente continua pendente e o resto reabre", () => {
    expect(statusAoReceber("pending")).toBe("pending");
    expect(statusAoReceber("open")).toBe("open");
    expect(statusAoReceber("closed")).toBe("open");
    expect(statusAoReceber(null)).toBe("open");
  });
});

describe("patchDoRecebimento", () => {
  it("sobe a prévia e soma uma não lida", () => {
    const patch = patchDoRecebimento(
      { unread: 2, last_message_at: "2026-12-06T12:00:00.000Z" },
      { em: "2026-12-06T12:01:00.000Z", preview: "oi", status: "open" },
    );
    expect(patch).toEqual({
      unread_count: 3,
      status: "open",
      last_message_at: "2026-12-06T12:01:00.000Z",
      last_preview: "oi",
    });
  });

  it("mensagem atrasada não puxa a conversa para baixo", () => {
    const patch = patchDoRecebimento(
      { unread: 1, last_message_at: "2026-12-06T18:00:00.000Z" },
      { em: "2026-12-06T17:00:00+00:00", preview: "antiga", status: "open" },
    );
    expect(patch.unread_count).toBe(2);
    expect(patch.last_message_at).toBeUndefined();
    expect(patch.last_preview).toBeUndefined();
  });

  it("trata Z e +00:00 como o mesmo instante", () => {
    const patch = patchDoRecebimento(
      { unread: 0, last_message_at: "2026-12-06T18:00:00+00:00" },
      { em: "2026-12-06T18:00:00.000Z", preview: "agora", status: "pending" },
    );
    expect(patch.last_preview).toBe("agora");
    expect(patch.status).toBe("pending");
  });
});

describe("previaDaMensagem", () => {
  it("corta em 200 e usa o tipo quando não há texto", () => {
    expect(previaDaMensagem(null, "image")).toBe("[image]");
    expect(previaDaMensagem("a".repeat(250), "text")).toHaveLength(200);
  });
});

describe("complementoDepoisDoAviso", () => {
  it("não grava de novo se o aviso não mudou status nem responsável", () => {
    expect(
      complementoDepoisDoAviso({
        statusInicial: "open",
        responsavelInicial: "sdr-1",
        statusFinal: "open",
        responsavelFinal: "sdr-1",
      }),
    ).toBeNull();
  });

  it("a segunda gravação só leva status e responsável", () => {
    expect(
      complementoDepoisDoAviso({
        statusInicial: "open",
        responsavelInicial: null,
        statusFinal: "pending",
        responsavelFinal: "sdr-1",
      }),
    ).toEqual({ status: "pending", assigned_user_id: "sdr-1" });
  });
});

describe("incrementarNaoLidas", () => {
  it("tenta de novo quando outra mensagem incrementou no meio", async () => {
    const leituras = [
      { unread: 4, last_message_at: "2026-12-06T12:00:00.000Z" },
      { unread: 5, last_message_at: "2026-12-06T12:00:01.000Z" },
    ];
    const gravadas: number[] = [];
    const patch = await incrementarNaoLidas({
      ler: async () => leituras.shift()!,
      gravarSe: async (esperado) => {
        gravadas.push(esperado);
        return esperado === 5;
      },
      gravar: async () => {
        throw new Error("não devia gravar sem a trava");
      },
      preview: "segunda",
      em: "2026-12-06T12:00:02.000Z",
      status: "open",
    });
    expect(gravadas).toEqual([4, 5]);
    expect(patch.unread_count).toBe(6);
    expect(patch.last_preview).toBe("segunda");
  });

  it("na terceira falha grava o valor lido por último", async () => {
    let n = 1;
    const soltas: number[] = [];
    const patch = await incrementarNaoLidas({
      ler: async () => ({ unread: n++, last_message_at: null }),
      gravarSe: async () => false,
      gravar: async (p) => {
        soltas.push(p.unread_count);
      },
      preview: "x",
      em: "2026-12-06T12:00:00.000Z",
      status: "open",
    });
    expect(soltas).toEqual([patch.unread_count]);
    expect(patch.unread_count).toBe(5);
  });
});
