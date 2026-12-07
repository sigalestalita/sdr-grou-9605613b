import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { modelosDosItens } from "@/lib/propostas/render";
import { addDias } from "@/lib/propostas/render";
import { hojeSP, inicioDoDiaSP } from "@/lib/datas-sp";
import {
  CreditoEditadoSchema,
  GerarPropostaSchema,
  gerarPropostaNucleo,
} from "@/lib/propostas.functions";
import { CriarNegocioSchema, criarNegocioNucleo } from "@/lib/comercial-negocio.functions";
import {
  diasDeValidade,
  executarCriacao,
  herdarCondicoes,
  ItensNovosSchema,
  pagamentoPeloParcelamento,
  resolverAjuste,
} from "@/lib/comercial/fluxo-proposta";
import type { ConteudoProposta } from "@/lib/propostas/render";

const solto = (s: unknown) => s as SupabaseClient;

const AjusteSchema = z.object({
  modeloIds: z.array(z.string().uuid()).max(6).default([]),
  contactId: z.string().uuid().nullable().default(null),
  pagamento: z.string().trim().max(400).default(""),
  validadeDias: z.number().int().min(1).max(365).default(10),
  observacoes: z.string().max(4000).default(""),
  creditosItens: z.array(CreditoEditadoSchema.nullable()).max(200).optional(),
});

/**
 * Modelos, pagamento e validade para o bloco "Ajustar proposta":
 * modelo sugerido pelos produtos; pagamento e validade da última proposta
 * da empresa, quando existe.
 */
export const padroesParaNovaProposta = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        companyId: z.string().uuid().nullable(),
        productIds: z.array(z.string().uuid()).max(60),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const padrao = await padroesDe(db, data.companyId, data.productIds);
    const { data: modelos } = await db
      .from("proposta_modelos")
      .select("id, nome, padrao, validade_dias")
      .eq("ativo", true)
      .order("ordem");
    return {
      modelos: (modelos ?? []) as Array<{
        id: string;
        nome: string;
        padrao: boolean;
        validade_dias: number;
      }>,
      sugeridos: padrao.modeloIds,
      pagamento: padrao.pagamento,
      validadeDias: padrao.validadeDias,
      herdado: padrao.herdado,
    };
  });

async function padroesDe(db: SupabaseClient, companyId: string | null, productIds: string[]) {
  const [{ data: modelos }, { data: prods }, anterior] = await Promise.all([
    db
      .from("proposta_modelos")
      .select("id, padrao, validade_dias")
      .eq("ativo", true)
      .order("ordem"),
    productIds.length
      ? db.from("products").select("id, proposta_modelo_id, parcelamento_max").in("id", productIds)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    companyId ? ultimaPropostaDaEmpresa(db, companyId) : Promise.resolve(null),
  ]);
  const ms = (modelos ?? []) as Array<{ id: string; padrao: boolean; validade_dias: number }>;
  const ps = (prods ?? []) as Array<{
    proposta_modelo_id: string | null;
    parcelamento_max: number | null;
  }>;
  const padraoId = ms.find((m) => m.padrao)?.id ?? ms[0]?.id ?? null;
  const sugeridos = modelosDosItens(
    ps.map((p) => p.proposta_modelo_id),
    padraoId,
  ).filter((id) => ms.some((m) => m.id === id));
  const parcelas = Math.max(0, ...ps.map((p) => p.parcelamento_max ?? 0));
  const validadeModelo = ms.find((m) => m.id === sugeridos[0])?.validade_dias ?? 10;
  const herdado = herdarCondicoes(
    anterior
      ? {
          pagamento: anterior.pagamento,
          validadeDias: diasDeValidade(anterior.emitidaEm, anterior.validadeAte, validadeModelo),
        }
      : null,
    { pagamento: pagamentoPeloParcelamento(parcelas), validadeDias: validadeModelo },
  );
  return { modeloIds: sugeridos, ...herdado };
}

async function ultimaPropostaDaEmpresa(db: SupabaseClient, companyId: string) {
  const { data: negocios } = await db
    .from("deals")
    .select("id")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .limit(30);
  const ids = ((negocios ?? []) as Array<{ id: string }>).map((d) => d.id);
  if (!ids.length) return null;
  const { data } = await db
    .from("propostas")
    .select("conteudo, validade_ate")
    .in("deal_id", ids)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = data as { conteudo: ConteudoProposta; validade_ate: string | null } | null;
  if (!row?.conteudo) return null;
  return {
    pagamento: row.conteudo.pagamento ?? "",
    emitidaEm: row.conteudo.emitidaEm ?? "",
    validadeAte: row.validade_ate ?? row.conteudo.validadeAte ?? null,
  };
}

/**
 * Cria o negócio com os itens e, no mesmo passo, a proposta.
 * Se os itens ou a proposta falharem, o negócio fica criado e a resposta
 * diz em qual etapa parou — a tela abre o gerador com o que a pessoa preencheu.
 */
export const criarNegocioEProposta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    const bruto = (d ?? {}) as Record<string, unknown>;
    const base = CriarNegocioSchema.parse(bruto);
    const extra = z
      .object({
        gerar: z.boolean().default(false),
        ajuste: AjusteSchema.optional(),
      })
      .parse(bruto);
    return { ...base, ...extra };
  })
  .handler(async ({ data, context }) => {
    const itens = ItensNovosSchema.safeParse(data.itens);
    if (!itens.success) throw new Error("Adicione ao menos um item do catálogo");
    const db = solto(context.supabase);
    const ajustePedido = data.ajuste ?? {
      modeloIds: [],
      contactId: null,
      pagamento: "",
      validadeDias: 10,
      observacoes: "",
      creditosItens: undefined,
    };
    return executarCriacao({
      criar: () =>
        criarNegocioNucleo(db, context.userId, {
          ...data,
          itens: itens.data,
        }),
      gerar: data.gerar
        ? async (dealId) => {
            const { data: pode } = await db.rpc("pode_propor", { _user_id: context.userId });
            if (!pode) throw new Error("Sem permissão para gerar proposta");
            const { data: deal } = await db
              .from("deals")
              .select("company_id, contact_id")
              .eq("id", dealId)
              .maybeSingle();
            const d = deal as { company_id: string | null; contact_id: string | null } | null;
            const padrao = await padroesDe(
              db,
              d?.company_id ?? data.empresaId,
              itens.data.map((i) => i.product_id),
            );
            const ajuste = resolverAjuste(ajustePedido, padrao);
            if (!ajuste.modeloIds.length) throw new Error("Escolha um modelo de proposta");
            const dados = GerarPropostaSchema.parse({
              dealId,
              modeloIds: ajuste.modeloIds,
              contactId: ajustePedido.contactId ?? d?.contact_id ?? null,
              pagamento: ajuste.pagamento,
              validadeDias: ajuste.validadeDias,
              observacoes: ajuste.observacoes,
              creditosItens: ajustePedido.creditosItens,
            });
            const proposta = await gerarPropostaNucleo(db, context.userId, dados);
            if (!data.proximoPasso) {
              // A proposta já existe: um erro aqui não desfaz a geração.
              await db
                .from("deals")
                .update({
                  proximo_passo: "Acompanhar proposta",
                  proximo_passo_em: inicioDoDiaSP(addDias(hojeSP(), ajuste.validadeDias)),
                })
                .eq("id", dealId);
            }
            return proposta;
          }
        : undefined,
    });
  });
