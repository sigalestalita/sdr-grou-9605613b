import { describe, expect, it } from "vitest";
import {
  aoSairDoCampo,
  aplicarDigitacao,
  centavosDeNumero,
  centavosDeTexto,
  formatarCentavos,
  formatarMoedaBr,
  moedaComCentavos,
  numeroDeCentavos,
  parseMoedaBr,
} from "./moeda-br";

describe("parseMoedaBr", () => {
  it("entende inteiro, uma casa, duas casas e milhar", () => {
    expect(centavosDeTexto("14466")).toBe(1_446_600);
    expect(centavosDeTexto("14466,9")).toBe(1_446_690);
    expect(centavosDeTexto("14466,90")).toBe(1_446_690);
    expect(centavosDeTexto("14.466")).toBe(1_446_600);
    expect(centavosDeTexto("14.466,90")).toBe(1_446_690);
    expect(centavosDeTexto("2.066")).toBe(206_600);
    expect(centavosDeTexto("2066.7")).toBe(206_670);
    expect(centavosDeTexto("2066.70")).toBe(206_670);
    expect(centavosDeTexto("2.066,70")).toBe(206_670);
  });

  it("aceita colar com R$, espaços e zero", () => {
    expect(centavosDeTexto("R$ 2.066,70")).toBe(206_670);
    expect(centavosDeTexto("r$  14.466,90")).toBe(1_446_690);
    expect(centavosDeTexto("R$\u00a02.066,70")).toBe(206_670);
    expect(centavosDeTexto("0")).toBe(0);
    expect(centavosDeTexto("0,00")).toBe(0);
    expect(centavosDeTexto("0.00")).toBe(0);
    expect(centavosDeTexto("0,50")).toBe(50);
    expect(parseMoedaBr("0,00")).toBe(0);
  });

  it("campo vazio ou sem dígito não vira NaN", () => {
    for (const v of ["", "   ", "R$", "abc", ",", ".", "-", "NaN"]) {
      expect(parseMoedaBr(v)).toBeNull();
      expect(centavosDeTexto(v)).toBeNull();
    }
  });

  it("vírgula decimal e ponto decimal", () => {
    expect(centavosDeTexto("1,23")).toBe(123);
    expect(centavosDeTexto("1.23")).toBe(123);
    expect(centavosDeTexto("1,2")).toBe(120);
    expect(centavosDeTexto("1.2")).toBe(120);
    expect(centavosDeTexto("1,234.56")).toBe(123_456);
    expect(centavosDeTexto("1.234,56")).toBe(123_456);
  });

  it("números grandes e arredondamento de milésimo", () => {
    expect(centavosDeTexto("12.000.000")).toBe(1_200_000_000);
    expect(centavosDeTexto("1.234.567,89")).toBe(123_456_789);
    expect(centavosDeTexto("1234567.89")).toBe(123_456_789);
    expect(centavosDeTexto("10.000")).toBe(1_000_000);
    expect(centavosDeTexto("1,0050")).toBe(101);
    expect(centavosDeTexto("0,015")).toBe(2);
    expect(centavosDeTexto("0,014")).toBe(1);
  });

  it("devolve o número pelos centavos, sem sobra de ponto flutuante", () => {
    expect(numeroDeCentavos(206_670).toFixed(2)).toBe("2066.70");
    expect(numeroDeCentavos(1_446_690).toFixed(2)).toBe("14466.90");
    expect(centavosDeNumero(parseMoedaBr("0,10")!) + centavosDeNumero(parseMoedaBr("0,20")!)).toBe(
      30,
    );
    expect(formatarCentavos(10 + 20)).toBe("0,30");
    expect(parseMoedaBr("2.066,70")!.toFixed(2)).toBe("2066.70");
    expect(Number.isNaN(parseMoedaBr("14.466,90"))).toBe(false);
  });
});

