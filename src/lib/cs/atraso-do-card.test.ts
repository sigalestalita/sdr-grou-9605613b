import { describe, expect, it } from "vitest";
import { atrasoDoCard } from "./atraso-do-card";

/** Segunda 7/12/2026. */
const SEMANA = "2026-12-07";

describe("atraso do card no kanban", () => {
  it("card de terça a sexta não nasce atrasado na segunda", () => {
    const segunda = new Date("2026-12-07T15:00:00Z");
    for (const weekday of [1, 2, 3, 4, 5]) {
      expect(atrasoDoCard({ weekStart: SEMANA, weekday, done: false }, segunda)).toBe(0);
    }
  });

  it("hoje não é atraso; o número é de dias úteis desde o dia agendado", () => {
    const quarta = new Date("2026-12-09T15:00:00Z");
    expect(atrasoDoCard({ weekStart: SEMANA, weekday: 3, done: false }, quarta)).toBe(0);
    expect(atrasoDoCard({ weekStart: SEMANA, weekday: 2, done: false }, quarta)).toBe(1);
    expect(atrasoDoCard({ weekStart: SEMANA, weekday: 1, done: false }, quarta)).toBe(2);
    expect(atrasoDoCard({ weekStart: SEMANA, weekday: 5, done: false }, quarta)).toBe(0);
  });

  it("card feito não fica atrasado mesmo com o dia já passado", () => {
    const sexta = new Date("2026-12-11T15:00:00Z");
    expect(atrasoDoCard({ weekStart: SEMANA, weekday: 1, done: true }, sexta)).toBe(0);
  });

  it("conta o dia em America/Sao_Paulo, não em UTC", () => {
    // Segunda 02:00 UTC ainda é domingo 23:00 em São Paulo.
    const domingoNoite = new Date("2026-12-07T02:00:00Z");
    expect(atrasoDoCard({ weekStart: SEMANA, weekday: 1, done: false }, domingoNoite)).toBe(0);

    // Segunda 03:00 UTC é meia-noite em São Paulo: o card de segunda é hoje.
    const meiaNoite = new Date("2026-12-07T03:00:00Z");
    expect(atrasoDoCard({ weekStart: SEMANA, weekday: 1, done: false }, meiaNoite)).toBe(0);

    // Terça 02:30 UTC ainda é segunda 23:30 em São Paulo.
    const aindaSegunda = new Date("2026-12-08T02:30:00Z");
    expect(atrasoDoCard({ weekStart: SEMANA, weekday: 1, done: false }, aindaSegunda)).toBe(0);
    // Sexta 4/12 até essa segunda: sábado e domingo não contam.
    expect(atrasoDoCard({ weekStart: "2026-11-30", weekday: 5, done: false }, aindaSegunda)).toBe(
      1,
    );

    // Terça 03:30 UTC é terça 00:30 em São Paulo: segunda já passou.
    const terca = new Date("2026-12-08T03:30:00Z");
    expect(atrasoDoCard({ weekStart: SEMANA, weekday: 1, done: false }, terca)).toBe(1);
    expect(atrasoDoCard({ weekStart: SEMANA, weekday: 2, done: false }, terca)).toBe(0);
  });

  it("semana seguinte e data ilegível não marcam atraso", () => {
    const segunda = new Date("2026-12-07T15:00:00Z");
    expect(atrasoDoCard({ weekStart: "2026-12-14", weekday: 1, done: false }, segunda)).toBe(0);
    expect(atrasoDoCard({ weekStart: "nao-data", weekday: 1, done: false }, segunda)).toBe(0);
    expect(atrasoDoCard({ weekStart: SEMANA, weekday: Number.NaN, done: false }, segunda)).toBe(0);
  });

  it("fim de semana logo após a sexta ainda não é atraso", () => {
    const domingo = new Date("2026-12-06T15:00:00Z");
    expect(atrasoDoCard({ weekStart: "2026-11-30", weekday: 5, done: false }, domingo)).toBe(0);
  });

  it("atravessa a virada do mês sem contar o fim de semana", () => {
    // Sexta 30/01 vista na segunda 2/02.
    const segunda = new Date("2026-02-02T15:00:00Z");
    expect(atrasoDoCard({ weekStart: "2026-01-26", weekday: 5, done: false }, segunda)).toBe(1);
  });

  it("20/11 e 25/12 no meio não entram na conta", () => {
    const depoisDaConsciencia = new Date("2026-11-23T15:00:00Z");
    expect(
      atrasoDoCard({ weekStart: "2026-11-16", weekday: 4, done: false }, depoisDaConsciencia),
    ).toBe(1);
    const depoisDoNatal = new Date("2026-12-28T15:00:00Z");
    expect(atrasoDoCard({ weekStart: "2026-12-21", weekday: 4, done: false }, depoisDoNatal)).toBe(
      1,
    );
  });
});
