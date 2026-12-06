/**
 * Catálogo e itens que vêm do RD.
 *
 * O produto do RD casa primeiro pelo rd_product_id. Sem isso, pelo nome
 * normalizado, e se houver dois com o mesmo nome fica o ativo. Na releitura,
 * os itens são reescritos a partir do RD quando o negócio não tem proposta
 * feita no Compass e o valor não está marcado como manual. Fora isso, ficam
 * como estão. Desconto (% ou R$) e recorrência entram junto, para o total da
 * linha bater com o do RD.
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
  /** Desconto da linha. Com `discount_type` percent é %, com value é R$. */
  discount?: number | string | null;
  /** "percent" ou "value" no payload do RD. */
  discount_type?: string | null;
  /** "spare" (único), "monthly" ou "yearly". */
  recurrence?: string | null;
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

const centavos = (v: number) => Math.round((Number(v) || 0) * 100);

/** Desconto do RD: percent vira %, value vira R$. Sem tipo, a diferença até o total vira R$. */
export function descontoDoItemRd(
  item: ItemProdutoRd,
  qtd: number,
  unit: number,
  total: number,
): { desconto_tipo: "pct" | "valor"; desconto: number } {
  const tipo = String(item.discount_type ?? "").toLowerCase();
  const informado = numero(item.discount, 0);
  if (tipo === "percent" || tipo === "percentage" || tipo === "pct") {
    return { desconto_tipo: "pct", desconto: Math.min(100, Math.max(0, informado)) };
  }
  if (tipo === "value" || tipo === "amount" || tipo === "valor") {
    return { desconto_tipo: "valor", desconto: Math.max(0, informado) };
  }
  const diff = (centavos(unit * qtd) - centavos(total)) / 100;
  if (diff > 0) return { desconto_tipo: "valor", desconto: diff };
  return { desconto_tipo: "pct", desconto: 0 };
}

/** spare = único. monthly e yearly são os outros dois que o Compass guarda. */
export function recorrenciaDoItemRd(item: ItemProdutoRd): "unico" | "mensal" | "anual" {
  const r = String(item.recurrence ?? "").toLowerCase();
  if (r === "monthly" || r === "mensal") return "mensal";
  if (r === "annual" || r === "yearly" || r === "anual" || r === "annually") return "anual";
  return "unico";
}

/**
 * Linha de deal_products a partir do item do RD. Null se não houver nome.
 * O preço unitário é só `price` — `amount` é quantidade no v1, nunca o preço.
 * Desconto e recorrência entram para o total da linha bater com o do RD.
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
  const total = numero(item.total ?? item.total_price, unit * qtd);
  return {
    nome,
    product_id: escolhido?.id ?? null,
    rd_product_id: rdId,
    quantidade: qtd,
    valor_unitario: unit,
    ...descontoDoItemRd(item, qtd, unit, total),
    recorrencia: recorrenciaDoItemRd(item),
    total,
  };
}

/**
 * Releitura reescreve os itens do RD quando o negócio não tem proposta feita
 * no Compass (proposta sem rd_proposal_id) e o valor não é manual. Com
 * proposta do Compass ou valor manual, os itens ficam. Fora da releitura,
 * negócio novo ou ainda sem essa trava recebe os itens. A marcação inicial
 * não grava nada. Sem item no RD, não apaga o que está aqui.
 */
export function deveImportarItens(opts: {
  releitura: boolean;
  marcarEdicoes: boolean;
  negocioExiste: boolean;
  temItensNoRd: boolean;
  /** Pelo menos uma proposta criada no Compass (rd_proposal_id vazio). */
  temPropostaCompass?: boolean;
  /** provenance.amount = 'manual'. */
  amountManual?: boolean;
}): boolean {
  if (!opts.temItensNoRd || opts.marcarEdicoes) return false;
  if (!opts.releitura || !opts.negocioExiste) return true;
  if (opts.temPropostaCompass || opts.amountManual) return false;
  return true;
}

export type LinhaDeItemRd = {
  nome: string;
  product_id?: string | null;
  quantidade: number;
  valor_unitario: number;
  desconto_tipo?: string | null;
  desconto?: number | null;
  recorrencia?: string | null;
  total?: number | null;
};

const qtdChave = (n: number) => Math.round((Number(n) || 0) * 10000);
const tipoDesc = (t: string | null | undefined) =>
  t === "valor" || t === "value" ? "valor" : "pct";
const tipoRec = (t: string | null | undefined) => {
  const r = String(t ?? "").toLowerCase();
  if (r === "mensal" || r === "monthly") return "mensal";
  if (r === "anual" || r === "annual" || r === "yearly") return "anual";
  return "unico";
};

/**
 * True quando as linhas já gravadas são as mesmas que o RD mandaria agora.
 * A releitura não regrava nem anota nesse caso.
 */
export function itensIguais(atuais: LinhaDeItemRd[], novos: LinhaDeItemRd[]): boolean {
  if (atuais.length !== novos.length) return false;
  return atuais.every((a, i) => {
    const b = novos[i]!;
    return (
      normNome(a.nome) === normNome(b.nome) &&
      (a.product_id ?? null) === (b.product_id ?? null) &&
      qtdChave(a.quantidade) === qtdChave(b.quantidade) &&
      centavos(a.valor_unitario) === centavos(b.valor_unitario) &&
      tipoDesc(a.desconto_tipo) === tipoDesc(b.desconto_tipo) &&
      centavos(a.desconto ?? 0) === centavos(b.desconto ?? 0) &&
      tipoRec(a.recorrencia) === tipoRec(b.recorrencia) &&
      centavos(a.total ?? 0) === centavos(b.total ?? 0)
    );
  });
}
