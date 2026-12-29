import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { carregarPolitica, podeFaturar } from "@/lib/faturamento/politica.server";
import { notaDeItens } from "@/lib/comercial/notas-de-valor";
import { moedaComCentavos } from "@/lib/moeda-br";
import {
  composicaoIgual,
  mudancasDePrecoUnitario,
  precoUnitarioRecusado,
  usuarioPodeMudarValorUnitario,
  type LinhaSalva,
} from "@/lib/catalogo/preco-unitario";
import { totalRetencaoPct } from "@/lib/faturamento/politica";
import {
  proposta,
  somarDivisoes,
  totalItem,
  totalItens,
  type DescontoTipo,
  type Recorrencia,
  type TipoItem,
} from "@/lib/catalogo/itens";
import { regrasDoBanco } from "@/lib/impostos.functions";
import { calcularSobreLiquido, type Classificacao, type Cliente } from "@/lib/impostos/calculo";
import {
  comEscolhaSemImposto,
  impostoVeioDaCalculadora,
  type CalculoGuardado,
} from "@/lib/impostos/por-item";
import { limitesDoMes, negociosGanhosNoPeriodo } from "@/lib/catalogo/realizado.server";
import { linhaDaVenda, linhaDoEscopo, linhasDaPessoa } from "@/lib/comercial/linhas-de-meta";

/*
 * Catálogo de produtos e serviços, itens do negócio e o realizado dividido.
 *
 * O catálogo é mantido pelo Administrativo (tabela de preço) e lido por todos.
 * Os itens do negócio são do comercial: com eles o valor do negócio deixa de
 * ser digitado e a divisão produto × serviço da meta sai sozinha.
 */

const solto = (s: unknown) => s as SupabaseClient;

export type Produto = {
  id: string;
  nome: string;
  marca: string | null;
  tipo: TipoItem | null;
  subcategoria: string | null;
  descricao: string | null;
  preco_tabela: number | null;
  parcelamento_max: number | null;
  ativo: boolean;
  ordem: number;
};

export const listarCatalogo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = solto(context.supabase);
    const [{ data, error }, podeEditar] = await Promise.all([
      db
        .from("products")
        .select(
          "id, nome, marca, tipo, subcategoria, descricao, preco_tabela, parcelamento_max, ativo, ordem",
        )
        .order("ordem")
        .order("nome")
        .limit(1000),
      podeFaturar(db, context.userId),
    ]);
    if (error) throw new Error(error.message);
    return {
      podeEditar,
      produtos: ((data ?? []) as Array<Record<string, unknown>>).map((p) => ({
        ...(p as unknown as Produto),
        preco_tabela: p.preco_tabela == null ? null : Number(p.preco_tabela),
      })),
    };
  });

export const salvarProduto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid().optional(),
        nome: z.string().trim().min(2).max(120),
        marca: z.string().trim().max(40).nullable(),
        tipo: z.enum(["produto", "servico"]).nullable(),
        subcategoria: z.string().trim().max(60).nullable(),
        descricao: z.string().trim().max(1000).nullable(),
        preco_tabela: z.number().min(0).max(100_000_000).nullable(),
        parcelamento_max: z.number().int().min(1).max(24).nullable(),
        ativo: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    if (!(await podeFaturar(db, context.userId)))
      throw new Error("Só o Administrativo e a gestão mantêm o catálogo");
    const { id, ...campos } = data;
    const payload = { ...campos, updated_at: new Date().toISOString() };
    const { error } = id
      ? await db.from("products").update(payload).eq("id", id)
      : await db.from("products").insert(payload);
    if (error) {
      if (error.code === "23505") throw new Error("Já existe um item com esse nome");
      throw new Error(error.message);
    }
    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Itens do negócio
