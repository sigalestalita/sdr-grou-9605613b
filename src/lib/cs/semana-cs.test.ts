import { describe, expect, it } from "vitest";
import {
  montarSemana,
  primeiroDiaComVagaNova,
  semanaDoContato,
  type LinhaDaCarteira,
} from "./semana-cs";

function linha(i: number, dono: string | null, extra: Partial<LinhaDaCarteira["plan"]> = {}) {
  return {
    clientUid: `c${i}`,
    ownerId: dono,
    plan: {
      due: false,
      urgency: "normal",
      overdueDays: 0,
      dueAt: null,
      daysSinceContact: 10,
      suggestedWeekday: 1,
      ...extra,
    },
  } as LinhaDaCarteira;
}

const contaPorDia = (itens: { weekday: number; ownerId: string }[], dono: string) => {
  const c: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const i of itens) if (i.ownerId === dono) c[i.weekday]++;
  return c;
};

describe("agenda semanal do CS", () => {
  it("dá exatamente 8 por dia a cada analista com carteira grande", () => {
    const linhas = [
      ...Array.from({ length: 60 }, (_, i) => linha(i, "ana", { suggestedWeekday: 1 })),
      ...Array.from({ length: 45 }, (_, i) => linha(100 + i, "marcela", { suggestedWeekday: 3 })),
    ];
    const s = montarSemana(linhas, []);
    expect(contaPorDia(s, "ana")).toEqual({ 1: 8, 2: 8, 3: 8, 4: 8, 5: 8 });
    expect(contaPorDia(s, "marcela")).toEqual({ 1: 8, 2: 8, 3: 8, 4: 8, 5: 8 });
  });

  it("põe os devidos primeiro e completa com os próximos a vencer", () => {
    const linhas = [
      ...Array.from({ length: 50 }, (_, i) =>
        linha(i, "ana", { dueAt: `2026-12-${String((i % 28) + 1).padStart(2, "0")}` }),
      ),
      linha(999, "ana", { due: true, urgency: "crise", overdueDays: 5 }),
    ];
    const s = montarSemana(linhas, []);
    expect(s.some((i) => i.clientUid === "c999")).toBe(true);
    expect(s.filter((i) => i.ownerId === "ana")).toHaveLength(40);
  });

  it("tarefa salva fica no dia salvo, mesmo acima de 8, e o dia cheio não recebe card novo", () => {
    const linhas = Array.from({ length: 50 }, (_, i) => linha(i, "ana"));
    const tarefas = Array.from({ length: 10 }, (_, i) => ({
      clientUid: `c${i}`,
      weekday: 2,
      done: i < 3,
      ownerId: "ana",
    }));
    const s = montarSemana(linhas, tarefas);
    expect(contaPorDia(s, "ana")).toEqual({ 1: 8, 2: 10, 3: 8, 4: 8, 5: 8 });
    for (let i = 0; i < 10; i++) {
      const x = s.find((y) => y.clientUid === `c${i}`);
      expect(x?.weekday).toBe(2);
      expect(x?.salvo).toBe(true);
    }
  });

  it("atualizar não mexe no quadro: mesma entrada, mesmo resultado, nada salvo some", () => {
    const linhas = Array.from({ length: 60 }, (_, i) =>
      linha(i, "ana", { overdueDays: i % 7, suggestedWeekday: (i % 5) + 1 }),
    );
    // Semana gravada por duas telas ao mesmo tempo: quinta e sexta com 12.
    const tarefas = [
      ...Array.from({ length: 12 }, (_, i) => ({
        clientUid: `c${i}`,
        weekday: 4,
        done: false,
        ownerId: "ana",
      })),
      ...Array.from({ length: 12 }, (_, i) => ({
        clientUid: `c${20 + i}`,
        weekday: 5,
        done: false,
        ownerId: "ana",
      })),
    ];
    const a = montarSemana(linhas, tarefas, 8, 2);
    const b = montarSemana(linhas, tarefas, 8, 2);
    expect(a).toEqual(b);
    for (const t of tarefas)
      expect(a.find((x) => x.clientUid === t.clientUid)?.weekday).toBe(t.weekday);
    expect(a.filter((x) => !x.salvo).every((x) => x.weekday !== 4 && x.weekday !== 5)).toBe(true);
  });

  it("pendente em dia indisponível vai para outro dia; concluído fica", () => {
    const linhas = Array.from({ length: 3 }, (_, i) => linha(i, "ana"));
    const tarefas = [
      { clientUid: "c0", weekday: 3, done: false, ownerId: "ana" },
      { clientUid: "c1", weekday: 3, done: true, ownerId: "ana" },
    ];
    const s = montarSemana(linhas, tarefas, 8, 1, { diasDoDono: () => [1, 2, 4, 5] });
    expect(s.find((x) => x.clientUid === "c0")?.weekday).not.toBe(3);
    expect(s.find((x) => x.clientUid === "c0")?.salvo).toBe(false);
    expect(s.find((x) => x.clientUid === "c1")?.weekday).toBe(3);
  });

  it("deixa de fora cliente sem CS", () => {
    const s = montarSemana([linha(1, null, { due: true })], []);
    expect(s).toHaveLength(0);
  });

  it("dia que já passou não recebe card novo; o salvo fica onde está", () => {
    const linhas = Array.from({ length: 60 }, (_, i) => linha(i, "ana", { suggestedWeekday: 1 }));
    const tarefas = [{ clientUid: "c0", weekday: 1, done: true, ownerId: "ana" }];
    // quinta-feira: só quinta e sexta recebem cards novos
    const s = montarSemana(linhas, tarefas, 8, 4);
    expect(contaPorDia(s, "ana")).toEqual({ 1: 1, 2: 0, 3: 0, 4: 8, 5: 8 });
  });

  it("semana que já passou só mostra o que estava salvo", () => {
    const linhas = Array.from({ length: 20 }, (_, i) => linha(i, "ana"));
    const tarefas = [{ clientUid: "c3", weekday: 2, done: false, ownerId: "ana" }];
    const s = montarSemana(linhas, tarefas, 8, 6);
    expect(s.map((i) => i.clientUid)).toEqual(["c3"]);
  });
});

