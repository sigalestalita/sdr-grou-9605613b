import type { TipoItem } from "./itens";

/*
 * Regra de meta e comissão das vendas a partir de janeiro de 2027 (Talita,
 * 23/12/2026): conta o valor realmente vendido, com desconto. O valor do
 * negócio é repartido entre os itens na proporção de cada um. Até dezembro de
 * 2026 continua o preço do item (quantidade × unitário), sem mexer no que já
 * foi calculado.
 */
export const INICIO_VALOR_VENDIDO = "2027-01-01";

const centavos = (v: number) => Math.round(v * 100) / 100;

/** Reparte o valor do negócio entre os itens; a soma fecha nos centavos. */
export function ratearValor(valor: number, totais: number[]): number[] {
  if (totais.length === 0) return [];
  const soma = totais.reduce((a, t) => a + t, 0);
  const pesos = soma > 0 ? totais.map((t) => t / soma) : totais.map(() => 1 / totais.length);
  const partes = pesos.map((p) => centavos(valor * p));
  const sobra = centavos(valor - partes.reduce((a, p) => a + p, 0));
  const maior = partes.indexOf(Math.max(...partes));
  partes[maior] = centavos(partes[maior] + sobra);
  return partes;
}

const limpo = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const PRODUTO =
  /^(licenca|pacote|promo partner|partner|plano bronze|diamante|safira|esmeralda|credito|(dg|qr|pda) (credito|avulso)|avulso|avaliacao|analise de perfil|integracao|talent compass)/;
const SERVICO =
  /capacita|certifi|sensibiliza|workshop|^ws |devolutiva|^curso|academy|coaching|dashboard|entrega|fast forward|^ff |^hora|mentoria|master lider|lider 360|autogestao|^nr1|pdi|pesquisa|programa|recrutamento|assessment|customizacao|palestra|kick-off/;
const SELF_GURU = /via sg\b|fast forward|^ff |^coaching|^mentoria - plano|transition|^planej/;

/**
 * Tipo pelo nome, para o item que veio do RD sem ligação com o catálogo.
 * Nome desconhecido continua sem tipo, para o Administrativo classificar.
 */
export function tipoPeloNome(nome: string): TipoItem | null {
  const n = limpo(nome);
  if (PRODUTO.test(n)) return "produto";
  if (SERVICO.test(n)) return "servico";
  return null;
}

/** Self Guru tem meta à parte: o item do RD sem marca é reconhecido pelo nome. */
export function marcaPeloNome(nome: string): string | null {
  return SELF_GURU.test(limpo(nome)) ? "Self Guru" : null;
}
