import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  ehEmailDeLista,
  emailEhRuido,
  ehEnderecoInterno,
  htmlVazio,
  lerConvite,
  textoDoConvite,
} from "@/lib/cs/email-entrada";
import { getCalendlyMe, listCalendlyEvents } from "@/lib/cs/calendly.server";
import {
  eventoVeioDaApi,
  fonteDaSincronizacao,
  gravarEventoDoIcal,
  tituloDeOcupado,
} from "@/lib/cs/agenda-fonte";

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
  /** De onde vem a Google Agenda: conta de serviço do Workspace, conta da pessoa, iCal ou nada. */
  gcalFonte: "workspace" | "oauth" | "ical" | null;
  /** A pessoa conectou a própria conta Google (reserva quando a delegação falha). */
  gcalOauth: boolean;
  /** Tem endereço iCal colado, público ou secreto. A URL não sai daqui. */
  gcalIcal: boolean;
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
  let qo = supabaseAdmin.from("google_agenda_contas" as never).select("user_id");
  if (userIds?.length) qo = qo.in("user_id", userIds);
  const [{ data: rows, error }, { data: profiles }, colaboradores, { data: oauthRows }] =
    await Promise.all([
      q,
      supabaseAdmin.from("profiles").select("id, full_name, email"),
      chaveDaDelegacao() ? colaboradoresDaAgendaCs(userIds ?? null) : Promise.resolve([]),
      qo,
    ]);
  if (error) throw new Error(error.message);
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const peloWorkspace = new Set(colaboradores.map((c) => c.userId));
  const comOauth = new Set(((oauthRows ?? []) as Array<{ user_id: string }>).map((r) => r.user_id));
  return (rows ?? []).map((r) => {
    const p = profileById.get(r.user_id);
    const workspace = peloWorkspace.has(r.user_id);
    const oauth = comOauth.has(r.user_id);
    const ical = !!r.gcal_ics_url;
    return {
      userId: r.user_id,
      name: p?.full_name || p?.email || r.user_id,
      email: p?.email ?? null,
      calendlyConnected: !!r.calendly_user_uri,
      calendlyName: r.calendly_name,
      calendlyEmail: r.calendly_email,
      calendlyLastSyncAt: r.calendly_last_sync_at,
      calendlyLastError: r.calendly_last_error,
      gcalConnected: workspace || oauth || ical,
      // Workspace continua sendo a fonte prevista. A conta da pessoa aparece
      // quando não há delegação configurada para ela.
      gcalFonte: workspace ? "workspace" : oauth ? "oauth" : ical ? "ical" : null,
      gcalOauth: oauth,
      gcalIcal: ical,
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

const FREE_MAIL = [
  "gmail.com",
  "hotmail.com",
  "outlook.com",
  "yahoo.com",
  "icloud.com",
  "live.com",
  "msn.com",
  "yahoo.com.br",
  "hotmail.com.br",
  "outlook.com.br",
  "bol.com.br",
  "uol.com.br",
  "terra.com.br",
  "ig.com.br",
];

/**
 * Empresa e contato do CRM de um endereço (14/12/2026): contato com esse
 * e-mail; senão empresa com esse domínio (companies.dominio); senão empresa de
 * um contato do mesmo domínio. Webmail e endereços da Grou não ligam por
 * domínio. É o que põe o e-mail na linha do tempo da empresa, cliente ou não.
 */
export async function empresaDoEndereco(
  address: string | null,
): Promise<{ companyId: string; contactId: string | null } | null> {
  if (!address || ehEnderecoInterno(address)) return null;
  const email = address.toLowerCase().trim();
  const { data: porEmail } = await supabaseAdmin
    .from("contacts")
    .select("id, company_id")
    .or(`email.ilike.${email.replace(/[,()]/g, "")},emails.cs.{${email.replace(/[,(){}"]/g, "")}}`)
    .is("absorvido_por", null)
    .not("company_id", "is", null)
    .limit(1);
  const c = (porEmail ?? [])[0] as { id: string; company_id: string } | undefined;
  if (c) return { companyId: c.company_id, contactId: c.id };
  const domain = emailDomain(email);
  if (!domain || FREE_MAIL.includes(domain)) return null;
  const { data: porDominio } = await supabaseAdmin
    .from("companies")
    .select("id")
    .eq("dominio", domain)
    .is("absorvido_por", null)
    .limit(1);
  const e = (porDominio ?? [])[0] as { id: string } | undefined;
  if (e) return { companyId: e.id, contactId: null };
  const { data: mesmoDominio } = await supabaseAdmin
    .from("contacts")
    .select("company_id")
    .ilike("email", `%@${domain}`)
    .is("absorvido_por", null)
    .not("company_id", "is", null)
    .limit(1);
  const d = (mesmoDominio ?? [])[0] as { company_id: string } | undefined;
  return d ? { companyId: d.company_id, contactId: null } : null;
}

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
/** Cliente do CS ligado à empresa do CRM (cs_clients.company_id ou companies.uid). */
export async function clienteDaEmpresa(companyId: string): Promise<string | null> {
  const { data: direto } = await supabaseAdmin
    .from("cs_clients")
    .select("client_uid")
    .eq("company_id", companyId)
    .limit(1);
  const d = (direto ?? [])[0] as { client_uid: string } | undefined;
  if (d) return d.client_uid;
  const { data: emp } = await supabaseAdmin
    .from("companies")
    .select("uid")
    .eq("id", companyId)
    .maybeSingle();
  const uid = (emp as { uid: string | null } | null)?.uid ?? null;
  if (!uid) return null;
  const { data: cli } = await supabaseAdmin
    .from("cs_clients")
    .select("client_uid")
    .eq("client_uid", uid)
    .maybeSingle();
  return (cli as { client_uid: string } | null)?.client_uid ?? null;
}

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
  /*
   * Quem não ligou a caixa nas integrações ainda é dono do e-mail do próprio
   * perfil (@grougp.com.br). Sem isso, a cópia da CipNet de uma caixa nova
   * ia para o responsável do cliente ou ficava sem dono, e o enviado virava
   * recebido (Taís, Letícia e Mariana, 14/12/2026).
   */
  const { data: perfis } = await supabaseAdmin
    .from("profiles")
    .select("id, email")
    .ilike("email", "%@grougp.com.br");
  for (const p of (perfis ?? []) as Array<{ id: string; email: string | null }>) {
    const e = (p.email ?? "").toLowerCase();
    if (e && !boxOwner.has(e)) boxOwner.set(e, p.id);
  }
  const outbound = !!from && boxOwner.has(from);
  const mailbox =
    (outbound
      ? from
      : (payload.mailbox ?? to.find((t) => boxOwner.has(t)) ?? to[0] ?? null)
    )?.toLowerCase() ?? null;

  // Newsletter, divulgação, resposta automática e no-reply: ficam só na caixa
  // da pessoa, sem ligar a empresa/cliente e sem contar para o CS.
  const ruido =
    (payload.lista && ehEmailDeLista(payload.lista)) ||
    !!emailEhRuido({ from, subject: payload.subject, text: payload.text, html: payload.html });

  let clientUid: string | null = null;
  if (ruido) {
    // nada a ligar
  } else if (outbound) {
    for (const addr of [...to, ...cc]) {
      if (boxOwner.has(addr)) continue;
      clientUid = await clientForAddress(addr);
      if (clientUid) break;
    }
  } else {
    clientUid = await clientForAddress(from);
  }

  // Empresa/contato do CRM (também quem ainda não é cliente do CS).
  let empresa: { companyId: string; contactId: string | null } | null = null;
  if (!ruido) {
    const enderecos = outbound ? [...to, ...cc].filter((a) => !boxOwner.has(a)) : [from];
    for (const addr of enderecos) {
      empresa = await empresaDoEndereco(addr);
      if (empresa) break;
    }
    if (!empresa && clientUid) {
      const { data: doCliente } = await supabaseAdmin
        .from("companies")
        .select("id")
        .eq("uid", clientUid)
        .is("absorvido_por", null)
        .limit(1);
      const x = (doCliente ?? [])[0] as { id: string } | undefined;
      if (x) empresa = { companyId: x.id, contactId: null };
    }
    // Empresa que é cliente da carteira: o e-mail também conta para o CS.
    if (!clientUid && empresa) clientUid = await clienteDaEmpresa(empresa.companyId);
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
      company_id: empresa?.companyId ?? null,
      contact_id: empresa?.contactId ?? null,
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

const DICA_CONECTAR_GOOGLE =
  "Conecte a sua conta Google em Integrações, no cartão “Google Agenda: criar eventos”, com o e-mail @grougp.com.br. Enquanto o Workspace recusar a delegação, essa conexão é que traz a agenda.";

type EventoGravado = {
  id: string;
  event_uri: string;
  name: string | null;
  raw: unknown;
  client_uid: string | null;
  contact_id: string | null;
  company_id: string | null;
  crm_contact_id: string | null;
};

/** Eventos de Google já gravados na janela (página de 1000: o PostgREST corta aí). */
async function eventosNaJanela(userId: string, from: Date, to: Date): Promise<EventoGravado[]> {
  const out: EventoGravado[] = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const { data, error } = await supabaseAdmin
      .from("cs_calendly_events")
      .select("id, event_uri, name, raw, client_uid, contact_id, company_id, crm_contact_id")
      .eq("user_id", userId)
      .eq("provider", "google")
      .gte("start_time", from.toISOString())
      .lte("start_time", to.toISOString())
      .order("id")
      .range(offset, offset + 999);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as EventoGravado[];
    out.push(...page);
    if (page.length < 1000) break;
  }
  return out;
}

async function idsComReuniao(ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const lote = ids.slice(i, i + 200);
    const { data, error } = await supabaseAdmin
      .from("cs_meetings")
      .select("calendly_event_id")
      .in("calendly_event_id", lote);
    if (error) throw new Error(error.message);
    for (const u of (data ?? []) as Array<{ calendly_event_id: string | null }>)
      if (u.calendly_event_id) out.add(u.calendly_event_id);
  }
  return out;
}

/**
 * Google Agenda → cs_calendly_events (provider google).
 *
 * Colaborador do CS (e-mail corporativo): tenta a delegação do Workspace.
 * Se der certo, fica nela. Se o Google recusar o token ou a API, cai para a
 * conta Google da própria pessoa e, se essa falhar ou não existir, para o
 * endereço iCal. A chave configurada não pula mais essas fontes.
 * Sem a chave, o CS segue pela fonte antiga, com aviso no log (provisorio).
 * Executivo fora do CS: conta própria → iCal, como antes.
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
  const doCs = new Set(colaboradores.map((c) => c.userId));
  const delegacaoOk = new Set<string>();
  const motivoFallback = new Map<string, string>();
  if (delegacao) {
    for (const c of colaboradores) {
      const r = await sincronizarPelaDelegacao(c, from, to, origem);
      if (!r.erro) {
        delegacaoOk.add(c.userId);
        events += r.eventos;
      } else motivoFallback.set(c.userId, r.detalhe ?? r.erro);
    }
  }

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

  // Quem a delegação leu com sucesso não passa pela reserva. Falha não entra aqui.
  const vistos = new Set<string>(delegacaoOk);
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

  const reservaOk = new Set<string>();
  const erroJaExplicado = new Set<string>();
  for (const row of rows) {
    const inicio = Date.now();
    const erroDelegacao = motivoFallback.get(row.user_id) ?? null;
    const semChave = doCs.has(row.user_id) && !delegacao;
    const temOauth = comOauth.has(row.user_id);
    const registrar = semChave || !!erroDelegacao;
    try {
      let pelaApi: Awaited<ReturnType<typeof lerEventosDoGoogle>> = null;
      let erroOauth: string | null = null;
      if (temOauth) {
        try {
          pelaApi = await lerEventosDoGoogle(supabaseAdmin as never, row.user_id, from, to);
          if (!pelaApi)
            erroOauth =
              "A conexão Google da pessoa não devolveu acesso. Em Integrações, conecte de novo.";
        } catch (e) {
          erroOauth = e instanceof Error ? e.message : String(e);
          pelaApi = null;
        }
      }
      const plano = fonteDaSincronizacao({
        delegacao: erroDelegacao ? "erro" : "nao_tentada",
        oauth: pelaApi ? "ok" : temOauth ? "erro" : "ausente",
        temIcal: !!row.gcal_ics_url,
      });
      if (plano.fonte === "nenhuma") {
        if (erroOauth || erroDelegacao) {
          const msg = [erroDelegacao && `Delegação falhou: ${erroDelegacao}`, erroOauth]
            .filter(Boolean)
            .join(" ");
          await supabaseAdmin
            .from("cs_user_integrations")
            .update({
              gcal_last_error: erroDelegacao
                ? `${erroOauth ?? erroDelegacao} ${DICA_CONECTAR_GOOGLE}`
                : (erroOauth ?? msg),
            })
            .eq("user_id", row.user_id);
          erroJaExplicado.add(row.user_id);
          if (!erroDelegacao && erroOauth) failures.push(erroOauth);
          if (registrar)
            await registrarLogDaAgenda({
              userId: row.user_id,
              email: row.gcal_email,
              fonte: temOauth ? "oauth" : "nenhuma",
              status: "erro",
              origem,
              erro: msg,
              inicio,
            });
        }
        continue;
      }

      const antes = await eventosNaJanela(row.user_id, from, to);
      const porUri = new Map(antes.map((a) => [a.event_uri, a.raw]));
      let lista = pelaApi ? pelaApi.eventos : [];
      if (!pelaApi && row.gcal_ics_url) {
        const brutos = await fetchGoogleCalendar(row.gcal_ics_url, from, to);
        lista = brutos.filter((e) =>
          gravarEventoDoIcal(
            { name: e.name, event_uri: e.event_uri },
            {
              temFonteMelhor: temOauth,
              existenteVeioDaApi: eventoVeioDaApi(porUri.get(e.event_uri)),
            },
          ),
        );
        // Conta Google existe, mas o iCal só tinha placeholder: não grava "Busy".
        if (temOauth && brutos.length > 0 && lista.length === 0) {
          const msg = `${erroOauth ? `${erroOauth} ` : ""}O endereço iCal só trouxe “Busy” e foi ignorado porque a conta Google já está conectada. ${DICA_CONECTAR_GOOGLE}`;
          if (!erroDelegacao) failures.push(msg);
          await supabaseAdmin
            .from("cs_user_integrations")
            .update({ gcal_last_error: msg })
            .eq("user_id", row.user_id);
          erroJaExplicado.add(row.user_id);
          if (registrar)
            await registrarLogDaAgenda({
              userId: row.user_id,
              email: row.gcal_email,
              fonte: "oauth",
              status: "erro",
              origem,
              erro: erroDelegacao ? `Delegação falhou: ${erroDelegacao} ${msg}` : msg,
              inicio,
            });
          continue;
        }
      }
      if (pelaApi?.email && !row.gcal_email) row.gcal_email = pelaApi.email;
      const me = row.gcal_email?.toLowerCase() ?? null;
      const prepared = lista.map((e) => {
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
      const keep = new Set(prepared.map((p) => p.event_uri));
      // Foto de antes do upsert. O que a fonte nova trouxe (mesmo event_uri)
      // já foi atualizado e não entra em sumiram.
      const sumiram = antes.filter((a) => !keep.has(a.event_uri));
      const comReuniao = sumiram.length
        ? await idsComReuniao(sumiram.map((s) => s.id))
        : new Set<string>();
      const semVinculo = (s: EventoGravado) =>
        !s.client_uid && !s.contact_id && !s.company_id && !s.crm_contact_id;
      // Conta Google respondeu: o que veio do iCal e não está mais na agenda
      // sai de verdade (senão o "Busy" e a cópia antiga ficam cancelados ao lado
      // do evento novo). O que alguém ligou a cliente ou reunião fica.
      const apagar = pelaApi
        ? sumiram
            .filter((s) => !eventoVeioDaApi(s.raw) && !comReuniao.has(s.id) && semVinculo(s))
            .map((s) => s.id)
        : [];
      const apagarIds = new Set(apagar);
      const cancelar = sumiram
        .filter((s) => {
          if (apagarIds.has(s.id)) return false;
          if (pelaApi) return eventoVeioDaApi(s.raw);
          if (comReuniao.has(s.id) && !eventoVeioDaApi(s.raw)) return false;
          if (!eventoVeioDaApi(s.raw) && tituloDeOcupado(s.name) && !semVinculo(s)) return false;
          return true;
        })
        .map((s) => s.id);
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
      events += prepared.length;
      if (pelaApi && !row.gcal_ics_url)
        await supabaseAdmin
          .from("cs_user_integrations")
          .upsert({ user_id: row.user_id, gcal_email: row.gcal_email } as never, {
            onConflict: "user_id",
            ignoreDuplicates: true,
          });
      const publico = !pelaApi && /\/public\/basic\.ics/i.test(String(row.gcal_ics_url ?? ""));
      const avisoChave = semChave
        ? "Delegação do Google Workspace não configurada (GOOGLE_SERVICE_ACCOUNT_JSON): agenda lida provisoriamente pela fonte antiga."
        : null;
      const por = pelaApi ? "conexão Google da própria pessoa" : "endereço iCal";
      const avisoReserva = erroDelegacao
        ? `Delegação do Google Workspace falhou (${erroDelegacao}). Agenda lida pela ${por}.${erroOauth ? ` A conexão Google não respondeu antes do iCal: ${erroOauth}` : ""}`
        : null;
      await supabaseAdmin
        .from("cs_user_integrations")
        .update({
          gcal_last_sync_at: new Date().toISOString(),
          // Endereço público sincroniza, mas só traz "Busy": avisa para trocar.
          // O motivo da reserva fica no log; aqui só o que impede ver a agenda.
          gcal_last_error: publico
            ? `Agenda ligada pelo endereço público: os eventos chegam só como “Busy”.${avisoChave ? ` ${avisoChave}` : " Conecte a conta Google (na Agenda ou em Integrações) para ver título e convidados."}`
            : null,
        })
        .eq("user_id", row.user_id);
      if (registrar)
        await registrarLogDaAgenda({
          userId: row.user_id,
          email: me,
          fonte: pelaApi ? "oauth" : "ics",
          status: "provisorio",
          origem,
          eventos: prepared.length,
          substituidos: antes.filter((a) => keep.has(a.event_uri) && !eventoVeioDaApi(a.raw))
            .length,
          removidos: apagar.length,
          erro: avisoReserva ?? avisoChave,
          inicio,
        });
      reservaOk.add(row.user_id);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Erro desconhecido";
      if (!erroDelegacao) failures.push(msg);
      await supabaseAdmin
        .from("cs_user_integrations")
        .update({
          gcal_last_error: erroDelegacao ? `${erroDelegacao} ${msg} ${DICA_CONECTAR_GOOGLE}` : msg,
        })
        .eq("user_id", row.user_id);
      erroJaExplicado.add(row.user_id);
      if (registrar)
        await registrarLogDaAgenda({
          userId: row.user_id,
          email: row.gcal_email,
          fonte: temOauth ? "oauth" : "ics",
          status: "erro",
          origem,
          erro: erroDelegacao
            ? `Delegação falhou: ${erroDelegacao} Reserva também falhou: ${msg}`
            : msg,
          inicio,
        });
    }
  }

  for (const [id, detalhe] of motivoFallback) {
    if (reservaOk.has(id)) continue;
    const nome = colaboradores.find((c) => c.userId === id)?.nome;
    failures.push(nome ? `${nome}: ${detalhe}` : detalhe);
    if (erroJaExplicado.has(id)) continue;
    await supabaseAdmin
      .from("cs_user_integrations")
      .update({ gcal_last_error: `${detalhe} ${DICA_CONECTAR_GOOGLE}` })
      .eq("user_id", id);
  }
  const usuarios = new Set<string>([
    ...delegacaoOk,
    ...rows.map((r) => r.user_id),
    ...motivoFallback.keys(),
  ]);
  return { users: usuarios.size, events, failures };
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
