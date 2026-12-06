/*
 * A caixa ao vivo: escuta o realtime do backend e reordena a lista na hora.
 *
 * O nome do arquivo não usa ".client" de propósito: o build bloqueia no servidor
 * todo import de módulo cujo nome tenha ".client" no meio, e as telas que usam
 * isto são renderizadas no servidor. Importar lá é seguro — o acesso ao browser
 * acontece só dentro de useEffect.
 */
import { useEffect } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import {
  aplicarEventoNaLista,
  compactarChaves,
  filtroDaChaveCs,
  filtroDaChaveSdr,
  filtroDaChaveV2,
  type CamposAoVivo,
  type ContaDaCaixa,
  type ConversaNaLista,
  type EventoDaCaixa,
} from "./caixa-ao-vivo";

const ESPERA_MS = 1000;

type CacheDaLista = {
  conversations: ConversaNaLista[];
  contas?: ContaDaCaixa[];
};

let timer: ReturnType<typeof setTimeout> | null = null;
let pendentes = new Map<string, readonly unknown[]>();
let cliente: QueryClient | null = null;

/** Uma rajada de eventos vira uma revalidação, não uma busca por mensagem. */
export function agendarRevalidacaoDaCaixa(
  qc: QueryClient,
  chaves: readonly (readonly unknown[])[] = [["wa-conversations"], ["cs-conversas"]],
) {
  cliente = qc;
  for (const chave of chaves) pendentes.set(JSON.stringify(chave), chave);
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    const qcAtual = cliente;
    const lista = compactarChaves([...pendentes.values()]);
    pendentes = new Map();
    timer = null;
    if (!qcAtual) return;
    for (const chave of lista) void qcAtual.invalidateQueries({ queryKey: chave });
  }, ESPERA_MS);
}

function chavesAfetadas(qc: QueryClient, evento: EventoDaCaixa, userId: string | null) {
  const chaves: (readonly unknown[])[] = [];
  const listas: Array<{ prefixo: "wa-conversations" | "cs-conversas"; cs: boolean }> = [
    { prefixo: "wa-conversations", cs: false },
    { prefixo: "cs-conversas", cs: true },
  ];
  for (const lista of listas) {
    for (const [key, data] of qc.getQueriesData<CacheDaLista>({ queryKey: [lista.prefixo] })) {
      if (!data?.conversations) continue;
      const filtro = lista.cs
        ? filtroDaChaveCs(key)
        : key[1] === "v2"
          ? filtroDaChaveV2(key, userId, data.contas)
          : filtroDaChaveSdr(key, userId, data.contas);
      const antes = data.conversations;
      const resultado = aplicarEventoNaLista(antes, evento, filtro);
      if (resultado.conversas !== antes) {
        qc.setQueryData(key, { ...data, conversations: resultado.conversas });
      }
      if (resultado.conversas !== antes || resultado.precisaBuscar) chaves.push(key);
    }
  }
  return chaves;
}

export function aplicarEventoNaCaixa(
  qc: QueryClient,
  evento: EventoDaCaixa,
  userId: string | null,
) {
  const chaves = chavesAfetadas(qc, evento, userId);
  if (chaves.length > 0) agendarRevalidacaoDaCaixa(qc, chaves);
}

function eventoDoPayload(payload: {
  eventType: string;
  new: Record<string, unknown> | null;
  old: Record<string, unknown> | null;
}): EventoDaCaixa | null {
  const tipo = payload.eventType;
  if (tipo !== "INSERT" && tipo !== "UPDATE" && tipo !== "DELETE") return null;
  const nova = payload.new && typeof payload.new === "object" ? payload.new : null;
  const antiga = payload.old && typeof payload.old === "object" ? payload.old : null;
  const id =
    (nova && typeof nova.id === "string" && nova.id) ||
    (antiga && typeof antiga.id === "string" && antiga.id) ||
    "";
  if (!id) return null;
  return {
    tipo,
    id,
    nova: tipo === "DELETE" ? null : (nova as Partial<CamposAoVivo> | null),
  };
}

/** A caixa do SDR e a do CS escutam a mesma tabela e reordenam a lista local. */
export function useCaixaAoVivo(canal: "sdr" | "cs") {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    const channel = supabase
      .channel(`wa-caixa-${canal}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "whatsapp_conversations" },
        (payload) => {
          const evento = eventoDoPayload({
            eventType: payload.eventType,
            new: (payload.new ?? null) as Record<string, unknown> | null,
            old: (payload.old ?? null) as Record<string, unknown> | null,
          });
          if (evento) aplicarEventoNaCaixa(qc, evento, userId);
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc, userId, canal]);
}
