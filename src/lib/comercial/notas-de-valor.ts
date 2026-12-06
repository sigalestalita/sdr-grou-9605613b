/**
 * Textos das notas de sistema no Histórico do negócio (tipo "nota").
 * Só devolve texto quando algo mudou de verdade — valor igual não gera nota.
 */
import { centavosDeNumero, moedaComCentavos } from "@/lib/moeda-br";

const iguais = (a: number, b: number) => centavosDeNumero(a) === centavosDeNumero(b);

export type MudancaUnitaria = { nome: string; antes: number; depois: number };

/** Valor do negócio editado na ficha. Null se o número não mudou. */
export function notaDeValor(antes: number, depois: number): string | null {
  if (iguais(antes, depois)) return null;
  return `Valor alterado: ${moedaComCentavos(antes)} → ${moedaComCentavos(depois)}`;
}

/**
 * Itens salvos na ficha. Inclui o valor unitário quando a gestão ou o
 * financeiro mudou o preço de uma linha que já existia.
 */
export function notaDeItens(opts: {
  antes: number;
  depois: number;
  qtd: number;
  linhasMudaram: boolean;
  unitarios: MudancaUnitaria[];
}): string | null {
  const valorMudou = !iguais(opts.antes, opts.depois);
  const precos = opts.unitarios.filter((u) => !iguais(u.antes, u.depois));
  if (!valorMudou && !opts.linhasMudaram && precos.length === 0) return null;
  const cabeca = valorMudou
    ? `Itens atualizados (${opts.qtd} item(ns)): ${moedaComCentavos(opts.antes)} → ${moedaComCentavos(opts.depois)}`
    : `Itens atualizados (${opts.qtd} item(ns), ${moedaComCentavos(opts.depois)})`;
  if (!precos.length) return cabeca;
  const detalhe = precos
    .map((u) => `${u.nome} ${moedaComCentavos(u.antes)} → ${moedaComCentavos(u.depois)}`)
    .join("; ");
  return `${cabeca}. Valor unitário: ${detalhe}`;
}

/**
 * Releitura do RD. Null quando o valor é o mesmo e os itens não mudaram
 * (a releitura roda a cada poucos minutos e não pode encher o histórico).
 */
export function notaDaReleitura(opts: {
  antes: number;
  depois: number;
  itensMudaram: boolean;
}): string | null {
  const valorMudou = !iguais(opts.antes, opts.depois);
  if (!valorMudou && !opts.itensMudaram) return null;
  if (valorMudou && opts.itensMudaram)
    return `Valor/itens atualizados a partir do RD: ${moedaComCentavos(opts.antes)} → ${moedaComCentavos(opts.depois)}`;
  if (valorMudou)
    return `Valor atualizado a partir do RD: ${moedaComCentavos(opts.antes)} → ${moedaComCentavos(opts.depois)}`;
  return `Itens atualizados a partir do RD (valor permanece ${moedaComCentavos(opts.antes)})`;
}

/** Proposta nova ou nova versão. Sempre é um fato novo. */
export function notaDePropostaGerada(opts: {
  numero: number;
  versao: number;
  itens: number;
  valor: number;
}): string {
  return `Proposta nº ${opts.numero} gerada (v${opts.versao}, ${opts.itens} item(ns), ${moedaComCentavos(opts.valor)})`;
}
