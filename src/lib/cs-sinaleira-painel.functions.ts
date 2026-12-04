import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  corDaSinaleira,
  dataDaPlanilha,
  numeroDaPlanilha,
  type LinhaDaSinaleira,
} from "@/lib/cs/sinaleira-painel";

/*
 * Painel da Sinaleira de Créditos PDA (antes em sinaleira.grougp.com).
 * Lê a semana mais recente de cs_signal_snapshots (o robô grava toda segunda,
 * com as colunas da planilha em metadata) e a última rodada concluída
 * (sinaleira_runs: aba e link da planilha). CS e gestão.
 */
export const painelDaSinaleira = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertCsAccess } = await import("@/lib/cs/integrations.server");
    const access = await assertCsAccess(context.userId);
    if (!access.isManager && !access.inCs) {
      throw new Error("Acesso restrito ao time de Customer Success");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { fetchAllRows } = await import("@/lib/cs/cs-core.server");
    const db = supabaseAdmin;

    const { data: ultima } = await db
      .from("cs_signal_snapshots")
      .select("week_start")
      .order("week_start", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!ultima) return { semana: null, rodada: null, linhas: [] as LinhaDaSinaleira[] };
    const semana = ultima.week_start as string;

    const [snaps, clientes, perfis, rodada] = await Promise.all([
      fetchAllRows<{ client_uid: string; signal: string; metadata: unknown }>((f, t) =>
        db
          .from("cs_signal_snapshots")
          .select("client_uid, signal, metadata")
          .eq("week_start", semana)
          .range(f, t),
      ),
      fetchAllRows<{
        client_uid: string;
        nome_empresa: string | null;
        cs_responsavel_id: string | null;
        comercial_responsavel_id: string | null;
      }>((f, t) =>
        db
          .from("cs_clients")
          .select("client_uid, nome_empresa, cs_responsavel_id, comercial_responsavel_id")
          .range(f, t),
      ),
      db.from("profiles").select("id, full_name, email"),
      db
        .from("sinaleira_runs")
        .select("data_rodada, sheet_tab_name, sheet_url, finished_at, status")
        .eq("status", "concluida")
        .order("finished_at", { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle(),
    ]);
    const nome = new Map(
      (perfis.data ?? []).map((p) => [p.id as string, (p.full_name || p.email || "—") as string]),
    );
    const cliente = new Map(clientes.map((c) => [c.client_uid, c]));

    const linhas: LinhaDaSinaleira[] = snaps.map((s) => {
      const m = (s.metadata ?? {}) as Record<string, unknown>;
      const sheet = (m.sheet ?? {}) as Record<string, unknown>;
      const c = cliente.get(s.client_uid);
      const meta = numeroDaPlanilha(m.meta_mensal ?? sheet["Meta Mensal"]);
      const ultimoMes = numeroDaPlanilha(m.consumo_ultimo_mes ?? sheet["Consumo Ultimo Mes"]);
      const comparativo =
        numeroDaPlanilha(sheet["Comparativo"]) ??
        (meta && ultimoMes !== null ? Math.round((ultimoMes / meta) * 10) / 10 : null);
      return {
        clientUid: s.client_uid,
        conta: c?.nome_empresa || String(m.nome_planilha ?? sheet["Nome da Conta"] ?? s.client_uid),
        login: (m.login_pda as string) || (sheet["[Grou] Login PDA"] as string) || null,
        cor: corDaSinaleira(s.signal),
        // Quem cuida hoje no Compass; a planilha só quando a ficha não tem.
        cs:
          (c?.cs_responsavel_id ? nome.get(c.cs_responsavel_id) : null) ??
          ((m.cs_atendimento as string) || null),
        responsavel:
          (c?.comercial_responsavel_id ? nome.get(c.comercial_responsavel_id) : null) ??
          ((m.responsavel as string) || null),
        saldo: numeroDaPlanilha(m.saldo_atual ?? sheet["Saldo Atual"]),
        utilizados: numeroDaPlanilha(m.creditos_utilizados ?? sheet["Creditos Utilizados (Total)"]),
        ultimoMes,
        mesesRestantes: numeroDaPlanilha(m.meses_restantes ?? sheet["Meses Restantes"]),
        meta,
        comparativo,
        expCreditos: dataDaPlanilha(
          m.data_expiracao_creditos ?? sheet["Data Expiracao dos Creditos"],
        ),
        expConta: dataDaPlanilha(
          m.data_expiracao_conta ?? sheet["Data Expiracao da Conta (informativo)"],
        ),
        tipo: (m.tipo_conta as string) || (sheet["Tipo de Conta"] as string) || null,
        motivo: (m.motivo as string) || (sheet["Motivo Sinaleira"] as string) || null,
      };
    });
    linhas.sort((a, b) => a.conta.localeCompare(b.conta, "pt-BR"));
    return {
      semana,
      rodada: rodada.data
        ? {
            aba: (rodada.data.sheet_tab_name as string | null) ?? null,
            planilha: (rodada.data.sheet_url as string | null) ?? null,
            em: (rodada.data.finished_at as string | null) ?? null,
          }
        : null,
      linhas,
    };
  });
