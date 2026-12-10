/*
 * Os valores escritos sobre os slides usam a cor do site. Quando o fundo da
 * imagem naquele ponto é claro (o preço era branco sobre um bloco que a
 * captura não trouxe), o texto some. Aqui: o contraste entre a cor do texto e
 * o fundo medido; abaixo do mínimo, troca pela cor que dá leitura.
 */
export type Rgb = [number, number, number];

const AZUL_GROU: Rgb = [5, 16, 76];
const BRANCO: Rgb = [255, 255, 255];

/** "rgb(…)", "rgba(…)", "#rgb" ou "#rrggbb" → [r, g, b]. */
export function lerCor(cor: string | null | undefined): Rgb | null {
  if (!cor) return null;
  const c = cor.trim();
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(c);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (!h) return null;
  const x = h[1].length === 3 ? [...h[1]].map((d) => d + d).join("") : h[1];
  return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)) as Rgb;
}

function luminancia([r, g, b]: Rgb) {
  const canal = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

export function contraste(a: Rgb, b: Rgb) {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** A cor a usar sobre o fundo: a original se dá leitura; senão azul Grou ou branco. */
export function corLegivel(corTexto: string, fundo: Rgb, minimo = 2.5): string {
  const texto = lerCor(corTexto);
  if (texto && contraste(texto, fundo) >= minimo) return corTexto;
  return contraste(AZUL_GROU, fundo) >= contraste(BRANCO, fundo) ? "#05104c" : "#ffffff";
}
