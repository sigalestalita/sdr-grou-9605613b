import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Convite } from "@/lib/cs/email-entrada";

/*
 * Caixa de e-mail do Compass (/cs-emails).
 *
 * Os e-mails chegam por cópia da caixa de cada pessoa (CipNet → mailhook do
 * Make → /api/public/cs/email-inbound) e ficam em cs_emails, juntos por
 * conversa (thread_key). Daqui a pessoa lê, responde, encaminha e escreve
 * e-mails novos: o envio sai pelo Resend com o endereço dela
 * (@grougp.com.br) e "responder para" ela mesma, então a resposta do cliente
 * volta para a caixa dela (e para cá, pela cópia).
 *
 * Privacidade (RLS cs_emails_read): cada pessoa lê a própria caixa; dos
 * outros só vê o que está ligado a um cliente que pode ver.
 */

type Db = {
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

export type EmailDaCaixa = {
  id: string;
  messageId: string | null;
  direcao: "inbound" | "outbound";
  de: string | null;
  deNome: string | null;
  para: string[];
  cc: string[];
  assunto: string | null;
  trecho: string | null;
  texto: string | null;
  html: string | null;
  em: string;
  clientUid: string | null;
  dono: string | null;
  caixa: string | null;
  lido: boolean;
  arquivado: boolean;
  anexos: string[];
  peloCompass: boolean;
  threadKey: string;
  /** Convite de agenda lido do anexo .ics (só ao abrir a conversa). */
  convite: Convite | null;
};

const COLS =
  "id, message_id, direction, from_email, from_name, to_emails, cc_emails, subject, snippet, received_at, client_uid, owner_user_id, mailbox, lido_em, arquivado_em, anexos, enviado_pelo_compass, thread_key";

function paraEmail(r: Record<string, unknown>, completo = false): EmailDaCaixa {
  return {
    id: String(r.id),
    messageId: (r.message_id as string | null) ?? null,
    direcao: r.direction === "outbound" ? "outbound" : "inbound",
    de: (r.from_email as string | null) ?? null,
    deNome: (r.from_name as string | null) ?? null,
    para: (r.to_emails as string[] | null) ?? [],
    cc: (r.cc_emails as string[] | null) ?? [],
    assunto: (r.subject as string | null) ?? null,
    trecho: (r.snippet as string | null) ?? null,
    texto: completo ? ((r.body_text as string | null) ?? null) : null,
    html: completo ? ((r.body_html as string | null) ?? null) : null,
    em: String(r.received_at),
    clientUid: (r.client_uid as string | null) ?? null,
    dono: (r.owner_user_id as string | null) ?? null,
    caixa: (r.mailbox as string | null) ?? null,
    lido: !!r.lido_em,
    arquivado: !!r.arquivado_em,
    anexos: ((r.anexos as Array<{ nome?: string }> | null) ?? [])
      .map((a) => a.nome ?? "")
      .filter(Boolean),
    peloCompass: !!r.enviado_pelo_compass,
    threadKey: String(r.thread_key ?? r.id),
    convite: completo ? ((r.convite as Convite | null) ?? null) : null,
  };
}

/** Endereço da caixa da pessoa (o ligado nas integrações do CS ou o do perfil). */
async function minhaCaixa(userId: string): Promise<{ email: string | null; nome: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as Db;
  const [{ data: integ }, { data: perfil }] = await Promise.all([
    db.from("cs_user_integrations").select("email_address").eq("user_id", userId).maybeSingle(),
    db.from("profiles").select("full_name, email").eq("id", userId).maybeSingle(),
  ]);
  const email = (integ?.email_address as string | null) || (perfil?.email as string | null) || null;
  return { email: email?.toLowerCase() ?? null, nome: (perfil?.full_name as string) || "Grou" };
}

export type ConversaResumo = {
  threadKey: string;
  ultimo: EmailDaCaixa;
  total: number;
  naoLidos: number;
  participantes: string[];
  clientUid: string | null;
  cliente: string | null;
};

/** Conversas da caixa (a última mensagem de cada uma). */
export const listarCaixa = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        caixa: z.enum(["minha", "clientes"]).default("minha"),
        pasta: z.enum(["entrada", "enviados", "arquivados", "todos"]).default("entrada"),
        q: z.string().trim().max(120).optional(),
        clientUid: z.string().max(80).optional(),
        /** Caixa de outra pessoa compartilhada comigo (cs_email_acessos). */
        dono: z.string().uuid().optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    /*
     * Caixas que a pessoa pode ver além da própria (ex.: a Carolina vê as do
     * Maicon e da Taís, 14/12/2026). A RLS de cs_emails (pode_ver_caixa) é
     * quem garante o acesso; aqui só monta a lista e o filtro.
     */
    const { data: acessos } = await db
      .from("cs_email_acessos")
      .select("owner_user_id")
      .eq("viewer_user_id", context.userId);
    const donos = ((acessos ?? []) as Array<{ owner_user_id: string }>).map((a) => a.owner_user_id);
    const outrasCaixas: Array<{ id: string; nome: string; email: string | null }> = [];
    for (const id of donos) {
      const c = await minhaCaixa(id);
      outrasCaixas.push({ id, nome: c.nome, email: c.email });
    }
    outrasCaixas.sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
    const dono = data.dono && donos.includes(data.dono) ? data.dono : context.userId;
    const eu = await minhaCaixa(dono);
    let q = db.from("cs_emails").select(COLS).order("received_at", { ascending: false }).limit(600);
    if (data.caixa === "minha") q = q.eq("owner_user_id", dono);
    else q = q.not("client_uid", "is", null);
    if (data.clientUid) q = q.eq("client_uid", data.clientUid);
    if (data.q) {
      const t = data.q.replace(/[%,()]/g, " ");
      q = q.or(
        `subject.ilike.%${t}%,from_email.ilike.%${t}%,from_name.ilike.%${t}%,snippet.ilike.%${t}%`,
      );
    }
    const { data: linhas, error } = await q;
    if (error) throw new Error(error.message);
    const emails = ((linhas ?? []) as Array<Record<string, unknown>>).map((r) => paraEmail(r));

    const porConversa = new Map<string, EmailDaCaixa[]>();
    for (const e of emails) {
      const l = porConversa.get(e.threadKey) ?? [];
      l.push(e);
      porConversa.set(e.threadKey, l);
    }
    let conversas: ConversaResumo[] = [...porConversa.entries()].map(([threadKey, l]) => {
      const ultimo = l[0];
      const participantes = [
        ...new Set(
          l.flatMap((e) =>
            e.direcao === "inbound" ? [e.deNome || e.de || ""] : e.para.map((x) => x),
          ),
        ),
      ].filter(Boolean);
      return {
        threadKey,
        ultimo,
        total: l.length,
        naoLidos: l.filter((e) => !e.lido && e.direcao === "inbound").length,
        participantes,
        clientUid: l.find((e) => e.clientUid)?.clientUid ?? null,
        cliente: null,
      };
    });
    conversas = conversas.filter((c) => {
      const arquivada = c.ultimo.arquivado;
      if (data.pasta === "arquivados") return arquivada;
      if (data.pasta === "todos") return true;
      if (arquivada) return false;
      if (data.pasta === "enviados") return c.ultimo.direcao === "outbound" || c.total > 1;
      return true;
    });
    if (data.pasta === "enviados")
      conversas = conversas.filter((c) =>
        (porConversa.get(c.threadKey) ?? []).some((e) => e.direcao === "outbound"),
      );

    const uids = [...new Set(conversas.map((c) => c.clientUid).filter(Boolean))] as string[];
    if (uids.length) {
      const { data: cl } = await db
        .from("cs_clients")
        .select("client_uid, nome_empresa")
        .in("client_uid", uids);
      const nome = new Map(
        ((cl ?? []) as Array<{ client_uid: string; nome_empresa: string }>).map((x) => [
          x.client_uid,
          x.nome_empresa,
        ]),
      );
      for (const c of conversas) c.cliente = c.clientUid ? (nome.get(c.clientUid) ?? null) : null;
    }
    return {
      minhaCaixa: eu.email,
      /** true quando a lista é a caixa de outra pessoa (só leitura). */
      caixaDeOutro: dono !== context.userId,
      outrasCaixas,
      conversas: conversas.slice(0, 200),
      naoLidos: conversas.reduce((n, c) => n + c.naoLidos, 0),
    };
  });

