/**
 * A lista sobe na hora, com o que o evento do realtime já traz.
 *
 * O refetch da lista inteira fica para depois, e só das consultas que o evento
 * realmente mudou. Conversa de outra área ou de outro número não dispara a
 * busca pesada.
 */

export type CamposAoVivo = {
  last_message_at: string | null;
  last_preview: string | null;
  unread_count: number;
  status: string;
  assigned_user_id: string | null;
  assumed_at: string | null;
  assumed_by_user_id: string | null;
  area: string | null;
  client_uid: string | null;
  account_id: string | null;
};

const CAMPOS: (keyof CamposAoVivo)[] = [
  "last_message_at",
  "last_preview",
  "unread_count",
  "status",
  "assigned_user_id",
  "assumed_at",
  "assumed_by_user_id",
  "area",
  "client_uid",
  "account_id",
];

export type ConversaNaLista = { id: string } & Partial<CamposAoVivo> & {
    leads?: { name?: string | null; company_name?: string | null } | null;
    contato?: { name?: string | null; phone?: string | null } | null;
    nome_exibicao?: string | null;
  };

export type EventoDaCaixa = {
  tipo: "INSERT" | "UPDATE" | "DELETE";
  id: string;
  nova: Partial<CamposAoVivo> | null;
};

export type FiltroDaCaixa = {
  area?: "sdr" | "cs";
  status?: "all" | "open" | "pending" | "closed";
  assigned?: "all" | "me" | "unassigned";
  unread?: boolean;
  search?: string;
  userId?: string | null;
  accountId?: string;
  accountIds?: string[];
};

export type ResultadoDaLista<T> = {
  conversas: T[];
  /** A conversa não está na lista e pode passar no filtro: vale buscar de novo. */
  precisaBuscar: boolean;
};

export type ContaDaCaixa = { id: string; minha: boolean };

function recencia(iso: string | null | undefined): number {
  if (!iso) return Number.NEGATIVE_INFINITY;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
}

export function compararPorRecencia<T extends { last_message_at?: string | null }>(
  a: T,
  b: T,
): number {
  return recencia(b.last_message_at) - recencia(a.last_message_at);
}

function fundir<T extends ConversaNaLista>(atual: T, nova: Partial<CamposAoVivo> | null): T {
  if (!nova) return atual;
  const patch: Partial<CamposAoVivo> = {};
  for (const campo of CAMPOS) {
    if (nova[campo] !== undefined) patch[campo] = nova[campo] as never;
  }
  return { ...atual, ...patch };
}

function mudou<T extends ConversaNaLista>(antes: T, depois: T): boolean {
  return CAMPOS.some((campo) => antes[campo] !== depois[campo]);
}

export function casaBusca(conversa: ConversaNaLista, busca: string): boolean {
  const s = busca.trim().toLowerCase();
  if (!s) return true;
  const digitos = s.replace(/\D+/g, "");
  const lead = conversa.leads;
  const contato = conversa.contato;
  return (
    !!lead?.name?.toLowerCase().includes(s) ||
    !!lead?.company_name?.toLowerCase().includes(s) ||
    !!contato?.name?.toLowerCase().includes(s) ||
    !!(digitos.length >= 4 && contato?.phone?.includes(digitos)) ||
    !!conversa.last_preview?.toLowerCase().includes(s) ||
    !!conversa.nome_exibicao?.toLowerCase().includes(s)
  );
}

function cabe(conversa: ConversaNaLista, filtro: FiltroDaCaixa): boolean {
  if (filtro.area && conversa.area && conversa.area !== filtro.area) return false;
  if (
    filtro.status &&
    filtro.status !== "all" &&
    conversa.status &&
    conversa.status !== filtro.status
  ) {
    return false;
  }
  if (filtro.assigned === "unassigned" && conversa.assigned_user_id) return false;
  if (
    filtro.assigned === "me" &&
    filtro.userId &&
    conversa.assigned_user_id &&
    conversa.assigned_user_id !== filtro.userId
  ) {
    return false;
  }
  if (filtro.unread && !(Number(conversa.unread_count) > 0)) return false;
  if (filtro.search && !casaBusca(conversa, filtro.search)) return false;
  if (filtro.accountId && conversa.account_id && conversa.account_id !== filtro.accountId)
    return false;
  if (
    filtro.accountIds &&
    filtro.accountIds.length > 0 &&
    conversa.account_id &&
    !filtro.accountIds.includes(conversa.account_id)
  ) {
    return false;
  }
  return true;
}

