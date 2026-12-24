import { describe, expect, it } from "vitest";
import {
  PROBABILIDADE_SEM_ETAPA,
  entraNoForecast,
  negociosDoTipo,
  agregarForecast,
  ajusteDoMes,
  atingimentoPct,
  metaDaPessoa,
  metaDoMes,
  metasDoTipo,
  montarPainel,
  podeAjustarPrevisao,
  probabilidadeDaEtapa,
  recorteDaPrevisao,
  valorPonderado,
  verTudoNaPrevisao,
  type NegocioDoForecast,
} from "./forecast";

const eu = "11111111-1111-1111-1111-111111111111";
const outro = "22222222-2222-2222-2222-222222222222";

function negocio(
  parcial: Partial<NegocioDoForecast> & Pick<NegocioDoForecast, "id">,
): NegocioDoForecast {
  return {
    nome: parcial.id,
    status: "open",
    amount: 0,
    previsao: null,
    ganhoEm: null,
    probabilidade: 50,
    responsavelId: "ana",
    congelado: false,
    consultoria: false,
    exemplo: false,
    ...parcial,
  };
}

describe("quem mexe na previsão", () => {
  it("super_admin ajusta e vê tudo, mesmo fora do Administrativo", () => {
    const quem = { papeis: ["super_admin"], times: ["comercial"] };
    expect(podeAjustarPrevisao(quem)).toBe(true);
    expect(verTudoNaPrevisao(quem)).toBe(true);
  });

  it("gestão ajusta e vê o time inteiro", () => {
    const quem = { papeis: ["gestao"], times: ["comercial"] };
    expect(podeAjustarPrevisao(quem)).toBe(true);
    expect(verTudoNaPrevisao(quem)).toBe(true);
  });

  it("time Administrativo ajusta, qualquer papel nesse time", () => {
    expect(podeAjustarPrevisao({ papeis: ["trainer"], times: ["administrativo"] })).toBe(true);
    expect(podeAjustarPrevisao({ papeis: [], times: ["administrativo"] })).toBe(true);
    expect(verTudoNaPrevisao({ papeis: ["executivo"], times: ["administrativo"] })).toBe(true);
  });

  it("executivo não ajusta e o recorte é o dele, mesmo pedindo outra pessoa", () => {
    const quem = { papeis: ["executivo"], times: ["comercial"] };
    expect(podeAjustarPrevisao(quem)).toBe(false);
    expect(verTudoNaPrevisao(quem)).toBe(false);
    expect(
      recorteDaPrevisao({
        userId: eu,
        ...quem,
        executivoId: outro,
        timeIds: [outro],
      }),
    ).toEqual({ tipo: "pessoa", id: eu });
  });

  it("SDR e o time Trainers (outro slug) não veem o forecast dos outros", () => {
    expect(podeAjustarPrevisao({ papeis: ["sdr"], times: ["comercial"] })).toBe(false);
    expect(podeAjustarPrevisao({ papeis: ["trainer"], times: ["trainers"] })).toBe(false);
    expect(
      recorteDaPrevisao({
        userId: eu,
        papeis: ["sdr"],
        times: ["comercial"],
        executivoId: null,
        timeIds: null,
      }),
    ).toEqual({ tipo: "pessoa", id: eu });
  });

  it("gestão escolhe pessoa, time ou todo mundo", () => {
    const base = { userId: eu, papeis: ["gestao"], times: ["comercial"] };
    expect(recorteDaPrevisao({ ...base, executivoId: outro, timeIds: ["a"] })).toEqual({
      tipo: "pessoa",
      id: outro,
    });
    expect(recorteDaPrevisao({ ...base, executivoId: null, timeIds: ["a", "b"] })).toEqual({
      tipo: "time",
      ids: ["a", "b"],
    });
    expect(recorteDaPrevisao({ ...base, executivoId: null, timeIds: null })).toEqual({
      tipo: "todos",
    });
  });
});

