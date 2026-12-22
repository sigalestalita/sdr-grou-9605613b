import { describe, expect, it } from "vitest";
import type { NegocioAnalise } from "./analise";
import {
  DIAS_SERIE_DIARIA,
  DIAS_SERIE_SEMANAL,
  dataPtDeIso,
  diasInclusivos,
  granularidadeDoPeriodo,
  isoDeDataPt,
  mascaraData,
  recortarNoPeriodo,
  rotuloCurto,
  rotuloDoPeriodo,
  serieNoPeriodo,
  validarDatasPt,
} from "./periodo-analise";

const base: NegocioAnalise = {
  id: "1",
  status: "won",
  amount: 10000,
  created_at: "2026-11-08T12:00:00Z",
  closed_at: "2026-03-10T15:00:00Z",
  ganho_em: "2026-03-10T15:00:00Z",
  executivo_user_id: "u1",
  stage_id: "s1",
  fonte: "Indicação",
  campanha: null,
  tipo_venda: "Serviço",
  motivo_venda: null,
  lost_reason: null,
  reuniao_em: null,
  agendado_em: null,
};

function soma(negocios: NegocioAnalise[]) {
  const ganhos = negocios.filter((n) => n.ganho_em);
  return {
    valor: ganhos.reduce((a, n) => a + Number(n.amount ?? 0), 0),
    quantidade: ganhos.length,
  };
}

describe("datas em português", () => {
  it("mascara dígitos e cola iso", () => {
    expect(mascaraData("01032026")).toBe("01/03/2026");
    expect(mascaraData("1")).toBe("1");
    expect(mascaraData("123")).toBe("12/3");
    expect(mascaraData("2026-03-01")).toBe("01/03/2026");
  });

  it("recusa dia impossível e fim anterior ao início", () => {
    expect(isoDeDataPt("31/02/2026")).toBeNull();
    expect(validarDatasPt("01/03/2026", "15/0")).toEqual({ estado: "incompleto" });
    expect(validarDatasPt("31/02/2026", "01/03/2026").estado).toBe("invalido");
    const invertido = validarDatasPt("15/06/2026", "01/03/2026");
    expect(invertido.estado).toBe("invalido");
    if (invertido.estado === "invalido") {
      expect(invertido.erro).toMatch(/anterior/);
    }
  });

  it("aceita o intervalo e o botão mostra dd/mm/aa", () => {
    expect(validarDatasPt("01/03/2026", "15/06/2026")).toEqual({
      estado: "ok",
      de: "2026-03-01",
      ate: "2026-06-15",
    });
    expect(rotuloCurto("2026-03-01")).toBe("01/03/26");
    expect(dataPtDeIso("2026-03-01")).toBe("01/03/2026");
    expect(rotuloDoPeriodo({ tipo: "meses", meses: 12 })).toBe("Últimos 12 meses");
    expect(rotuloDoPeriodo({ tipo: "personalizado", de: "2026-03-01", ate: "2026-06-15" })).toBe(
      "01/03/26 – 15/06/26",
    );
  });
});

describe("granularidade", () => {
  it("dia até 14, semana até 62, mês depois", () => {
    expect(diasInclusivos("2026-03-01", "2026-03-14")).toBe(DIAS_SERIE_DIARIA);
    expect(granularidadeDoPeriodo("2026-03-01", "2026-03-14")).toBe("dia");
    expect(granularidadeDoPeriodo("2026-03-01", "2026-03-15")).toBe("semana");
    expect(diasInclusivos("2026-03-01", "2026-05-01")).toBe(DIAS_SERIE_SEMANAL);
    expect(granularidadeDoPeriodo("2026-03-01", "2026-05-01")).toBe("semana");
    expect(granularidadeDoPeriodo("2026-03-01", "2026-05-02")).toBe("mes");
  });
});

