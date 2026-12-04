import { describe, expect, it } from "vitest";
import {
  computeMilestones,
  contractMonth,
  suggestMasterclasses,
  weeksInColor,
} from "./masterclass";

/* Portfólio do Playbook CS v4: 1 Construção de Cargos · 2 Refresh PDA · 3 PDI ·
 * 4 Feedback 360 · 5 Relatórios · 6 Tendências Grupais · 7 TOV · 8 DG · 9 Refresh DG */
const now = new Date("2026-09-09T12:00:00Z");
const ids = (s: ReturnType<typeof suggestMasterclasses>) => s.map((x) => x.moduleId);
const semMarco = { diagCause: null, contractStart: null, now };

describe("regra de oferta por cor (Playbook v4)", () => {
  it("verde → Tendências Grupais e Feedback 360", () => {
    expect(
      ids(suggestMasterclasses({ ...semMarco, history: ["verde", "verde"], tagUso: null }, [])),
    ).toEqual([6, 4]);
  });
  it("amarelo → masterclass do foco; depois de 1 mês, Relatórios", () => {
    const h = ["verde", "amarelo", "amarelo"];
    expect(
      ids(suggestMasterclasses({ ...semMarco, history: h, tagUso: "recrutamento" }, [])),
    ).toEqual([1]);
    expect(ids(suggestMasterclasses({ ...semMarco, history: h, tagUso: "ambos" }, []))).toEqual([
      1, 3,
    ]);
    expect(
      ids(
        suggestMasterclasses(
          { ...semMarco, history: Array(6).fill("amarelo"), tagUso: "desenvolvimento" },
          [],
        ),
      ),
    ).toEqual([3, 5]);
  });
  it("vermelho → Relatórios; causa muda o complemento", () => {
    const base = {
      history: ["vermelho", "vermelho"],
      tagUso: "desenvolvimento",
      contractStart: null,
      now,
    };
    expect(ids(suggestMasterclasses({ ...base, diagCause: null }, []))).toEqual([5]);
    expect(ids(suggestMasterclasses({ ...base, diagCause: "analista_novo" }, []))).toEqual([5, 2]);
    expect(ids(suggestMasterclasses({ ...base, diagCause: "falta_projeto" }, []))).toEqual([5, 3]);
  });
  it("marcos de contrato e masterclass já feita", () => {
    const mes3 = suggestMasterclasses(
      {
        history: ["verde"],
        tagUso: "recrutamento",
        diagCause: null,
        contractStart: "2026-06-25",
        now,
      },
      [
        { module_id: 1, held_at: "2026-08-01", used_in_project: false },
        { module_id: 6, held_at: "2026-08-01", used_in_project: false },
      ],
    );
    expect(ids(mes3)).toEqual([4]);
    const mes6 = suggestMasterclasses(
      { history: ["preto"], tagUso: null, diagCause: null, contractStart: "2026-03-20", now },
      [],
    );
    expect(ids(mes6)).toEqual([6, 4]);
    expect(mes6[0].motivo).toMatch(/maturidade/);
  });
  it("helpers", () => {
    expect(weeksInColor(["verde", "sem_dado", "verde", "verde"])).toEqual({
      signal: "verde",
      weeks: 3,
    });
    expect(contractMonth("2026-09-01", now)).toBe(1);
    expect(contractMonth("2026-03-20", now)).toBe(6);
  });
});

describe("marcos de sucesso", () => {
  it("1º: 2 entre Cargos, PDI e Relatórios + uso real; 2º: Feedback 360 usado", () => {
    const p = [
      { module_id: 1, held_at: "2026-05-10", used_in_project: false },
      { module_id: 1, held_at: "2026-05-20", used_in_project: false }, // repetido não conta
    ];
    expect(computeMilestones(p)).toEqual({ primeiro: null, segundo: null });
    p.push({
      module_id: 3,
      held_at: "2026-06-01",
      used_in_project: true,
      used_at: "2026-06-15",
    } as never);
    expect(computeMilestones(p).primeiro).toBe("2026-06-15");
    p.push({ module_id: 4, held_at: "2026-07-01", used_in_project: false });
    expect(computeMilestones(p).segundo).toBeNull();
    p[p.length - 1] = {
      module_id: 4,
      held_at: "2026-07-01",
      used_in_project: true,
      used_at: "2026-08-01",
    } as never;
    expect(computeMilestones(p).segundo).toBe("2026-08-01");
  });
});
