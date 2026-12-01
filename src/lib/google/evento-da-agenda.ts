/*
 * Evento da Google Calendar API v3 (events.list) → linha da agenda do Compass.
 *
 * Regras de privacidade (agenda lida pela conta de serviço, em nome da pessoa):
 * - Evento marcado como particular/confidencial, ausência ("fora do
 *   escritório") e tempo de foco entram só como horário ocupado: sem título,
 *   descrição, local, convidados nem link, e nunca são ligados a cliente.
 * - Local de trabalho e aniversário não entram.
 * - Convite que a própria pessoa recusou não entra.
 *
 * O identificador é o mesmo do .ics (`google:<iCalUID>:<início original>`):
 * o evento que antes chegou como "Busy" pelo endereço público é atualizado,
 * não duplicado.
 */

export type EventoApi = {
  id: string;
  iCalUID?: string;
  status?: string;
  summary?: string;
  location?: string;
  description?: string;
  hangoutLink?: string;
  htmlLink?: string;
  visibility?: string;
  eventType?: string;
  transparency?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
  originalStartTime?: { dateTime?: string; date?: string };
  recurringEventId?: string;
  organizer?: { email?: string; displayName?: string; self?: boolean };
  creator?: { email?: string };
  attendees?: Array<{
    email?: string;
    displayName?: string;
    responseStatus?: string;
    self?: boolean;
    organizer?: boolean;
    resource?: boolean;
  }>;
  conferenceData?: { entryPoints?: Array<{ entryPointType?: string; uri?: string }> };
};

export type EventoDaAgenda = {
  event_uri: string;
  name: string | null;
  status: string | null;
  start_time: string;
  end_time: string | null;
  location: string | null;
  meeting_url: string | null;
  organizer_email: string | null;
  attendees: Array<{ email: string; name: string | null; status: string | null }>;
  invitee_name: string | null;
  invitee_email: string | null;
  description: string | null;
  privado: boolean;
  raw: Record<string, unknown>;
};

export const TITULO_PARTICULAR = "Compromisso particular";

const TIPOS_IGNORADOS = new Set(["workingLocation", "birthday"]);
const TIPOS_SO_BLOQUEIO = new Set(["outOfOffice", "focusTime"]);

const quando = (t?: { dateTime?: string; date?: string }) =>
  t?.dateTime ? new Date(t.dateTime) : t?.date ? new Date(`${t.date}T00:00:00-03:00`) : null;

export type Classe = "ignorar" | "particular" | "profissional";

export function classificarEvento(ev: EventoApi): Classe {
  if (ev.eventType && TIPOS_IGNORADOS.has(ev.eventType)) return "ignorar";
  if ((ev.attendees ?? []).some((a) => a.self && a.responseStatus === "declined")) return "ignorar";
  if (ev.visibility === "private" || ev.visibility === "confidential") return "particular";
  if (ev.eventType && TIPOS_SO_BLOQUEIO.has(ev.eventType)) return "particular";
  return "profissional";
}

/** Descrição do Google vem em HTML simples: vira texto, sem tags, até 4 mil caracteres. */
export function descricaoEmTexto(html: string | null | undefined): string | null {
  if (!html) return null;
  const t = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return t ? t.slice(0, 4000) : null;
}

export function eventoDaApi(ev: EventoApi): EventoDaAgenda | null {
  const classe = classificarEvento(ev);
  if (classe === "ignorar") return null;
  const inicio = quando(ev.start);
  if (!inicio) return null;
  const fim = quando(ev.end);
  const original = quando(ev.originalStartTime) ?? inicio;
  const uid = ev.iCalUID ?? ev.id;
  const base = {
    event_uri: `google:${uid}:${original.toISOString()}`,
    status: ev.status === "cancelled" ? "canceled" : "active",
    start_time: inicio.toISOString(),
    end_time: fim?.toISOString() ?? null,
    invitee_name: null,
    invitee_email: null,
  };
  const rawBase = {
    uid,
    google_id: ev.id,
    recurring: !!ev.recurringEventId,
    recurrence_id: ev.recurringEventId ? original.toISOString() : null,
    fonte: "api",
    status_google: ev.status ?? null,
    dia_inteiro: !ev.start?.dateTime,
  };
  if (classe === "particular") {
    return {
      ...base,
      name: TITULO_PARTICULAR,
      location: null,
      meeting_url: null,
      organizer_email: null,
      attendees: [],
      description: null,
      privado: true,
      raw: { ...rawBase, tipo: ev.eventType ?? "default", visibilidade: ev.visibility ?? null },
    };
  }
  return {
    ...base,
    name: ev.summary ?? null,
    location: ev.location ?? null,
    meeting_url:
      ev.hangoutLink ??
      ev.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri ??
      (ev.location?.startsWith("http") ? ev.location : null) ??
      null,
    organizer_email: ev.organizer?.email?.toLowerCase() ?? null,
    attendees: (ev.attendees ?? [])
      .filter((a) => !a.resource && a.email?.includes("@"))
      .map((a) => ({
        email: a.email!.toLowerCase(),
        name: a.displayName ?? null,
        status: a.responseStatus ?? null,
      })),
    description: descricaoEmTexto(ev.description),
    privado: false,
    raw: {
      ...rawBase,
      organizador_nome: ev.organizer?.displayName ?? null,
      link_google: ev.htmlLink ?? null,
      tipo: ev.eventType ?? "default",
    },
  };
}

/** Erro do Google traduzido para quem configura (Admin Console, Cloud Console). */
export function erroDoGoogle(
  etapa: "token" | "agenda",
  status: number,
  corpo: {
    error?: string | { message?: string; errors?: Array<{ reason?: string }>; status?: string };
    error_description?: string;
  },
  email: string,
): string {
  if (etapa === "token") {
    const codigo = typeof corpo.error === "string" ? corpo.error : "";
    if (codigo === "unauthorized_client")
      return "Google recusou a delegação (unauthorized_client): no Admin Console → Controles de API → Delegação em todo o domínio, autorize o ID do cliente da conta de serviço com o escopo https://www.googleapis.com/auth/calendar.readonly.";
    if (codigo === "invalid_grant")
      return `Google recusou o acesso em nome de ${email} (invalid_grant): a conta não existe ou está suspensa no Google Workspace, ou o relógio/chave da conta de serviço é inválido.`;
    if (codigo === "invalid_client")
      return "Google não reconheceu a conta de serviço (invalid_client): a chave em GOOGLE_SERVICE_ACCOUNT_JSON foi apagada ou é de outro projeto.";
    return `Google recusou o token (${status}${codigo ? ` ${codigo}` : ""}): ${corpo.error_description ?? "sem detalhe"}`;
  }
  const e = typeof corpo.error === "object" ? corpo.error : undefined;
  const motivo = e?.errors?.[0]?.reason ?? e?.status ?? "";
  const msg = e?.message ?? "";
  if (motivo === "accessNotConfigured" || /has not been used|is disabled/i.test(msg))
    return "A Google Calendar API está desativada no projeto da conta de serviço: ative-a no Google Cloud Console (APIs e serviços).";
  if (status === 401)
    return `Google Agenda recusou a autenticação de ${email} (401): ${msg || "token inválido"}.`;
  if (status === 403)
    return `Sem permissão para ler a agenda de ${email} (403${motivo ? ` ${motivo}` : ""}): ${msg || "confira a delegação e o escopo no Admin Console"}.`;
  if (status === 404) return `A agenda principal de ${email} não foi encontrada (404).`;
  return `Google Agenda respondeu ${status}${motivo ? ` (${motivo})` : ""}${msg ? `: ${msg}` : ""}.`;
}
