/*
 * Para quem a resposta do e-mail de campanha vai.
 *
 * "fixo" (padrão): o endereço da campanha. Se estiver vazio, vale
 * RESPONDER_PARA_PADRAO. Se o texto usa {{executivo}} e achamos um executivo
 * com WhatsApp cadastrado, a resposta vai para o e-mail dele.
 *
 * "executivo": e-mail do dono da empresa (contato → empresa → owner_user_id
 * → profiles.email). Sem dono ou sem e-mail, cai no endereço fixo.
 *
 * "pessoa": e-mail de um usuário do Compass escolhido na campanha, lido na
 * hora do envio. Sem e-mail, cai no endereço fixo.
 *
 * O remetente (From) não entra aqui.
 */

export const RESPONDER_PARA_PADRAO = "marketing@grougp.com.br";

export type ModoResponderPara = "fixo" | "executivo" | "pessoa";

export function modoResponderPara(valor: string | null | undefined): ModoResponderPara {
  if (valor === "executivo" || valor === "pessoa") return valor;
  return "fixo";
}

/** E-mail usável. Vazio ou sem @ não serve. */
export function donoResolvido(email: string | null | undefined): string | null {
  const e = email?.trim() ?? "";
  if (!e || !e.includes("@") || /\s/.test(e)) return null;
  return e;
}

/** Endereço fixo da campanha, ou o padrão global quando a campanha não tem um. */
export function enderecoFixo(fixo: string | null | undefined): string {
  return donoResolvido(fixo) ?? RESPONDER_PARA_PADRAO;
}

export function replyToDoDestinatario(opts: {
  modo?: string | null;
  fixo?: string | null;
  emailDoDono?: string | null;
  emailDaPessoa?: string | null;
  usaVariavelExecutivo?: boolean;
  emailDaVariavelExecutivo?: string | null;
}): string {
  const fixo = enderecoFixo(opts.fixo);
  const modo = modoResponderPara(opts.modo);
  if (modo === "executivo") return donoResolvido(opts.emailDoDono) ?? fixo;
  if (modo === "pessoa") return donoResolvido(opts.emailDaPessoa) ?? fixo;
  if (opts.usaVariavelExecutivo && opts.emailDaVariavelExecutivo)
    return opts.emailDaVariavelExecutivo;
  return fixo;
}