describe("probabilidade e peso", () => {
  it("usa a probabilidade da etapa", () => {
    expect(probabilidadeDaEtapa({ slug: "envio-proposta", kind: "open", probabilidade: 50 })).toBe(
      50,
    );
  });

  it("etapa sem número cai na proposta do slug", () => {
    expect(probabilidadeDaEtapa({ slug: "emissao-oc", kind: "open", probabilidade: null })).toBe(
      90,
    );
    expect(probabilidadeDaEtapa({ slug: "etapa-nova", kind: "open", probabilidade: null })).toBe(
      PROBABILIDADE_SEM_ETAPA,
    );
  });

  it("negócio sem etapa fica em 10%, e 0 gravado continua 0", () => {
    expect(probabilidadeDaEtapa(null)).toBe(10);
    expect(probabilidadeDaEtapa({ slug: "agendamento", kind: "open", probabilidade: 0 })).toBe(0);
  });

  it("pondera o valor e limita a probabilidade a 100", () => {
    expect(valorPonderado(10_000, 50)).toBe(5_000);
    expect(valorPonderado(10_000, 150)).toBe(10_000);
    expect(valorPonderado(10, 33)).toBe(3.3);
  });
});

describe("agregação ponderada", () => {
  const meses = ["2026-11", "2026-12", "2027-01"];
  const negocios = [
    negocio({
      id: "a",
      amount: 10_000,
      previsao: "2026-12-15",
      probabilidade: 50,
      responsavelId: "ana",
    }),
    negocio({
      id: "b",
      amount: 4_000,
      previsao: "2026-12-02",
      probabilidade: 25,
      responsavelId: "bia",
    }),
    negocio({
      id: "c",
      amount: 8_000,
      previsao: null,
      probabilidade: 10,
      responsavelId: "ana",
    }),
    negocio({
      id: "d",
      status: "won",
      amount: 20_000,
      ganhoEm: "2026-12-10",
      previsao: "2026-11-01",
      responsavelId: "ana",
    }),
    negocio({ id: "e", amount: 99_000, previsao: "2026-12-01", congelado: true }),
    negocio({ id: "f", amount: 70_000, previsao: "2026-12-01", consultoria: true }),
    negocio({ id: "g", amount: 60_000, previsao: "2026-12-01", exemplo: true }),
    negocio({ id: "h", status: "lost", amount: 50_000, previsao: "2026-12-01" }),
    negocio({
      id: "i",
      amount: 3_000,
      previsao: "2027-01-20",
      probabilidade: 100,
      responsavelId: "bia",
    }),
    negocio({
      id: "j",
      status: "won",
      amount: 5_000,
      ganhoEm: "2026-12-01",
      consultoria: true,
    }),
  ];

  it("soma o bruto e o ponderado no mês da previsão, e o ganho no mês da venda", () => {
    const r = agregarForecast(negocios, meses);
    const dez = r.porMes.get("2026-12")!;
    expect(dez.bruto).toBe(14_000);
    expect(dez.ponderado).toBe(6_000);
    expect(dez.ganho).toBe(20_000);
    expect(dez.abertos).toBe(2);
    expect(dez.ganhos).toBe(1);
    expect(r.porMes.get("2027-01")!.bruto).toBe(3_000);
    expect(r.porMes.get("2027-01")!.ponderado).toBe(3_000);
    expect(r.porMes.get("2026-11")!.bruto).toBe(0);
    expect(r.porMes.get("2026-11")!.ganho).toBe(0);
  });

  it("ganho não volta para o pipeline, mesmo com data de previsão", () => {
    const r = agregarForecast(negocios, meses);
    expect(r.porMes.get("2026-11")!.bruto).toBe(0);
    expect(r.porMes.get("2026-11")!.ponderado).toBe(0);
  });

  it("deixa de fora congelado, consultoria, exemplo e perdido", () => {
    const r = agregarForecast(negocios, meses);
    expect(r.porMes.get("2026-12")!.bruto).toBe(14_000);
    expect(r.porMes.get("2026-12")!.ganho).toBe(20_000);
  });

  it("negócio aberto sem data vai para sem previsão, com o peso", () => {
    const r = agregarForecast(negocios, meses);
    expect(r.semPrevisao.abertos).toBe(1);
    expect(r.semPrevisao.bruto).toBe(8_000);
    expect(r.semPrevisao.ponderado).toBe(800);
    expect(r.semPrevisaoMaiores.map((i) => i.id)).toEqual(["c"]);
  });

  it("previsão fora da janela não entra no mês e não some no silêncio", () => {
    const r = agregarForecast(
      [negocio({ id: "z", amount: 1_000, previsao: "2026-06-01", probabilidade: 50 })],
      meses,
    );
    expect(r.foraDaJanela).toEqual({ abertos: 1, bruto: 1_000 });
    expect(r.porMes.get("2026-12")!.bruto).toBe(0);
  });

  it("atingimento usa ganho + ponderado + ajuste, e meta zero não vira %", () => {
    expect(atingimentoPct(27_000, 30_000)).toBe(90);
    expect(atingimentoPct(40_000, 30_000)).toBe(133);
    expect(atingimentoPct(10_000, null)).toBeNull();
    expect(atingimentoPct(10_000, 0)).toBeNull();
  });
});

