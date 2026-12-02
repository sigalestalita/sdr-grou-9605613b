import { describe, expect, it } from "vitest";
import {
  lerConfig,
  progresso,
  progressoDoObjetivo,
  ritmo,
  specDoKr,
  tempoDecorrido,
  trimestreDe,
  type Kr,
} from "./modelo";

const krCrm = (over: Partial<Kr> = {}): Kr => ({
  id: "k1",
  nome: "Vendas novas",
  responsavel_id: null,
  fonte: {
    tipo: "crm",
    base: "negocios",
    metrica: "valor_total",
    data_campo: "closed_at",
    filtros: [
      { campo: "status", operador: "igual", valor: "Ganho" },
      { campo: "inventada", operador: "igual", valor: "x" },
      { campo: "tipo_venda", operador: "igual", valor: "" },
    ],
  },
  inicio: 0,
  alvo: 100,
  sentido: "maior",
  formato: "moeda",
  ...over,
});

describe("progresso", () => {
  it("sobe do início até a meta, sem passar de 0 a 1", () => {
    expect(progresso({ inicio: 0, alvo: 100, sentido: "maior" }, 25)).toBe(0.25);
    expect(progresso({ inicio: 50, alvo: 150, sentido: "maior" }, 100)).toBe(0.5);
    expect(progresso({ inicio: 0, alvo: 100, sentido: "maior" }, 140)).toBe(1);
    expect(progresso({ inicio: 0, alvo: 100, sentido: "maior" }, -5)).toBe(0);
    expect(progresso({ inicio: 0, alvo: 100, sentido: "maior" }, null)).toBeNull();
  });
  it("meta de baixar (churn) conta ao contrário", () => {
    expect(progresso({ inicio: 10, alvo: 4, sentido: "menor" }, 7)).toBe(0.5);
    expect(progresso({ inicio: 10, alvo: 4, sentido: "menor" }, 3)).toBe(1);
  });
  it("meta igual ao ponto de partida vale como bateu ou não", () => {
    expect(progresso({ inicio: 5, alvo: 5, sentido: "maior" }, 5)).toBe(1);
    expect(progresso({ inicio: 5, alvo: 5, sentido: "maior" }, 4)).toBe(0);
  });
});

describe("ritmo", () => {
  it("compara o progresso com o tempo que passou", () => {
    expect(ritmo(0.5, 0.5)).toBe("no_ritmo");
    expect(ritmo(0.4, 0.5)).toBe("atencao");
    expect(ritmo(0.2, 0.5)).toBe("atrasado");
    expect(ritmo(1, 0.3)).toBe("atingido");
    expect(ritmo(0.8, 1)).toBe("nao_atingido");
    expect(ritmo(null, 0.5)).toBe("sem_dado");
  });
  it("tempo decorrido fica entre 0 e 1", () => {
    expect(tempoDecorrido("2026-10-01", "2026-12-31", new Date("2026-09-01T12:00:00"))).toBe(0);
    expect(tempoDecorrido("2026-10-01", "2026-12-31", new Date("2027-01-02T12:00:00"))).toBe(1);
    const meio = tempoDecorrido("2026-10-01", "2026-12-31", new Date("2026-11-15T12:00:00"));
    expect(meio).toBeGreaterThan(0.45);
    expect(meio).toBeLessThan(0.55);
  });
});

describe("specDoKr", () => {
  it("vira um relatório de um número no período da OKR, só com filtros válidos", () => {
    const s = specDoKr(krCrm(), { de: "2026-10-01", ate: "2026-12-31" })!;
    expect(s.metricas).toEqual(["valor_total"]);
    expect(s.dimensoes).toEqual([]);
    expect(s.periodo).toEqual({ campo: "closed_at", de: "2026-10-01", ate: "2026-12-31" });
    expect(s.filtros).toEqual([{ campo: "status", operador: "igual", valor: "Ganho" }]);
  });
  it("sem campo de data mede a situação atual", () => {
    const kr = krCrm({
      fonte: {
        tipo: "crm",
        base: "carteira_cs",
        metrica: "quantidade",
        data_campo: null,
        filtros: [],
      },
    });
    expect(specDoKr(kr, { de: "2026-10-01", ate: "2026-12-31" })!.periodo).toBeNull();
  });
  it("métrica fora do catálogo ou KR manual não roda", () => {
    expect(
      specDoKr(
        krCrm({
          fonte: {
            tipo: "crm",
            base: "negocios",
            metrica: "nao_existe",
            data_campo: null,
            filtros: [],
          },
        }),
        { de: "2026-10-01", ate: "2026-12-31" },
      ),
    ).toBeNull();
    expect(
      specDoKr(
        krCrm({
          fonte: { tipo: "manual", valor: 3, atualizado_em: null, atualizado_por: null },
        }),
        { de: "2026-10-01", ate: "2026-12-31" },
      ),
    ).toBeNull();
  });
});

describe("config e período", () => {
  it("ignora OKR inválida guardada e aceita a válida", () => {
    const c = lerConfig({
      okrs: [
        { id: "a", equipe: "cs" },
        {
          id: "b",
          equipe: "cs",
          objetivo: "Reter a base",
          responsavel_id: null,
          de: "2026-10-01",
          ate: "2026-12-31",
          krs: [krCrm()],
        },
      ],
    });
    expect(c.okrs.map((o) => o.id)).toEqual(["b"]);
    expect(lerConfig(null).okrs).toEqual([]);
  });
  it("trimestre da data", () => {
    expect(trimestreDe(new Date(2026, 11, 2))).toEqual({ de: "2026-10-01", ate: "2026-12-31" });
    expect(trimestreDe(new Date(2027, 1, 10))).toEqual({ de: "2027-01-01", ate: "2027-03-31" });
  });
  it("objetivo é a média dos KRs com dado", () => {
    expect(progressoDoObjetivo([0.5, 1, null])).toBe(0.75);
    expect(progressoDoObjetivo([null])).toBeNull();
  });
});