// ---------------------------------------------------------------------------
export const getItensNegocio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dealId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const [{ data: deal }, { data: itens, error }] = await Promise.all([
      db
        .from("deals")
        .select("id, company_id, amount, valor_impostos, valor_liquido, status, impostos_calculo")
        .eq("id", data.dealId)
        .maybeSingle(),
      db
        .from("deal_products")
        .select(
          "id, product_id, nome, quantidade, valor_unitario, total, ordem, desconto_tipo, desconto, recorrencia, products:product_id(tipo, marca, ativo, nome)",
        )
        .eq("deal_id", data.dealId)
        .order("ordem"),
    ]);
    if (error) throw new Error(error.message);
    if (!deal) throw new Error("Negócio não encontrado");
    const podeAlterarPreco = await usuarioPodeMudarValorUnitario(db, context.userId);
    const d = deal as Record<string, unknown>;
    // % de retenção da política do cliente, para sugerir os impostos.
    const pol = d.company_id ? await carregarPolitica(db, d.company_id as string) : null;
    return {
      /** Time Administrativo ou papel admin: pode digitar o valor unitário. */
      podeAlterarPreco,
      valor: Number(d.amount ?? 0),
      valorImpostos: d.valor_impostos == null ? null : Number(d.valor_impostos),
      retencaoPct: pol ? totalRetencaoPct(pol.efetiva) : 0,
      // Último cálculo da calculadora de impostos (quando e para qual cliente).
      calculoImpostos: (() => {
        const c = d.impostos_calculo as {
          em?: string;
          cliente?: { tipoPessoa?: string; regime?: string | null; municipio?: string | null };
        } | null;
        return c?.em
          ? {
              em: c.em,
              tipoPessoa: c.cliente?.tipoPessoa ?? null,
              regime: c.cliente?.regime ?? null,
              municipio: c.cliente?.municipio ?? null,
            }
          : null;
      })(),
      itens: ((itens ?? []) as Array<Record<string, unknown>>).map((i) => {
        const prod = i.products as {
          tipo?: TipoItem | null;
          marca?: string | null;
          ativo?: boolean | null;
          nome?: string | null;
        } | null;
        return {
          product_id: (i.product_id as string | null) ?? null,
          nome: String(i.nome || prod?.nome || ""),
          quantidade: Number(i.quantidade ?? 1),
          valor_unitario: Number(i.valor_unitario ?? 0),
          tipo: (prod?.tipo ?? null) as TipoItem | null,
          marca: prod?.marca ?? null,
          ativo: prod ? prod.ativo !== false : null,
          desconto_tipo: (i.desconto_tipo === "valor" ? "valor" : "pct") as DescontoTipo,
          desconto: Number(i.desconto ?? 0),
          recorrencia: (["mensal", "anual"].includes(String(i.recorrencia))
            ? i.recorrencia
            : "unico") as Recorrencia,
        };
      }),
    };
  });

export const SalvarItensSchema = z.object({
  dealId: z.string().uuid(),
  itens: z
    .array(
      z.object({
        product_id: z.string().uuid().nullable(),
        nome: z.string().trim().min(1).max(160),
        quantidade: z.number().min(0.01).max(1_000_000),
        valor_unitario: z.number().min(0).max(100_000_000),
        desconto_tipo: z.enum(["pct", "valor"]).default("pct"),
        desconto: z.number().min(0).max(100_000_000).default(0),
        recorrencia: z.enum(["unico", "mensal", "anual"]).default("unico"),
      }),
    )
    .max(60),
  valorImpostos: z.number().min(0).max(100_000_000).nullable(),
});
export type SalvarItensInput = z.infer<typeof SalvarItensSchema>;

const comoLinha = (i: {
  product_id: string | null;
  nome: string;
  quantidade: number;
  valor_unitario: number;
  desconto_tipo: string;
  desconto: number;
  recorrencia: string;
}): LinhaSalva => ({
  product_id: i.product_id,
  nome: i.nome,
  quantidade: Number(i.quantidade),
  valor_unitario: Number(i.valor_unitario),
  desconto_tipo: i.desconto_tipo === "valor" ? "valor" : "pct",
  desconto: Number(i.desconto ?? 0),
  recorrencia: i.recorrencia || "unico",
});

/** Refaz a conta da calculadora com os itens que vão ser gravados. */
async function recalcularImpostos(
  db: SupabaseClient,
  linhas: LinhaSalva[],
  calculo: CalculoGuardado & { cliente: Cliente },
) {
  const ids = [...new Set(linhas.map((i) => i.product_id).filter((id): id is string => !!id))];
  const { data: prods, error } = ids.length
    ? await db.from("products").select("id, classificacao_fiscal").in("id", ids)
    : { data: [], error: null };
  if (error) throw new Error(error.message);
  const classes = new Map(
    ((prods ?? []) as Array<{ id: string; classificacao_fiscal: Classificacao | null }>).map(
      (x) => [x.id, x.classificacao_fiscal],
    ),
  );
  const itens = comEscolhaSemImposto(
    linhas.map((i) => ({
      nome: i.nome,
      produtoId: i.product_id,
      classificacao: (i.product_id && classes.get(i.product_id)) || null,
      bruto: totalItem({
        quantidade: i.quantidade,
        valor_unitario: i.valor_unitario,
        desconto_tipo: i.desconto_tipo === "valor" ? "valor" : "pct",
        desconto: i.desconto,
      }),
    })),
    calculo,
  );
  return {
    resultado: calcularSobreLiquido(itens, calculo.cliente, await regrasDoBanco(db)),
    semImposto: itens.flatMap((i, k) => (i.semImposto ? [k] : [])),
  };
}

