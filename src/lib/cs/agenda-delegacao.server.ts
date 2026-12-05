import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ehEnderecoInterno } from "@/lib/cs/email-entrada";

/*
 * Agenda do CS pela conta de serviço do Google Workspace (delegação em todo o
 * domínio). É a fonte principal para os colaboradores autorizados:
 *
 * - Autorizado = está num time de CS e tem e-mail corporativo (@grougp.com.br).
 *   A conta de serviço assina o JWT com sub = esse e-mail; ninguém precisa
 *   conectar nada (sem OAuth individual).
 * - Lê events.list da agenda principal (calendarId=primary) com o escopo
 *   calendar.readonly. Particular/confidencial entra só como horário ocupado.
 * - O identificador é o mesmo do .ics: o que chegou antes como "Busy" é
 *   atualizado na mesma linha. Os "Busy" que não existem mais na agenda são
 *   apagados (ou cancelados, se uma reunião do CS aponta para eles).
 * - Erro do Google (autenticação, permissão, API desligada) fica no log
 *   (fonte delegacao, status erro) e na tela. Quem chama (syncGoogleCalendars)
 *   é que tenta a conta Google da pessoa e, se essa falhar, o endereço iCal.
 *   Esta função não engole o erro nem troca de fonte.
 * - Cada sincronização grava uma linha em google_agenda_sync_logs.
 */

export type Colaborador = { userId: string; email: string; nome: string };
export type OrigemSync = "automatica" | "manual";

async function slugsDoCs(): Promise<Set<string>> {
  const { data } = await supabaseAdmin
    .from("teams")
    .select("slug")
    .eq("modulo", "cs")
    .eq("ativo", true);
  const s = new Set(((data ?? []) as Array<{ slug: string }>).map((t) => t.slug));
  s.add("cs");
  return s;
}

/** Colaboradores do CS com e-mail corporativo: os únicos lidos pela conta de serviço. */
export async function colaboradoresDaAgendaCs(userIds: string[] | null): Promise<Colaborador[]> {
  const slugs = await slugsDoCs();
  let q = supabaseAdmin.from("user_teams").select("user_id, team");
  if (userIds?.length) q = q.in("user_id", userIds);
  const { data: vinculos, error } = await q;
  if (error) throw new Error(error.message);
  const ids = [
    ...new Set(
      ((vinculos ?? []) as Array<{ user_id: string; team: string }>)
        .filter((v) => slugs.has(v.team))
        .map((v) => v.user_id),
    ),
  ];
  if (!ids.length) return [];
  const { data: perfis } = await supabaseAdmin
    .from("profiles")
    .select("id, email, full_name")
    .in("id", ids);
  return ((perfis ?? []) as Array<{ id: string; email: string | null; full_name: string | null }>)
    .filter((p) => !!p.email && ehEnderecoInterno(p.email))
    .map((p) => ({
      userId: p.id,
      email: (p.email as string).toLowerCase(),
      nome: p.full_name || (p.email as string),
    }));
}

/** Pode ler a agenda de `alvo`? A pessoa a própria; gestão qualquer colaborador autorizado. */
export async function podeSincronizarAgenda(quemPede: string, alvo: string): Promise<boolean> {
  if (quemPede === alvo) return (await colaboradoresDaAgendaCs([alvo])).length > 0;
  const { data } = await supabaseAdmin.rpc("is_manager", { _user_id: quemPede });
  return !!data && (await colaboradoresDaAgendaCs([alvo])).length > 0;
}

export async function registrarLogDaAgenda(l: {
  userId: string;
  email: string | null;
  fonte: "delegacao" | "oauth" | "ics" | "nenhuma";
  status: "ok" | "erro" | "provisorio";
  origem: OrigemSync;
  eventos?: number;
  privados?: number;
  vinculados?: number;
  substituidos?: number;
  removidos?: number;
  erro?: string | null;
  inicio: number;
}) {
  await supabaseAdmin.from("google_agenda_sync_logs" as never).insert({
    user_id: l.userId,
    email: l.email,
    fonte: l.fonte,
    status: l.status,
    origem: l.origem,
    eventos: l.eventos ?? 0,
    privados: l.privados ?? 0,
    vinculados: l.vinculados ?? 0,
    substituidos: l.substituidos ?? 0,
    removidos: l.removidos ?? 0,
    erro: l.erro ?? null,
    iniciado_em: new Date(l.inicio).toISOString(),
    duracao_ms: Date.now() - l.inicio,
  } as never);
}