describe("formatarMoedaBr", () => {
  it("sempre mostra 2 casas, inclusive quando o número cru esconde o zero", () => {
    expect(formatarMoedaBr(14466.9)).toBe("14.466,90");
    expect(formatarMoedaBr(2066.7)).toBe("2.066,70");
    expect(formatarMoedaBr(2066.7)).not.toBe("2.067");
    expect(formatarMoedaBr(0)).toBe("0,00");
    expect(formatarMoedaBr(10000)).toBe("10.000,00");
    expect(formatarMoedaBr(1234567.89)).toBe("1.234.567,89");
    expect(formatarMoedaBr(null)).toBe("");
    expect(formatarMoedaBr(undefined)).toBe("");
    expect(formatarMoedaBr(Number.NaN)).toBe("");
    expect(moedaComCentavos(2066.7)).toBe("R$ 2.066,70");
    expect(moedaComCentavos(0)).toBe("R$ 0,00");
  });

  it("ida e volta", () => {
    for (const bruto of ["14.466,90", "2.066,70", "0,00", "10.000,00", "1.234.567,89", "0,10"]) {
      expect(formatarMoedaBr(parseMoedaBr(bruto))).toBe(bruto);
    }
  });
});

describe("digitação e colagem", () => {
  it("inserir no meio não reformata e o cursor fica depois do que foi digitado", () => {
    const atual = "2.066,70";
    const pos = 3;
    const bruto = `${atual.slice(0, pos)}1${atual.slice(pos)}`;
    expect(aplicarDigitacao(bruto, pos + 1)).toEqual({ texto: "2.0166,70", cursor: 4 });
  });

  it("apagar no meio não rearruma o número", () => {
    const atual = "2.066,70";
    const bruto = `${atual.slice(0, 2)}${atual.slice(3)}`;
    expect(aplicarDigitacao(bruto, 2)).toEqual({ texto: "2.66,70", cursor: 2 });
  });

  it("apagar tudo deixa o campo vazio", () => {
    expect(aplicarDigitacao("", 0)).toEqual({ texto: "", cursor: 0 });
  });

  it("colar com R$ tira o prefixo e mantém o cursor no fim", () => {
    const bruto = "R$ 2.066,70";
    expect(aplicarDigitacao(bruto, bruto.length)).toEqual({ texto: "2.066,70", cursor: 8 });
    expect(aplicarDigitacao("R$ 14.466,90", "R$ 14.466,90".length).texto).toBe("14.466,90");
  });

  it("colar 14466,9 e 2066.70 no meio do caminho não vira NaN", () => {
    expect(aplicarDigitacao("14466,9", "14466,9".length)).toEqual({
      texto: "14466,9",
      cursor: "14466,9".length,
    });
    expect(aplicarDigitacao("2066.70", 7)).toEqual({ texto: "2066.70", cursor: 7 });
    expect(parseMoedaBr(aplicarDigitacao("14466,9", 8).texto)!.toFixed(2)).toBe("14466.90");
    expect(parseMoedaBr(aplicarDigitacao("2066.70", 7).texto)!.toFixed(2)).toBe("2066.70");
  });

  it("colar no meio de um valor já formatado não manda o cursor para o fim", () => {
    const atual = "2.066,70";
    const colado = "R$ 3";
    const pos = 1;
    const bruto = atual.slice(0, pos) + colado + atual.slice(pos);
    const cursor = pos + colado.length;
    expect(aplicarDigitacao(bruto, cursor)).toEqual({ texto: "23.066,70", cursor: 2 });
  });

  it("letra no fim é ignorada e o cursor não anda", () => {
    expect(aplicarDigitacao("10a", 3)).toEqual({ texto: "10", cursor: 2 });
  });
});

describe("ao sair do campo", () => {
  it("formata pt-BR com 2 casas", () => {
    expect(aoSairDoCampo("14466,9")).toEqual({
      texto: "14.466,90",
      valor: parseMoedaBr("14.466,90"),
    });
    expect(aoSairDoCampo("2066.70")).toEqual({
      texto: "2.066,70",
      valor: parseMoedaBr("2.066,70"),
    });
    expect(aoSairDoCampo("R$ 2.066,70").texto).toBe("2.066,70");
    expect(aoSairDoCampo("14.466,90").texto).toBe("14.466,90");
    expect(aoSairDoCampo("0").texto).toBe("0,00");
    expect(aoSairDoCampo("0,00")).toEqual({ texto: "0,00", valor: 0 });
  });

  it("vazio fica vazio ou zera, sem erro", () => {
    expect(aoSairDoCampo("")).toEqual({ texto: "", valor: null });
    expect(aoSairDoCampo("abc")).toEqual({ texto: "", valor: null });
    expect(aoSairDoCampo("", "zero")).toEqual({ texto: "0,00", valor: 0 });
    expect(aoSairDoCampo("R$", "zero")).toEqual({ texto: "0,00", valor: 0 });
  });
});
