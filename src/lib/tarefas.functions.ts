import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { filtroDoResponsavel } from "@/lib/comercial/responsavel";

/*
 * "Minhas tarefas" (/tarefas): a lista de cada pessoa junta tarefas e
 * lembretes do CS (getCsFollowUpAgenda), follow-ups de leads do SDR
 * (getFupAgenda) e próximos passos dos negócios em que ela é a responsável
 * (aqui). A gestão escolhe ver outra pessoa; os demais veem só a própria lista.
 */
export const tarefasDosNegocios = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ pessoa: z.string().uuid().nullable() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: gestor } = await supabase.rpc("is_manager", { _user_id: userId });
    const isManager = Boolean(gestor);
    const pessoa = data.pessoa && isManager ? data.pessoa : userId;
    const [negocios, pessoas] = await Promise.all([
      supabase
        .from("deals")
        .select("id, nome, proximo_passo, proximo_passo_em, companies:company_id(nome)")
        .eq("status", "open")
        .is("absorvido_por", null)
        .not("proximo_passo_em", "is", null)
        .or(filtroDoResponsavel(pessoa))
        .order("proximo_passo_em")
        .limit(500),
      isManager
        ? supabase.from("profiles").select("id, full_name, email").order("full_name")
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (negocios.error) throw new Error(negocios.error.message);
    return {
      eu: userId,
      pessoa,
      isManager,
      pessoas: (
        (pessoas.data ?? []) as Array<{
          id: string;
          full_name: string | null;
          email: string | null;
        }>
      ).map((p) => ({ id: p.id, nome: p.full_name || p.email || "—" })),
      negocios: (
        (negocios.data ?? []) as unknown as Array<{
          id: string;
          nome: string | null;
          proximo_passo: string | null;
          proximo_passo_em: string;
          companies: { nome: string | null } | null;
        }>
      ).map((n) => ({
        id: n.id,
        nome: n.nome ?? "Negócio",
        empresa: n.companies?.nome ?? null,
        passo: n.proximo_passo ?? "Próximo passo",
        em: n.proximo_passo_em,
      })),
    };
  });
