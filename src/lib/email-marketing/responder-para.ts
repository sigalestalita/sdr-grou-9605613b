/*
 * Para quem a resposta do e-mail de campanha vai.
 *
 * "fixo" (padrão, inclusive quando a coluna ainda não existe): o comportamento
 * de hoje. O endereço é o "responder para" da campanha. Se o texto usa
 * {{executivo}}, e achamos um executivo com WhatsApp cadastrado, a resposta
 * vai para o e-mail dele — isso não muda.
 *
 * "executivo": na hora do envio, cada destinatário responde para o e-mail de
 * quem é dono da empresa dele (contato → empresa → owner_user_id → profiles.email).
 * Sem dono ou sem e-mail, cai no endereço fixo da campanha. O remetente
 * (From) não entra aqui.
 */

export type ModoResponderPara = "fixo" | "executivo";

export function modoResponderPara(valor: string | null | undefined): ModoResponderPara {
  return valor === "executivo" ? "executivo" : "fixo";
}

/** E-mail usável de um dono de empresa. Vazio ou sem @ não serve. */
export function donoResolvido(email: string | null | undefined): string | null {
  const e = email?.trim() ?? "";
  if (!e || !e.includes("@") || /\s/.test(e)) return null;
  return e;
}

export function replyToDoDestinatario(opts: {
  modo?: string | null;
  fixo?: string | null;
  emailDoDono?: string | null;
  usaVariavelExecutivo?: boolean;
  emailDaVariavelExecutivo?: string | null;
}): string | null {
  if (modoResponderPara(opts.modo) === "executivo") {
    return donoResolvido(opts.emailDoDono) ?? opts.fixo ?? null;
  }
  if (opts.usaVariavelExecutivo && opts.emailDaVariavelExecutivo) {
    return opts.emailDaVariavelExecutivo;
  }
  return opts.fixo ?? null;
}
