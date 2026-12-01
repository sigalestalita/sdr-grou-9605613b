/*
 * Linha do tempo da ficha: mensagens de WhatsApp seguidas viram UMA entrada
 * ("Conversa no WhatsApp · 13 mensagens"), em vez de uma linha por mensagem
 * enchendo o histórico. Junta enquanto for o mesmo contato, no mesmo dia, sem
 * outro evento no meio e com no máximo 6 h entre uma mensagem e a seguinte.
 */

export type MensagemDoGrupo = {
  id: string;
  at: string;
  /** "cliente" | "time" | "ia" */
  lado: "cliente" | "time" | "ia";
  texto: string;
  autor: string | null;
};

export type ItemComGrupo<T> = T & { mensagens?: MensagemDoGrupo[] };

export type ItemBase = {
  id: string;
  kind: string;
  at: string;
  /** Só nas mensagens de WhatsApp: quem é o contato (telefone) e a mensagem em si. */
  whatsapp?: { contato: string; mensagem: MensagemDoGrupo } | null;
};

const MAX_INTERVALO_MS = 6 * 3600 * 1000;

function diaEmSaoPaulo(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

/**
 * Recebe os itens já em ordem do mais novo para o mais antigo e devolve os
 * grupos (mesma ordem). Um grupo de uma mensagem só continua sendo a mensagem.
 */
export function agruparWhatsapp<T extends ItemBase>(itens: T[]): Array<T | Grupo<T>> {
  const out: Array<T | Grupo<T>> = [];
  let atual: Grupo<T> | null = null;
  for (const it of itens) {
    const wa = it.whatsapp;
    if (!wa) {
      atual = null;
      out.push(it);
      continue;
    }
    const ultima: MensagemDoGrupo | undefined = atual?.mensagens[atual.mensagens.length - 1];
    if (
      atual &&
      ultima &&
      atual.contato === wa.contato &&
      diaEmSaoPaulo(ultima.at) === diaEmSaoPaulo(it.at) &&
      new Date(ultima.at).getTime() - new Date(it.at).getTime() <= MAX_INTERVALO_MS
    ) {
      atual.mensagens.push(wa.mensagem);
      atual.inicio = it.at;
      continue;
    }
    atual = {
      grupo: true,
      id: `grupo-${it.id}`,
      kind: it.kind,
      at: it.at,
      inicio: it.at,
      contato: wa.contato,
      primeiro: it,
      mensagens: [wa.mensagem],
    };
    out.push(atual);
  }
  // Grupo de uma mensagem volta a ser o item original.
  return out.map((x) => ("grupo" in x && x.mensagens.length === 1 ? x.primeiro : x));
}

export type Grupo<T> = {
  grupo: true;
  id: string;
  kind: string;
  /** Mensagem mais recente (posição na linha do tempo). */
  at: string;
  /** Mensagem mais antiga do grupo. */
  inicio: string;
  contato: string;
  primeiro: T;
  /** Da mais nova para a mais antiga. */
  mensagens: MensagemDoGrupo[];
};

export function ehGrupo<T>(x: T | Grupo<T>): x is Grupo<T> {
  return typeof x === "object" && x !== null && "grupo" in x;
}

/** "5 do cliente · 8 do time" */
export function resumoDoGrupo(mensagens: MensagemDoGrupo[]): string {
  const cliente = mensagens.filter((m) => m.lado === "cliente").length;
  const time = mensagens.length - cliente;
  return [cliente ? `${cliente} do cliente` : null, time ? `${time} do time` : null]
    .filter(Boolean)
    .join(" · ");
}
