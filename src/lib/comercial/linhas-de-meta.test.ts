import { describe, expect, it } from "vitest";
import {
  comMetaDoAno,
  ehSicredi,
  linhaDaVenda,
  linhasDaPessoa,
  metaDaEmpresaNoAno,
} from "./linhas-de-meta";

const venda = (p: Partial<{ consultoria: boolean; sicredi: boolean }> = {}) => ({
  consultoria: false,
  sicredi: false,
  ...p,
});

describe("linhas de meta", () => {
  it("Mariana: empresa e consultoria contam separadas", () => {
    const l = linhasDaPessoa(["consultorias", "empresas"]);
    expect(l).toEqual(["empresas", "consultorias"]);
    expect(linhaDaVenda(venda(), l)).toBe("empresas");
    expect(linhaDaVenda(venda({ consultoria: true }), l)).toBe("consultorias");
    expect(linhaDaVenda(venda({ sicredi: true }), l)).toBe("empresas");
  });

  it("Maicon: Sicredi sai da meta geral", () => {
    const l = linhasDaPessoa(["ambos", "sicredi"]);
    expect(linhaDaVenda(venda({ sicredi: true }), l)).toBe("sicredi");
    expect(linhaDaVenda(venda(), l)).toBe("geral");
    expect(linhaDaVenda(venda({ consultoria: true }), l)).toBe("geral");
  });

  it("metas antigas (novos, carteira) continuam uma linha só", () => {
    expect(linhasDaPessoa(["novos", "carteira"])).toEqual(["geral"]);
    expect(linhasDaPessoa([])).toEqual(["geral"]);
    expect(linhasDaPessoa(["novos_time"])).toEqual(["geral"]);
  });

  it("venda sem linha correspondente não cai em outra meta", () => {
    expect(linhaDaVenda(venda(), ["consultorias"])).toBeNull();
  });

  it("reconhece Sicredi pelo nome", () => {
    expect(ehSicredi("SICREDI Pioneira")).toBe(true);
    expect(ehSicredi("Sicoob")).toBe(false);
    expect(ehSicredi(null)).toBe(false);
  });
});

describe("meta da empresa por ano", () => {
  const conf = { meta_faturamento_mensal: 100, meta_faturamento_por_ano: { "2027": 200 } };
  it("usa o ano, depois o anterior, depois o valor antigo", () => {
    expect(metaDaEmpresaNoAno(conf, 2026, 0)).toBe(100);
    expect(metaDaEmpresaNoAno(conf, "2027", 0)).toBe(200);
    expect(metaDaEmpresaNoAno(conf, 2028, 0)).toBe(200);
    expect(metaDaEmpresaNoAno({}, 2026, 50)).toBe(50);
  });
  it("trocar um ano não mexe nos outros", () => {
    const n = comMetaDoAno(conf, 2026, 150);
    expect(metaDaEmpresaNoAno(n, 2026, 0)).toBe(150);
    expect(metaDaEmpresaNoAno(n, 2027, 0)).toBe(200);
    expect(n.meta_faturamento_mensal).toBe(100);
  });
});
