/**
 * Catálogo e itens que vêm do RD.
 *
 * O produto do RD casa primeiro pelo rd_product_id. Sem isso, pelo nome
 * normalizado, e se houver dois com o mesmo nome fica o ativo. Na releitura,
 * negócio que já tem item no Compass não é reescrito; negócio sem nenhum item
 * recebe os do RD.
 */

export type ProdutoConhecido = {
  id: string;
  nome: string;
  ativo?: boolean | null;
  rd_product_id?: string | null;
};

export type ItemProdutoRd = {
  name?: string | null;
  product_id?: string | null;
  product?: { _id?: string | null; id?: string | null; name?: string | null } | null;
  /** v1: quantidade inteira. Não é o preço. */
  amount?: number | string | null;
  /** v1: quantidade fracionária. Tem prioridade sobre `amount`. */
  amount_decimal?: number | string | null;
  /** Preço unitário, no v1 e no v2. */
  price?: number | string | null;
  /** v2: quantidade. */
  quantity?: number | string | null;
  /** v1: total da linha. */
  total?: number | string | null;
  /** v2: total da linha. */
  total_price?: number | string | null;
};

export function limparNome(s: unknown): string {
  return String(s ?? "")
    .replace(/[\u200b-\u200f\ufeff]/g, "")
    .trim();
}

export function normNome(s: unknown): string {
  return limparNome(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Id do produto no catálogo do RD. O _id da linha do negócio não entra. */
export function idDoProdutoRd(p: ItemProdutoRd): string | null {
  const id = limparNome(p.product_id ?? p.product?._id ?? p.product?.id);
  return id || null;
}

export function nomeDoProdutoRd(p: ItemProdutoRd): string | null {
  const nome = limparNome(p.name ?? p.product?.name);
  return nome || null;
}

export function itensDeProdutosRd(raw: { deal_products?: unknown }): ItemProdutoRd[] {
  const lista = raw.deal_products;
  if (!Array.isArray(lista)) return [];
  return lista.filter((x): x is ItemProdutoRd => !!x && typeof x === "object");
}

function preferirAtivo(
  atual: ProdutoConhecido | undefined,
  candidato: ProdutoConhecido,
): ProdutoConhecido {
  if (!atual) return candidato;
  if (candidato.ativo !== false && atual.ativo === false) return candidato;
  return atual;
}

export function montarIndice(produtos: ProdutoConhecido[]) {
  const porRd = new Map<string, ProdutoConhecido>();
  const porNome = new Map<string, ProdutoConhecido>();
  for (const p of produtos) {
    if (p.rd_product_id) porRd.set(p.rd_product_id, preferirAtivo(porRd.get(p.rd_product_id), p));
    const nome = normNome(p.nome);
    if (nome) porNome.set(nome, preferirAtivo(porNome.get(nome), p));
  }
  return { porRd, porNome };
}

export type PlanoCatalogo = {
  criar: Array<{ nome: string; rd_product_id: string | null }>;
  preencher: Array<{ id: string; rd_product_id: string }>;
};

/**
 * O que gravar no catálogo: produto novo (nome + rd_product_id) e produto que
 * já existe e ainda não tem rd_product_id. Não troca um rd_product_id já gravado.
 */
export function planejarCatalogo(
  itens: ItemProdutoRd[],
  produtos: ProdutoConhecido[],
): PlanoCatalogo {
  const lista = produtos.map((p) => ({ ...p }));
  const criar: PlanoCatalogo["criar"] = [];
  const preencher: PlanoCatalogo["preencher"] = [];
  const rdUsado = new Set(lista.map((p) => p.rd_product_id).filter((id): id is string => !!id));

  for (const item of itens) {
    const rdId = idDoProdutoRd(item);
    const nome = nomeDoProdutoRd(item);
    if (!rdId && !nome) continue;
    const indice = montarIndice(lista);
    if (rdId && indice.porRd.has(rdId)) continue;
    const porNome = nome ? indice.porNome.get(normNome(nome)) : undefined;
    if (porNome) {
      if (rdId && !porNome.rd_product_id && !rdUsado.has(rdId)) {
        porNome.rd_product_id = rdId;
        rdUsado.add(rdId);
        if (!porNome.id.startsWith("novo:"))
          preencher.push({ id: porNome.id, rd_product_id: rdId });
        else {
          const pendente = criar.find((c) => normNome(c.nome) === normNome(porNome.nome));
          if (pendente && !pendente.rd_product_id) pendente.rd_product_id = rdId;
        }
      }
      continue;
    }
    if (!nome) continue;
    if (rdId && rdUsado.has(rdId)) {
      lista.push({ id: `novo:${normNome(nome)}`, nome, ativo: true, rd_product_id: null });
      criar.push({ nome, rd_product_id: null });
      continue;
    }
    if (rdId) rdUsado.add(rdId);
    lista.push({ id: `novo:${normNome(nome)}`, nome, ativo: true, rd_product_id: rdId });
    criar.push({ nome, rd_product_id: rdId });
  }
  return { criar, preencher };
}

/** Número finito, ou o fallback. Vazio, texto e NaN caem no fallback. */
function numero(valor: unknown, fallback: number): number {
  if (valor == null || valor === "") return fallback;
  const n = Number(valor);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Quantidade do item. No payload v1 não existe `quantity`: a quantidade vem
 * em `amount_decimal` ou `amount`. No v2 vem em `quantity`. Zero, negativo
 * e texto viram 1.
 */
function quantidadeDoItem(item: ItemProdutoRd): number {
  const bruto = item.quantity ?? item.amount_decimal ?? item.amount ?? 1;
  const n = numero(bruto, 1);
  return n > 0 ? n : 1;
}

/**
 * Linha de deal_products a partir do item do RD. Null se não houver nome.
 * O preço unitário é só `price` — `amount` é quantidade no v1, nunca o preço.
 */
export function resolverItem(item: ItemProdutoRd, produtos: ProdutoConhecido[]) {
  const nome = nomeDoProdutoRd(item);
  if (!nome) return null;
  const indice = montarIndice(produtos);
  const rdId = idDoProdutoRd(item);
  const escolhido =
    (rdId ? indice.porRd.get(rdId) : undefined) ?? indice.porNome.get(normNome(nome));
  const qtd = quantidadeDoItem(item);
  const unit = numero(item.price, 0);
  return {
    nome,
    product_id: escolhido?.id ?? null,
    rd_product_id: rdId,
    quantidade: qtd,
    valor_unitario: unit,
    total: numero(item.total ?? item.total_price, unit * qtd),
  };
}

/**
 * Releitura não regrava item que o Compass já tem. Negócio existente sem
 * nenhum item, e negócio novo, recebem os itens do RD. A marcação inicial
 * não grava nada.
 */
export function deveImportarItens(opts: {
  releitura: boolean;
  marcarEdicoes: boolean;
  negocioExiste: boolean;
  compassTemItens: boolean;
  temItensNoRd: boolean;
}): boolean {
  if (!opts.temItensNoRd || opts.marcarEdicoes) return false;
  if (!opts.releitura || !opts.negocioExiste) return true;
  return !opts.compassTemItens;
}
