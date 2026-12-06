/**
 * Quem pode mudar o valor unitário de um item do negócio.
 *
 * Gestão e financeiro (pode_faturar) editam o preço. Os demais escolhem do
 * catálogo com o preço de tabela travado e podem mudar quantidade e desconto.
 * Uma linha que já está no negócio pode manter o preço que já tinha — mesmo
 * fora da tabela — mas não receber outro.
 */
import { centavosDeNumero } from "@/lib/moeda-br";

const cents = (n: number) => centavosDeNumero(Number(n) || 0);

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export type LinhaDePreco = {
  product_id: string | null;
  nome: string;
  valor_unitario: number;
};

export type RecusaDePreco = { nome: string; pedido: number; esperado: number };

/**
 * Primeira linha cujo valor unitário a pessoa não pode gravar.
 * `tabela` é o preço de tabela por product_id (null na tabela vale 0).
 * Null = tudo permitido.
 */
export function precoUnitarioRecusado(
  novos: LinhaDePreco[],
  atuais: LinhaDePreco[],
  tabela: ReadonlyMap<string, number | null>,
): RecusaDePreco | null {
  const pool = atuais.map((a) => ({ ...a, usado: false }));
  for (const novo of novos) {
    const precoTabela = precoDeTabela(novo.product_id, tabela);
    if (precoTabela != null && cents(novo.valor_unitario) === cents(precoTabela)) continue;
    const idx = pool.findIndex(
      (a) =>
        !a.usado && cents(a.valor_unitario) === cents(novo.valor_unitario) && mesmaLinha(a, novo),
    );
    if (idx >= 0) {
      pool[idx]!.usado = true;
      continue;
    }
    return {
      nome: novo.nome || "item",
      pedido: novo.valor_unitario,
      esperado: precoTabela ?? 0,
    };
  }
  return null;
}

/** Preço de tabela, ou null se o item não está no catálogo. Null no cadastro vira 0. */
function precoDeTabela(
  productId: string | null,
  tabela: ReadonlyMap<string, number | null>,
): number | null {
  if (!productId || !tabela.has(productId)) return null;
  return tabela.get(productId) ?? 0;
}

function mesmaLinha(a: LinhaDePreco, b: LinhaDePreco): boolean {
  if (b.product_id) return a.product_id === b.product_id;
  return !a.product_id && norm(a.nome) === norm(b.nome);
}

/**
 * Linhas que já existiam e tiveram o valor unitário trocado.
 * Casa pelo produto (ou pelo nome, se não houver produto) na ordem.
 */
export function mudancasDePrecoUnitario(
  atuais: LinhaDePreco[],
  novos: LinhaDePreco[],
): Array<{ nome: string; antes: number; depois: number }> {
  const usados = new Set<number>();
  const out: Array<{ nome: string; antes: number; depois: number }> = [];
  for (const novo of novos) {
    const idx = atuais.findIndex((a, i) => !usados.has(i) && mesmaLinha(a, novo));
    if (idx < 0) continue;
    usados.add(idx);
    const antes = atuais[idx]!.valor_unitario;
    if (cents(antes) === cents(novo.valor_unitario)) continue;
    out.push({
      nome: novo.nome || atuais[idx]!.nome || "item",
      antes,
      depois: novo.valor_unitario,
    });
  }
  return out;
}

export type LinhaSalva = LinhaDePreco & {
  quantidade: number;
  desconto_tipo: string;
  desconto: number;
  recorrencia: string;
};

const qtd = (n: number) => Math.round((Number(n) || 0) * 10000);

/** True quando a lista gravada e a lista nova são a mesma, na mesma ordem. */
export function composicaoIgual(atuais: LinhaSalva[], novos: LinhaSalva[]): boolean {
  if (atuais.length !== novos.length) return false;
  return atuais.every((a, i) => {
    const b = novos[i]!;
    return (
      (a.product_id ?? null) === (b.product_id ?? null) &&
      norm(a.nome) === norm(b.nome) &&
      qtd(a.quantidade) === qtd(b.quantidade) &&
      cents(a.valor_unitario) === cents(b.valor_unitario) &&
      (a.desconto_tipo === "valor" ? "valor" : "pct") ===
        (b.desconto_tipo === "valor" ? "valor" : "pct") &&
      cents(a.desconto) === cents(b.desconto) &&
      (a.recorrencia || "unico") === (b.recorrencia || "unico")
    );
  });
}
