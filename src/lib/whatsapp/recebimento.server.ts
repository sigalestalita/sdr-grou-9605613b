import { incrementarNaoLidas, type PatchDoRecebimento } from "./recebimento";

export { complementoDepoisDoAviso, previaDaMensagem, statusAoReceber } from "./recebimento";

/**
 * Grava data, prévia, status e não lidas logo depois da mensagem.
 *
 * A trava é o próprio `unread_count`: duas mensagens seguidas não leem o mesmo
 * número e as duas gravam +1. Sem uma função no banco isso ainda não é um
 * `UPDATE … SET unread_count = unread_count + 1` de uma instrução só; na última
 * tentativa, se a trava falhar três vezes, grava o valor lido por último.
 */
export async function gravarRecebimentoNaConversa(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  args: {
    conversaId: string;
    em: string;
    preview: string;
    status: "open" | "pending";
  },
): Promise<void> {
  await incrementarNaoLidas({
    preview: args.preview,
    em: args.em,
    status: args.status,
    ler: async () => {
      const { data, error } = await admin
        .from("whatsapp_conversations")
        .select("unread_count, last_message_at")
        .eq("id", args.conversaId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return {
        unread: data?.unread_count ?? 0,
        last_message_at: (data?.last_message_at as string | null) ?? null,
      };
    },
    gravarSe: async (esperado: number, patch: PatchDoRecebimento) => {
      const { data, error } = await admin
        .from("whatsapp_conversations")
        .update(patch)
        .eq("id", args.conversaId)
        .eq("unread_count", esperado)
        .select("id");
      if (error) throw new Error(error.message);
      return ((data ?? []) as unknown[]).length > 0;
    },
    gravar: async (patch: PatchDoRecebimento) => {
      const { error } = await admin
        .from("whatsapp_conversations")
        .update(patch)
        .eq("id", args.conversaId);
      if (error) throw new Error(error.message);
    },
  });
}