/**
 * Núcleo (também usado pela assistente, com o acesso de quem pede).
 * O time Administrativo e o papel admin podem mudar o valor unitário; os
 * demais ficam no preço de tabela (ou no preço que a linha já tinha).
 */
export async function salvarItensNucleo(
  db: SupabaseClient,
  data: SalvarItensInput,
  userId: string,
) {
  const total = totalItens(data.itens);
  let p = proposta(total, data.valorImpostos);
  const novos = data.itens.map(comoLinha);

  const [
    { data: antigos, error: errAntigos },
    { data: negocio, error: errNegocio },
    podeAlterarPreco,
  ] = await Promise.all([
    db
      .from("deal_products")
      .select(
        "id, product_id, nome, quantidade, valor_unitario, desconto_tipo, desconto, recorrencia",
      )
      .eq("deal_id", data.dealId)
      .order("ordem"),
    db
      .from("deals")
      .select("amount, valor_impostos, impostos_calculo")
      .eq("id", data.dealId)
      .maybeSingle(),
    usuarioPodeMudarValorUnitario(db, userId),
  ]);
  if (errAntigos) throw new Error(errAntigos.message);
  if (errNegocio) throw new Error(errNegocio.message);
  const linhasAtuais = ((antigos ?? []) as Array<Record<string, unknown>>).map((i) =>
    comoLinha({
      product_id: (i.product_id as string | null) ?? null,
      nome: String(i.nome ?? ""),
      quantidade: Number(i.quantidade ?? 0),
      valor_unitario: Number(i.valor_unitario ?? 0),
      desconto_tipo: String(i.desconto_tipo ?? "pct"),
      desconto: Number(i.desconto ?? 0),
      recorrencia: String(i.recorrencia ?? "unico"),
    }),
  );
  if (!podeAlterarPreco) {
    const ids = [...new Set(novos.map((i) => i.product_id).filter((id): id is string => !!id))];
    const tabela = new Map<string, number | null>();
    if (ids.length) {
      const { data: prods, error: pErr } = await db
        .from("products")
        .select("id, preco_tabela")
        .in("id", ids);
      if (pErr) throw new Error(pErr.message);
      for (const prod of (prods ?? []) as Array<{ id: string; preco_tabela: number | null }>) {
        tabela.set(prod.id, prod.preco_tabela == null ? null : Number(prod.preco_tabela));
      }
    }
    const recusa = precoUnitarioRecusado(novos, linhasAtuais, tabela);
    if (recusa) {
      throw new Error(
        `Só o time Administrativo ou um admin altera o valor unitário de "${recusa.nome}" (pedido ${moedaComCentavos(recusa.pedido)}; preço de tabela ${moedaComCentavos(recusa.esperado)}).`,
      );
    }
  }

  const deal = negocio as {
    amount?: number | null;
    valor_impostos?: number | null;
    impostos_calculo?: CalculoGuardado | null;
  } | null;
  const valorAntes = Number(deal?.amount ?? 0);
  const valorDepois = novos.length > 0 ? total : valorAntes;
  const linhasMudaram = !composicaoIgual(linhasAtuais, novos);
  const unitarios = podeAlterarPreco ? mudancasDePrecoUnitario(linhasAtuais, novos) : [];
  const nota = notaDeItens({
    antes: valorAntes,
    depois: valorDepois,
    qtd: novos.length,
    linhasMudaram,
    unitarios,
  });
  const impAntes = deal?.valor_impostos == null ? null : Number(deal.valor_impostos);
  const impDepois = data.valorImpostos == null ? null : p.impostos;
  const impostosIguais =
    (impAntes == null && impDepois == null) ||
    (impAntes != null &&
      impDepois != null &&
      Math.round(impAntes * 100) === Math.round(impDepois * 100));
  // Nada mudou: não regrava (e não anota). Imposto sozinho ainda grava, sem nota de valor.
  if (!linhasMudaram && impostosIguais) return { ok: true, ...p };

  // Itens mudaram depois da calculadora: o imposto é refeito com os itens de
  // agora. Imposto escrito à mão fica como está.
  const calculo = deal?.impostos_calculo ?? null;
  let recalculo: Record<string, unknown> | null = null;
  if (linhasMudaram && novos.length > 0 && impostoVeioDaCalculadora(calculo, data.valorImpostos)) {
    const r = await recalcularImpostos(db, novos, calculo);
    recalculo = {
      ...calculo,
      em: new Date().toISOString(),
      por: userId,
      semImposto: r.semImposto,
      resultado: r.resultado,
    };
    p = proposta(total, r.resultado.impostos);
  }

  // Grava os novos antes de apagar os antigos: se a gravação falhar, o
  // negócio não fica sem itens.
  if (data.itens.length > 0) {
    const { error } = await db.from("deal_products").insert(
      data.itens.map((i, idx) => ({
        deal_id: data.dealId,
        product_id: i.product_id,
        nome: i.nome,
        quantidade: i.quantidade,
        valor_unitario: i.valor_unitario,
        desconto_tipo: i.desconto_tipo,
        desconto: i.desconto_tipo === "pct" ? Math.min(i.desconto, 100) : i.desconto,
        recorrencia: i.recorrencia,
        total: totalItem(i),
        ordem: idx,
      })),
    );
    if (error) throw new Error(error.message);
  }
  const idsAntigos = ((antigos ?? []) as Array<{ id: string }>).map((a) => a.id).filter(Boolean);
  if (idsAntigos.length > 0) {
    const { error: delErr } = await db.from("deal_products").delete().in("id", idsAntigos);
    if (delErr) throw new Error(delErr.message);
  }
  const patch: Record<string, unknown> = {
    valor_impostos: data.valorImpostos == null ? null : p.impostos,
    valor_liquido: data.itens.length > 0 ? p.final : null,
    ...(recalculo ? { impostos_calculo: recalculo } : {}),
    updated_at: new Date().toISOString(),
  };
  // Com itens, o valor do negócio é a soma deles.
  if (data.itens.length > 0) {
    patch.amount = total;
    patch.produtos_texto = data.itens.map((i) => `${i.quantidade}× ${i.nome}`).join(", ");
  }
  const { error } = await db.from("deals").update(patch).eq("id", data.dealId);
  if (error) throw new Error(error.message);
  if (nota) {
    await db.from("deal_activities").insert({
      deal_id: data.dealId,
      tipo: "nota",
      descricao: nota,
      author_id: userId,
      occurred_at: new Date().toISOString(),
    });
  }
  return { ok: true, ...p };
}