/** Dá para afirmar que esta conversa não entra na lista, sem buscar o lead. */
function excluidaComCerteza(conversa: ConversaNaLista, filtro: FiltroDaCaixa): boolean {
  if (filtro.area && conversa.area && conversa.area !== filtro.area) return true;
  if (
    filtro.status &&
    filtro.status !== "all" &&
    conversa.status &&
    conversa.status !== filtro.status
  ) {
    return true;
  }
  if (filtro.assigned === "unassigned" && conversa.assigned_user_id) return true;
  if (
    filtro.assigned === "me" &&
    filtro.userId &&
    conversa.assigned_user_id &&
    conversa.assigned_user_id !== filtro.userId
  ) {
    return true;
  }
  if (filtro.unread && conversa.unread_count != null && !(Number(conversa.unread_count) > 0)) {
    return true;
  }
  if (filtro.accountId && conversa.account_id && conversa.account_id !== filtro.accountId)
    return true;
  if (
    filtro.accountIds &&
    filtro.accountIds.length > 0 &&
    conversa.account_id &&
    !filtro.accountIds.includes(conversa.account_id)
  ) {
    return true;
  }
  return false;
}

export function aplicarEventoNaLista<T extends ConversaNaLista>(
  conversas: T[],
  evento: EventoDaCaixa,
  filtro: FiltroDaCaixa = {},
): ResultadoDaLista<T> {
  const indice = conversas.findIndex((c) => c.id === evento.id);

  if (evento.tipo === "DELETE") {
    if (indice < 0) return { conversas, precisaBuscar: false };
    return { conversas: conversas.filter((c) => c.id !== evento.id), precisaBuscar: false };
  }

  if (indice < 0) {
    const fantasma = { id: evento.id, ...(evento.nova ?? {}) } as T;
    return { conversas, precisaBuscar: !excluidaComCerteza(fantasma, filtro) };
  }

  const atual = conversas[indice];
  const fundida = fundir(atual, evento.nova);
  if (!mudou(atual, fundida)) return { conversas, precisaBuscar: false };
  if (!cabe(fundida, filtro)) {
    return { conversas: conversas.filter((c) => c.id !== evento.id), precisaBuscar: false };
  }
  const proximas = conversas.map((c) => (c.id === evento.id ? fundida : c));
  proximas.sort(compararPorRecencia);
  return { conversas: proximas, precisaBuscar: false };
}

function ehStatus(v: unknown): v is NonNullable<FiltroDaCaixa["status"]> {
  return v === "all" || v === "open" || v === "pending" || v === "closed";
}

function ehAtribuicao(v: unknown): v is NonNullable<FiltroDaCaixa["assigned"]> {
  return v === "all" || v === "me" || v === "unassigned";
}

/** Chave `["wa-conversations", status, assigned, unread, search, conta]`. */
export function filtroDaChaveSdr(
  key: readonly unknown[],
  userId: string | null,
  contas: ContaDaCaixa[] | undefined,
): FiltroDaCaixa {
  const filtro: FiltroDaCaixa = {
    area: "sdr",
    status: ehStatus(key[1]) ? key[1] : "all",
    assigned: ehAtribuicao(key[2]) ? key[2] : "all",
    unread: key[3] === true,
    search: typeof key[4] === "string" ? key[4] : "",
    userId,
  };
  const conta = key[5];
  if (conta === "todos") return filtro;
  if (typeof conta === "string" && conta !== "meu") {
    filtro.accountId = conta;
    return filtro;
  }
  const minhas = (contas ?? []).filter((c) => c.minha).map((c) => c.id);
  if (minhas.length > 0) filtro.accountIds = minhas;
  return filtro;
}

/**
 * Chave da caixa nova: `["wa-conversations", "v2", area, conta]`.
 * A conta segue a mesma regra da caixa atual ("meu", "todos" ou o id).
 */
export function filtroDaChaveV2(
  key: readonly unknown[],
  userId: string | null,
  contas: ContaDaCaixa[] | undefined,
): FiltroDaCaixa {
  const filtro: FiltroDaCaixa = {
    area: key[2] === "cs" ? "cs" : "sdr",
    status: "all",
    assigned: "all",
    userId,
  };
  const conta = key[3];
  if (conta === "todos") return filtro;
  if (typeof conta === "string" && conta !== "meu") {
    filtro.accountId = conta;
    return filtro;
  }
  const minhas = (contas ?? []).filter((c) => c.minha).map((c) => c.id);
  if (minhas.length > 0) filtro.accountIds = minhas;
  return filtro;
}

/** Chave `["cs-conversas", busca]`. */
export function filtroDaChaveCs(key: readonly unknown[]): FiltroDaCaixa {
  return {
    area: "cs",
    search: typeof key[1] === "string" ? key[1] : "",
  };
}

/** Se uma chave é prefixo de outra, fica só o prefixo: um refetch cobre os dois. */
export function compactarChaves(chaves: (readonly unknown[])[]): (readonly unknown[])[] {
  return chaves.filter(
    (chave) =>
      !chaves.some(
        (outra) => outra.length < chave.length && outra.every((parte, i) => chave[i] === parte),
      ),
  );
}