/** Lê a agenda de um colaborador pela conta de serviço e grava/atualiza os eventos. */
export async function sincronizarPelaDelegacao(
  c: Colaborador,
  de: Date,
  ate: Date,
  origem: OrigemSync,
): Promise<{ eventos: number; erro: string | null; detalhe: string | null }> {
  const inicio = Date.now();
  const { lerAgendaPelaDelegacao } = await import("@/lib/google/delegacao.server");
  try {
    const { eventos } = await lerAgendaPelaDelegacao(c.email, de, ate);
    const agora = new Date().toISOString();
    const linhas = eventos.map((e) => {
      const convidado = e.privado
        ? null
        : (e.attendees.find(
            (a) =>
              a.email !== c.email && a.email !== e.organizer_email && !ehEnderecoInterno(a.email),
          ) ??
          e.attendees.find((a) => a.email !== c.email && a.email !== e.organizer_email) ??
          null);
      return {
        event_uri: e.event_uri,
        name: e.name,
        status: e.status,
        start_time: e.start_time,
        end_time: e.end_time,
        location: e.location,
        meeting_url: e.meeting_url,
        organizer_email: e.organizer_email,
        attendees: e.attendees as never,
        invitee_email: convidado?.email ?? null,
        invitee_name: convidado?.name ?? null,
        description: e.description,
        privado: e.privado,
        raw: e.raw as never,
        provider: "google",
        user_id: c.userId,
        synced_at: agora,
      };
    });

    // O que já havia na janela (para contar os "Busy" substituídos e limpar o que sumiu).
    const { data: antes } = await supabaseAdmin
      .from("cs_calendly_events")
      .select("id, event_uri, raw")
      .eq("user_id", c.userId)
      .eq("provider", "google")
      .gte("start_time", de.toISOString())
      .lte("start_time", ate.toISOString());
    const anteriores = (antes ?? []) as Array<{ id: string; event_uri: string; raw: unknown }>;
    const daApi = (r: unknown) => (r as { fonte?: string } | null)?.fonte === "api";
    const novos = new Set(linhas.map((l) => l.event_uri));
    const substituidos = anteriores.filter((a) => novos.has(a.event_uri) && !daApi(a.raw)).length;

    for (let i = 0; i < linhas.length; i += 200) {
      const { error } = await supabaseAdmin
        .from("cs_calendly_events")
        .upsert(linhas.slice(i, i + 200) as never, { onConflict: "event_uri" });
      if (error) throw new Error(error.message);
    }

    // Sumiu da agenda: "Busy" antigo do endereço público é apagado; evento da API, cancelado.
    const sumiram = anteriores.filter((a) => !novos.has(a.event_uri));
    let removidos = 0;
    if (sumiram.length) {
      const { data: usados } = await supabaseAdmin
        .from("cs_meetings")
        .select("calendly_event_id")
        .in(
          "calendly_event_id",
          sumiram.map((s) => s.id),
        );
      const comReuniao = new Set(
        ((usados ?? []) as Array<{ calendly_event_id: string | null }>).map(
          (u) => u.calendly_event_id,
        ),
      );
      const apagar = sumiram.filter((s) => !daApi(s.raw) && !comReuniao.has(s.id)).map((s) => s.id);
      // Só evento que veio da API e sumiu foi cancelado de verdade. "Busy" antigo
      // ligado a uma reunião do CS fica como está (cancelar desfaria a reunião).
      const cancelar = sumiram.filter((s) => daApi(s.raw)).map((s) => s.id);
      for (let i = 0; i < apagar.length; i += 200)
        await supabaseAdmin
          .from("cs_calendly_events")
          .delete()
          .in("id", apagar.slice(i, i + 200));
      for (let i = 0; i < cancelar.length; i += 200)
        await supabaseAdmin
          .from("cs_calendly_events")
          .update({ status: "canceled" })
          .in("id", cancelar.slice(i, i + 200));
      removidos = apagar.length + cancelar.length;
    }

    const { count: vinculados } = await supabaseAdmin
      .from("cs_calendly_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", c.userId)
      .eq("provider", "google")
      .gte("start_time", de.toISOString())
      .lte("start_time", ate.toISOString())
      .or("client_uid.not.is.null,company_id.not.is.null" as never);

    await supabaseAdmin
      .from("cs_user_integrations")
      .upsert({ user_id: c.userId, gcal_email: c.email } as never, {
        onConflict: "user_id",
        ignoreDuplicates: true,
      });
    await supabaseAdmin
      .from("cs_user_integrations")
      .update({ gcal_email: c.email, gcal_last_sync_at: agora, gcal_last_error: null })
      .eq("user_id", c.userId);
    await registrarLogDaAgenda({
      userId: c.userId,
      email: c.email,
      fonte: "delegacao",
      status: "ok",
      origem,
      eventos: linhas.length,
      privados: linhas.filter((l) => l.privado).length,
      vinculados: vinculados ?? 0,
      substituidos,
      removidos,
      inicio,
    });
    return { eventos: linhas.length, erro: null, detalhe: null };
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    await supabaseAdmin
      .from("cs_user_integrations")
      .upsert({ user_id: c.userId, gcal_email: c.email } as never, {
        onConflict: "user_id",
        ignoreDuplicates: true,
      });
    await supabaseAdmin
      .from("cs_user_integrations")
      .update({ gcal_last_error: erro })
      .eq("user_id", c.userId);
    await registrarLogDaAgenda({
      userId: c.userId,
      email: c.email,
      fonte: "delegacao",
      status: "erro",
      origem,
      erro,
      inicio,
    });
    return { eventos: 0, erro: `${c.nome}: ${erro}`, detalhe: erro };
  }
}