describe("primeiroDiaComVagaNova", () => {
  // semana de segunda 23/11/2026
  const semana = "2026-11-23";
  it("semana atual começa hoje; fim de semana não tem vaga", () => {
    expect(primeiroDiaComVagaNova(semana, new Date(2026, 10, 23, 9))).toBe(1);
    expect(primeiroDiaComVagaNova(semana, new Date(2026, 10, 26, 8))).toBe(4);
    expect(primeiroDiaComVagaNova(semana, new Date(2026, 10, 28, 10))).toBe(6);
  });

  it("semana futura começa na segunda; semana passada não recebe nada", () => {
    expect(primeiroDiaComVagaNova("2026-11-30", new Date(2026, 10, 26))).toBe(1);
    expect(primeiroDiaComVagaNova("2026-11-16", new Date(2026, 10, 26))).toBe(6);
  });
});

describe("fase de renovação (10º mês) fica com o comercial", () => {
  it("cliente em renovação não entra na fila e o card pendente sai do quadro", () => {
    const linhas = [
      linha(1, "marcela", { naRenovacao: true, due: false }),
      linha(2, "marcela", { naRenovacao: true }),
      linha(3, "marcela"),
    ];
    const tarefas = [
      { clientUid: "c1", weekday: 2, done: false, ownerId: "marcela" },
      { clientUid: "c2", weekday: 3, done: true, ownerId: "marcela" },
    ];
    const s = montarSemana(linhas, tarefas, 8, 1);
    expect(s.map((i) => i.clientUid).sort()).toEqual(["c2", "c3"]);
  });
});

describe("sem repetir quem acabou de ser atendido", () => {
  it("quem teve contato há menos de 7 dias e não está devido não completa o dia", () => {
    const linhas = [
      linha(1, "ana", { due: false, daysSinceContact: 2 }),
      linha(2, "ana", { due: false, daysSinceContact: 9 }),
      linha(3, "ana", { due: true, daysSinceContact: 3 }),
      linha(4, "ana", { due: false, daysSinceContact: null }),
    ];
    const uids = montarSemana(linhas, []).map((i) => i.clientUid);
    expect(uids).not.toContain(linhas[0].clientUid);
    expect(uids).toEqual(
      expect.arrayContaining([linhas[1].clientUid, linhas[2].clientUid, linhas[3].clientUid]),
    );
  });

  it("card já salvo na semana continua, mesmo com contato recente", () => {
    const linhas = [linha(1, "ana", { due: false, daysSinceContact: 0 })];
    const s = montarSemana(linhas, [
      { clientUid: linhas[0].clientUid, weekday: 2, done: true, ownerId: "ana" },
    ]);
    expect(s).toHaveLength(1);
    expect(s[0].done).toBe(true);
  });

  it("semana do contato no fuso de São Paulo", () => {
    expect(semanaDoContato("2026-12-04T15:00:00Z")).toBe("2026-11-30");
    // domingo 23h em SP = segunda 02h UTC: ainda é a semana anterior
    expect(semanaDoContato("2026-12-07T02:00:00Z")).toBe("2026-11-30");
    expect(semanaDoContato("2026-12-07T12:00:00Z")).toBe("2026-12-07");
  });
});
