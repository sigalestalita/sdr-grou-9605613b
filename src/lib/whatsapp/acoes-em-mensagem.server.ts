import type { AcaoEmMensagem } from "./provider-types";

/*
 * Reação, edição e "apagar para todos" não são mensagens novas: mexem num
 * balão que já existe. Antes viravam um balão "[reaction não suportado]".
 * Aqui a ação é aplicada na mensagem original (achada pelo id da Meta).
 *
 * Devolve true quando aplicou. Quando o original não está no Compass (conversa
 * anterior à conexão, por exemplo), quem chamou decide: reação e "apagada" se
 * descartam; edição vira balão com o texto novo, para não perder o conteúdo.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

export type Reacao = { emoji: string; de: "cliente" | "time"; em: string };

export async function aplicarAcaoEmMensagem(
  admin: Admin,
  acao: AcaoEmMensagem,
  de: "cliente" | "time",
  quando: string,
): Promise<boolean> {
  const { data: alvo } = await admin
    .from("whatsapp_messages")
    .select("id, body, metadata, conversation_id")
    .eq("provider_message_id", acao.alvo)
    .limit(1)
    .maybeSingle();
  if (!alvo) return false;
  const meta = ((alvo as { metadata?: Record<string, unknown> | null }).metadata ?? {}) as Record<
    string,
    unknown
  >;

  let patch: Record<string, unknown>;
  if (acao.tipo === "reacao") {
    // Uma reação por lado: a nova substitui a anterior; emoji vazio tira.
    const atuais = (Array.isArray(meta.reacoes) ? meta.reacoes : []) as Reacao[];
    const outras = atuais.filter((r) => r.de !== de);
    patch = {
      metadata: {
        ...meta,
        reacoes: acao.emoji ? [...outras, { emoji: acao.emoji, de, em: quando }] : outras,
      },
    };
  } else if (acao.tipo === "edicao") {
    patch = {
      body: acao.novoTexto,
      metadata: {
        ...meta,
        editada_em: quando,
        // Guarda o primeiro texto: o CRM é registro, a edição não apaga o que foi dito.
        texto_original: meta.texto_original ?? (alvo as { body?: string | null }).body ?? null,
      },
    };
  } else {
    // Apagada por quem enviou: o balão fica, marcado, para o histórico não ter buraco.
    patch = { metadata: { ...meta, apagada_em: quando } };
  }
  const { error } = await admin
    .from("whatsapp_messages")
    .update(patch)
    .eq("id", (alvo as { id: string }).id);
  return !error;
}
