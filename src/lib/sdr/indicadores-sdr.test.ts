import { describe, expect, it } from "vitest";
import {
  contatosDaSdr,
  lerMetasDosIndicadores,
  minutosUteis,
  noShowDaSdr,
  primeiroContatoDaSdr,
  tempoDeRespostaDaSdr,
} from "./indicadores-sdr";

const SDR = "sdr-1";
// 21/12/2026 é segunda-feira. Horários em Brasília (−03:00).
const sp = (s: string) => `${s}-03:00`;
const t = (s: string) => Date.parse(sp(s));

describe("minutosUteis", () => {
  it("dentro do expediente conta o tempo corrido", () => {
    expect(minutosUteis(t("2026-12-21T10:00:00"), t("2026-12-21T10:25:00"))).toBe(25);
  });
  it("mensagem da noite começa a contar às 8h", () => {
    expect(minutosUteis(t("2026-12-21T22:00:00"), t("2026-12-22T08:20:00"))).toBe(20);
  });
  it("fim de semana não conta", () => {
    // sexta 17h50 → segunda 8h10 = 10 + 10
    expect(minutosUteis(t("2026-12-25T17:50:00"), t("2026-12-28T08:10:00"))).toBe(20);
  });
});

describe("tempoDeRespostaDaSdr", () => {
  const de = sp("2026-12-01T00:00:00");
  const ate = sp("2027-01-01T00:00:00");
  const msgs = [
    // conversa A: lead escreve 2x, SDR responde em 10 min
    { conversa: "A", em: sp("2026-12-21T10:00:00"), tipo: "lead", autor: null },
    { conversa: "A", em: sp("2026-12-21T10:02:00"), tipo: "lead", autor: null },
    { conversa: "A", em: sp("2026-12-21T10:10:00"), tipo: "sdr", autor: SDR },
    // depois o lead escreve e a IA responde: não conta
    { conversa: "A", em: sp("2026-12-21T11:00:00"), tipo: "lead", autor: null },
    { conversa: "A", em: sp("2026-12-21T11:00:30"), tipo: "bot", autor: null },
    // conversa B: SDR demora 50 min
    { conversa: "B", em: sp("2026-12-21T14:00:00"), tipo: "lead", autor: null },
    { conversa: "B", em: sp("2026-12-21T14:50:00"), tipo: "sdr", autor: SDR },
    // conversa C: lead sem resposta há horas
    { conversa: "C", em: sp("2026-12-21T09:00:00"), tipo: "lead", autor: null },
  ];
  it("mede as respostas da SDR e conta quem ficou sem resposta", () => {
    const r = tempoDeRespostaDaSdr(
      msgs,
      SDR,
      new Set(["A", "B", "C"]),
      de,
      ate,
      30,
      t("2026-12-21T16:00:00"),
    );
    expect(r.respondidas).toBe(2);
    expect(r.dentroDaMeta).toBe(1);
    expect(r.medianaMin).toBe(30);
    expect(r.semResposta).toBe(1);
  });
  it("sem resposta só conta em conversa da SDR", () => {
    const r = tempoDeRespostaDaSdr(msgs, SDR, new Set(), de, ate, 30, t("2026-12-21T16:00:00"));
    expect(r.semResposta).toBe(0);
  });
});

describe("noShowDaSdr", () => {
  const base = { sdrId: SDR, leadType: "empresa", bookedAt: null, temperatura: null };
  it("no-show sobre realizadas + no-shows do mês da reunião", () => {
    const r = noShowDaSdr(
      [
        { ...base, meetingAt: sp("2026-12-10T10:00:00"), resultado: "realizada" },
        { ...base, meetingAt: sp("2026-12-11T10:00:00"), resultado: "realizada" },
        { ...base, meetingAt: sp("2026-12-12T10:00:00"), resultado: "realizada" },
        { ...base, meetingAt: sp("2026-12-13T10:00:00"), resultado: "no_show" },
        { ...base, meetingAt: sp("2026-12-14T10:00:00"), resultado: "cancelada" },
        {
          ...base,
          leadType: "consultoria",
          meetingAt: sp("2026-12-14T10:00:00"),
          resultado: "no_show",
        },
      ],
      SDR,
      "2026-12-01",
    );
    expect(r).toEqual({ noShow: 1, aconteceram: 4, pct: 25 });
  });
});

describe("contatosDaSdr", () => {
  it("separa por canal", () => {
    const c = contatosDaSdr(
      [
        { autor: SDR, canal: "ligacao", em: sp("2026-12-21T10:00:00") },
        { autor: SDR, canal: "ligacao", em: sp("2026-12-21T11:00:00") },
        { autor: SDR, canal: "whatsapp", em: sp("2026-12-22T10:00:00") },
        { autor: "outra", canal: "email", em: sp("2026-12-22T10:00:00") },
      ],
      SDR,
    );
    expect(c).toMatchObject({ total: 3, ligacoes: 2, whatsapp: 1, email: 0, diasComContato: 2 });
  });
  it("etapas do mesmo lead e canal marcadas no mesmo minuto contam uma vez", () => {
    const c = contatosDaSdr(
      [
        { autor: SDR, canal: "ligacao", em: sp("2026-12-21T12:00:17"), lead: "L1" },
        { autor: SDR, canal: "ligacao", em: sp("2026-12-21T12:00:18"), lead: "L1" },
        { autor: SDR, canal: "email", em: sp("2026-12-21T12:00:18"), lead: "L1" },
        { autor: SDR, canal: "ligacao", em: sp("2026-12-21T12:00:19"), lead: "L2" },
      ],
      SDR,
    );
    expect(c).toMatchObject({ total: 3, ligacoes: 2, email: 1, leads: 2, emLote: 1 });
  });
});

describe("lerMetasDosIndicadores", () => {
  it("padrão quando vazio", () => {
    expect(lerMetasDosIndicadores(null)).toEqual({ respostaMinutos: 30, noShowMaxPct: 10 });
    expect(lerMetasDosIndicadores({ respostaMinutos: 15 })).toEqual({
      respostaMinutos: 15,
      noShowMaxPct: 10,
    });
  });
});

describe("primeiroContatoDaSdr", () => {
  it("mede do lead novo até a primeira ação da SDR, em horário comercial", () => {
    const r = primeiroContatoDaSdr(
      [
        { id: "a", criadoEm: sp("2026-12-21T10:00:00") }, // 20 min
        { id: "b", criadoEm: sp("2026-12-21T22:00:00") }, // entra 22h, contato 9h = 60 min úteis
        { id: "c", criadoEm: sp("2026-12-21T09:00:00") }, // sem contato
      ],
      new Map([
        ["a", sp("2026-12-21T10:20:00")],
        ["b", sp("2026-12-22T09:00:00")],
      ]),
      30,
      t("2026-12-22T12:00:00"),
    );
    expect(r).toEqual({ leads: 3, contatados: 2, dentroDaMeta: 1, medianaMin: 40, semContato: 1 });
  });
});
