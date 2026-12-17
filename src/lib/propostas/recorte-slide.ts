import type { CampoDeValor } from "./render";

/*
 * Recorte do slide de preço (pedido do Maicon, 17/12/2026): esconder linhas e
 * colunas da tabela de um slide da apresentação comercial, como a tabela de
 * licenças PDA, para mandar só as opções que interessam e sem o parcelamento.
 *
 * O slide é uma imagem com os valores escritos por cima. A tabela é achada
 * pelos próprios valores: cada altura com valores é uma linha e cada posição
 * na horizontal é uma coluna de valores; um vão largo entre duas colunas de
 * valores é uma coluna só de imagem (ex.: "Parcelamento"). Para esconder, o
 * slide é remontado em faixas da mesma imagem: o que fica é juntado; o espaço
 * das colunas tiradas é dividido entre as duas laterais e o das linhas vai
 * para baixo da tabela, preenchido com o fundo do próprio slide esticado; os
 * valores vão junto para a posição nova.
 * Tudo em % do slide (0 a 100), como os campos.
 */

export type RecorteDoSlide = {
  /** Índices das linhas escondidas (de cima para baixo). */
  linhas: number[];
  /** Índices das colunas escondidas (da esquerda para a direita). */
  colunas: number[];
};

export type Faixa = { de: number; ate: number };
export type ColunaDaTabela = Faixa & {
  /** Coluna com valores editáveis; sem valor é uma coluna só de imagem. */
  comValor: boolean;
  /** Primeiro valor da coluna, para mostrar na tela. */
  exemplo: string | null;
};
export type LinhaDaTabela = Faixa & { exemplo: string | null };
export type TabelaDoSlide = {
  linhas: LinhaDaTabela[];
  colunas: ColunaDaTabela[];
  /** Começo da faixa da tabela com o cabeçalho (acima da primeira linha). */
  topo: number;
};

export type Retangulo = { x: number; y: number; w: number; h: number };
export type PecaDoSlide = { de: Retangulo; para: Retangulo };
export type SlideRecortado = {
  pecas: PecaDoSlide[];
  /** Posição nova de cada campo; null = escondido. */
  campos: Array<Retangulo | null>;
};

const mediana = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
const arred = (n: number) => Math.round(n * 2) / 2;
/** Folga entre a borda do valor e o corte da coluna. */
const FOLGA = 0.4;
/** Vão entre colunas de valores a partir do qual existe uma coluna só de imagem. */
const VAO_COLUNA = 6;
/** Faixa da borda do slide usada para preencher o espaço que sobra. */
const BORDA = 0.6;

/**
 * A tabela do slide, ou null quando os valores não formam uma tabela (menos de
 * duas linhas, linhas com espaçamento irregular).
 */
export function tabelaDoSlide(campos: CampoDeValor[] | undefined): TabelaDoSlide | null {
  if (!campos || campos.length < 2) return null;
  const ys = [...new Set(campos.map((c) => arred(c.y)))].sort((a, b) => a - b);
  if (ys.length < 2) return null;
  // Altura real de cada linha (o agrupamento arredonda; a conta usa o valor exato).
  const yReal = ys.map((y) => Math.min(...campos.filter((c) => arred(c.y) === y).map((c) => c.y)));
  const difs = yReal.slice(1).map((y, i) => y - yReal[i]);
  const passo = mediana(difs);
  if (passo <= 0 || difs.some((d) => Math.abs(d - passo) > passo * 0.15)) return null;
  const altura = mediana(campos.map((c) => c.h));
  const margem = Math.max(0, (passo - Math.min(altura, passo)) / 2);

  const linhas: LinhaDaTabela[] = ys.map((y) => {
    const daLinha = campos.filter((c) => arred(c.y) === y).sort((a, b) => a.x - b.x);
    const de = Math.max(0, daLinha[0].y - margem);
    return { de, ate: Math.min(100, de + passo), exemplo: daLinha[0]?.texto ?? null };
  });

  const xs = [...new Set(campos.map((c) => arred(c.x)))].sort((a, b) => a - b);
  const valores = xs.map((x) => {
    const daColuna = campos.filter((c) => arred(c.x) === x).sort((a, b) => a.y - b.y);
    return {
      x: Math.min(...daColuna.map((c) => c.x)),
      fim: Math.max(...daColuna.map((c) => c.x + c.w)),
      exemplo: daColuna[0]?.texto ?? null,
    };
  });

  const colunas: ColunaDaTabela[] = [];
  valores.forEach((v, i) => {
    const anterior = valores[i - 1];
    const proxima = valores[i + 1];
    const vaoAntes = anterior ? v.x - anterior.fim : Infinity;
    const vaoDepois = proxima ? proxima.x - v.fim : Infinity;
    const de = vaoAntes >= VAO_COLUNA ? v.x - FOLGA : (anterior!.fim + v.x) / 2;
    const ate = vaoDepois >= VAO_COLUNA ? v.fim + FOLGA : (v.fim + proxima!.x) / 2;
    colunas.push({
      de: Math.max(0, de),
      ate: Math.min(100, ate),
      comValor: true,
      exemplo: v.exemplo,
    });
    if (proxima && vaoDepois >= VAO_COLUNA)
      colunas.push({ de: v.fim + FOLGA, ate: proxima.x - FOLGA, comValor: false, exemplo: null });
  });

  return { linhas, colunas, topo: Math.max(0, linhas[0].de - passo * 0.95) };
}

