import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  delegacaoAtiva,
  hojeEmBrasilia,
  prepararRenovacoes,
  type EntradaRenovacao,
} from "@/lib/cs/renovacoes";
import { expiracaoDeCreditosDaSinaleira } from "@/lib/cs/sinaleira-painel";

/**
 * Central de renovações. A data é a expiração dos créditos da Sinaleira
 * (`expiracaoDeCreditosDaSinaleira`), na semana mais recente — a mesma leitura
 * do painel. Sem essa data, a linha fica sem data. A leitura usa a sessão
 * (RLS). Quem pode abrir: gestão, time de CS ou papel de executivo. A gestão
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

    const { data: ultimaSemana, error: erroSemana } = await supabase
      .from("cs_signal_snapshots")
      .select("week_start")
      .order("week_start", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (erroSemana) throw new Error(erroSemana.message);
    const semana = (ultimaSemana?.week_start as string | undefined) ?? null;

    const [clientes, empresas, arquivadas, perfis, delegacoes, negocios, snaps] = await Promise.all(
      [
        fetchAllRows<{
          client_uid: string;
          nome_empresa: string;
          company_id: string | null;
          tipo_lead: string | null;
          aporte_valor: number | null;
          cs_responsavel_id: string | null;
          comercial_responsavel_id: string | null;
          health_score: number | null;
          last_contact_at: string | null;
          ativo: boolean | null;
          mesclado_em: string | null;
          exemplo: boolean | null;
        }>((from, to) =>
          supabase
            .from("cs_clients")
            .select(
              "client_uid, nome_empresa, company_id, tipo_lead, aporte_valor, cs_responsavel_id, comercial_responsavel_id, health_score, last_contact_at, ativo, mesclado_em, exemplo",
            )
            .eq("ativo", true)
            .eq("exemplo", false)
            .is("mesclado_em", null)
            .order("client_uid", { ascending: true })
            .range(from, to),
        ),
        fetchAllRows<{ id: string; uid: string | null }>((from, to) =>
          supabase
            .from("companies")
            .select("id, uid")
            .eq("tipo_lead", "consultoria")
            .order("id", { ascending: true })
            .range(from, to),
        ),
        fetchAllRows<{ id: string; uid: string | null }>((from, to) =>
          supabase
            .from("companies")
            .select("id, uid")
            .or("absorvido_por.not.is.null,arquivado_em.not.is.null")
            .range(from, to),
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
            .is("absorvido_por", null)
            .is("arquivado_em", null)
            .ilike("nome", "%renova%")
            .order("id", { ascending: true })
            .range(from, to),
        ),
        semana
          ? fetchAllRows<{ client_uid: string; signal: string; metadata: unknown }>((from, to) =>
              supabase
                .from("cs_signal_snapshots")
                .select("client_uid, signal, metadata")
                .eq("week_start", semana)
                .order("id", { ascending: true })
                .range(from, to),
            )
          : Promise.resolve([] as Array<{ client_uid: string; signal: string; metadata: unknown }>),
      ],
    );
    if (perfis.error) throw new Error(perfis.error.message);
    if (delegacoes.error) throw new Error(delegacoes.error.message);

    const consultoriaUid = new Set(empresas.map((e) => e.uid).filter((u): u is string => !!u));
    const consultoriaId = new Set(empresas.map((e) => e.id));
    const arquivadaId = new Set(arquivadas.map((e) => e.id));
    const arquivadaUid = new Set(arquivadas.map((e) => e.uid).filter((u): u is string => !!u));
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

    const sinaleira = new Map<string, { data: string | null; sinal: string }>();
    for (const s of snaps) {
      sinaleira.set(s.client_uid, {
        data: expiracaoDeCreditosDaSinaleira(s.metadata),
        sinal: s.signal || "sem_dado",
      });
    }

    const entradas: EntradaRenovacao[] = clientes.map((c) => {
      const negocio = c.company_id ? negocioPorEmpresa.get(c.company_id) : undefined;
      const leitura = sinaleira.get(c.client_uid);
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
        arquivada:
          (!!c.company_id && arquivadaId.has(c.company_id)) || arquivadaUid.has(c.client_uid),
        data: leitura?.data ?? null,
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
        sinal: leitura?.sinal ?? "sem_dado",
        ultimoContato: c.last_contact_at,
      };
    });

    const { linhas, semData } = prepararRenovacoes(entradas, {
      hoje,
      quem: { gestao, carteira },
    });
    return { hoje, gestao, eu: userId, semana, semData, linhas };
  });