describe("serieNoPeriodo", () => {
  it("mês parcial: a soma do card é a soma das barras, no fuso de Brasília", () => {
    const de = "2026-03-10";
    const ate = "2026-06-15";
    const dentro = base;
    const antes: NegocioAnalise = {
      ...base,
      id: "antes",
      amount: 890_000,
      // 10/03 02:30 UTC ainda é 09/03 em Brasília.
      ganho_em: "2026-03-10T02:30:00Z",
      closed_at: "2026-03-10T02:30:00Z",
    };
    const ultimo: NegocioAnalise = {
      ...base,
      id: "ultimo",
      amount: 2000,
      // 16/06 02:00 UTC é 15/06 23:00 em Brasília.
      ganho_em: "2026-06-16T02:00:00Z",
      closed_at: "2026-06-16T02:00:00Z",
    };
    const depois: NegocioAnalise = {
      ...base,
      id: "depois",
      amount: 7000,
      ganho_em: "2026-06-16T03:00:00Z",
      closed_at: "2026-06-16T03:00:00Z",
    };
    const todos = [dentro, antes, ultimo, depois];
    const recorte = recortarNoPeriodo(todos, de, ate);
    const serie = serieNoPeriodo(recorte, de, ate);
    expect(serie.map((p) => p.rotulo)).toEqual(["mar/26", "abr/26", "mai/26", "jun/26"]);
    expect(serie[1].valor).toBe(0);
    const card = soma(recorte);
    expect(card.valor).toBe(serie.reduce((a, p) => a + p.valor, 0));
    expect(card.quantidade).toBe(serie.reduce((a, p) => a + p.quantidade, 0));
    expect(card).toEqual({ valor: 12000, quantidade: 2 });
    expect(serieNoPeriodo(todos, de, ate).map((p) => p.valor)).toEqual(serie.map((p) => p.valor));
  });

  it("semana e dia usam o primeiro dia do ponto que cai no intervalo", () => {
    const semana = serieNoPeriodo([], "2026-03-01", "2026-03-20");
    expect(semana.map((p) => p.rotulo)).toEqual(["01/03", "02/03", "09/03", "16/03"]);
    const dia = serieNoPeriodo([], "2026-12-30", "2027-01-02");
    expect(dia.map((p) => p.rotulo)).toEqual(["30/12/26", "31/12/26", "01/01/27", "02/01/27"]);
  });

  it("aberto entra pela criação; perda, pelo fechamento", () => {
    const aberto: NegocioAnalise = {
      ...base,
      id: "a",
      status: "open",
      ganho_em: null,
      closed_at: null,
      created_at: "2026-03-12T15:00:00Z",
    };
    const abertoFora: NegocioAnalise = {
      ...aberto,
      id: "af",
      created_at: "2026-01-02T15:00:00Z",
    };
    const perda: NegocioAnalise = {
      ...base,
      id: "p",
      status: "lost",
      ganho_em: null,
      closed_at: "2026-04-02T15:00:00Z",
    };
    const recorte = recortarNoPeriodo(
      [base, aberto, abertoFora, perda],
      "2026-03-10",
      "2026-06-15",
    );
    expect(recorte.map((n) => n.id).sort()).toEqual(["1", "a", "p"]);
  });
});

describe("intervaloDoAtalho", () => {
  // 22/12/2026 (terça) às 10h em Brasília.
  const agora = new Date("2026-12-22T13:00:00Z");
  it("hoje, esta semana, este mês e último mês", async () => {
    const { intervaloDoAtalho } = await import("./periodo-analise");
    expect(intervaloDoAtalho("hoje", agora)).toEqual({ de: "2026-12-22", ate: "2026-12-22" });
    expect(intervaloDoAtalho("semana", agora)).toEqual({ de: "2026-12-21", ate: "2026-12-22" });
    expect(intervaloDoAtalho("mes", agora)).toEqual({ de: "2026-12-01", ate: "2026-12-22" });
    expect(intervaloDoAtalho("mes_passado", agora)).toEqual({
      de: "2026-11-01",
      ate: "2026-11-30",
    });
  });
  it("domingo ainda é da semana que começou na segunda", async () => {
    const { intervaloDoAtalho } = await import("./periodo-analise");
    expect(intervaloDoAtalho("semana", new Date("2026-12-27T15:00:00Z"))).toEqual({
      de: "2026-12-21",
      ate: "2026-12-27",
    });
  });
  it("janeiro: último mês é dezembro do ano anterior", async () => {
    const { intervaloDoAtalho } = await import("./periodo-analise");
    expect(intervaloDoAtalho("mes_passado", new Date("2027-01-05T15:00:00Z"))).toEqual({
      de: "2026-12-01",
      ate: "2026-12-31",
    });
  });
});
