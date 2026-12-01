import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  ehEmailDeLista,
  ehEnderecoInterno,
  htmlVazio,
  lerConvite,
  textoDoConvite,
} from "@/lib/cs/email-entrada";
import { getCalendlyMe, listCalendlyEvents } from "@/lib/cs/calendly.server";

export type CsAccess = { isManager: boolean; inCs: boolean };

/** Slugs dos times que habilitam o módulo CS (o padrão "cs" e os criados pela gestão). */
async function csTeamSlugs(): Promise<Set<string>> {
  const { data } = await supabaseAdmin
    .from("teams")
    .select("slug")
    .eq("modulo", "cs")
    .eq("ativo", true);
  const set = new Set((data ?? []).map((t) => t.slug as string));
  set.add("cs");
  return set;
}

/** Gestor/super admin ou membro do time de CS. */
export async function assertCsAccess(userId: string): Promise<CsAccess> {
  const [{ data: roles }, { data: teams }, csSlugs] = await Promise.all([
    supabaseAdmin.from("user_roles").select("role").eq("user_id", userId),
    supabaseAdmin.from("user_teams").select("team").eq("user_id", userId),
    csTeamSlugs(),
  ]);
  const roleList = (roles ?? []).map((r) => r.role as string);
  const isManager = roleList.includes("super_admin") || roleList.includes("gestao");
  const inCs = (teams ?? []).some((t) => csSlugs.has(t.team as string));
  // executivo comercial entra para vincular a própria agenda (convites do SDR)
  const isExecutivo = roleList.includes("executivo");
  if (!isManager && !inCs && !isExecutivo)
    throw new Error("Acesso restrito ao time de Customer Success");
  return { isManager, inCs };
}

export type IntegrationStatus = {
  userId: string;
  name: string;
  email: string | null;
  calendlyConnected: boolean;
  calendlyName: string | null;
  calendlyEmail: string | null;
  calendlyLastSyncAt: string | null;
  calendlyLastError: string | null;
  gcalConnected: boolean;
  gcalEmail: string | null;
  gcalLastSyncAt: string | null;
  gcalLastError: string | null;
  /** De onde vem a Google Agenda: conta de serviço do Workspace, iCal ou nada. */
  gcalFonte: "workspace" | "ical" | null;
  mailbox: string | null;
  meetingUrl: string | null;
};

/** Status das integrações (nunca devolve tokens). */
export async function listIntegrationStatus(userIds?: string[]): Promise<IntegrationStatus[]> {
  let q = supabaseAdmin
    .from("cs_user_integrations")
    .select(
      "user_id, calendly_user_uri, calendly_name, calendly_email, calendly_last_sync_at, calendly_last_error, email_address, gcal_ics_url, gcal_email, gcal_last_sync_at, gcal_last_error, meeting_url",
    );
  if (userIds?.length) q = q.in("user_id", userIds);
  const { chaveDaDelegacao } = await import("@/lib/google/delegacao.server");
  const { colaboradoresDaAgendaCs } = await import("@/lib/cs/agenda-delegacao.server");
  const [{ data: rows, error }, { data: profiles }, colaboradores] = await Promise.all([
    q,
    supabaseAdmin.from("profiles").select("id, full_name, email"),
    chaveDaDelegacao() ? colaboradoresDaAgendaCs(userIds ?? null) : Promise.resolve([]),
  ]);
  if (error) throw new Error(error.message);
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const peloWorkspace = new Set(colaboradores.map((c) => c.userId));
  return (rows ?? []).map((r) => {
    const p = profileById.get(r.user_id);
    const workspace = peloWorkspace.has(r.user_id);
    return {
      userId: r.user_id,
      name: p?.full_name || p?.email || r.user_id,
      email: p?.email ?? null,
      calendlyConnected: !!r.calendly_user_uri,
      calendlyName: r.calendly_name,
      calendlyEmail: r.calendly_email,
      calendlyLastSyncAt: r.calendly_last_sync_at,
      calendlyLastError: r.calendly_last_error,
      gcalConnected: workspace || !!r.gcal_ics_url,
      gcalFonte: workspace ? "workspace" : r.gcal_ics_url ? "ical" : null,
      gcalEmail: r.gcal_email,
      gcalLastSyncAt: r.gcal_last_sync_at,
      gcalLastError: r.gcal_last_error,
      mailbox: r.email_address,
      meetingUrl: (r as { meeting_url?: string | null }).meeting_url ?? null,
    };
  });
}

