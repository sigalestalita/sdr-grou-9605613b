import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  andamentoDoTicket,
  fechaPelaIa,
  HORAS_SILENCIO,
  PREFIXO_IA,
  type EventoDoCanal,
} from "./tickets-andamento";

/*
 * Faz os tickets do CS andarem sozinhos pelo que acontece nos canais
 * (regras em tickets-andamento.ts):
 *  - WhatsApp: mensagens da conversa do ticket (`lead` = cliente; `sdr` =
 *    gente do time, inclusive o que sai do celular espelhado; IA e disparos
 *    automáticos não contam como resposta);
 *  - e-mail: o que a caixa do Compass registrou com o cliente da conta
 *    (enviado = resposta do time; recebido = cliente escreveu).
 * Com `comIa`, a IA confere se os tickets em andamento foram resolvidos (uma
 * vez por novidade na conversa, no máximo `limiteIa` por rodada) e fecha só
 * com certeza alta. Liga/desliga junto com "tickets automáticos" da IA do CS.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabaseAdmin as any;
const CHAVE_VERIFICADOS = "cs_tickets_ia_verificados";
/** Espera depois da última mensagem antes de perguntar à IA. */
const QUIETO_MS = 2 * 3600_000;
const CONTEXTO_MS = 3600_000;
/** Muda quando a regra da IA muda: os tickets voltam a ser conferidos. */
const VERSAO_REGRA = "v2";

type Ticket = {
  id: string;
  numero: number;
  titulo: string;
  descricao: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  primeira_resposta_em: string | null;
  conversation_id: string | null;
  client_uid: string;
};
type Msg = { de: "cliente" | "time"; em: string; texto: string };

async function mensagensDoTicket(t: Ticket): Promise<Msg[]> {
  const saida: Msg[] = [];
  if (t.conversation_id) {
    const { data } = await db
      .from("whatsapp_messages")
      .select("sender_type, created_at, body")
      .eq("conversation_id", t.conversation_id)
      .in("sender_type", ["lead", "sdr"])
      // Uma hora antes da abertura: o pedido costuma estar ali.
      .gte("created_at", new Date(Date.parse(t.created_at) - CONTEXTO_MS).toISOString())
      .order("created_at")
      .limit(300);
    for (const m of (data ?? []) as Array<{
      sender_type: string;
      created_at: string;
      body: string | null;
    }>)
      saida.push({
        de: m.sender_type === "lead" ? "cliente" : "time",
        em: new Date(m.created_at).toISOString(),
        texto: m.body ?? "",
      });
  }
  const { data: emails } = await db
    .from("cs_emails")
    .select("direction, received_at, created_at, subject, snippet")
    .eq("client_uid", t.client_uid)
    .gte("created_at", t.created_at)
    .order("created_at")
    .limit(100);
  for (const e of (emails ?? []) as Array<{
    direction: string;
    received_at: string | null;
    created_at: string;
    subject: string | null;
    snippet: string | null;
  }>)
    saida.push({
      de: e.direction === "outbound" ? "time" : "cliente",
      em: new Date(e.received_at ?? e.created_at).toISOString(),
      texto: `[e-mail] ${e.subject ?? ""} — ${e.snippet ?? ""}`,
    });
  return saida.sort((a, b) => a.em.localeCompare(b.em));
}

