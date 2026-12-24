import type { SupabaseClient } from "@supabase/supabase-js";
import { dividirNegocio, totalItem, type Divisao, type ItemNegocio, type TipoItem } from "./itens";
import {
  INICIO_VALOR_VENDIDO,
  marcaPeloNome,
  ratearValor,
  tipoPeloNome,
} from "@/lib/catalogo/venda-de-2027";
import { ehSicredi } from "@/lib/comercial/linhas-de-meta";
import { tipoDoNegocio } from "@/lib/comercial/tipo-do-negocio";
import { dataSP, inicioDoDiaSP } from "@/lib/datas-sp";
import { emLotes, todasAsPaginas } from "@/lib/paginar.server";

/*
 * Venda realizada no período, dividida em produto × serviço, por executivo.
 * Base: a data do ganho (ordem de compra; sem ela, closed_at) — a mesma regra
 * da meta (deal_data_ganho). Usada pela tela de metas e pela comissão.
 *
 * De janeiro de 2027 em diante (regra em venda-de-2027.ts) vale o valor
 * vendido, com desconto; item do RD sem catálogo ganha o tipo pelo nome; e
 * ficam fora o negócio de exemplo e o absorvido numa mescla.
 */

export type NegocioRealizado = {
  id: string;
  nome: string;
  empresa: string | null;
  executivoId: string | null;
  /** Dia do ganho em Brasília, "YYYY-MM-DD". */
  dataGanho: string;
  valor: number;
  tipoVenda: string | null;
  /** Em qual meta a venda conta (linhas-de-meta.ts). */
  consultoria: boolean;
  sicredi: boolean;
  clienteNovo: boolean;
  parcelas: number | null;
  divisao: Divisao;
  itens: Array<{ nome: string; tipo: TipoItem | null; marca: string | null; total: number }>;
};

export async function negociosGanhosNoPeriodo(
  db: SupabaseClient,
  ini: string,
  fim: string,
  executivoId?: string | null,
): Promise<NegocioRealizado[]> {
  // ordem_compra_em no período, ou (sem OC) closed_at no período — em Brasília.
  const valorVendido = ini >= INICIO_VALOR_VENDIDO;
  const a = inicioDoDiaSP(ini);
  const b = inicioDoDiaSP(fim);
  const lista = await todasAsPaginas<Record<string, unknown>>((de, ate) => {
    let q = db
      .from("deals")
      .select(
        "id, nome, amount, executivo_user_id, ordem_compra_em, closed_at, tipo_venda, parcelas, companies:company_id(nome, tipo_lead, parent_company_id), pipelines:pipeline_id(slug)",
      )
      .eq("status", "won")
      .or(
        `and(ordem_compra_em.gte.${a},ordem_compra_em.lt.${b}),and(ordem_compra_em.is.null,closed_at.gte.${a},closed_at.lt.${b})`,
      )
      .order("id")
      .range(de, ate);
    if (executivoId) q = q.eq("executivo_user_id", executivoId);
    if (valorVendido) q = q.eq("exemplo", false).is("absorvido_por", null);
    return q;
  });
  if (lista.length === 0) return [];

  // Unidade sem "Sicredi" no nome conta pela conta-mãe.
  const { data: maes } = await db
    .from("companies")
    .select("id")
    .ilike("nome", "%sicredi%")
    .is("parent_company_id", null);
  const maesSicredi = new Set(((maes ?? []) as Array<{ id: string }>).map((m) => m.id));

  const itens = await emLotes<Record<string, unknown>>(
    lista.map((d) => d.id as string),
    (lote) =>
      db
        .from("deal_products")
        .select(
          "deal_id, nome, quantidade, valor_unitario, desconto_tipo, desconto, product_id, products:product_id(tipo, marca)",
        )
        .in("deal_id", lote),
  );

  const porDeal = new Map<string, Array<ItemNegocio & { marca: string | null }>>();
  for (const i of itens) {
    const prod = i.products as { tipo?: TipoItem | null; marca?: string | null } | null;
    const arr = porDeal.get(i.deal_id as string) ?? [];
    const nome = String(i.nome ?? "");
    arr.push({
      product_id: (i.product_id as string | null) ?? null,
      nome,
      quantidade: Number(i.quantidade ?? 0),
      valor_unitario: Number(i.valor_unitario ?? 0),
      tipo: prod?.tipo ?? (valorVendido ? tipoPeloNome(nome) : null),
      marca: prod?.marca ?? (valorVendido ? marcaPeloNome(nome) : null),
      ...(valorVendido
        ? {
            desconto_tipo: (i.desconto_tipo as ItemNegocio["desconto_tipo"]) ?? undefined,
            desconto: Number(i.desconto ?? 0),
          }
        : {}),
    });
    porDeal.set(i.deal_id as string, arr);
  }

  return lista.map((d) => {
    const its = porDeal.get(d.id as string) ?? [];
    const valor = Number(d.amount ?? 0);
    const empresa = d.companies as {
      nome?: string;
      tipo_lead?: string | null;
      parent_company_id?: string | null;
    } | null;
    const totais =
      valorVendido && d.amount != null
        ? ratearValor(valor, its.map(totalItem))
        : its.map((i) => Math.round(i.quantidade * i.valor_unitario * 100) / 100);
    return {
      id: d.id as string,
      nome: String(d.nome ?? ""),
      empresa: empresa?.nome ?? null,
      executivoId: (d.executivo_user_id as string | null) ?? null,
      // dia do ganho no calendário de Brasília ("YYYY-MM-DD")
      dataGanho: dataSP(String(d.ordem_compra_em ?? d.closed_at)),
      valor,
      tipoVenda: (d.tipo_venda as string | null) ?? null,
      consultoria: empresa?.tipo_lead === "consultoria",
      sicredi: ehSicredi(empresa?.nome) || maesSicredi.has(empresa?.parent_company_id ?? ""),
      clienteNovo:
        tipoDoNegocio({
          tipoVenda: d.tipo_venda as string | null,
          slugDoFunil: (d.pipelines as { slug?: string } | null)?.slug,
        }) === "novo",
      parcelas: (d.parcelas as number | null) ?? null,
      divisao: valorVendido
        ? dividirNegocio(
            valor,
            its.map((i, n) => ({
              ...i,
              quantidade: 1,
              valor_unitario: totais[n],
              desconto: 0,
            })),
          )
        : dividirNegocio(valor, its),
      itens: its.map((i, n) => ({
        nome: i.nome,
        tipo: i.tipo,
        marca: i.marca,
        total: totais[n],
      })),
    };
  });
}

/** "2026-10" → ["2026-10-01", "2026-11-01"]. */
export function limitesDoMes(mes: string): [string, string] {
  const [a, m] = mes.split("-").map(Number);
  const fim = new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 10);
  return [`${mes}-01`, fim];
}