/** Pessoas elegíveis do CS (time cs, gestão ou super admin) para o gestor vincular agendas. */
export async function listCsTeamUsers(): Promise<
  Array<{ userId: string; name: string; email: string | null }>
> {
  const [{ data: teams }, { data: roles }, { data: profiles }, csSlugs] = await Promise.all([
    supabaseAdmin.from("user_teams").select("user_id, team"),
    supabaseAdmin.from("user_roles").select("user_id, role"),
    supabaseAdmin.from("profiles").select("id, full_name, email"),
    csTeamSlugs(),
  ]);
  const ids = new Set(
    (teams ?? []).filter((t) => csSlugs.has(t.team as string)).map((t) => t.user_id),
  );
  for (const r of roles ?? [])
    if (r.role === "super_admin" || r.role === "gestao" || r.role === "executivo")
      ids.add(r.user_id);
  return (profiles ?? [])
    .filter((p) => ids.has(p.id))
    .map((p) => ({ userId: p.id, name: p.full_name || p.email || p.id, email: p.email }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Valida o token pessoal e salva a conexão do usuário. */
export async function connectCalendly(userId: string, token: string) {
  const me = await getCalendlyMe(token);
  const { error } = await supabaseAdmin.from("cs_user_integrations").upsert(
    {
      user_id: userId,
      calendly_token: token,
      calendly_user_uri: me.uri,
      calendly_org_uri: me.organization,
      calendly_name: me.name,
      calendly_email: me.email,
      calendly_connected_at: new Date().toISOString(),
      calendly_last_error: null,
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(error.message);
  return { name: me.name, email: me.email };
}

export async function disconnectCalendly(userId: string) {
  const { error } = await supabaseAdmin
    .from("cs_user_integrations")
    .update({
      calendly_token: null,
      calendly_user_uri: null,
      calendly_org_uri: null,
      calendly_name: null,
      calendly_email: null,
      calendly_connected_at: null,
      calendly_last_sync_at: null,
      calendly_last_error: null,
    })
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  await supabaseAdmin.from("cs_calendly_events").delete().eq("user_id", userId);
  return { ok: true };
}

export async function saveMailbox(userId: string, mailbox: string | null) {
  const { error } = await supabaseAdmin.from("cs_user_integrations").upsert(
    {
      user_id: userId,
      email_address: mailbox,
      email_connected_at: mailbox ? new Date().toISOString() : null,
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(error.message);
  return { ok: true };
}

/** Sincroniza a agenda de um ou de todos os usuários conectados. */
export async function syncCalendly(userIds: string[] | null, days = 120, pastDays = 365) {
  let q = supabaseAdmin
    .from("cs_user_integrations")
    .select("user_id, calendly_token, calendly_user_uri")
    .not("calendly_token", "is", null);
  if (userIds?.length) q = q.in("user_id", userIds);
  const { data: rows, error } = await q;
  if (error) throw new Error(error.message);

  const minStart = new Date(Date.now() - pastDays * 86400000).toISOString();
  const maxStart = new Date(Date.now() + days * 86400000).toISOString();
  let events = 0;
  const failures: string[] = [];

  for (const row of rows ?? []) {
    if (!row.calendly_token || !row.calendly_user_uri) continue;
    try {
      const list = await listCalendlyEvents(
        row.calendly_token,
        row.calendly_user_uri,
        minStart,
        maxStart,
      );
      if (list.length) {
        const { error: upErr } = await supabaseAdmin.from("cs_calendly_events").upsert(
          list.map((e) => ({
            ...e,
            raw: e.raw as never,
            user_id: row.user_id,
            synced_at: new Date().toISOString(),
          })),
          { onConflict: "event_uri" },
        );
        if (upErr) throw new Error(upErr.message);
      }
      events += list.length;
      await supabaseAdmin
        .from("cs_user_integrations")
        .update({ calendly_last_sync_at: new Date().toISOString(), calendly_last_error: null })
        .eq("user_id", row.user_id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Erro desconhecido";
      failures.push(msg);
      await supabaseAdmin
        .from("cs_user_integrations")
        .update({ calendly_last_error: msg })
        .eq("user_id", row.user_id);
    }
  }

  return { users: (rows ?? []).length, events, failures };
}

/** Token da URL pública de recebimento de e-mails redirecionados. */
export async function getInboundToken(create = true): Promise<string> {
  const { data } = await supabaseAdmin
    .from("cs_settings")
    .select("value")
    .eq("key", "email_inbound")
    .maybeSingle();
  const current = (data?.value as { token?: string } | null)?.token;
  if (current) return current;
  if (!create) return "";
  return rotateInboundToken();
}

export async function rotateInboundToken(): Promise<string> {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const { error } = await supabaseAdmin
    .from("cs_settings")
    .upsert({ key: "email_inbound", value: { token } }, { onConflict: "key" });
  if (error) throw new Error(error.message);
  return token;
}

export type InboundEmail = {
  messageId?: string | null;
  from?: string | null;
  fromName?: string | null;
  to?: string[] | null;
  cc?: string[] | null;
  subject?: string | null;
  text?: string | null;
  html?: string | null;
  receivedAt?: string | null;
  mailbox?: string | null;
  /** Para juntar a conversa (cabeçalhos In-Reply-To e References). */
  inReplyTo?: string | null;
  references?: string[] | null;
  /** Só nomes dos anexos (o conteúdo fica no e-mail original). */
  anexos?: string[] | null;
  /** Conteúdo do anexo text/calendar (convite do Outlook, que costuma vir sem corpo). */
  convite?: string | null;
  /** Cabeçalho List-Unsubscribe/List-Id/Precedence: e-mail de lista não liga a cliente. */
  lista?: { listUnsubscribe?: string | null; listId?: string | null; precedence?: string | null };
};

function emailDomain(address: string | null | undefined): string | null {
  if (!address) return null;
  const at = address.lastIndexOf("@");
  return at === -1 ? null : address.slice(at + 1).toLowerCase();
}

const FREE_MAIL = ["gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "icloud.com"];

/** Cliente dono de um endereço: contato exato, senão domínio corporativo. */
export async function clientForAddress(address: string | null): Promise<string | null> {
  if (!address) return null;
  // Endereço da própria Grou nunca é de cliente (havia uma ficha "Grou" com contato interno).
  if (ehEnderecoInterno(address)) return null;
  const { data: contact } = await supabaseAdmin
    .from("cs_contacts")
    .select("client_uid")
    .ilike("email", address)
    .limit(1);
  if (contact?.[0]?.client_uid) return contact[0].client_uid;
  const domain = emailDomain(address);
  if (!domain || FREE_MAIL.includes(domain)) return null;
  const { data: byDomain } = await supabaseAdmin
    .from("cs_contacts")
    .select("client_uid")
    .ilike("email", `%@${domain}`)
    .limit(1);
  return byDomain?.[0]?.client_uid ?? null;
}

/**
 * Grava um e-mail redirecionado e tenta vincular ao cliente e ao responsável.
 * Se o remetente é uma caixa vinculada do time, o e-mail é um ENVIO
 * (direction = outbound) e o cliente é procurado nos destinatários — é essa
 * linha que serve de evidência para concluir tarefas de e-mail.
 */
export async function storeInboundEmail(payload: InboundEmail) {
  const from = (payload.from ?? "").toLowerCase().trim() || null;
  const to = (payload.to ?? []).map((t) => t.toLowerCase().trim()).filter(Boolean);
  const cc = (payload.cc ?? []).map((c) => c.toLowerCase().trim()).filter(Boolean);

  const { data: teamBoxes } = await supabaseAdmin
    .from("cs_user_integrations")
    .select("user_id, email_address")
    .not("email_address", "is", null);
  const boxOwner = new Map(
    (teamBoxes ?? []).map((b) => [String(b.email_address).toLowerCase(), b.user_id] as const),
  );
  const outbound = !!from && boxOwner.has(from);
  const mailbox =
    (outbound
      ? from
      : (payload.mailbox ?? to.find((t) => boxOwner.has(t)) ?? to[0] ?? null)
    )?.toLowerCase() ?? null;

  let clientUid: string | null = null;
  if (payload.lista && ehEmailDeLista(payload.lista)) {
    // Newsletter/divulgação: fica só na caixa da pessoa, não vira e-mail "de cliente".
  } else if (outbound) {
    for (const addr of [...to, ...cc]) {
      if (boxOwner.has(addr)) continue;
      clientUid = await clientForAddress(addr);
      if (clientUid) break;
    }
  } else {
    clientUid = await clientForAddress(from);
  }

  let ownerUserId: string | null = mailbox ? (boxOwner.get(mailbox) ?? null) : null;
  if (!ownerUserId && clientUid) {
    const { data: client } = await supabaseAdmin
      .from("cs_clients")
      .select("cs_responsavel_id")
      .eq("client_uid", clientUid)
      .maybeSingle();
    ownerUserId = client?.cs_responsavel_id ?? null;
  }

  const convite = lerConvite(payload.convite);
  const semCorpo = !(payload.text ?? "").trim() && htmlVazio(payload.html);
  const text = semCorpo && convite ? textoDoConvite(convite) : (payload.text ?? null);
  const snippet = (text ?? payload.html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 280);

  const { error } = await supabaseAdmin.from("cs_emails").upsert(
    {
      // Alguns servidores (CipNet) mandam "<>": não serve de chave, senão um e-mail sobrescreve o outro.
      message_id:
        (payload.messageId && payload.messageId.replace(/[<>\s]/g, "").length > 3
          ? payload.messageId
          : null) ??
        `${from ?? "?"}-${payload.receivedAt ?? Date.now()}-${(payload.subject ?? "").slice(0, 60)}`,
      direction: outbound ? "outbound" : "inbound",
      from_email: from,
      from_name: payload.fromName ?? null,
      to_emails: to,
      cc_emails: cc,
      subject: payload.subject ?? null,
      snippet,
      body_text: text,
      body_html: payload.html ?? null,
      received_at: payload.receivedAt ?? new Date().toISOString(),
      client_uid: clientUid,
      owner_user_id: ownerUserId,
      mailbox,
      in_reply_to: payload.inReplyTo?.trim() || null,
      referencias: payload.references?.length ? payload.references : null,
      anexos: payload.anexos?.length ? payload.anexos.map((nome) => ({ nome })) : null,
      convite,
      raw: { ...payload, convite: undefined } as never,
    } as never,
    { onConflict: "message_id" },
  );
  if (error) throw new Error(error.message);
  return { ok: true, clientUid, ownerUserId, direction: outbound ? "outbound" : "inbound" };
}

// ---------------------------------------------------------------------------
// Google Agenda por usuário (endereço iCal privado)
// ---------------------------------------------------------------------------

export async function connectGoogleCalendar(userId: string, icsUrl: string) {
  const { validateIcsUrl, emailFromIcsUrl, fetchGoogleCalendar } =
    await import("@/lib/cs/gcal.server");
  const url = validateIcsUrl(icsUrl);
  // valida baixando uma vez
  await fetchGoogleCalendar(url, new Date(Date.now() - 86400000), new Date(Date.now() + 86400000));
  const email = emailFromIcsUrl(url);
  const { error } = await supabaseAdmin.from("cs_user_integrations").upsert(
    {
      user_id: userId,
      gcal_ics_url: url,
      gcal_email: email,
      gcal_connected_at: new Date().toISOString(),
      gcal_last_error: null,
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(error.message);
  return { email };
}

export async function disconnectGoogleCalendar(userId: string) {
  const { error } = await supabaseAdmin
    .from("cs_user_integrations")
    .update({
      gcal_ics_url: null,
      gcal_email: null,
      gcal_connected_at: null,
      gcal_last_sync_at: null,
      gcal_last_error: null,
    })
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  await supabaseAdmin
    .from("cs_calendly_events")
    .delete()
    .eq("user_id", userId)
    .eq("provider", "google");
  return { ok: true };
}

/**
 * Google Agenda → cs_calendly_events (provider google).
 *
 * Time de CS (colaboradores autorizados, e-mail corporativo): conta de serviço
 * do Workspace com delegação em todo o domínio, fonte principal e única — erro
 * do Google fica registrado e visível, sem voltar para o endereço público.
 * Sem a chave configurada, o CS segue provisoriamente pela fonte antiga
 * (conexão própria ou endereço iCal), com aviso no log.
 * Demais pessoas (executivos que ligaram a agenda para os convites do SDR):
 * conexão própria (OAuth) → endereço iCal, como antes.
 */
export async function syncGoogleCalendars(
  userIds: string[] | null,
  days = 60,
  pastDays = 120,
  origem: "automatica" | "manual" = "automatica",
) {
  const { fetchGoogleCalendar } = await import("@/lib/cs/gcal.server");
  const { lerEventosDoGoogle } = await import("@/lib/google/agenda.server");
  const { chaveDaDelegacao } = await import("@/lib/google/delegacao.server");
  const { colaboradoresDaAgendaCs, sincronizarPelaDelegacao, registrarLogDaAgenda } =
    await import("@/lib/cs/agenda-delegacao.server");

  const from = new Date(Date.now() - pastDays * 86400000);
  const to = new Date(Date.now() + days * 86400000);
  let events = 0;
  const failures: string[] = [];

  const delegacao = !!chaveDaDelegacao();
  const colaboradores = await colaboradoresDaAgendaCs(userIds);
  const peloWorkspace = new Set<string>();
  if (delegacao) {
    for (const c of colaboradores) {
      peloWorkspace.add(c.userId);
      const r = await sincronizarPelaDelegacao(c, from, to, origem);
      events += r.eventos;
      if (r.erro) failures.push(r.erro);
    }
  }
  const doCs = new Set(colaboradores.map((c) => c.userId));

  let q = supabaseAdmin
    .from("cs_user_integrations")
    .select("user_id, gcal_ics_url, gcal_email")
    .not("gcal_ics_url", "is", null);
  if (userIds?.length) q = q.in("user_id", userIds);
  const { data: icsRows, error } = await q;
  if (error) throw new Error(error.message);
  let qo = supabaseAdmin.from("google_agenda_contas" as never).select("user_id");
  if (userIds?.length) qo = qo.in("user_id", userIds);
  const { data: oauthRows } = await qo;
  const comOauth = new Set(((oauthRows ?? []) as Array<{ user_id: string }>).map((r) => r.user_id));

  const vistos = new Set<string>(peloWorkspace);
  const rows: Array<{ user_id: string; gcal_ics_url: string | null; gcal_email: string | null }> =
    [];
  for (const r of [
    ...(icsRows ?? []),
    ...[...comOauth].map((user_id) => ({
      user_id,
      gcal_ics_url: null as string | null,
      gcal_email: null as string | null,
    })),
  ]) {
    if (vistos.has(r.user_id)) continue;
    vistos.add(r.user_id);
    rows.push(r);
  }

  for (const row of rows) {
    const inicio = Date.now();
    const provisorio = doCs.has(row.user_id);
    try {
      const pelaApi = comOauth.has(row.user_id)
        ? await lerEventosDoGoogle(supabaseAdmin as never, row.user_id, from, to)
        : null;
      if (!pelaApi && !row.gcal_ics_url) continue;
      const list = pelaApi
        ? pelaApi.eventos
        : await fetchGoogleCalendar(row.gcal_ics_url as string, from, to);
      if (pelaApi?.email && !row.gcal_email) row.gcal_email = pelaApi.email;
      const me = row.gcal_email?.toLowerCase() ?? null;
      const prepared = list.map((e) => {
        // convidado "principal": primeiro que não é o próprio analista nem organizador interno
        const guest =
          e.attendees.find((a) => a.email !== me && a.email !== e.organizer_email) ?? null;
        return {
          ...e,
          provider: "google",
          invitee_email: guest?.email ?? null,
          invitee_name: guest?.name ?? null,
          attendees: e.attendees as never,
          raw: e.raw as never,
          user_id: row.user_id,
          synced_at: new Date().toISOString(),
        };
      });
      for (let i = 0; i < prepared.length; i += 200) {
        const { error: upErr } = await supabaseAdmin
          .from("cs_calendly_events")
          .upsert(prepared.slice(i, i + 200) as never, { onConflict: "event_uri" });
        if (upErr) throw new Error(upErr.message);
      }
      // eventos que sumiram da agenda (apagados) na janela: marca cancelados
      const keep = new Set(prepared.map((p) => p.event_uri));
      const { data: existing } = await supabaseAdmin
        .from("cs_calendly_events")
        .select("id, event_uri")
        .eq("user_id", row.user_id)
        .eq("provider", "google")
        .gte("start_time", from.toISOString())
        .lte("start_time", to.toISOString());
      const gone = (existing ?? []).filter((x) => !keep.has(x.event_uri)).map((x) => x.id);
      if (gone.length)
        await supabaseAdmin
          .from("cs_calendly_events")
          .update({ status: "canceled" })
          .in("id", gone);
      events += prepared.length;
      if (pelaApi && !row.gcal_ics_url)
        await supabaseAdmin
          .from("cs_user_integrations")
          .upsert({ user_id: row.user_id, gcal_email: row.gcal_email } as never, {
            onConflict: "user_id",
            ignoreDuplicates: true,
          });
      const publico = !pelaApi && /\/public\/basic\.ics/i.test(String(row.gcal_ics_url ?? ""));
      const aviso = provisorio
        ? "Delegação do Google Workspace não configurada (GOOGLE_SERVICE_ACCOUNT_JSON): agenda lida provisoriamente pela fonte antiga."
        : null;
      await supabaseAdmin
        .from("cs_user_integrations")
        .update({
          gcal_last_sync_at: new Date().toISOString(),
          // Endereço público sincroniza, mas só traz "Busy": avisa para trocar.
          // O aviso de fonte provisória fica no log; aqui só o que impede ver a agenda.
          gcal_last_error: publico
            ? `Agenda ligada pelo endereço público: os eventos chegam só como “Busy”.${aviso ? ` ${aviso}` : " Conecte a conta Google (na Agenda ou em Integrações) para ver título e convidados."}`
            : null,
        })
        .eq("user_id", row.user_id);
      if (provisorio)
        await registrarLogDaAgenda({
          userId: row.user_id,
          email: me,
          fonte: pelaApi ? "oauth" : "ics",
          status: "provisorio",
          origem,
          eventos: prepared.length,
          erro: aviso,
          inicio,
        });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Erro desconhecido";
      failures.push(msg);
      await supabaseAdmin
        .from("cs_user_integrations")
        .update({ gcal_last_error: msg })
        .eq("user_id", row.user_id);
      if (provisorio)
        await registrarLogDaAgenda({
          userId: row.user_id,
          email: row.gcal_email,
          fonte: comOauth.has(row.user_id) ? "oauth" : "ics",
          status: "erro",
          origem,
          erro: msg,
          inicio,
        });
    }
  }
  return { users: peloWorkspace.size + rows.length, events, failures };
}

/** Calendly + Google Agenda e, em seguida, liquida as reuniões já terminadas. */
export async function syncAgendas(
  userIds: string[] | null,
  origem: "automatica" | "manual" = "automatica",
) {
  const [c, g] = await Promise.all([
    syncCalendly(userIds),
    syncGoogleCalendars(userIds, 60, 120, origem),
  ]);
  const { data: settled } = await supabaseAdmin.rpc("cs_settle_meetings");
  return {
    users: c.users + g.users,
    events: c.events + g.events,
    failures: [...c.failures, ...g.failures],
    settled: Number(settled ?? 0),
  };
}