describe("ajuste, meta e painel", () => {
  const meses = ["2026-12"];
  const negocios = [
    negocio({
      id: "a",
      amount: 10_000,
      previsao: "2026-12-15",
      probabilidade: 50,
      responsavelId: "ana",
    }),
    negocio({
      id: "b",
      amount: 4_000,
      previsao: "2026-12-02",
      probabilidade: 25,
      responsavelId: "bia",
    }),
  ];
  const ajustes = [
    { periodo: "2026-12-01", executivoId: null, valor: 1_000, por: "gestora", em: "2026-12-01" },
    { periodo: "2026-12-01", executivoId: "ana", valor: 200, por: "gestora", em: "2026-12-02" },
    { periodo: "2026-12-01", executivoId: "bia", valor: -50, por: "adm", em: "2026-12-03" },
    { periodo: "2026-12-01", executivoId: "cai", valor: 9_999, por: "gestora", em: "2026-12-04" },
  ];
  const metas = [
    { userId: "ana", periodo: "2026-12-01", escopo: "ambos", pipelineId: null, valor: 20_000 },
    { userId: "ana", periodo: "2026-12-01", escopo: "novos", pipelineId: null, valor: 8_000 },
    { userId: "bia", periodo: "2026-12-01", escopo: "novos", pipelineId: null, valor: 6_000 },
    { userId: "bia", periodo: "2026-12-01", escopo: "carteira", pipelineId: null, valor: 4_000 },
    { userId: "bia", periodo: "2026-12-01", escopo: "novos", pipelineId: "funil", valor: 99_000 },
  ];

  it("ambos não soma de novo com novos, e a meta de um funil fica de fora", () => {
    expect(metaDaPessoa(metas, "ana", "2026-12")).toBe(20_000);
    expect(metaDaPessoa(metas, "bia", "2026-12")).toBe(10_000);
  });

  it("visão geral usa o ajuste do mês e a meta da empresa", () => {
    const painel = montarPainel({
      negocios,
      meses,
      ajustes,
      metas,
      metaEmpresa: 30_000,
      recorte: { tipo: "todos" },
    });
    const dez = painel.meses[0]!;
    expect(dez.bruto).toBe(14_000);
    expect(dez.ponderado).toBe(6_000);
    expect(dez.ajuste).toBe(1_000);
    expect(dez.ajustadoPor).toBe("gestora");
    expect(dez.previsto).toBe(7_000);
    expect(dez.meta).toBe(30_000);
    expect(dez.atingimento).toBe(23);
    expect(dez.fonteMeta).toBe("empresa");
  });

  it("uma pessoa usa o ajuste e a meta dela", () => {
    const painel = montarPainel({
      negocios,
      meses,
      ajustes,
      metas,
      metaEmpresa: 30_000,
      recorte: { tipo: "pessoa", id: "ana" },
    });
    const dez = painel.meses[0]!;
    expect(dez.bruto).toBe(10_000);
    expect(dez.ponderado).toBe(5_000);
    expect(dez.ajuste).toBe(200);
    expect(dez.previsto).toBe(5_200);
    expect(dez.meta).toBe(20_000);
    expect(dez.atingimento).toBe(26);
    expect(painel.pessoas).toEqual([]);
  });

  it("time soma os ajustes das pessoas e ignora o ajuste geral e quem está fora", () => {
    const aplicado = ajusteDoMes(ajustes, "2026-12", { tipo: "time", ids: ["ana", "bia"] });
    expect(aplicado.valor).toBe(150);
    expect(aplicado.varios).toBe(true);
    const meta = metaDoMes(metas, 30_000, { tipo: "time", ids: ["ana", "bia"] }, "2026-12");
    expect(meta.valor).toBe(30_000);
    expect(meta.fonte).toBe("time");
  });

  it("sem meta da empresa, a visão geral soma as metas das pessoas", () => {
    const meta = metaDoMes(metas, 0, { tipo: "todos" }, "2026-12");
    expect(meta).toEqual({ valor: 30_000, fonte: "pessoas" });
  });
});

