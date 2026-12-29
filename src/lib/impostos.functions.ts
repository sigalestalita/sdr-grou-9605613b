import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { totalItem } from "@/lib/catalogo/itens";
import { usuarioPodeMudarValorUnitario } from "@/lib/catalogo/preco-unitario";
import { notaDeItens } from "@/lib/comercial/notas-de-valor";
import { mudancasDePrecoUnitario } from "@/lib/catalogo/preco-unitario";
import {
  calcular,
  calcularSobreLiquido,
  fatorParaLiquido,
  REGIMES,
  regimeDaReceita,
  tipoPessoaDoDocumento,
  type Classificacao,
  type Cliente,
  type Regime,
  type RegraImposto,
} from "@/lib/impostos/calculo";
import { posicoesSemImposto, type CalculoGuardado } from "@/lib/impostos/por-item";

/*
 * Calculadora de impostos retidos dentro do negócio: os itens já dizem a
 * classificação fiscal (pelo catálogo), a empresa diz regime e município;
 * o resultado vira o campo "Impostos retidos" da proposta.
 */
const solto = (s: unknown) => s as SupabaseClient;

type RegraRow = {
  id: string;
  nome: string;
  classificacao: Classificacao | null;
  product_id: string | null;
  tipo_pessoa: "CPF" | "CNPJ" | null;
  regime: Regime | null;
  exceto_regimes: Regime[] | null;
  municipio: string | null;
  categoria_especial_iss: boolean;
  valor_min: number | string | null;
  valor_max: number | string | null;
  prioridade: number;
  itens: Array<{ imposto: string; aliquota: number | string }> | null;
  observacoes: string | null;
  ativo: boolean;
  ordem: number;
};

const num = (v: number | string | null) => (v == null || v === "" ? null : Number(v));

export function regraDaLinha(r: RegraRow): RegraImposto {
  return {
    id: r.id,
    nome: r.nome,
    classificacao: r.classificacao,
    produtoId: r.product_id,
    tipoPessoa: r.tipo_pessoa,
    regime: r.regime,
    excetoRegimes: r.exceto_regimes ?? [],
    municipio: r.municipio,
    categoriaEspecialIss: !!r.categoria_especial_iss,
    valorMin: num(r.valor_min),
    valorMax: num(r.valor_max),
    prioridade: Number(r.prioridade) || 0,
    itens: (r.itens ?? []).map((i) => ({
      imposto: String(i.imposto),
      aliquota: Number(i.aliquota),
    })),
    observacoes: r.observacoes,
    ativo: !!r.ativo,
  };
}

/** Regras ativas do banco (editadas em Calculadora de impostos → Regras). */
export async function regrasDoBanco(db: SupabaseClient): Promise<RegraImposto[]> {
  const { data, error } = await db
    .from("impostos_regras" as never)
    .select("*")
    .eq("ativo", true)
    .order("ordem");
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as RegraRow[]).map(regraDaLinha);
}

type ItemRow = {
  nome: string;
  quantidade: number;
  valor_unitario: number;
  desconto_tipo: "pct" | "valor";
  desconto: number;
  product_id: string | null;
  products: { classificacao_fiscal: Classificacao | null } | null;
};

async function itensDoNegocio(db: SupabaseClient, dealId: string) {
  const { data, error } = await db
    .from("deal_products")
    .select(
      "nome, quantidade, valor_unitario, desconto_tipo, desconto, product_id, products:product_id(classificacao_fiscal)",
    )
    .eq("deal_id", dealId)
    .order("ordem");
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as ItemRow[]).map((i) => ({
    nome: i.nome,
    produtoId: i.product_id,
    classificacao: i.products?.classificacao_fiscal ?? null,
    bruto: totalItem({
      quantidade: Number(i.quantidade),
      valor_unitario: Number(i.valor_unitario),
      desconto_tipo: i.desconto_tipo,
      desconto: Number(i.desconto),
    }),
  }));
}

