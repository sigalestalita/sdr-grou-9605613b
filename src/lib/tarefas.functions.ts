import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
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

/* ------------------------------------------------------------------------
 * Tarefas avulsas (tabela `tarefas`): de qualquer empresa (ou de ninguém),
 * sem precisar de negócio, lead ou cliente de CS.
 * --------------------------------------------------------------------- */

export const TIPOS_TAREFA = [
  { valor: "ligacao", rotulo: "Ligação" },
  { valor: "email", rotulo: "E-mail" },
  { valor: "whatsapp", rotulo: "WhatsApp" },
  { valor: "reuniao", rotulo: "Reunião" },
  { valor: "visita", rotulo: "Visita" },
  { valor: "outro", rotulo: "Outro" },
] as const;
export type TipoTarefa = (typeof TIPOS_TAREFA)[number]["valor"];

// A tabela nova ainda não está nos tipos gerados do banco.
const semTipo = (s: unknown) => s as SupabaseClient;

export type TarefaAvulsa = {
  id: string;
  titulo: string;
  tipo: TipoTarefa;
  venceEm: string;
  status: "aberta" | "feita" | "cancelada";
  notas: string | null;
  ownerId: string;
  companyId: string | null;
  empresa: string | null;
  empresaUid: string | null;
  contactId: string | null;
  contato: string | null;
};

/** Tarefas avulsas abertas de uma pessoa até `ate` (inclui as atrasadas). */
export const listarTarefasAvulsas = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        pessoa: z.string().uuid().nullable(),
        ate: z.string().datetime(),
        companyId: z.string().uuid().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: gestor } = await supabase.rpc("is_manager", { _user_id: userId });
    let q = semTipo(supabase)
      .from("tarefas")
      .select(
        "id, titulo, tipo, vence_em, status, notas, owner_id, company_id, contact_id, companies:company_id(nome, uid), contacts:contact_id(nome)",
      )
      .eq("status", "aberta")
      .lte("vence_em", data.ate)
      .order("vence_em")
      .limit(500);
    // Na ficha da empresa: as tarefas dela, de todo mundo.
    if (data.companyId) q = q.eq("company_id", data.companyId);
    else q = q.eq("owner_id", data.pessoa && gestor ? data.pessoa : userId);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return ((rows ?? []) as Array<Record<string, unknown>>).map(
      (r): TarefaAvulsa => ({
        id: String(r.id),
        titulo: String(r.titulo),
        tipo: r.tipo as TipoTarefa,
        venceEm: String(r.vence_em),
        status: r.status as TarefaAvulsa["status"],
        notas: (r.notas as string | null) ?? null,
        ownerId: String(r.owner_id),
        companyId: (r.company_id as string | null) ?? null,
        empresa: (r.companies as { nome?: string } | null)?.nome ?? null,
        empresaUid: (r.companies as { uid?: string } | null)?.uid ?? null,
        contactId: (r.contact_id as string | null) ?? null,
        contato: (r.contacts as { nome?: string } | null)?.nome ?? null,
      }),
    );
  });

export const salvarTarefaAvulsaSchema = z.object({
  id: z.string().uuid().optional(),
  titulo: z.string().trim().min(1).max(200),
  tipo: z.enum(["ligacao", "email", "whatsapp", "reuniao", "visita", "outro"]),
  venceEm: z.string().datetime(),
  ownerId: z.string().uuid().nullable().optional(),
  companyId: z.string().uuid().nullable().optional(),
  contactId: z.string().uuid().nullable().optional(),
  notas: z.string().max(4000).nullable().optional(),
});

export const salvarTarefaAvulsa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => salvarTarefaAvulsaSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const linha = {
      titulo: data.titulo,
      tipo: data.tipo,
      vence_em: data.venceEm,
      owner_id: data.ownerId || userId,
      company_id: data.companyId ?? null,
      contact_id: data.contactId ?? null,
      notas: data.notas?.trim() || null,
    };
    const db = semTipo(supabase).from("tarefas");
    const { data: r, error } = data.id
      ? await db.update(linha).eq("id", data.id).select("id").maybeSingle()
      : await db
          .insert({ ...linha, created_by: userId })
          .select("id")
          .maybeSingle();
    if (error) throw new Error(error.message);
    if (!r) throw new Error("Sem permissão para salvar esta tarefa");
    return { id: String((r as { id: string }).id) };
  });

export const concluirTarefaAvulsa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ id: z.string().uuid(), status: z.enum(["feita", "cancelada"]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: r, error } = await semTipo(supabase)
      .from("tarefas")
      .update({ status: data.status, feita_em: new Date().toISOString(), feita_por: userId })
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!r) throw new Error("Sem permissão para concluir esta tarefa");
    return { ok: true };
  });

/** Quem pode ser responsável e as empresas pelo nome (para o formulário). */
export const opcoesDaTarefa = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ q: z.string().trim().max(80).optional(), companyId: z.string().uuid().optional() })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const db = semTipo(supabase);
    const b = (data.q ?? "").replace(/[%,()]/g, " ").trim();
    const [pessoas, empresas, contatos] = await Promise.all([
      supabase.from("profiles").select("id, full_name, email").order("full_name"),
      b.length >= 2
        ? db.from("companies").select("id, uid, nome").ilike("nome", `%${b}%`).limit(10)
        : Promise.resolve({ data: [] }),
      data.companyId
        ? db.from("contacts").select("id, nome, cargo").eq("company_id", data.companyId).limit(200)
        : Promise.resolve({ data: [] }),
    ]);
    return {
      eu: userId,
      pessoas: (
        (pessoas.data ?? []) as Array<{
          id: string;
          full_name: string | null;
          email: string | null;
        }>
      ).map((p) => ({ id: p.id, nome: p.full_name || p.email || "—" })),
      empresas: (empresas.data ?? []) as Array<{ id: string; uid: string; nome: string }>,
      contatos: (contatos.data ?? []) as Array<{
        id: string;
        nome: string | null;
        cargo: string | null;
      }>,
    };
  });