/** Todas as mensagens de uma conversa (e marca como lidas as da própria caixa). */
export const abrirConversa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ threadKey: z.string().min(1).max(80) }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    const { data: linhas, error } = await db
      .from("cs_emails")
      .select(`${COLS}, body_text, body_html, convite`)
      .eq("thread_key", data.threadKey)
      .order("received_at", { ascending: true })
      .limit(100);
    if (error) throw new Error(error.message);
    const emails = ((linhas ?? []) as Array<Record<string, unknown>>).map((r) =>
      paraEmail(r, true),
    );
    const meusNaoLidos = emails
      .filter((e) => !e.lido && e.dono === context.userId)
      .map((e) => e.id);
    if (meusNaoLidos.length) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await (supabaseAdmin as unknown as Db)
        .from("cs_emails")
        .update({ lido_em: new Date().toISOString() })
        .in("id", meusNaoLidos)
        .eq("owner_user_id", context.userId);
    }
    return { emails };
  });

/** Arquivar / desarquivar e marcar como lida ou não lida (só na própria caixa). */
export const marcarConversa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        threadKey: z.string().min(1).max(80),
        acao: z.enum(["arquivar", "desarquivar", "lida", "nao_lida"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const agora = new Date().toISOString();
    const patch =
      data.acao === "arquivar"
        ? { arquivado_em: agora }
        : data.acao === "desarquivar"
          ? { arquivado_em: null }
          : data.acao === "lida"
            ? { lido_em: agora }
            : { lido_em: null };
    const { error } = await (supabaseAdmin as unknown as Db)
      .from("cs_emails")
      .update(patch)
      .eq("thread_key", data.threadKey)
      .eq("owner_user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const listaDeEmails = z.array(z.string().trim().toLowerCase().email()).max(30).default([]);

/**
 * Envia um e-mail novo, uma resposta ou um encaminhamento, com o endereço da
 * própria pessoa. Fica gravado na caixa dela (cs_emails, enviado pelo
 * Compass) e ligado ao cliente pelos destinatários.
 */
export const enviarEmailDaCaixa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        para: listaDeEmails.refine((l) => l.length > 0, "Informe ao menos um destinatário"),
        cc: listaDeEmails,
        assunto: z.string().trim().min(1).max(250),
        /** Texto com as marcações do editor (negrito, link, botão…). */
        corpo: z.string().max(50000),
        /** E-mail que está sendo respondido ou encaminhado. */
        origemId: z.string().uuid().optional(),
        modo: z.enum(["novo", "responder", "encaminhar"]).default("novo"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const eu = await minhaCaixa(context.userId);
    if (!eu.email || !/@grougp\.com\.br$/i.test(eu.email))
      throw new Error("Sua caixa precisa ser um e-mail @grougp.com.br para enviar pelo Compass");
    const db = context.supabase as unknown as Db;
    let origem: EmailDaCaixa | null = null;
    if (data.origemId) {
      const { data: o } = await db
        .from("cs_emails")
        .select(`${COLS}, body_text, body_html, referencias`)
        .eq("id", data.origemId)
        .maybeSingle();
      if (o) origem = paraEmail(o as Record<string, unknown>, true);
    }
    const { textoParaHtml } = await import("@/lib/email-marketing/render");
    const esc = (s: string) =>
      s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    let html = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.55;color:#111827">${textoParaHtml(data.corpo)}</div>`;
    let texto = data.corpo;
    if (origem) {
      const quando = new Date(origem.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
      const quem = origem.deNome ? `${origem.deNome} <${origem.de ?? ""}>` : (origem.de ?? "");
      const titulo =
        data.modo === "encaminhar"
          ? `---------- Mensagem encaminhada ----------<br>De: ${esc(quem)}<br>Data: ${esc(quando)}<br>Assunto: ${esc(origem.assunto ?? "")}<br>Para: ${esc(origem.para.join(", "))}`
          : `Em ${esc(quando)}, ${esc(quem)} escreveu:`;
      const corpoOriginal =
        origem.html ??
        `<div style="white-space:pre-wrap">${esc(origem.texto ?? origem.trecho ?? "")}</div>`;
      html += `<br><div style="font-family:Arial,sans-serif;font-size:13px;color:#6b7280">${titulo}</div><blockquote style="margin:8px 0 0;padding-left:12px;border-left:3px solid #e5e7eb">${corpoOriginal}</blockquote>`;
      texto += `\n\n${data.modo === "encaminhar" ? "---------- Mensagem encaminhada ----------" : `Em ${quando}, ${quem} escreveu:`}\n${(
        origem.texto ??
        origem.trecho ??
        ""
      )
        .split("\n")
        .map((l) => `> ${l}`)
        .join("\n")}`;
    }
    const headers: Record<string, string> = {};
    if (origem?.messageId && data.modo === "responder" && origem.messageId.includes("@")) {
      headers["In-Reply-To"] = origem.messageId;
      headers["References"] = origem.messageId;
    }
    const { sendEmail } = await import("@/lib/sdr/meeting-invite.server");
    const resendId = await sendEmail({
      from: `${eu.nome.replace(/["<>]/g, "")} <${eu.email}>`,
      to: data.para,
      cc: data.cc,
      replyTo: eu.email,
      subject: data.assunto,
      html,
      text: texto,
      headers,
    });

    // Grava na caixa da pessoa, na mesma conversa quando é resposta.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { clientForAddress } = await import("@/lib/cs/integrations.server");
    let clientUid = origem?.clientUid ?? null;
    for (const a of [...data.para, ...data.cc]) {
      if (clientUid) break;
      clientUid = await clientForAddress(a);
    }
    const agora = new Date().toISOString();
    const { error } = await (supabaseAdmin as unknown as Db).from("cs_emails").insert({
      message_id: `compass:${resendId ?? crypto.randomUUID()}`,
      direction: "outbound",
      from_email: eu.email,
      from_name: eu.nome,
      to_emails: data.para,
      cc_emails: data.cc,
      subject: data.assunto,
      snippet: data.corpo.replace(/\s+/g, " ").trim().slice(0, 280),
      body_text: texto,
      body_html: html,
      received_at: agora,
      client_uid: clientUid,
      owner_user_id: context.userId,
      mailbox: eu.email,
      in_reply_to: data.modo === "responder" ? (origem?.messageId ?? null) : null,
      thread_key: data.modo === "responder" ? (origem?.threadKey ?? null) : null,
      enviado_pelo_compass: true,
      lido_em: agora,
      raw: { resend_id: resendId, modo: data.modo } as never,
    });
    if (error) throw new Error(`Enviado, mas não gravou na caixa: ${error.message}`);
    return { ok: true, clientUid };
  });
