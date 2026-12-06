/**
 * Regras do fluxo "negócio com itens e proposta", sem banco.
 *
 * O item de catálogo é a fonte do valor e do nome. O executivo da proposta
 * é o dono do negócio. Quem pode trocar o preço de tabela é
 * `podeMudarValorUnitario` (time Administrativo ou super_admin), a mesma
 * trava de `salvarItensNucleo`.
 */
import { z } from "zod";
import { centavosDeNumero } from "@/lib/moeda-br";
import { responsavelDoNegocio, type ComResponsavel } from "@/lib/comercial/responsavel";
import { precoUnitarioRecusado } from "@/lib/catalogo/preco-unitario";
import type { DescontoTipo, Recorrencia, TipoItem } from "@/lib/catalogo/itens";

export type LinhaEditavel = {
  product_id: string | null;
  nome: string;
  quantidade: number;
  valor_unitario: number;
  tipo: TipoItem | null;
  ativo: boolean | null;
  desconto_tipo: DescontoTipo;
  desconto: number;
  recorrencia: Recorrencia;
};

/** Item novo: precisa vir do catálogo. Negócio antigo sem item não entra aqui. */
export const ItemNovoSchema = z.object({
  product_id: z.string().uuid(),
  nome: z.string().trim().min(1).max(160),
  quantidade: z.number().min(0.01).max(1_000_000),
  valor_unitario: z.number().min(0).max(100_000_000),
  desconto_tipo: z.enum(["pct", "valor"]).default("pct"),
  desconto: z.number().min(0).max(100_000_000).default(0),
  recorrencia: z.enum(["unico", "mensal", "anual"]).default("unico"),
});

export const ItensNovosSchema = z
  .array(ItemNovoSchema)
  .min(1, "Adicione ao menos um item do catálogo")
  .max(60);

/** "<primeiro item> - <empresa>". Vazio se faltar um dos dois. */
export function nomePadraoDoNegocio(item: string, empresa: string): string {
  const a = item.trim();
  const b = empresa.trim();
  if (!a || !b) return "";
  return `${a} - ${b}`.slice(0, 200);
}

/** O que a pessoa digitou, ou o padrão, ou o nome da empresa. */
export function nomeDoNovoNegocio(digitado: string, item: string, empresa: string): string {
  const d = digitado.trim();
  if (d) return d.slice(0, 200);
  return (nomePadraoDoNegocio(item, empresa) || empresa.trim() || "Negócio").slice(0, 200);
}

/**
 * Executivo que aparece na proposta: o dono do negócio
 * (`executivo_user_id`, ou `owner_user_id` quando o negócio veio do RD sem
 * executivo). Quem clicou em gerar não entra.
 */
export function executivoDaProposta(
  deal: ComResponsavel,
  quemClicou?: string | null,
): string | null {
  // quemClicou existe para o teste deixar explícito que essa pessoa não entra.
  void quemClicou;
  return responsavelDoNegocio(deal);
}

/** O que a pessoa digita no preço unitário. Sem permissão, o valor não muda. */
export function aplicarPrecoUnitario(
  podeAlterarPreco: boolean,
  atual: number,
  digitado: number,
): number {
  return podeAlterarPreco ? digitado : atual;
}

export { precoUnitarioRecusado };

export function pagamentoPeloParcelamento(parcelas: number): string {
  return parcelas > 1 ? `À vista ou em até ${parcelas}x sem juros no boleto` : "À vista";
}

