// Interface única para todos os provedores de WhatsApp (Evolution, Z-API, Meta, mock, etc).
// A camada de envio/recebimento é desacoplada do CRM — para plugar um BSP novo,
// implemente esta interface e registre em provider-registry.server.ts.

export type WaMessageType =
  | "text"
  | "image"
  | "file"
  | "audio"
  | "video"
  | "template"
  /** Reação a uma mensagem (reactionTo = id da Meta; body = emoji, vazio tira). */
  | "reaction";

export interface WaAccountConfig {
  id: string;
  phone_number: string;
  provider: string;
  provider_instance_id: string | null;
  provider_base_url: string | null;
  access_token: string | null;
  webhook_secret: string;
}

export interface WaSendInput {
  account: WaAccountConfig;
  to: string; // E.164
  type: WaMessageType;
  body?: string;
  mediaUrl?: string;
  mediaMime?: string;
  /** Para type "reaction": id da Meta da mensagem que recebe a reação. */
  reactionTo?: string;
  templateName?: string;
  templateLanguage?: string;
  /** Parâmetros posicionais do cabeçalho do template HSM (HEADER {{1}}, {{2}}, …). */
  templateHeaderParams?: string[];
  /*
   * Cabeçalho de mídia do template (imagem, vídeo ou documento).
   *
   * Template criado na Meta com imagem no topo não tem variável de texto no
   * cabeçalho: ele exige a mídia em cada envio. Sem isso a Meta recusa com
   * #132012 — "parameter format does not match format in the created
   * template" —, que é o erro de quem mandou texto onde ela esperava mídia,
   * ou não mandou cabeçalho nenhum.
   */
  templateHeaderMedia?: {
    format: "IMAGE" | "VIDEO" | "DOCUMENT";
    /** URL pública da mídia, ou o id de uma mídia já enviada à conta. */
    link?: string | null;
    id?: string | null;
    filename?: string | null;
  } | null;
  /** Parâmetros posicionais do corpo do template HSM ({{1}}, {{2}}, …). */
  templateParams?: string[];
  /** Compat: chave→valor; convertido em posicional ordenando as chaves. */
  templateVariables?: Record<string, string>;
}

export interface WaSendResult {
  providerMessageId: string;
  status: "sending" | "sent" | "failed";
  error?: string;
}

export interface WaInboundMessage {
  providerMessageId: string;
  from: string; // E.164
  to: string;
  type: WaMessageType;
  body?: string;
  mediaId?: string;
  mediaUrl?: string;
  mediaMime?: string;
  timestamp: number; // ms
  senderName?: string;
  /**
   * Mensagem que mexe em outra (reação, edição, apagar para todos): não vira
   * balão novo, altera o balão original (pelo id da Meta).
   */
  acao?: AcaoEmMensagem;
  /** Dados do tipo que não cabem no texto (contato compartilhado, localização). */
  extra?: Record<string, unknown>;
  /**
   * Número da Meta que recebeu a mensagem.
   *
   * A Meta entrega os eventos de TODAS as contas do app numa única URL de
   * callback — o webhook é configurado no app, não em cada conta. Sem este
   * campo não há como saber de qual número do time o evento é.
   */
  toPhoneNumberId?: string;
}

export type AcaoEmMensagem =
  | { tipo: "reacao"; alvo: string; emoji: string }
  | { tipo: "edicao"; alvo: string; novoTexto: string }
  | { tipo: "apagada"; alvo: string };

export interface WaStatusUpdate {
  providerMessageId: string;
  status: "sent" | "delivered" | "read" | "failed";
  error?: string;
  timestamp: number;
}

/**
 * Mensagem que não passou pela API: digitada no app do celular (eco) ou
 * trazida pelo histórico da coexistência.
 *
 * Diferente da inbound comum, aqui a direção varia — o eco é sempre nosso, o
 * histórico tem dos dois lados — e quem identifica a conversa é o telefone do
 * contato, não o `from`.
 */
export interface WaMirroredMessage extends WaInboundMessage {
  /** Telefone do cliente do outro lado da conversa. */
  contactPhone: string;
  /** true quando quem escreveu foi o nosso número (a SDR no celular). */
  fromBusiness: boolean;
  origem: "echo" | "history";
  /** Status que a Meta informa no histórico (READ, DELIVERED…). */
  historyStatus?: string;
}

export interface WaContactSync {
  phone: string;
  name?: string;
  action: string;
  toPhoneNumberId?: string;
}

export type WaWebhookEvent =
  | { kind: "message"; data: WaInboundMessage }
  | { kind: "status"; data: WaStatusUpdate }
  | { kind: "mirror"; data: WaMirroredMessage }
  | { kind: "contact_sync"; data: WaContactSync }
  /**
   * Campo que o parser ainda não entende.
   *
   * A coexistência com os WhatsApp Business do time traz campos novos no mesmo
   * webhook (eco das mensagens digitadas no celular, histórico, contatos). Em
   * vez de descartar em silêncio, o evento é guardado para diagnóstico — é o
   * que permite ver o formato real antes de escrever o tratamento.
   */
  | { kind: "unknown"; field: string; value: unknown };

export interface WhatsAppProvider {
  readonly id: string;
  sendMessage(input: WaSendInput): Promise<WaSendResult>;
  parseWebhook(
    rawBody: string,
    headers: Record<string, string>,
    account: WaAccountConfig,
  ): WaWebhookEvent[];
  verifySignature?(rawBody: string, headers: Record<string, string>, secret: string): boolean;
}
