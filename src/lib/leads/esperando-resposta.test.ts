import { describe, expect, it } from "vitest";
import { comEsperandoNoTopo, esperandoDesde, tempoDeEspera } from "./esperando-resposta";

const agora = new Date("2026-12-03T16:30:00Z").getTime();

describe("esperandoDesde", () => {
  it("última mensagem do lead há mais de 10 minutos: está esperando", () => {
    expect(esperandoDesde({ sender_type: "lead", created_at: "2026-11-30T17:27:10Z" }, agora)).toBe(
      "2026-11-30T17:27:10Z",
    );
  });
  it("última mensagem da Grou (SDR, IA ou agente): não está esperando", () => {
    for (const s of ["sdr", "bot", "agent"])
      expect(esperandoDesde({ sender_type: s, created_at: "2026-12-01T10:00:00Z" }, agora)).toBe(
        null,
      );
  });
  it("lead acabou de escrever: ainda não alarma", () => {
    expect(esperandoDesde({ sender_type: "lead", created_at: "2026-12-03T16:25:00Z" }, agora)).toBe(
      null,
    );
  });
  it("conversa parada há mais de 30 dias é histórico", () => {
    expect(esperandoDesde({ sender_type: "lead", created_at: "2026-10-01T10:00:00Z" }, agora)).toBe(
      null,
    );
  });
  it("sem mensagem", () => {
    expect(esperandoDesde(null, agora)).toBe(null);
  });
});

describe("tempoDeEspera", () => {
  it("minutos, horas e dias", () => {
    expect(tempoDeEspera("2026-12-03T16:18:00Z", agora)).toBe("12 min");
    expect(tempoDeEspera("2026-12-03T13:00:00Z", agora)).toBe("3 h");
    expect(tempoDeEspera("2026-11-30T17:27:10Z", agora)).toBe("2 d");
  });
});

describe("comEsperandoNoTopo", () => {
  it("quem espera sobe, o que espera há mais tempo primeiro; o resto mantém a ordem", () => {
    const leads = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
    const esperando = { c: "2026-12-03T10:00:00Z", d: "2026-11-30T10:00:00Z" };
    expect(comEsperandoNoTopo(leads, esperando).map((l) => l.id)).toEqual(["d", "c", "a", "b"]);
  });
  it("ninguém esperando: devolve como veio", () => {
    const leads = [{ id: "a" }, { id: "b" }];
    expect(comEsperandoNoTopo(leads, {})).toBe(leads);
  });
});