export function diasDeValidade(
  emitidaEm: string,
  validadeAte: string | null,
  fallback: number,
): number {
  if (!emitidaEm || !validadeAte) return fallback;
  const a = Date.parse(`${emitidaEm.slice(0, 10)}T12:00:00Z`);
  const b = Date.parse(`${validadeAte.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return fallback;
  const d = Math.round((b - a) / 86_400_000);
  return d >= 1 && d <= 365 ? d : fallback;
}

/** Pagamento e validade da proposta anterior, quando existem; senão a sugestão. */
export function herdarCondicoes(
  anterior: { pagamento: string; validadeDias: number } | null,
  sugerido: { pagamento: string; validadeDias: number },
): { pagamento: string; validadeDias: number; herdado: boolean } {
  if (!anterior) return { ...sugerido, herdado: false };
  const pagamento = anterior.pagamento.trim() || sugerido.pagamento;
  const validadeDias = anterior.validadeDias >= 1 ? anterior.validadeDias : sugerido.validadeDias;
  return { pagamento, validadeDias, herdado: true };
}

/** O que o formulário pediu, completado pelo que os produtos e a última proposta sugerem. */
export function resolverAjuste(
  pedido: { modeloIds: string[]; pagamento: string; validadeDias: number; observacoes: string },
  padrao: { modeloIds: string[]; pagamento: string; validadeDias: number },
): { modeloIds: string[]; pagamento: string; validadeDias: number; observacoes: string } {
  return {
    modeloIds: pedido.modeloIds.length ? pedido.modeloIds : padrao.modeloIds,
    pagamento: pedido.pagamento.trim() || padrao.pagamento,
    validadeDias: pedido.validadeDias >= 1 ? pedido.validadeDias : padrao.validadeDias,
    observacoes: pedido.observacoes,
  };
}

const qtd = (n: number) => Math.round((Number(n) || 0) * 10_000);

/** Itens gravados no negócio diferentes do que a última proposta congelou. */
export function itensMudaram(
  atuais: Array<{ nome: string; quantidade: number; valor_unitario: number; total: number }>,
  congelados: Array<{ nome: string; quantidade: number; valor_unitario: number; subtotal: number }>,
): boolean {
  if (atuais.length !== congelados.length) return true;
  return atuais.some((a, i) => {
    const b = congelados[i];
    if (!b) return true;
    return (
      a.nome.trim().toLowerCase() !== b.nome.trim().toLowerCase() ||
      qtd(a.quantidade) !== qtd(b.quantidade) ||
      centavosDeNumero(a.valor_unitario) !== centavosDeNumero(b.valor_unitario) ||
      centavosDeNumero(a.total) !== centavosDeNumero(b.subtotal)
    );
  });
}

/** Negócio antigo que só tem valor: uma linha com esse total, para quem pode mudar o preço. */
export function itemAPartirDoValor(valor: number): LinhaEditavel | null {
  if (!(Number(valor) > 0)) return null;
  return {
    product_id: null,
    nome: "Valor do negócio",
    quantidade: 1,
    valor_unitario: Number(valor),
    tipo: null,
    ativo: null,
    desconto_tipo: "pct",
    desconto: 0,
    recorrencia: "unico",
  };
}

const REC_DE: Record<string, Recorrencia> = {
  unico: "unico",
  único: "unico",
  mensal: "mensal",
  anual: "anual",
};

export function descontoDaLinhaCongelada(
  rotulo: string,
  valor: number,
): { desconto_tipo: DescontoTipo; desconto: number } {
  const r = rotulo.trim().replace(/\s/g, "");
  if (r.endsWith("%")) {
    const n = Number(r.slice(0, -1).replace(/\./g, "").replace(",", "."));
    return { desconto_tipo: "pct", desconto: Number.isFinite(n) ? n : 0 };
  }
  if ((Number(valor) || 0) > 0) return { desconto_tipo: "valor", desconto: Number(valor) || 0 };
  return { desconto_tipo: "pct", desconto: 0 };
}

const normNome = (s: string) => s.trim().toLowerCase();

/**
 * Copia os itens congelados de uma proposta. Sem permissão de preço, o
 * produto reconhecido no catálogo volta ao preço de tabela (a mesma regra
 * de `precoUnitarioRecusado`).
 */
export function linhasDaPropostaAnterior(
  itens: Array<{
    nome: string;
    quantidade: number;
    valor_unitario: number;
    desconto: number;
    desconto_rotulo: string;
    recorrencia: string;
  }>,
  produtoPorNome: ReadonlyMap<string, { id: string; tipo: TipoItem | null; preco: number | null }>,
  podeAlterarPreco: boolean,
): LinhaEditavel[] {
  return itens
    .filter((i) => i.nome.trim())
    .map((i) => {
      const prod = produtoPorNome.get(normNome(i.nome)) ?? null;
      const desc = descontoDaLinhaCongelada(i.desconto_rotulo, i.desconto);
      const tabela = prod?.preco ?? null;
      const valor = !podeAlterarPreco && tabela != null ? tabela : Number(i.valor_unitario) || 0;
      return {
        product_id: prod?.id ?? null,
        nome: i.nome.trim(),
        quantidade: Number(i.quantidade) || 1,
        valor_unitario: valor,
        tipo: prod?.tipo ?? null,
        ativo: prod ? true : null,
        desconto_tipo: desc.desconto_tipo,
        desconto: desc.desconto,
        recorrencia: REC_DE[i.recorrencia.trim().toLowerCase()] ?? "unico",
      };
    });
}

export type ResultadoCriacao<T> =
  | { ok: true; dealId: string; proposta: T | null }
  | { ok: false; dealId: string; etapa: "itens" | "proposta"; erro: string };

/**
 * Cria o negócio, grava os itens e, se pedido, gera a proposta.
 * Falha nos itens ou na proposta devolve o negócio já criado para a tela
 * continuar dali. Falha ao criar o negócio segue como exceção (nada foi gravado).
 */
export async function executarCriacao<T>(opts: {
  criar: () => Promise<{ dealId: string; itensErro: string | null }>;
  gerar?: (dealId: string) => Promise<T>;
}): Promise<ResultadoCriacao<T>> {
  const criado = await opts.criar();
  if (criado.itensErro) {
    return { ok: false, dealId: criado.dealId, etapa: "itens", erro: criado.itensErro };
  }
  if (!opts.gerar) return { ok: true, dealId: criado.dealId, proposta: null };
  try {
    const proposta = await opts.gerar(criado.dealId);
    return { ok: true, dealId: criado.dealId, proposta };
  } catch (e) {
    return {
      ok: false,
      dealId: criado.dealId,
      etapa: "proposta",
      erro: e instanceof Error ? e.message : "Erro ao gerar a proposta",
    };
  }
}

export const chaveRascunhoProposta = (dealId: string) => `compass:proposta-rascunho:${dealId}`;

const RascunhoSchema = z.object({
  itens: z.array(
    z.object({
      product_id: z.string().uuid().nullable(),
      nome: z.string(),
      quantidade: z.number(),
      valor_unitario: z.number(),
      tipo: z.enum(["produto", "servico"]).nullable(),
      ativo: z.boolean().nullable(),
      desconto_tipo: z.enum(["pct", "valor"]),
      desconto: z.number(),
      recorrencia: z.enum(["unico", "mensal", "anual"]),
    }),
  ),
  modeloIds: z.array(z.string()),
  pagamento: z.string(),
  validadeDias: z.number(),
  observacoes: z.string(),
  contactId: z.string().nullable(),
});

export type RascunhoProposta = z.infer<typeof RascunhoSchema>;

export function lerRascunhoProposta(bruto: string | null): RascunhoProposta | null {
  if (!bruto) return null;
  try {
    const lido = RascunhoSchema.safeParse(JSON.parse(bruto));
    return lido.success ? lido.data : null;
  } catch {
    return null;
  }
}
