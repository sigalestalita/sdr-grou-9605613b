/*
 * Totais do card Contrato na ficha da empresa (/empresas/$uid).
 *
 * A fonte é o negócio comercial (`deals`), o mesmo que a ficha lista em
 * "Todos os times" e que o resumo da conta usa no cartão Comercial. Dois
 * outros lugares guardam valor e NÃO entram aqui, para não contar a mesma
 * venda duas vezes:
 * - `cs_sales` é o lançamento manual da aba Vendas (produto/serviço, status
 *   fechado/em negociação). Não tem vínculo com o negócio.
 * - `propostas.valor_final` é o documento gerado a partir de um negócio; o
 *   valor da negociação já está em `deals.amount`.
 *
 * "Valor total em propostas" é a soma dos negócios com valor, em qualquer
 * status (ganho, aberto ou perdido) — o que já foi proposto para a empresa.
 */

export type NegocioDoContrato = {
  status: string;
  /** `deals.amount`. O PostgREST às vezes devolve `numeric` como string. */
  valor: number | string | null;
  /** Registro de demonstração (`deals.exemplo`): não é venda da empresa. */
  exemplo?: boolean | null;
  /** Negócio arquivado na mescla (`deals.arquivado_em`): não conta como venda. */
  arquivado?: boolean | string | null;
};

export type ValoresDoContrato = {
  /** Negócios ganhos com valor positivo. */
  vendido: number;
  /** Todos os negócios com valor numérico, qualquer status. */
  propostas: number;
};

const centavos = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

function valorNumerico(v: number | string | null | undefined): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function valoresDoContrato(negocios: readonly NegocioDoContrato[]): ValoresDoContrato {
  let vendido = 0;
  let propostas = 0;
  for (const n of negocios) {
    if (n.exemplo || n.arquivado) continue;
    const valor = valorNumerico(n.valor);
    if (valor == null) continue;
    propostas += valor;
    if (n.status === "won" && valor > 0) vendido += valor;
  }
  return { vendido: centavos(vendido), propostas: centavos(propostas) };
}

/**
 * Mesmo texto que o card já usava no Aporte: prefixo "R$" e o número em pt-BR
 * (R$ 0,00, R$ 1.250,50).
 */
export function formatarValorContrato(v: number): string {
  const n = Number.isFinite(v) ? v : 0;
  return `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
