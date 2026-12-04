import { describe, expect, it } from "vitest";
import {
  andamentoDoTicket,
  duracao,
  fechaPelaIa,
  mediana,
  metricasDeTickets,
} from "./tickets-andamento";

const base = {
  status: "aberto",
  criadoEm: "2026-12-01T10:00:00Z",
  atualizadoEm: "2026-12-01T10:00:00Z",
  primeiraRespostaEm: null,
};

describe("andamentoDoTicket", () => {
  it("primeira resposta do time põe em andamento", () => {
    expect(
      andamentoDoTicket(base, [
        { de: "cliente", em: "2026-12-01T09:59:00Z" },
        { de: "time", em: "2026-12-01T09:00:00Z" },
        { de: "time", em: "2026-12-01T11:00:00Z" },
        { de: "time", em: "2026-12-01T12:00:00Z" },
      ]),
    ).toEqual({ primeira_resposta_em: "2026-12-01T11:00:00Z", status: "em_andamento" });
  });
  it("sem resposta não muda nada", () => {
    expect(andamentoDoTicket(base, [{ de: "cliente", em: "2026-12-01T11:00:00Z" }])).toBeNull();
  });
  it("cliente escreve e o ticket sai de aguardando cliente", () => {
    const t = {
      ...base,
      status: "aguardando_cliente",
      primeiraRespostaEm: "2026-12-01T11:00:00Z",
      atualizadoEm: "2026-12-02T10:00:00Z",
    };
    expect(andamentoDoTicket(t, [{ de: "cliente", em: "2026-12-02T09:00:00Z" }])).toBeNull();
    expect(andamentoDoTicket(t, [{ de: "cliente", em: "2026-12-02T12:00:00Z" }])).toEqual({
      status: "em_andamento",
    });
  });
  it("nunca reabre resolvido", () => {
    expect(
      andamentoDoTicket({ ...base, status: "resolvido", primeiraRespostaEm: "x" }, [
        { de: "cliente", em: "2026-12-03T00:00:00Z" },
      ]),
    ).toBeNull();
  });
});

describe("metricasDeTickets", () => {
  const t = (p: Record<string, unknown>) => ({
    status: "aberto",
    responsavelId: "m",
    clientUid: "c1",
    empresa: "Acme",
    categoria: null,
    abertoPelaIa: true,
    criadoEm: "2026-12-01T10:00:00Z",
    primeiraRespostaEm: null,
    resolvidoEm: null,
    atualizadoEm: "2026-12-01T10:00:00Z",
    ...p,
  });
  it("calcula fila, tempos e SLA por responsável", () => {
    const m = metricasDeTickets(
      [
        t({}),
        t({
          status: "em_andamento",
          primeiraRespostaEm: "2026-12-01T11:00:00Z",
          atualizadoEm: "2026-12-04T09:00:00Z",
        }),
        t({
          status: "resolvido",
          responsavelId: "i",
          primeiraRespostaEm: "2026-12-01T16:00:00Z",
          resolvidoEm: "2026-12-02T10:00:00Z",
        }),
        t({ criadoEm: "2026-09-01T10:00:00Z", status: "resolvido" }),
      ],
      new Date("2026-12-04T12:00:00Z"),
      30,
    );
    expect(m.geral).toMatchObject({
      emAberto: 2,
      semResposta: 1,
      parados: 1,
      abertosNoPeriodo: 3,
      resolvidosNoPeriodo: 1,
      medianaPrimeiraResposta: 3.5,
      medianaResolucao: 24,
      dentroDoSla: 0.5,
    });
    expect(m.porResponsavel.map((r) => [r.responsavelId, r.emAberto])).toEqual([
      ["m", 2],
      ["i", 0],
    ]);
    expect(m.clientes[0]).toEqual({ nome: "Acme", n: 3 });
  });
  it("mediana e duração legível", () => {
    expect(mediana([])).toBeNull();
    expect(mediana([3, 1, 2])).toBe(2);
    expect(duracao(0.25)).toBe("15 min");
    expect(duracao(3.5)).toBe("3,5 h");
    expect(duracao(72)).toBe("3 d");
  });
});

describe("fechaPelaIa", () => {
  it("alta fecha; média só com entrega do time e 24 h de silêncio", () => {
    const sim = (certeza: string) => ({ resolvido: true, certeza });
    expect(fechaPelaIa(sim("alta"), { horasDeSilencio: 3, ultimaDoTime: false })).toBe(true);
    expect(fechaPelaIa(sim("media"), { horasDeSilencio: 30, ultimaDoTime: true })).toBe(true);
    expect(fechaPelaIa(sim("media"), { horasDeSilencio: 5, ultimaDoTime: true })).toBe(false);
    expect(fechaPelaIa(sim("media"), { horasDeSilencio: 30, ultimaDoTime: false })).toBe(false);
    expect(fechaPelaIa(sim("baixa"), { horasDeSilencio: 99, ultimaDoTime: true })).toBe(false);
    expect(
      fechaPelaIa(
        { resolvido: false, certeza: "alta" },
        { horasDeSilencio: 99, ultimaDoTime: true },
      ),
    ).toBe(false);
  });
});