describe("negociosDoTipo", () => {
  const lista = [negocio({ id: "e", consultoria: false }), negocio({ id: "c", consultoria: true })];
  it("empresa mantém a regra antiga (consultoria marcada fica de fora)", () => {
    expect(
      negociosDoTipo(lista, "empresa")
        .filter(entraNoForecast)
        .map((n) => n.id),
    ).toEqual(["e"]);
  });
  it("consultoria fica só com as consultorias", () => {
    expect(
      negociosDoTipo(lista, "consultoria")
        .filter(entraNoForecast)
        .map((n) => n.id),
    ).toEqual(["c"]);
  });
  it("tudo soma empresas e consultorias", () => {
    expect(
      negociosDoTipo(lista, "tudo")
        .filter(entraNoForecast)
        .map((n) => n.id),
    ).toEqual(["e", "c"]);
  });
});

describe("metas separadas e meta do time", () => {
  const m = (userId: string | null, escopo: string, valor: number) => ({
    userId,
    periodo: "2027-01-01",
    escopo,
    pipelineId: null,
    valor,
  });
  const metas = [
    m("ana", "empresas", 70),
    m("ana", "consultorias", 120),
    m("bia", "ambos", 260),
    m("bia", "sicredi", 40),
    m(null, "novos_time", 35),
  ];

  it("Sicredi soma com a geral; empresas e consultorias somam no total", () => {
    expect(metaDaPessoa(metas, "bia", "2027-01")).toBe(300);
    expect(metaDaPessoa(metas, "ana", "2027-01")).toBe(190);
  });

  it("o tipo de cliente escolhe a meta certa", () => {
    expect(metaDaPessoa(metasDoTipo(metas, "empresa"), "ana", "2027-01")).toBe(70);
    expect(metaDaPessoa(metasDoTipo(metas, "consultoria"), "ana", "2027-01")).toBe(120);
    expect(metaDaPessoa(metasDoTipo(metas, "consultoria"), "bia", "2027-01")).toBe(300);
  });

  it("a meta do time entra no total, sem virar pessoa", () => {
    expect(metaDoMes(metas, 0, { tipo: "todos" }, "2027-01").valor).toBe(525);
    const p = montarPainel({
      negocios: [],
      meses: ["2026-12", "2027-01"],
      ajustes: [],
      metas,
      metaEmpresa: (mes) => (mes < "2027" ? 690 : 780),
      recorte: { tipo: "todos" },
    });
    expect(p.meses.map((x) => x.meta)).toEqual([690, 780]);
    expect(p.pessoas.map((x) => x.id).sort()).toEqual(["ana", "bia"]);
  });
});
