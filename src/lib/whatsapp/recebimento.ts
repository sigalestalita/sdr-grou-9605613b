/**
 * O que gravar na conversa no instante em que a mensagem do lead entra.
 *
 * O contador não tem incremento atômico sem migração. A gravação só cola se
 * `unread_count` ainda for o valor lido; se outra mensagem passou na frente,
 * lê de novo. A prévia e a data só andam para a frente.
 */

export type LeituraDaConversa = {
  unread: number;
  last_message_at: string | null;
};

export type PatchDoRecebimento = {
  unread_count: number;
  status: "open" | "pending";
  last_message_at?: string;
  last_preview?: string;
};

export const TENTATIVAS_DE_INCREMENTO = 3;

export function statusAoReceber(statusAtual: string | null | undefined): "open" | "pending" {
  return statusAtual === "pending" ? "pending" : "open";
}

export function previaDaMensagem(body: string | null | undefined, type: string): string {
  return (body ?? `[${type}]`).slice(0, 200);
}

function instante(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
}

export function patchDoRecebimento(
  leitura: LeituraDaConversa,
  msg: { em: string; preview: string; status: "open" | "pending" },
): PatchDoRecebimento {
  const atual = instante(leitura.last_message_at);
  const chegando = instante(msg.em);
  const maisNova = atual == null || (chegando != null && chegando >= atual);
  return {
    unread_count: Math.max(0, leitura.unread) + 1,
    status: msg.status,
    ...(maisNova ? { last_message_at: msg.em, last_preview: msg.preview } : {}),
  };
}

/**
 * O aviso de campanha pode mudar o status e o responsável depois. Essa segunda
 * gravação não mexe em data, prévia nem não lidas — isso já foi na hora.
 */
export function complementoDepoisDoAviso(args: {
  statusInicial: "open" | "pending";
  responsavelInicial: string | null;
  statusFinal: "open" | "pending";
  responsavelFinal: string | null;
}): { status: "open" | "pending"; assigned_user_id: string | null } | null {
  if (
    args.statusFinal === args.statusInicial &&
    args.responsavelFinal === args.responsavelInicial
  ) {
    return null;
  }
  return { status: args.statusFinal, assigned_user_id: args.responsavelFinal };
}

export async function incrementarNaoLidas(opts: {
  ler: () => Promise<LeituraDaConversa>;
  gravarSe: (esperado: number, patch: PatchDoRecebimento) => Promise<boolean>;
  gravar: (patch: PatchDoRecebimento) => Promise<void>;
  preview: string;
  em: string;
  status: "open" | "pending";
}): Promise<PatchDoRecebimento> {
  for (let i = 0; i < TENTATIVAS_DE_INCREMENTO; i++) {
    const leitura = await opts.ler();
    const patch = patchDoRecebimento(leitura, opts);
    if (await opts.gravarSe(leitura.unread, patch)) return patch;
  }
  const leitura = await opts.ler();
  const patch = patchDoRecebimento(leitura, opts);
  await opts.gravar(patch);
  return patch;
}
