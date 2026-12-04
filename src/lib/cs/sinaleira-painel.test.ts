import { describe, expect, it } from "vitest";
import {
  corDaSinaleira,
  dataDaPlanilha,
  faixaDeVencimento,
  numeroDaPlanilha,
  resumoDaSinaleira,
  type LinhaDaSinaleira,
} from "./sinaleira-painel";

describe("leitura da planilha", () => {
  it("números e datas no formato brasileiro", () => {
    expect(numeroDaPlanilha("273,0")).toBe(273);
    expect(numeroDaPlanilha("63.558")).toBe(63558);
    expect(numeroDaPlanilha(861)).toBe(861);
    expect(numeroDaPlanilha("")).toBeNull();
    expect(dataDaPlanilha("16/01/2027")).toBe("2027-01-16");
    expect(dataDaPlanilha("5/8/2026")).toBe("2026-08-05");
    expect(dataDaPlanilha("—")).toBeNull();
    expect(corDaSinaleira("VERMELHO".toLowerCase())).toBe("vermelho");
    expect(corDaSinaleira("xpto")).toBe("sem_dado");
  });
});

describe("faixaDeVencimento", () => {
  const hoje = "2026-12-04";
  it("conta meses cheios até o vencimento", () => {
    expect(faixaDeVencimento(null, hoje)).toBe("sem_data");
    expect(faixaDeVencimento("2026-11-30", hoje)).toBe("vencido");
    expect(faixaDeVencimento("2026-12-26", hoje)).toBe("menos1");
    expect(faixaDeVencimento("2027-01-16", hoje)).toBe("m1");
    expect(faixaDeVencimento("2027-01-03", hoje)).toBe("menos1");
    expect(faixaDeVencimento("2027-11-23", hoje)).toBe("m11");
    expect(faixaDeVencimento("2028-02-18", hoje)).toBe("mais1ano");
  });
});

describe("resumoDaSinaleira", () => {
  it("conta por cor e por faixa", () => {
    const l = (cor: LinhaDaSinaleira["cor"], exp: string | null): LinhaDaSinaleira => ({
      clientUid: cor,
      conta: cor,
      login: null,
      cor,
      cs: null,
      responsavel: null,
      saldo: null,
      utilizados: null,
      ultimoMes: null,
      mesesRestantes: null,
      meta: null,
      comparativo: null,
      expCreditos: exp,
      expConta: null,
      tipo: null,
      motivo: null,
    });
    const r = resumoDaSinaleira(
      [l("verde", "2027-03-10"), l("vermelho", null), l("vermelho", "2026-01-01")],
      "2026-12-04",
    );
    expect(r.total).toBe(3);
    expect(r.porCor.vermelho).toBe(2);
    expect(r.porFaixa.m3).toBe(1);
    expect(r.porFaixa.sem_data).toBe(1);
    expect(r.porFaixa.vencido).toBe(1);
  });
});
