import { describe, expect, it } from "vitest";
import {
  cicloForaDaCarteira,
  contaPdaVencida,
  foraPorProduto,
  semBaseESemVenda,
  renovacaoVencida,
  tipoForaDaCarteira,
} from "./carteira-ativa.server";

describe("tipoForaDaCarteira", () => {
  it("tira do Kanban e da agenda do CS consultoria e pessoa física", () => {
    expect(tipoForaDaCarteira("consultoria")).toBe(true);
    expect(tipoForaDaCarteira("pessoa_fisica")).toBe(true);
  });
  it("mantém empresa e ficha sem tipo", () => {
    expect(tipoForaDaCarteira("empresa")).toBe(false);
    expect(tipoForaDaCarteira(null)).toBe(false);
  });
});

describe("cicloForaDaCarteira", () => {
  it("tira do Kanban a empresa inativa, lead ou oportunidade", () => {
    expect(cicloForaDaCarteira("inativo")).toBe(true);
    expect(cicloForaDaCarteira("lead")).toBe(true);
    expect(cicloForaDaCarteira("oportunidade")).toBe(true);
  });
  it("mantém cliente e empresa sem ciclo", () => {
    expect(cicloForaDaCarteira("cliente")).toBe(false);
    expect(cicloForaDaCarteira(null)).toBe(false);
  });
});

describe("renovacaoVencida", () => {
  const hoje = "2026-12-07";
  it("vence quando a leitura mais recente traz data passada", () => {
    expect(
      renovacaoVencida(
        [
          { week_start: "2026-11-30", exp: "03/12/2026" },
          { week_start: "2026-11-16", exp: "03/12/2026" },
        ],
        hoje,
      ),
    ).toBe(true);
  });
  it("renovada: a leitura nova empurra a data para frente", () => {
    expect(
      renovacaoVencida(
        [
          { week_start: "2026-11-16", exp: "03/12/2026" },
          { week_start: "2026-11-30", exp: "03/12/2027" },
        ],
        hoje,
      ),
    ).toBe(false);
  });
  it("sem data (Sicredi, ilimitado) não conta como vencida", () => {
    expect(renovacaoVencida([{ week_start: "2026-11-30", exp: null }], hoje)).toBe(false);
    expect(renovacaoVencida([], hoje)).toBe(false);
  });
});

describe("foraPorProduto", () => {
  it("tira quem só comprou DG, QR ou capacitação e não tem base no PDA", () => {
    expect(foraPorProduto([["DG CRÉDITOS"], ["CAPACITAÇÃO PDA - ONLINE"]], false)).toBe(true);
  });

  it("mantém quem tem base no PDA, mesmo só com capacitação comprada", () => {
    expect(foraPorProduto([["CAPACITAÇÃO PDA - ONLINE"]], true)).toBe(false);
  });

  it("mantém quem comprou licença ou não tem venda nenhuma", () => {
    expect(foraPorProduto([["DG CRÉDITOS"], ["Licença PDA 30"]], false)).toBe(false);
    expect(foraPorProduto([], false)).toBe(false);
  });
});

describe("contaPdaVencida", () => {
  it("vale a data da conta na leitura mais recente que traz a data", () => {
    const leituras = [
      { week_start: "2026-11-30", expConta: null },
      { week_start: "2026-11-23", expConta: "10/11/2026" },
      { week_start: "2026-01-05", expConta: "10/01/2027" },
    ];
    expect(contaPdaVencida(leituras, "2026-12-17")).toBe(true);
    expect(
      contaPdaVencida([{ week_start: "2026-11-30", expConta: "01/01/2100" }], "2026-12-17"),
    ).toBe(false);
    expect(contaPdaVencida([{ week_start: "2026-11-30" }], "2026-12-17")).toBe(false);
  });
});

describe("semBaseESemVenda", () => {
  it("sai quem não tem base no PDA nem venda com valor", () => {
    expect(semBaseESemVenda({ temBasePda: false, temVenda: false, nome: "Real Cestas" })).toBe(
      true,
    );
  });
  it("fica quem tem base no PDA ou alguma venda", () => {
    expect(semBaseESemVenda({ temBasePda: true, temVenda: false, nome: "Ambev SP" })).toBe(false);
    expect(semBaseESemVenda({ temBasePda: false, temVenda: true, nome: "Kepler Weber" })).toBe(
      false,
    );
  });
  it("cooperativa fica mesmo sem base própria (usa a do grupo)", () => {
    for (const nome of ["Sicredi Araxingu - 0806", "Credifoz - Sistema Ailos", "Unicred Premium"])
      expect(semBaseESemVenda({ temBasePda: false, temVenda: false, nome })).toBe(false);
  });
});

import { leituraComBase, naoRenovou } from "./carteira-ativa.server";

describe("leituraComBase", () => {
  it("linha da Sinaleira sem base_id (Sem Login PDA/baseId vinculado) não é base", () => {
    expect(leituraComBase({ baseId: null, temChaveBase: true, signal: "sem_dado" })).toBe(false);
    expect(leituraComBase({ baseId: "", temChaveBase: true, signal: "vermelho" })).toBe(false);
  });
  it("com base_id é base", () => {
    expect(leituraComBase({ baseId: "47d6", temChaveBase: true, signal: "vermelho" })).toBe(true);
  });
  it("leitura antiga, sem a coluna base_id, vale pela cor", () => {
    expect(leituraComBase({ baseId: null, temChaveBase: false, signal: "vermelho" })).toBe(true);
    expect(leituraComBase({ baseId: null, temChaveBase: false, signal: "sem_dado" })).toBe(false);
  });
});

describe("naoRenovou", () => {
  const hoje = "2026-12-17";
  it("caso Sonepar: renovação perdida depois da venda e sem base recente", () => {
    expect(
      naoRenovou({
        ultimaVenda: "2026-03-24",
        ultimaRenovacaoPerdida: "2026-08-05",
        ultimaLeituraComBase: "2026-08-24",
        hoje,
      }),
    ).toBe(true);
  });
  it("com base na Sinaleira nos últimos 45 dias, fica", () => {
    expect(
      naoRenovou({
        ultimaVenda: "2026-03-24",
        ultimaRenovacaoPerdida: "2026-08-05",
        ultimaLeituraComBase: "2026-12-14",
        hoje,
      }),
    ).toBe(false);
  });
  it("venda depois da renovação perdida, fica", () => {
    expect(
      naoRenovou({
        ultimaVenda: "2026-09-01",
        ultimaRenovacaoPerdida: "2026-08-05",
        ultimaLeituraComBase: null,
        hoje,
      }),
    ).toBe(false);
  });
});
