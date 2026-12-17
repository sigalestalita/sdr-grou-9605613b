import { describe, expect, it } from "vitest";
import type { CampoDeValor } from "./render";
import { recortarSlide, tabelaDoSlide } from "./recorte-slide";

/* Slide 29 da apresentação (Investimento · Licença PDA): 10 linhas, valores em
 * três colunas (preço final, unitário, recarga) e o parcelamento só na imagem. */
const ys = [31.62, 37.94, 44.26, 50.58, 56.9, 63.22, 69.54, 75.86, 82.18, 88.5];
const base = { h: 5.63, fonte: 1, peso: 600, cor: "#000", alinhar: "center" as const };
const slide29: CampoDeValor[] = ys.flatMap((y, i) => [
  { ...base, x: 17.49, y, w: 19.43, texto: `preco ${i}` },
  { ...base, x: 56.79, y, w: 15.4, texto: `unit ${i}` },
  { ...base, x: 73.59, y, w: 22.66, texto: `recarga ${i}` },
]);

describe("tabelaDoSlide", () => {
  it("acha as 10 linhas e as colunas, com o parcelamento entre preço e unitário", () => {
    const t = tabelaDoSlide(slide29)!;
    expect(t.linhas).toHaveLength(10);
    expect(t.colunas.map((c) => c.comValor)).toEqual([true, false, true, true]);
    const parcelamento = t.colunas[1];
    expect(parcelamento.de).toBeGreaterThan(36.9);
    expect(parcelamento.ate).toBeLessThan(56.8);
    // As linhas se encostam: nada da imagem fica entre duas linhas.
    expect(t.linhas[1].de).toBeCloseTo(t.linhas[0].ate, 5);
  });

  it("valores soltos, sem tabela, não viram tabela", () => {
    expect(tabelaDoSlide([{ ...base, x: 10, y: 20, w: 10, texto: "a" }])).toBeNull();
    expect(
      tabelaDoSlide([
        { ...base, x: 10, y: 10, w: 10, texto: "a" },
        { ...base, x: 10, y: 20, w: 10, texto: "b" },
        { ...base, x: 10, y: 60, w: 10, texto: "c" },
      ]),
    ).toBeNull();
  });
});

describe("recortarSlide", () => {
  it("sem nada escondido, o slide sai como está", () => {
    expect(recortarSlide(slide29, { linhas: [], colunas: [] })).toBeNull();
    expect(recortarSlide(slide29, null)).toBeNull();
  });

  it("só as licenças de 30, 50 e 100, sem o parcelamento", () => {
    const fora = [0, 4, 5, 6, 7, 8, 9]; // ficam as linhas 1, 2 e 3
    const r = recortarSlide(slide29, { linhas: fora, colunas: [1] })!;
    const visiveis = r.campos.map((c, i) => (c ? slide29[i].texto : null)).filter(Boolean);
    expect(visiveis).toEqual([
      "preco 1",
      "unit 1",
      "recarga 1",
      "preco 2",
      "unit 2",
      "recarga 2",
      "preco 3",
      "unit 3",
      "recarga 3",
    ]);
    // O unitário encosta no preço (a coluna do meio saiu) e as linhas ficam em sequência.
    const preco = r.campos[3]!;
    const unit = r.campos[4]!;
    expect(unit.x - (preco.x + preco.w)).toBeLessThan(2);
    expect(r.campos[6]!.y - preco.y).toBeCloseTo(6.32, 1);
    // O slide continua cheio: as peças cobrem 100% da altura.
    const fundo = Math.max(...r.pecas.map((p) => p.para.y + p.para.h));
    expect(fundo).toBeCloseTo(100, 5);
    // Nada sai da largura do slide.
    for (const p of r.pecas) expect(p.para.x + p.para.w).toBeLessThanOrEqual(100.0001);
  });

  it("não deixa esconder todas as linhas", () => {
    expect(recortarSlide(slide29, { linhas: ys.map((_, i) => i), colunas: [] })).toBeNull();
  });
});