export type LogDaAgenda = {
  userId: string;
  email: string | null;
  fonte: string;
  status: string;
  origem: string;
  eventos: number;
  privados: number;
  vinculados: number;
  substituidos: number;
  removidos: number;
  erro: string | null;
  em: string;
  duracaoMs: number | null;
};

/** Últimas sincronizações (as N mais recentes de cada colaborador). */
export async function ultimosLogsDaAgenda(userIds: string[] | null, porPessoa = 5) {
  let q = supabaseAdmin
    .from("google_agenda_sync_logs" as never)
    .select(
      "user_id, email, fonte, status, origem, eventos, privados, vinculados, substituidos, removidos, erro, iniciado_em, duracao_ms",
    )
    .order("iniciado_em", { ascending: false })
    .limit(500);
  if (userIds?.length) q = q.in("user_id" as never, userIds as never);
  const { data } = await q;
  const porUsuario = new Map<string, LogDaAgenda[]>();
  for (const r of (data ?? []) as Array<Record<string, unknown>>) {
    const id = String(r.user_id);
    const l = porUsuario.get(id) ?? [];
    if (l.length >= porPessoa) continue;
    l.push({
      userId: id,
      email: (r.email as string | null) ?? null,
      fonte: String(r.fonte),
      status: String(r.status),
      origem: String(r.origem),
      eventos: Number(r.eventos ?? 0),
      privados: Number(r.privados ?? 0),
      vinculados: Number(r.vinculados ?? 0),
      substituidos: Number(r.substituidos ?? 0),
      removidos: Number(r.removidos ?? 0),
      erro: (r.erro as string | null) ?? null,
      em: String(r.iniciado_em),
      duracaoMs: (r.duracao_ms as number | null) ?? null,
    });
    porUsuario.set(id, l);
  }
  return porUsuario;
}
