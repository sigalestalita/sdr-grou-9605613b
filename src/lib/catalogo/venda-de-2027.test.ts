import { describe, expect, it } from "vitest";
import { marcaPeloNome, ratearValor, tipoPeloNome } from "./venda-de-2027";

describe("valor vendido por item", () => {
  it("reparte o desconto na proporção e fecha nos centavos", () => {
    expect(ratearValor(90, [60, 40])).toEqual([54, 36]);
    const p = ratearValor(100, [1, 1, 1]);
    expect(Math.round(p.reduce((a, b) => a + b, 0) * 100)).toBe(10_000);
  });
  it("sem preço nos itens, divide igual; sem itens, nada", () => {
    expect(ratearValor(50, [0, 0])).toEqual([25, 25]);
    expect(ratearValor(50, [])).toEqual([]);
  });
});

describe("tipo pelo nome (itens do RD)", () => {
  it.each([
    "Licença PDA 1.000",
    "LICENÇA BRONZE (05 A 09)",
    "Pacote Adic. 10 PDA - Licença Prata (15)",
    "Safira (250 créditos)",
    "DG CRÉDITOS (1 A 1.000)",
    "QR CRÉDITOS (1 A 1.000)",
    "DG AVULSO",
    "Promo Partner Ouro",
    "INTEGRAÇÃO POR WEB SERVICES - STANDARD (PADRÃO)",
  ])("%s é produto", (n) => expect(tipoPeloNome(n)).toBe("produto"));
  it.each([
    "CAPACITAÇÃO PDA - ONLINE",
    "CAPACITAÇÃO DG - GROU ACADEMY",
    "SENSIBILIZAÇÃO PDA",
    "WORKSHOP PDA PARA LÍDERES",
    "PDA CUSTOMIZAÇÃO DE COMPETÊNCIAS",
    "DASHBOARD ANALYTICS  - ATÉ 10 PARTICIPANTES",
    "NR1 LIDERANÇA - GRUPO",
    "PROGRAMA DE PDI",
    "MASTER LIDERES - FORMAÇÃO INDIVIDUAL",
    "HORAS CONSULTORIA",
    "ASSESSMENT 2 PRODUTOS",
  ])("%s é serviço", (n) => expect(tipoPeloNome(n)).toBe("servico"));
  it("nome desconhecido fica sem tipo", () => expect(tipoPeloNome("Outros")).toBeNull());
  it("Self Guru pelo nome, sem pegar a mentoria do PDA", () => {
    expect(marcaPeloNome("FAST FORWARD LEADER - 06 enc.")).toBe("Self Guru");
    expect(marcaPeloNome("ANÁLISE DE PERFIL PDA - via SG")).toBe("Self Guru");
    expect(marcaPeloNome("MENTORIA COMPORTAMENTAL PDA (HORA)")).toBeNull();
  });
});