export const dadosImpostos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dealId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const { data: deal, error } = await db
      .from("deals")
      .select(
        "id, company_id, cnpj_faturamento, impostos_calculo, companies:company_id(id, nome, cnpj, cidade, estado, regime_tributario, iss_categoria_especial)",
      )
      .eq("id", data.dealId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!deal) throw new Error("Negócio não encontrado");
    const d = deal as Record<string, unknown>;
    const emp = d.companies as {
      id: string;
      nome: string;
      cnpj: string | null;
      cidade: string | null;
      estado: string | null;
      regime_tributario: Regime | null;
      iss_categoria_especial: boolean | null;
    } | null;
    const documento = (d.cnpj_faturamento as string | null) || emp?.cnpj || "";
    const itens = await itensDoNegocio(db, data.dealId);
    return {
      empresa: emp,
      documento,
      tipoPessoa: tipoPessoaDoDocumento(documento) ?? "CNPJ",
      itens,
      regras: await regrasDoBanco(db),
      // Itens deixados sem imposto no último cálculo (posição na lista de agora).
      semImposto: posicoesSemImposto(
        d.impostos_calculo as CalculoGuardado | null,
        itens.map((i) => i.nome),
      ),
      ultimoCliente:
        (
          d.impostos_calculo as {
            cliente?: {
              documento: string;
              tipoPessoa: "CPF" | "CNPJ";
              regime: Regime | null;
              municipio: string | null;
              categoriaEspecialIss: boolean;
            };
          } | null
        )?.cliente ?? null,
    };
  });

/** Razão social, município, UF e regime pela Receita (BrasilAPI, pública). */
export const consultarCnpj = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ cnpj: z.string().max(30) }).parse(d))
  .handler(async ({ data }) => {
    const cnpj = data.cnpj.replace(/\D/g, "");
    if (cnpj.length !== 14) throw new Error("Informe um CNPJ com 14 dígitos");
    const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok)
      throw new Error(
        res.status === 404
          ? "CNPJ não encontrado na Receita"
          : "Não foi possível consultar o CNPJ agora",
      );
    const r = (await res.json()) as {
      razao_social?: string;
      nome_fantasia?: string;
      municipio?: string;
      uf?: string;
      cnae_fiscal_descricao?: string;
      opcao_pelo_simples?: boolean | null;
      opcao_pelo_mei?: boolean | null;
      descricao_situacao_cadastral?: string;
    };
    const capital = (s?: string) =>
      (s ?? "")
        .toLowerCase()
        .replace(/(^|\s)(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
    return {
      cnpj,
      razaoSocial: r.razao_social ?? r.nome_fantasia ?? "",
      municipio: capital(r.municipio),
      uf: r.uf ?? "",
      cnae: r.cnae_fiscal_descricao ?? "",
      situacao: r.descricao_situacao_cadastral ?? "",
      regime: regimeDaReceita(r),
    };
  });

const clienteZ = z.object({
  documento: z.string().max(30),
  tipoPessoa: z.enum(["CPF", "CNPJ"]),
  regime: z.enum(REGIMES as [Regime, ...Regime[]]).nullable(),
  municipio: z.string().trim().max(120).nullable(),
  categoriaEspecialIss: z.boolean(),
});

/**
 * Recalcula no servidor (com os itens salvos), grava os impostos e o valor
 * final no negócio e guarda regime/ISS na empresa para a próxima vez.
 */
export const aplicarImpostos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        dealId: z.string().uuid(),
        cliente: clienteZ,
        // Posições dos itens que ficam sem imposto (escolha na calculadora).
        semImposto: z.array(z.number().int().min(0).max(500)).max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const fora = new Set(data.semImposto ?? []);
    const itens = (await itensDoNegocio(db, data.dealId)).map((i, k) =>
      fora.has(k) ? { ...i, semImposto: true } : i,
    );
    if (itens.length === 0) throw new Error("O negócio não tem itens");
    const c: Cliente = {
      tipoPessoa: data.cliente.tipoPessoa,
      regime: data.cliente.regime,
      municipio: data.cliente.municipio,
      categoriaEspecialIss: data.cliente.categoriaEspecialIss,
    };
    // O valor dos itens é o líquido (serviços); os impostos são somados por cima.
    const r = calcularSobreLiquido(itens, c, await regrasDoBanco(db));
    const agora = new Date().toISOString();
    const { data: deal, error } = await db
      .from("deals")
      .update({
        valor_impostos: r.impostos,
        valor_liquido: r.liquido,
        impostos_calculo: {
          em: agora,
          por: context.userId,
          cliente: data.cliente,
          base: "liquido",
          semImposto: [...fora].filter((k) => k < itens.length).sort((a, b) => a - b),
          resultado: r,
        },
        updated_at: agora,
      })
      .eq("id", data.dealId)
      .select("company_id")
      .single();
    if (error) throw new Error(error.message);
    // Guarda na empresa o que foi respondido (se a pessoa puder editar a empresa).
    const companyId = (deal as { company_id: string | null }).company_id;
    let empresaAtualizada = false;
    if (companyId) {
      const patch: Record<string, unknown> = { iss_categoria_especial: c.categoriaEspecialIss };
      if (c.regime) patch.regime_tributario = c.regime;
      const { data: up } = await db
        .from("companies")
        .update(patch)
        .eq("id", companyId)
        .select("id");
      empresaAtualizada = (up ?? []).length > 0;
    }
    return { ...r, empresaAtualizada };
  });

