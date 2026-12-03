import { describe, expect, it } from "vitest";
import {
  extrairCreditos,
  formatarCredito,
  formatarDelta,
  formatarSemana,
  lerNumero,
  movimentacaoSemanal,
  rotuloCor,
  temMovimentoUtil,
  textoNumero,
  textoSaldo,
  type SnapshotSinaleira,
} from "./sinaleira-movimentacao";

const semana = (
  week_start: string,
  signal: string,
  metadata: SnapshotSinaleira["metadata"] = null,
): SnapshotSinaleira => ({ week_start, signal, metadata });

describe("lerNumero", () => {
  it("aceita number finito, zero e recusa NaN e infinito", () => {
    expect(lerNumero(1200)).toBe(1200);
    expect(lerNumero(0)).toBe(0);
    expect(lerNumero(-15.5)).toBe(-15.5);
    expect(lerNumero(Number.NaN)).toBeNull();
    expect(lerNumero(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("lê string pt-BR, milhar, moeda e percentual", () => {
    expect(lerNumero("1.234,56")).toBe(1234.56);
    expect(lerNumero("1.234,50")).toBe(1234.5);
    expect(lerNumero("1234,5")).toBe(1234.5);
    expect(lerNumero("1.234")).toBe(1234);
    expect(lerNumero("1.234.567,89")).toBe(1234567.89);
    expect(lerNumero("R$ 2.456,10")).toBe(2456.1);
    expect(lerNumero("85%")).toBe(85);
    expect(lerNumero("-2.500,5")).toBe(-2500.5);
    expect(lerNumero("1500")).toBe(1500);
    expect(lerNumero("1500.5")).toBe(1500.5);
  });

  it("trata vazio, nulo e texto sem quebrar", () => {
    expect(lerNumero(null)).toBeNull();
    expect(lerNumero(undefined)).toBeNull();
    expect(lerNumero("")).toBeNull();
    expect(lerNumero("  ")).toBeNull();
    expect(lerNumero("—")).toBeNull();
    expect(lerNumero("N/D")).toBeNull();
    expect(lerNumero("null")).toBeNull();
    expect(lerNumero("abc")).toBeNull();
    expect(lerNumero(true)).toBeNull();
    expect(lerNumero({})).toBeNull();
    expect(lerNumero([])).toBeNull();
  });
});

describe("extrairCreditos", () => {
  it("lê os campos do topo, inclusive string pt-BR", () => {
    const c = extrairCreditos({
      saldo_atual: "1.234,50",
      consumo_ultimo_mes: 80,
      creditos_utilizados: 9000,
      meta_mensal: "100",
      meses_restantes: 4,
      data_expiracao_creditos: "31/12/2026",
      motivo: "consumo acima da meta",
      tab: "Sinaleira 2026-12-02",
    });
    expect(c).toMatchObject({
      saldoAtual: 1234.5,
      consumo30d: 80,
      utilizados: 9000,
      metaMensal: 100,
      mesesRestantes: 4,
      dataExpiracaoCreditos: "31/12/2026",
      motivo: "consumo acima da meta",
      tab: "Sinaleira 2026-12-02",
    });
  });

  it("cai para metadata.sheet quando o topo está vazio ou ilegível", () => {
    const c = extrairCreditos({
      saldo_atual: null,
      consumo_ultimo_mes: "abc",
      sheet: {
        "Saldo atual": "2.000",
        "Consumo último mês": "1.250,5",
        "Créditos utilizados": "9.000",
        "Meta mensal": "400",
        Motivo: "recarga do contrato",
        "Data de expiração dos créditos": "30/06/2027",
      },
    });
    expect(c.saldoAtual).toBe(2000);
    expect(c.consumo30d).toBe(1250.5);
    expect(c.utilizados).toBe(9000);
    expect(c.metaMensal).toBe(400);
    expect(c.motivo).toBe("recarga do contrato");
    expect(c.dataExpiracaoCreditos).toBe("30/06/2027");
  });

  it("o número do topo vence a planilha", () => {
    const c = extrairCreditos({
      saldo_atual: 10,
      sheet: { "Saldo atual": "999" },
    });
    expect(c.saldoAtual).toBe(10);
  });

  it("aceita metadata em JSON string e não quebra com lixo", () => {
    expect(extrairCreditos('{"saldo_atual":1500,"motivo":"ok"}').saldoAtual).toBe(1500);
    expect(extrairCreditos(null)).toMatchObject({ saldoAtual: null, motivo: null, tab: null });
    expect(extrairCreditos(undefined).consumo30d).toBeNull();
    expect(extrairCreditos("não é json").utilizados).toBeNull();
    expect(extrairCreditos([]).metaMensal).toBeNull();
    expect(extrairCreditos({ sheet: "texto" }).saldoAtual).toBeNull();
  });
});

describe("movimentacaoSemanal", () => {
  const base = [
    semana("2026-10-05", "verde", {
      saldo_atual: 1000,
      consumo_ultimo_mes: 100,
      creditos_utilizados: 5000,
      meta_mensal: 200,
      motivo: "estável",
      tab: "Sinaleira 2026-10-05",
    }),
    semana("2026-10-12", "verde", {
      saldo_atual: 800,
      consumo_ultimo_mes: 120,
      creditos_utilizados: 5200,
      meta_mensal: 200,
    }),
    semana("2026-10-19", "amarelo", {
      saldo_atual: 800,
      consumo_ultimo_mes: 120,
      creditos_utilizados: 5200,
      motivo: "consumo parado na meta",
    }),
    semana("2026-10-26", "verde", {
      saldo_atual: 2000,
      consumo_ultimo_mes: 90,
      creditos_utilizados: 5300,
      motivo: "aporte",
    }),
  ];

  it("calcula queda, recarga, delta zero e mudança de cor na ordem cronológica", () => {
    const linhas = movimentacaoSemanal(base);
    expect(linhas.map((l) => l.weekStart)).toEqual([
      "2026-10-05",
      "2026-10-12",
      "2026-10-19",
      "2026-10-26",
    ]);

    expect(linhas[0]).toMatchObject({
      deltaSaldo: null,
      deltaConsumo30d: null,
      deltaUtilizados: null,
      recarga: false,
      quedaSaldo: false,
      mudouCor: false,
      transicaoCor: null,
    });

    expect(linhas[1]).toMatchObject({
      deltaSaldo: -200,
      deltaConsumo30d: 20,
      deltaUtilizados: 200,
      recarga: false,
      quedaSaldo: true,
      mudouCor: false,
    });

    expect(linhas[2]).toMatchObject({
      deltaSaldo: 0,
      recarga: false,
      quedaSaldo: false,
      mudouCor: true,
      transicaoCor: "Verde → Amarelo",
      motivo: "consumo parado na meta",
    });

    expect(linhas[3]).toMatchObject({
      deltaSaldo: 1200,
      deltaConsumo30d: -30,
      deltaUtilizados: 100,
      recarga: true,
      quedaSaldo: false,
      mudouCor: true,
      transicaoCor: "Amarelo → Verde",
    });
  });

  it("a 9ª semana anterior dá delta à primeira das 8 bolinhas e não entra na lista", () => {
    const snaps = [
      semana("2026-10-05", "verde", {
        saldo_atual: 1000,
        consumo_ultimo_mes: 10,
        creditos_utilizados: 100,
      }),
      ...Array.from({ length: 8 }, (_, i) => {
        const d = new Date("2026-10-12T00:00:00Z");
        d.setUTCDate(d.getUTCDate() + i * 7);
        const week = d.toISOString().slice(0, 10);
        return semana(week, i === 7 ? "amarelo" : "verde", {
          saldo_atual: 1000 - (i + 1) * 10,
          consumo_ultimo_mes: 10 + i,
          creditos_utilizados: 100 + (i + 1) * 5,
        });
      }),
    ];
    const semanas = snaps.slice(1).map((s) => s.week_start);
    const linhas = movimentacaoSemanal(snaps, semanas);
    expect(linhas).toHaveLength(8);
    expect(linhas.map((l) => l.weekStart)).toEqual(semanas);
    expect(linhas[0].weekStart).toBe("2026-10-12");
    expect(linhas[0].deltaSaldo).toBe(-10);
    expect(linhas[0].deltaConsumo30d).toBe(0);
    expect(linhas[0].deltaUtilizados).toBe(5);
    expect(linhas[0].quedaSaldo).toBe(true);
    expect(linhas.at(-1)?.mudouCor).toBe(true);
    expect(linhas.at(-1)?.transicaoCor).toBe("Verde → Amarelo");
  });

  it("não fabrica queda quando o saldo da semana some", () => {
    const linhas = movimentacaoSemanal([
      semana("2026-11-02", "verde", {
        saldo_atual: 500,
        consumo_ultimo_mes: null,
        creditos_utilizados: 10,
      }),
      semana("2026-11-09", "vermelho", {
        saldo_atual: null,
        consumo_ultimo_mes: 40,
        creditos_utilizados: null,
      }),
    ]);
    expect(linhas[1]).toMatchObject({
      deltaSaldo: null,
      deltaConsumo30d: null,
      deltaUtilizados: null,
      recarga: false,
      quedaSaldo: false,
      mudouCor: true,
      transicaoCor: "Verde → Vermelho",
    });
    expect(linhas[1].deltaSaldo).not.toBeNaN();
  });

  it("conta azul é ilimitada e não vira erro de saldo", () => {
    const linhas = movimentacaoSemanal([
      semana("2026-11-16", "verde", { saldo_atual: 8000, motivo: "ok" }),
      semana("2026-11-23", "azul", {
        saldo_atual: null,
        motivo: null,
        tab: "Sinaleira 2026-11-23",
      }),
      semana("2026-11-30", "azul", { saldo_atual: null }),
    ]);
    expect(linhas[1]).toMatchObject({
      ilimitado: true,
      saldoAtual: null,
      deltaSaldo: null,
      quedaSaldo: false,
      recarga: false,
      mudouCor: true,
      transicaoCor: "Verde → Azul",
    });
    expect(textoSaldo(linhas[1])).toBe("Ilimitado");
    expect(textoSaldo(linhas[1]).toLowerCase()).not.toContain("sem saldo");
    expect(linhas[2]).toMatchObject({
      ilimitado: true,
      mudouCor: false,
      transicaoCor: null,
      deltaSaldo: null,
    });
    expect(textoNumero(linhas[1].consumo30d)).toBe("—");
    expect(textoNumero(linhas[1].consumo30d)).not.toMatch(/NaN|null/);
  });

  it("ainda calcula delta quando a conta azul tem número", () => {
    const linhas = movimentacaoSemanal([
      semana("2026-11-23", "azul", { saldo_atual: 100 }),
      semana("2026-11-30", "azul", { saldo_atual: 150 }),
    ]);
    expect(linhas[1]).toMatchObject({
      ilimitado: true,
      deltaSaldo: 50,
      recarga: true,
      mudouCor: false,
    });
    expect(textoSaldo(linhas[1])).toBe("150");
  });

  it("cinza e semana sem snapshot não quebram a série", () => {
    const linhas = movimentacaoSemanal(
      [
        semana("2026-10-05", "verde", { saldo_atual: 10 }),
        semana("2026-10-19", "cinza", { saldo_atual: 4 }),
        null,
        { week_start: "", signal: "verde" },
        { week_start: "sem-data", signal: "verde" },
      ],
      ["2026-10-05", "2026-10-12", "2026-10-19"],
    );
    expect(linhas[1]).toMatchObject({
      semSnapshot: true,
      signal: "sem_dado",
      deltaSaldo: null,
      mudouCor: false,
    });
    expect(linhas[2]).toMatchObject({
      signal: "cinza",
      deltaSaldo: -6,
      quedaSaldo: true,
      mudouCor: true,
      transicaoCor: "Verde → Cinza",
    });
    expect(rotuloCor("cinza")).toBe("Cinza");
  });

  it("a última gravação da mesma semana vence", () => {
    const linhas = movimentacaoSemanal([
      semana("2026-10-05", "verde", { saldo_atual: 1 }),
      semana("2026-10-05", "amarelo", { saldo_atual: 9 }),
    ]);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ signal: "amarelo", saldoAtual: 9, deltaSaldo: null });
  });

  it("metadata vazio não gera movimento útil; azul, motivo ou troca de cor geram", () => {
    const vazias = movimentacaoSemanal([
      semana("2026-10-05", "verde", {}),
      semana("2026-10-12", "verde", null),
    ]);
    expect(temMovimentoUtil(vazias)).toBe(false);
    expect(temMovimentoUtil(movimentacaoSemanal([semana("2026-10-05", "azul", {})]))).toBe(true);
    expect(
      temMovimentoUtil(movimentacaoSemanal([semana("2026-10-05", "verde", { motivo: "ajuste" })])),
    ).toBe(true);
    expect(
      temMovimentoUtil(
        movimentacaoSemanal([semana("2026-10-05", "verde"), semana("2026-10-12", "vermelho")]),
      ),
    ).toBe(true);
    expect(movimentacaoSemanal(null)).toEqual([]);
    expect(movimentacaoSemanal([])).toEqual([]);
  });
});

describe("formatação", () => {
  it("formata semana, crédito e delta em pt-BR sem NaN", () => {
    expect(formatarSemana("2026-12-02")).toBe("02/12/2026");
    expect(formatarSemana("semana")).toBe("semana");
    expect(formatarCredito(1234)).toBe("1.234");
    expect(formatarCredito(1234.5)).toBe("1.234,5");
    expect(formatarCredito(0)).toBe("0");
    expect(formatarCredito(null)).toBe("—");
    expect(formatarCredito(Number.NaN)).toBe("—");
    expect(formatarDelta(1500)).toBe("+1.500");
    expect(formatarDelta(-700)).toBe("−700");
    expect(formatarDelta(0)).toBe("0");
    expect(formatarDelta(null)).toBeNull();
    expect(textoSaldo({ saldoAtual: null, ilimitado: false })).toBe("—");
    expect(textoSaldo({ saldoAtual: null, ilimitado: true })).toBe("Ilimitado");
    expect(textoSaldo({ saldoAtual: 0, ilimitado: true })).toBe("0");
  });
});
