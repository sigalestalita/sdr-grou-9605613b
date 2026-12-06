import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  delegacaoAtiva,
  hojeEmBrasilia,
  prepararRenovacoes,
  type EntradaRenovacao,
} from "@/lib/cs/renovacoes";

/**
 * Central de renovações. A leitura usa a sessão (RLS: quem é de um time vê as
 * fichas). Quem pode abrir: gestão, time de CS ou papel de executivo. A gestão
 * recebe todas as empresas; os demais, a própria carteira.
 */
export const listarRenovacoes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [gestorRes, csRes, execRes] = await Promise.all([
      supabase.rpc("is_manager", { _user_id: userId }),
      supabase.rpc("has_team", { _user_id: userId, _team: "cs" }),
      supabase.rpc("has_role", { _user_id: userId, _role: "executivo" }),
    ]);
    if (gestorRes.error) throw new Error(gestorRes.error.message);
    if (csRes.error) throw new Error(csRes.error.message);
    if (execRes.error) throw new Error(execRes.error.message);
    const gestao = !!gestorRes.data;
    if (!gestao && !csRes.data && !execRes.data) {
      throw new Error("Sem acesso à central de renovações.");
    }

    const { fetchAllRows } = await import("@/lib/cs/cs-core.server");
    const hoje = hojeEmBrasilia();

    const [clientes, empresas, perfis, delegacoes, negocios] = await Promise.all([
      fetchAllRows<{
        client_uid: string;
        nome_empresa: string;
        company_id: string | null;
        tipo_lead: string | null;
        data_renovacao: string | null;
        aporte_valor: number | null;
        cs_responsavel_id: string | null;
        comercial_responsavel_id: string | null;
        health_score: number | null;
        current_signal: string | null;
        last_contact_at: string | null;
        ativo: boolean | null;
        mesclado_em: string | null;
        exemplo: boolean | null;
      }>((from, to) =>
        supabase
          .from("cs_clients")
          .select(
            "client_uid, nome_empresa, company_id, tipo_lead, data_renovacao, aporte_valor, cs_responsavel_id, comercial_responsavel_id, health_score, current_signal, last_contact_at, ativo, mesclado_em, exemplo",
          )
          .eq("ativo", true)
          .eq("exemplo", false)
          .is("mesclado_em", null)
          .range(from, to),
      ),
      fetchAllRows<{ id: string; uid: string | null }>((from, to) =>
        supabase.from("companies").select("id, uid").eq("tipo_lead", "consultoria").range(from, to),
      ),
      supabase.from("profiles").select("id, full_name, email"),
      gestao
        ? Promise.resolve({ data: [], error: null })
        : supabase
            .from("cs_delegations")
            .select("from_user_id, starts_at, ends_at")
            .eq("to_user_id", userId),
      fetchAllRows<{
        id: string;
        company_id: string;
        amount: number | null;
        updated_at: string;
        exemplo: boolean | null;
      }>((from, to) =>
        supabase
          .from("deals")
          .select("id, company_id, amount, updated_at, exemplo")
          .eq("status", "open")
          .eq("exemplo", false)
          .ilike("nome", "%renova%")
          .range(from, to),
      ),
    ]);
    if (perfis.error) throw new Error(perfis.error.message);
    if (delegacoes.error) throw new Error(delegacoes.error.message);

    const consultoriaUid = new Set(empresas.map((e) => e.uid).filter((u): u is string => !!u));
    const consultoriaId = new Set(empresas.map((e) => e.id));
    const nomeDe = new Map(
      (perfis.data ?? []).map((p) => [p.id, p.full_name || p.email || "—"] as const),
    );

    const negocioPorEmpresa = new Map<string, { id: string; amount: number; updated_at: string }>();
    for (const d of negocios) {
      if (d.exemplo) continue;
      const prev = negocioPorEmpresa.get(d.company_id);
      if (!prev || d.updated_at > prev.updated_at) {
        negocioPorEmpresa.set(d.company_id, {
          id: d.id,
          amount: Number(d.amount) || 0,
          updated_at: d.updated_at,
        });
      }
    }

    const carteira = [userId];
    if (!gestao) {
      for (const d of delegacoes.data ?? []) {
        if (delegacaoAtiva(d, hoje)) carteira.push(d.from_user_id);
      }
    }

    const entradas: EntradaRenovacao[] = clientes.map((c) => {
      const negocio = c.company_id ? negocioPorEmpresa.get(c.company_id) : undefined;
      return {
        clientUid: c.client_uid,
        nome: c.nome_empresa || c.client_uid,
        companyId: c.company_id,
        tipoLead: c.tipo_lead,
        empresaConsultoria:
          consultoriaUid.has(c.client_uid) || (!!c.company_id && consultoriaId.has(c.company_id)),
        ativo: c.ativo !== false,
        mesclado: !!c.mesclado_em,
        exemplo: !!c.exemplo,
        data: c.data_renovacao,
        aporte: c.aporte_valor,
        negocioId: negocio?.id ?? null,
        negocioValor: negocio?.amount ?? null,
        csId: c.cs_responsavel_id,
        csNome: c.cs_responsavel_id ? (nomeDe.get(c.cs_responsavel_id) ?? null) : null,
        executivoId: c.comercial_responsavel_id,
        executivoNome: c.comercial_responsavel_id
          ? (nomeDe.get(c.comercial_responsavel_id) ?? null)
          : null,
        saude: c.health_score,
        sinal: c.current_signal,
        ultimoContato: c.last_contact_at,
      };
    });

    const { linhas, semData } = prepararRenovacoes(entradas, {
      hoje,
      quem: { gestao, carteira },
    });
    return { hoje, gestao, eu: userId, semData, linhas };
  });
