import { calcularSobreLiquido, type Cliente, type ItemCalculo, type RegraImposto } from "./calculo";

/*
 * Imposto de cada item da proposta e o cálculo guardado no negócio
 * (deals.impostos_calculo) — parte pura, sem banco.
 *
 * O cálculo guarda os itens na ordem em que estavam. Tirar um item e pôr de
 * novo muda a ordem, então aqui nada se casa pela posição: cada item é
 * reencontrado pelo nome e o imposto sai da classificação fiscal dele.
 */
export type CalculoGuardado = {
  base?: string;
  cliente?: Cliente & { documento?: string };
  semImposto?: number[];
  resultado?: { impostos?: number; itens?: Array<{ nome?: string }> };
};

const centavos = (v: number) => Math.round(v * 100) / 100;
const chave = (s: string | undefined) => (s ?? "").trim().toLowerCase();

/** Posições atuais dos itens deixados sem imposto na calculadora. */
export function posicoesSemImposto(
  calculo: CalculoGuardado | null | undefined,
  nomes: string[],
): number[] {
  const usados = new Set<number>();
  for (const k of calculo?.semImposto ?? []) {
    const nome = calculo?.resultado?.itens?.[k]?.nome;
    if (!nome) continue;
    // Dois itens com o mesmo nome: o da mesma posição tem preferência.
    const livre = (i: number) => !usados.has(i) && chave(nomes[i]) === chave(nome);
    const i = k < nomes.length && livre(k) ? k : nomes.findIndex((_, j) => livre(j));
    if (i >= 0) usados.add(i);
  }
  return [...usados].sort((a, b) => a - b);
}

/** Os itens de agora com a escolha "sem imposto" do último cálculo. */
export function comEscolhaSemImposto(
  itens: ItemCalculo[],
  calculo: CalculoGuardado | null | undefined,
): ItemCalculo[] {
  const fora = new Set(
    posicoesSemImposto(
      calculo,
      itens.map((i) => i.nome),
    ),
  );
  return itens.map((i, k) => (fora.has(k) ? { ...i, semImposto: true } : i));
}

/** Quanto de imposto cada item gera pela própria classificação (valor do item = líquido). */
export function impostoDeCadaItem(
  itens: ItemCalculo[],
  c: Cliente,
  regras: RegraImposto[],
): number[] {
  const r = calcularSobreLiquido(itens, c, regras);
  return r.itens.map((x, k) => Math.max(0, centavos(x.bruto - itens[k].bruto)));
}

/**
 * Reparte o imposto da proposta só entre os itens que geram imposto. Se o
 * valor foi escrito à mão, mantém o total e segue o peso de cada um; os
 * centavos que sobram vão para o maior. Nenhum item gera imposto: null.
 */
export function repartirImposto(total: number, porItem: number[]): number[] | null {
  const soma = centavos(porItem.reduce((s, v) => s + v, 0));
  if (soma <= 0) return null;
  const partes = porItem.map((v) => centavos((total * v) / soma));
  const sobra = centavos(total - partes.reduce((s, v) => s + v, 0));
  const maior = porItem.reduce((m, v, i) => (v > porItem[m] ? i : m), 0);
  partes[maior] = centavos(partes[maior] + sobra);
  return partes;
}

/**
 * Os itens mudaram: o imposto que veio da calculadora precisa ser refeito.
 * Imposto escrito à mão (diferente do último cálculo) fica como a pessoa pôs.
 */
export function impostoVeioDaCalculadora(
  calculo: CalculoGuardado | null | undefined,
  valorImpostos: number | null,
): calculo is CalculoGuardado & { cliente: Cliente } {
  return (
    calculo?.base === "liquido" &&
    !!calculo.cliente &&
    typeof calculo.resultado?.impostos === "number" &&
    valorImpostos != null &&
    centavos(valorImpostos) === centavos(calculo.resultado.impostos)
  );
}
