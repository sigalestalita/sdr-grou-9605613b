import { describe, expect, it } from "vitest";
import {
  CriarRelatorioSchema,
  expiracao,
  funilPublico,
  horasContinuas,
  htmlSemRastreio,
  linksPublicos,
  nomeCurto,
  testesAb,
  totais,
  validadeDoRelatorio,
  type EmailNumeros,
} from "./relatorio";
import { rotuloDoLink } from "./resultados";

const email = (p: Partial<EmailNumeros>): EmailNumeros => ({
  campanha_id: "a",
  nome: "A",
  assunto: "x",
  enviados: 1000,
  falhas: 0,
  aberturas: 100,
  cliques: 20,
  descadastros: 1,
  respostas: 3,
  aberturas_brutas: 300,
  cliques_brutos: 200,
  ...p,
});

describe("relatório compartilhável", () => {
  it("validade: revogado vence, depois expirado", () => {
    const agora = new Date("2026-12-02T12:00:00Z");
    expect(validadeDoRelatorio(null)).toBe("invalido");
    expect(validadeDoRelatorio({ revogado_em: "2026-12-01", expira_em: null }, agora)).toBe("revogado");
    expect(validadeDoRelatorio({ revogado_em: null, expira_em: "2026-12-01T00:00:00Z" }, agora)).toBe("expirado");
    expect(validadeDoRelatorio({ revogado_em: null, expira_em: null }, agora)).toBe("ok");
  });

  it("expiração por dias; 0 é sem prazo", () => {
    const agora = new Date("2026-12-02T00:00:00Z");
    expect(expiracao(0, agora)).toBeNull();
    expect(expiracao(7, agora)).toBe("2026-12-09T00:00:00.000Z");
  });

  it("totais descontam os robôs e calculam as taxas sobre enviados", () => {
    const t = totais([email({}), email({ campanha_id: "b", aberturas: 50, aberturas_brutas: 60, cliques: 10, cliques_brutos: 10 })]);
    expect(t.enviados).toBe(2000);
    expect(t.aberturas).toBe(150);
    expect(t.robos_aberturas).toBe(210);
    expect(t.robos_cliques).toBe(180);
    expect(t.taxa_abertura).toBeCloseTo(0.075);
    expect(t.clique_por_abertura).toBeCloseTo(0.2);
  });

  it("A/B compara a primeira com as demais", () => {
    const r = testesAb([email({ nome: "A" }), email({ campanha_id: "b", nome: "B", aberturas: 140 })]);
    expect(r).toHaveLength(1);
    expect(r[0].a).toBe("A");
    expect(r[0].b).toBe("B");
    expect(r[0].abertura.nivel).toBeDefined();
  });

  it("links saem sem parâmetros, agrupados por rótulo, só com pessoas", () => {
    const r = linksPublicos([
      { campanha_id: "a", url: "https://applumi.io/?utm_source=grou&utm_content=a", humanos: 10, cliques: 40 },
      { campanha_id: "a", url: "https://wa.me/5511939429132?text=oi", humanos: 4, cliques: 9 },
      { campanha_id: "a", url: "https://wa.me/5511939429132?text=outro", humanos: 1, cliques: 1 },
      { campanha_id: "a", url: "https://exemplo.com/x", humanos: 0, cliques: 30 },
    ]);
    expect(r).toEqual([
      { campanha_id: "a", rotulo: "applumi.io", pessoas: 10 },
      { campanha_id: "a", rotulo: "WhatsApp", pessoas: 5 },
    ]);
    expect(JSON.stringify(r)).not.toContain("5511939429132");
    expect(rotuloDoLink("https://www.grougp.com.br/consulting/nr1-liderancas/")).toBe(
      "grougp.com.br/consulting/nr1-liderancas",
    );
  });

  it("funil público só tem números", () => {
    const f = funilPublico({ empresas: 3, leads: 5, valor: "1200.5", empresas_lista: ["Acme"] });
    expect(f).toEqual({ empresas: 3, leads: 5, negocios: 0, reunioes: 0, propostas: 0, ganhos: 0, valor: 1200.5 });
    expect(JSON.stringify(f)).not.toContain("Acme");
  });

  it("HTML da prévia sem links ativos nem pixel", () => {
    const h = htmlSemRastreio('<a href="https://x.com/clique/abc">ir</a><img src="https://p/abrir" width="1" height="1">');
    expect(h).not.toContain("https://x.com");
    expect(h).not.toContain("abrir");
  });

  it("schema de criação: limites e padrões", () => {
    const d = CriarRelatorioSchema.parse({ tipo: "comparacao", titulo: " Lumi A × B ", email_ids: [crypto.randomUUID(), crypto.randomUUID()] });
    expect(d.titulo).toBe("Lumi A × B");
    expect(d.marca).toBe("grou");
    expect(d.validade_dias).toBe(30);
    expect(() => CriarRelatorioSchema.parse({ tipo: "campanha", titulo: "x", validade_dias: 15 })).toThrow();
  });

  it("horas sem atividade entram zeradas", () => {
    const r = horasContinuas([
      { hora: "2026-12-02T12:00:00+00:00", envios: 5, aberturas: 2, cliques: 1 },
      { hora: "2026-12-02T15:00:00+00:00", envios: 0, aberturas: 1, cliques: 0 },
    ]);
    expect(r).toHaveLength(4);
    expect(r[1]).toEqual({ hora: "2026-12-02T13:00:00.000Z", envios: 0, aberturas: 0, cliques: 0 });
    expect(horasContinuas([])).toEqual([]);
  });

  it("nome curto da versão", () => {
    expect(nomeCurto("Lumi by Grou · Clientes +200 · dez/26 · A (tecnologia)")).toBe("A (tecnologia)");
    expect(nomeCurto("Natal 2026")).toBe("Natal 2026");
  });
});