/**
 * Substitui os itens do negócio e recalcula o valor (soma dos itens), os
 * impostos e o valor final da proposta.
 */
export const salvarItensNegocio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => SalvarItensSchema.parse(d))
  .handler(async ({ data, context }) =>
    salvarItensNucleo(solto(context.supabase), data, context.userId),
  );

// ---------------------------------------------------------------------------
// Realizado dividido (tela de metas)
// ---------------------------------------------------------------------------
export const realizadoPorTipo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ mes: z.string().regex(/^\d{4}-\d{2}$/) }).parse(d))
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const { data: isManager } = await db.rpc("is_manager", { _user_id: context.userId });
    const [ini, fim] = limitesDoMes(data.mes);
    // Gestão vê todo mundo; executivo vê o próprio.
    const [negocios, { data: metasRaw }] = await Promise.all([
      negociosGanhosNoPeriodo(db, ini, fim, isManager ? null : context.userId),
      db
        .from("commercial_goals")
        .select("id, user_id, escopo")
        .eq("periodo", ini)
        .is("pipeline_id", null),
    ]);
    const metas = (metasRaw ?? []) as Array<{
      id: string;
      user_id: string | null;
      escopo: string;
    }>;
    const porExecutivo = new Map<string, typeof negocios>();
    for (const n of negocios) {
      const k = n.executivoId ?? "";
      porExecutivo.set(k, [...(porExecutivo.get(k) ?? []), n]);
    }
    // Cada venda conta em uma meta da pessoa; a de novos clientes é do time.
    const porMeta = metas
      .filter((m) => isManager || !m.user_id || m.user_id === context.userId)
      .map((m) => {
        const linhas = linhasDaPessoa(
          metas.filter((x) => x.user_id === m.user_id).map((x) => x.escopo),
        );
        const linha = linhaDoEscopo(m.escopo);
        const ns = m.user_id
          ? (porExecutivo.get(m.user_id) ?? []).filter((n) => linhaDaVenda(n, linhas) === linha)
          : negocios.filter((n) => n.clienteNovo);
        return {
          metaId: m.id,
          negocios: ns.length,
          ...somarDivisoes(ns.map((n) => n.divisao)),
        };
      });
    return {
      /** Executivo vê só a parte dele na meta do time. */
      parcial: !isManager,
      porMeta,
      porExecutivo: [...porExecutivo.entries()].map(([executivoId, ns]) => ({
        executivoId: executivoId || null,
        negocios: ns.length,
        ...somarDivisoes(ns.map((n) => n.divisao)),
      })),
    };
  });