/**
 * "Partir do líquido": o cliente fixa quanto paga líquido; ajusta o valor de
 * todos os itens na mesma proporção para chegar lá (respeitando as faixas de
 * retenção), e grava o total, os impostos e o líquido no negócio.
 */
export const ajustarItensParaLiquido = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        dealId: z.string().uuid(),
        liquido: z.number().positive().max(100_000_000),
        cliente: clienteZ,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    if (!(await usuarioPodeMudarValorUnitario(db, context.userId)))
      throw new Error("Só o time Administrativo ou um admin altera o valor unitário dos itens.");
    const [{ data: rows, error }, { data: dealAntes }] = await Promise.all([
      db
        .from("deal_products")
        .select(
          "id, nome, quantidade, valor_unitario, desconto_tipo, desconto, product_id, products:product_id(classificacao_fiscal)",
        )
        .eq("deal_id", data.dealId)
        .order("ordem"),
      db.from("deals").select("amount").eq("id", data.dealId).maybeSingle(),
    ]);
    if (error) throw new Error(error.message);
    const itens = (rows ?? []) as unknown as Array<ItemRow & { id: string }>;
    if (!itens.length) throw new Error("O negócio não tem itens");
    const c: Cliente = {
      tipoPessoa: data.cliente.tipoPessoa,
      regime: data.cliente.regime,
      municipio: data.cliente.municipio,
      categoriaEspecialIss: data.cliente.categoriaEspecialIss,
    };
    const conta = (i: ItemRow) =>
      totalItem({
        quantidade: Number(i.quantidade),
        valor_unitario: Number(i.valor_unitario),
        desconto_tipo: i.desconto_tipo,
        desconto: Number(i.desconto),
      });
    const regras = await regrasDoBanco(db);
    const { fator } = fatorParaLiquido(
      itens.map((i) => ({
        nome: i.nome,
        produtoId: i.product_id,
        classificacao: i.products?.classificacao_fiscal ?? null,
        bruto: conta(i),
      })),
      c,
      data.liquido,
      regras,
    );
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const novos = itens.map((i) => ({
      ...i,
      valor_unitario: r2(Number(i.valor_unitario) * fator),
      desconto: i.desconto_tipo === "valor" ? r2(Number(i.desconto) * fator) : Number(i.desconto),
    }));
    for (const i of novos) {
      const { error: e } = await db
        .from("deal_products")
        .update({ valor_unitario: i.valor_unitario, desconto: i.desconto, total: conta(i) })
        .eq("id", i.id);
      if (e) throw new Error(e.message);
    }
    const r = calcular(
      novos.map((i) => ({
        nome: i.nome,
        produtoId: i.product_id,
        classificacao: i.products?.classificacao_fiscal ?? null,
        bruto: conta(i),
      })),
      c,
      regras,
    );
    const agora = new Date().toISOString();
    const { error: e2 } = await db
      .from("deals")
      .update({
        amount: r.bruto,
        valor_impostos: r.impostos,
        valor_liquido: r.liquido,
        impostos_calculo: {
          em: agora,
          por: context.userId,
          cliente: data.cliente,
          resultado: r,
          liquido_pedido: data.liquido,
        },
        updated_at: agora,
      })
      .eq("id", data.dealId);
    if (e2) throw new Error(e2.message);
    const antes = Number((dealAntes as { amount?: number | null } | null)?.amount ?? 0);
    const unitarios = mudancasDePrecoUnitario(itens, novos);
    const nota = notaDeItens({
      antes,
      depois: r.bruto,
      qtd: novos.length,
      linhasMudaram: unitarios.length > 0,
      unitarios,
    });
    if (nota) {
      await db.from("deal_activities").insert({
        deal_id: data.dealId,
        tipo: "nota",
        descricao: nota,
        author_id: context.userId,
        occurred_at: agora,
      });
    }
    return { bruto: r.bruto, impostos: r.impostos, liquido: r.liquido, fator };
  });