export async function sincronizarTickets(
  opts: { comIa: boolean; limiteIa?: number } = { comIa: false },
) {
  const { data, error } = await db
    .from("cs_tickets")
    .select(
      "id, numero, titulo, descricao, status, created_at, updated_at, primeira_resposta_em, conversation_id, client_uid",
    )
    .in("status", ["aberto", "em_andamento", "aguardando_cliente"])
    .limit(500);
  if (error) throw new Error(error.message);
  const tickets = (data ?? []) as Ticket[];
  let andaram = 0;
  const paraIa: Array<{ t: Ticket; msgs: Msg[] }> = [];
  for (const t of tickets) {
    const msgs = await mensagensDoTicket(t);
    const eventos: EventoDoCanal[] = msgs.map((m) => ({ de: m.de, em: m.em }));
    const patch = andamentoDoTicket(
      {
        status: t.status,
        criadoEm: new Date(t.created_at).toISOString(),
        atualizadoEm: new Date(t.updated_at).toISOString(),
        primeiraRespostaEm: t.primeira_resposta_em,
      },
      eventos,
    );
    if (patch) {
      const { error: e } = await db
        .from("cs_tickets")
        .update(patch.status ? { ...patch, updated_at: new Date().toISOString() } : patch)
        .eq("id", t.id)
        .eq("status", t.status);
      if (!e) {
        andaram++;
        if (patch.status) t.status = patch.status;
        if (patch.primeira_resposta_em) t.primeira_resposta_em = patch.primeira_resposta_em;
      }
    }
    if (t.status === "em_andamento" && t.primeira_resposta_em && msgs.length)
      paraIa.push({ t, msgs });
  }

  let resolvidos = 0;
  let conferidos = 0;
  if (opts.comIa && paraIa.length) {
    const { lerConfigIaCs, avaliarResolucaoDoTicket } = await import("@/lib/cs-ai.functions");
    const cfg = await lerConfigIaCs(db);
    if (cfg.detectarTickets !== false) {
      const { data: estado } = await db
        .from("app_settings")
        .select("value")
        .eq("key", CHAVE_VERIFICADOS)
        .maybeSingle();
      const vistos = { ...((estado?.value ?? {}) as Record<string, string>) };
      const agora = Date.now();
      for (const { t, msgs } of paraIa) {
        if (conferidos >= (opts.limiteIa ?? 10)) break;
        const ultima = msgs[msgs.length - 1].em;
        const silencio = (agora - Date.parse(ultima)) / 3600_000;
        const ultimaDoTime = msgs[msgs.length - 1].de === "time";
        // Confere de novo quando há novidade ou quando o silêncio passa de 24 h.
        const marca = `${VERSAO_REGRA}|${ultima}|${silencio >= HORAS_SILENCIO ? "q" : ""}`;
        if (vistos[t.id] === marca || agora - Date.parse(ultima) < QUIETO_MS) continue;
        conferidos++;
        vistos[t.id] = marca;
        const abertura = new Date(t.created_at).toISOString();
        try {
          const r = await avaliarResolucaoDoTicket({
            titulo: t.titulo,
            descricao: t.descricao,
            transcricao: msgs
              .slice(-40)
              .map(
                (m) =>
                  `${m.em < abertura ? "(antes da abertura) " : ""}${m.de === "cliente" ? "Cliente" : "Grou"}: ${m.texto}`,
              )
              .join("\n")
              .slice(0, 12000),
            horasDeSilencio: Math.floor(silencio),
            ultimaDoTime,
          });
          if (!r || !fechaPelaIa(r, { horasDeSilencio: silencio, ultimaDoTime })) continue;
          const quando = [...msgs].reverse().find((m) => m.de === "time")?.em ?? ultima;
          const { error: e } = await db
            .from("cs_tickets")
            .update({
              status: "resolvido",
              resolvido_em: quando,
              resolucao: `${PREFIXO_IA}${r.solucao || "pedido atendido na conversa"}`.slice(
                0,
                4000,
              ),
              updated_at: new Date().toISOString(),
            })
            .eq("id", t.id)
            .eq("status", "em_andamento");
          if (e) continue;
          resolvidos++;
          await db.from("cs_timeline_events").insert({
            client_uid: t.client_uid,
            author_id: null,
            event_type: "nota",
            channel: t.conversation_id ? "whatsapp" : null,
            title: `Ticket #${t.numero} resolvido (conferido pela IA): ${t.titulo}`.slice(0, 200),
            description: r.solucao || null,
            occurred_at: new Date().toISOString(),
          });
        } catch {
          /* IA fora do ar: tenta na próxima novidade */
          delete vistos[t.id];
        }
      }
      // Guarda só os tickets ainda em aberto.
      const abertos = new Set(tickets.map((t) => t.id));
      for (const k of Object.keys(vistos)) if (!abertos.has(k)) delete vistos[k];
      await db
        .from("app_settings")
        .upsert({ key: CHAVE_VERIFICADOS, value: vistos }, { onConflict: "key" });
    }
  }
  return { emAberto: tickets.length, andaram, conferidos, resolvidos };
}
