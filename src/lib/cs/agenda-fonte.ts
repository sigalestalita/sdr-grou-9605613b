/*
 * Qual fonte lê a Google Agenda de uma pessoa, e o que fazer com o "Busy"
 * do endereço público.
 *
 * A delegação do Workspace é tentada primeiro. Se o Google recusar (token,
 * unauthorized_client ou qualquer erro da API), a conta Google da própria
 * pessoa entra no lugar; se essa também falhar ou não existir, vale o
 * endereço iCal. Ter a chave da conta de serviço configurada não pula essas
 * duas. Delegação que deu certo continua sendo a única fonte daquela pessoa.
 */

export type FonteAgenda = "delegacao" | "oauth" | "ics" | "nenhuma";

export function tituloDeOcupado(name: string | null | undefined): boolean {
  const t = (name ?? "").trim().toLowerCase();
  return t === "busy" || t === "ocupado";
}

export function eventoVeioDaApi(raw: unknown): boolean {
  return !!raw && typeof raw === "object" && (raw as { fonte?: string }).fonte === "api";
}

/**
 * Fonte que a sincronização vai usar, já sabendo se a delegação e a conta
 * Google responderam. `reserva` é true quando a delegação foi tentada e
 * falhou — o log precisa dizer por que caiu para outra fonte.
 */
export function fonteDaSincronizacao(opts: {
  delegacao: "ok" | "erro" | "nao_tentada";
  oauth: "ok" | "erro" | "ausente";
  temIcal: boolean;
}): { fonte: FonteAgenda; reserva: boolean } {
  if (opts.delegacao === "ok") return { fonte: "delegacao", reserva: false };
  const reserva = opts.delegacao === "erro";
  if (opts.oauth === "ok") return { fonte: "oauth", reserva };
  if (opts.temIcal) return { fonte: "ics", reserva };
  return { fonte: "nenhuma", reserva: false };
}

/**
 * Evento vindo do iCal. Não grava "Busy"/"Ocupado" quando a pessoa tem uma
 * fonte melhor (conta Google), e nunca cobre um evento que já veio da API
 * com um placeholder.
 */
export function gravarEventoDoIcal(
  e: { name: string | null; event_uri: string },
  opts: { temFonteMelhor: boolean; existenteVeioDaApi: boolean },
): boolean {
  if (!tituloDeOcupado(e.name)) return true;
  if (opts.temFonteMelhor) return false;
  if (opts.existenteVeioDaApi) return false;
  return true;
}

/** "Busy" solto: sem vínculo no CRM e que a fonte nova não trouxe de novo. */
export function ocupadoSolto(
  e: {
    name: string | null;
    event_uri: string;
    raw?: unknown;
    client_uid?: string | null;
    contact_id?: string | null;
    company_id?: string | null;
    crm_contact_id?: string | null;
  },
  manter: Set<string>,
): boolean {
  if (manter.has(e.event_uri)) return false;
  if (!tituloDeOcupado(e.name)) return false;
  if (eventoVeioDaApi(e.raw)) return false;
  if (e.client_uid || e.contact_id || e.company_id || e.crm_contact_id) return false;
  return true;
}

/**
 * Na tela: esconde o placeholder quando a pessoa já tem fonte melhor
 * (conta Google, ou um evento da API no mesmo recorte). O que está ligado
 * a cliente, contato ou empresa fica, para não sumir um vínculo feito à mão.
 */
export function ocultarOcupadoNaAgenda(
  e: {
    name: string | null;
    raw?: unknown;
    client_uid?: string | null;
    contact_id?: string | null;
    company_id?: string | null;
    crm_contact_id?: string | null;
  },
  fonteMelhor: boolean,
): boolean {
  if (!fonteMelhor) return false;
  if (!tituloDeOcupado(e.name)) return false;
  if (eventoVeioDaApi(e.raw)) return false;
  if (e.client_uid || e.contact_id || e.company_id || e.crm_contact_id) return false;
  return true;
}