const juntar = (faixas: Faixa[]) => {
  const s = [...faixas].sort((a, b) => a.de - b.de);
  const out: Faixa[] = [];
  for (const f of s) {
    const u = out[out.length - 1];
    if (u && f.de <= u.ate + 0.01) u.ate = Math.max(u.ate, f.ate);
    else out.push({ ...f });
  }
  return out;
};

/** O que fica de [0, 100] depois de tirar as faixas. */
const restante = (tirar: Faixa[]) => {
  const out: Faixa[] = [];
  let x = 0;
  for (const f of juntar(tirar)) {
    if (f.de > x) out.push({ de: x, ate: f.de });
    x = Math.max(x, f.ate);
  }
  if (x < 100) out.push({ de: x, ate: 100 });
  return out;
};

export const recorteVazio = (r: RecorteDoSlide | null | undefined) =>
  !r || (r.linhas.length === 0 && r.colunas.length === 0);

/**
 * Remonta o slide sem as linhas e colunas escondidas. null quando não há o
 * que esconder ou os valores não formam tabela (o slide sai como está).
 */
export function recortarSlide(
  campos: CampoDeValor[] | undefined,
  recorte: RecorteDoSlide | null | undefined,
): SlideRecortado | null {
  if (recorteVazio(recorte)) return null;
  const tabela = tabelaDoSlide(campos);
  if (!tabela || !campos) return null;
  const linhasFora = new Set(recorte!.linhas.filter((i) => i >= 0 && i < tabela.linhas.length));
  const colunasFora = new Set(recorte!.colunas.filter((i) => i >= 0 && i < tabela.colunas.length));
  // Sempre fica ao menos uma linha.
  if (linhasFora.size >= tabela.linhas.length) return null;
  if (linhasFora.size === 0 && colunasFora.size === 0) return null;

  // Horizontal: só dentro da faixa da tabela.
  const ficaX = restante(tabela.colunas.filter((_, i) => colunasFora.has(i)));
  const tiradoX = 100 - ficaX.reduce((t, f) => t + f.ate - f.de, 0);
  const sobraX = tiradoX / 2;
  const mapX = (x: number): number | null => {
    let pos = sobraX;
    for (const f of ficaX) {
      if (x >= f.de - 0.01 && x <= f.ate + 0.01) return pos + Math.max(0, x - f.de);
      pos += f.ate - f.de;
    }
    return null;
  };

  const pecas: PecaDoSlide[] = [];
  // Uma faixa horizontal do slide, na altura `y` da saída.
  const faixa = (de: number, ate: number, y: number, cortar: boolean) => {
    const h = ate - de;
    if (h <= 0) return;
    if (!cortar || ficaX.length === 1) {
      pecas.push({ de: { x: 0, y: de, w: 100, h }, para: { x: 0, y, w: 100, h } });
      return;
    }
    if (sobraX > 0) {
      pecas.push({ de: { x: 0, y: de, w: BORDA, h }, para: { x: 0, y, w: sobraX, h } });
      pecas.push({
        de: { x: 100 - BORDA, y: de, w: BORDA, h },
        para: { x: 100 - sobraX, y, w: sobraX, h },
      });
    }
    let x = sobraX;
    for (const f of ficaX) {
      const w = f.ate - f.de;
      pecas.push({ de: { x: f.de, y: de, w, h }, para: { x, y, w, h } });
      x += w;
    }
  };
  // Espaço vazio na saída, com uma faixa fina do slide esticada.
  const enche = (origem: number, y: number, h: number) => {
    if (h <= 0) return;
    const de = Math.min(Math.max(0, origem), 100 - BORDA);
    pecas.push({ de: { x: 0, y: de, w: 100, h: BORDA }, para: { x: 0, y, w: 100, h } });
  };

  const primeira = tabela.linhas[0];
  const ultima = tabela.linhas[tabela.linhas.length - 1];
  // A tabela fica logo abaixo do título; o espaço das linhas tiradas vai para baixo.
  let y = 0;
  faixa(0, tabela.topo, y, false);
  y += tabela.topo;
  faixa(tabela.topo, primeira.de, y, true);
  y += primeira.de - tabela.topo;
  const yDaLinha = new Map<number, number>();
  tabela.linhas.forEach((l, i) => {
    if (linhasFora.has(i)) return;
    yDaLinha.set(i, y);
    faixa(l.de, l.ate, y, true);
    y += l.ate - l.de;
  });
  // A barra da linha na imagem passa um pouco do campo do valor: o resto do
  // slide começa um pouco abaixo da última linha, senão sobra um fio dela.
  const passo = ultima.ate - ultima.de;
  const fimDaTabela = Math.min(100, ultima.ate + passo * 0.35);
  faixa(fimDaTabela, 100, y, false);
  y += 100 - fimDaTabela;
  enche(100 - BORDA, y, Math.max(0, 100 - y));

  const linhaDo = (c: CampoDeValor) =>
    tabela.linhas.findIndex((l) => c.y + c.h / 2 >= l.de && c.y + c.h / 2 < l.ate);
  const novos = campos.map((c) => {
    const i = linhaDo(c);
    if (i < 0) return { x: c.x, y: c.y, w: c.w, h: c.h };
    const yNovo = yDaLinha.get(i);
    if (yNovo == null) return null;
    const x = mapX(c.x + c.w / 2);
    if (x == null) return null;
    return { x: x - c.w / 2, y: yNovo + (c.y - tabela.linhas[i].de), w: c.w, h: c.h };
  });
  return { pecas, campos: novos };
}
