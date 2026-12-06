import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { filtroDoResponsavel } from "@/lib/comercial/responsavel";
import { executivoDaProposta, diasDeValidade } from "@/lib/comercial/fluxo-proposta";
import type { ConteudoProposta } from "@/lib/propostas/render";

const solto = (s: unknown) => s as SupabaseClient;

export type PropostaParaBasear = {
  id: string;
  numero: number;
  versao: number;
  negocio: string;
  empresa: string | null;
  criadaEm: string;
  pagamento: string;
  validadeDias: number;
  modeloIds: string[];
  observacoes: string;
  itens: ConteudoProposta["itens"];
};

/**
 * Propostas recentes da empresa (e do executivo do negócio) para copiar
 * itens, modelos, pagamento e observações. Não grava nada.
 */
export const propostasParaBasear = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dealId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<PropostaParaBasear[]> => {
    const db = solto(context.supabase);
    const { data: deal } = await db
      .from("deals")
      .select("id, company_id, executivo_user_id, owner_user_id")
      .eq("id", data.dealId)
      .maybeSingle();
    if (!deal) throw new Error("Negócio não encontrado");
    const d = deal as {
      id: string;
      company_id: string | null;
      executivo_user_id: string | null;
      owner_user_id: string | null;
    };
    const ids = new Set<string>([d.id]);
    if (d.company_id) {
      const { data: daEmpresa } = await db
        .from("deals")
        .select("id")
        .eq("company_id", d.company_id)
        .order("created_at", { ascending: false })
        .limit(30);
      for (const row of (daEmpresa ?? []) as Array<{ id: string }>) ids.add(row.id);
    }
    const dono = executivoDaProposta(d);
    if (dono) {
      const { data: doDono } = await db
        .from("deals")
        .select("id")
        .or(filtroDoResponsavel(dono))
        .order("created_at", { ascending: false })
        .limit(20);
      for (const row of (doDono ?? []) as Array<{ id: string }>) ids.add(row.id);
    }
    const { data: rows, error } = await db
      .from("propostas")
      .select(
        "id, numero, versao, created_at, conteudo, validade_ate, deals:deal_id(nome, companies:company_id(nome))",
      )
      .in("deal_id", [...ids])
      .order("created_at", { ascending: false })
      .limit(12);
    if (error) throw new Error(error.message);
    return ((rows ?? []) as Array<Record<string, unknown>>)
      .map((r) => {
        const conteudo = r.conteudo as ConteudoProposta | null;
        const itens = conteudo?.itens ?? [];
        if (!itens.length) return null;
        const negocio = r.deals as {
          nome: string | null;
          companies: { nome: string } | null;
        } | null;
        return {
          id: String(r.id),
          numero: Number(r.numero),
          versao: Number(r.versao),
          negocio: negocio?.nome ?? conteudo?.cliente?.empresa ?? "Proposta",
          empresa: negocio?.companies?.nome ?? conteudo?.cliente?.empresa ?? null,
          criadaEm: String(r.created_at),
          pagamento: conteudo?.pagamento ?? "",
          validadeDias: diasDeValidade(
            conteudo?.emitidaEm ?? "",
            (r.validade_ate as string | null) ?? conteudo?.validadeAte ?? null,
            10,
          ),
          modeloIds: (conteudo?.modelos ?? []).map((m) => m.id),
          observacoes: conteudo?.observacoes ?? "",
          itens,
        };
      })
      .filter((p): p is PropostaParaBasear => !!p);
  });
