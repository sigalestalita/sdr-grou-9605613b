import * as nodeCrypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PlanoSchema, type Peca, type Plano } from "./modelo";
import {
  canonico,
  conteudoDaPeca,
  faixaReenvio,
  podeAvisarAgora,
  precisaReenviar,
  reconciliar,
  revisoresParaAvisar,
  situacaoDoRevisor,
  type SituacaoRevisor,
} from "./revisao";
import { COMPASS_URL } from "@/lib/boas-vindas";

/*
 * Lado servidor do link de aprovação. Sempre com o service role e sempre a
 * partir do token (página pública) ou do plano (Compass). Só devolve números
 * da base, nunca contatos.
 */
export async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}
export const hashToken = (t: string) => nodeCrypto.createHash("sha256").update(t).digest("hex");
export const novoToken = () => nodeCrypto.randomBytes(32).toString("base64url");
export const hashDaPeca = (p: Peca) => hashToken(canonico(conteudoDaPeca(p)));
export const linkDoRevisor = (token: string) => `${COMPASS_URL}/revisao/${token}`;
const REMETENTE = "Grou <noreply@grougp.com.br>";

export type Revisor = {
  id: string;
  plano_id: string;
  nome: string;
  email: string;
  criado_por: string;
  status: SituacaoRevisor;
  expira_em: string;
  revogado_em: string | null;
  ultimo_aviso_em: string | null;
  base_aprovada: Record<string, number> | null;
};
export type PlanoLinha = {
  id: string;
  nome: string;
  status: string;
  solicitante: string | null;
  inicio: string | null;
  fim: string | null;
  criado_por: string;
  plano: Plano;
};

export async function carregarPlano(db: SupabaseClient, id: string): Promise<PlanoLinha> {
  const { data, error } = await db
    .from("mkt_planos")
    .select("id,nome,status,solicitante,inicio,fim,criado_por,plano")
    .eq("id", id)
    .single();
  if (error || !data) throw new Error("Plano não encontrado.");
  return { ...(data as Omit<PlanoLinha, "plano">), plano: PlanoSchema.parse(data.plano) };
}

/** Peças que o revisor aprova (todas as da régua). */
export const pecasRevisaveis = (p: Plano) => p.regua;

/** Público efetivo de uma peça: o próprio ou o da peça de origem do reenvio. */
export function publicoDaPeca(p: Plano, peca: Peca, profundidade = 0): string | null {
  if (peca.publico) return peca.publico;
  if (peca.reengajar && profundidade < 5) {
    const origem = p.regua.find((x) => x.chave === peca.reengajar!.de);
    return origem ? publicoDaPeca(p, origem, profundidade + 1) : null;
  }
  return null;
}

type EstPublico = {
  contatos: number;
  base_sem_exclusoes: number;
  exclusoes: number;
  internos: number;
  empresas: number;
  whatsapp: number;
  por_tipo: Record<string, number>;
  por_porte: Record<string, number>;
};
export type Estimativa = {
  calculado_em: string;
  publicos: Array<{ chave: string; nome: string } & EstPublico>;
  pecas: Array<{
    chave: string;
    canal: Peca["canal"];
    publico: string | null;
    base: number;
    reenvio: {
      criterio: "nao_abriu" | "nao_clicou";
      min: number;
      max: number;
      amostras: number;
    } | null;
  }>;
  campanha: { unicos: number; mais_de_uma: number };
  /** O cálculo não respondeu a tempo: a página abre sem os números. */
  indisponivel?: boolean;
};

/**
 * Estimativa que nunca derruba a página: o cálculo da base pode passar do
 * tempo limite do banco (8 s) em plano grande ou banco ocupado. Tenta de novo
 * uma vez e, se falhar, devolve a estimativa vazia marcada como indisponível.
 */
export async function estimarBaseSeguro(db: SupabaseClient, plano: Plano): Promise<Estimativa> {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      return await estimarBase(db, plano);
    } catch {
      /* tenta de novo */
    }
  }
  const vazio: EstPublico = {
    contatos: 0,
    base_sem_exclusoes: 0,
    exclusoes: 0,
    internos: 0,
    empresas: 0,
    whatsapp: 0,
    por_tipo: {},
    por_porte: {},
  };
  return {
    calculado_em: new Date().toISOString(),
    indisponivel: true,
    publicos: plano.publicos.map((p) => ({ chave: p.chave, nome: p.nome, ...vazio })),
    pecas: plano.regua.map((p) => ({
      chave: p.chave,
      canal: p.canal,
      publico: publicoDaPeca(plano, p),
      base: 0,
      reenvio: null,
    })),
    campanha: { unicos: 0, mais_de_uma: 0 },
  };
}

export async function estimarBase(db: SupabaseClient, plano: Plano): Promise<Estimativa> {
  const pecas = plano.regua
    .filter((p) => p.canal !== "tarefa")
    .map((p) => ({ chave: p.chave, publico: publicoDaPeca(plano, p) }));
  const { data, error } = await db.rpc("mkt_estimativa_plano", {
    _publicos: plano.publicos.map((p) => ({ chave: p.chave, regras: p.regras })),
    _pecas: pecas.filter((p) => p.publico),
  });
  if (error) throw new Error("Não foi possível calcular a base agora.");
  const r = data as {
    publicos: Record<string, EstPublico>;
    campanha: { unicos: number; mais_de_uma: number } | null;
  };
  const recentes = await taxasRecentes(db);
  const vazio: EstPublico = {
    contatos: 0,
    base_sem_exclusoes: 0,
    exclusoes: 0,
    internos: 0,
    empresas: 0,
    whatsapp: 0,
    por_tipo: {},
    por_porte: {},
  };
  return {
    calculado_em: new Date().toISOString(),
    publicos: plano.publicos.map((p) => ({
      chave: p.chave,
      nome: p.nome,
      ...(r.publicos?.[p.chave] ?? vazio),
    })),
    pecas: plano.regua.map((p) => {
      const pub = publicoDaPeca(plano, p);
      const est = pub ? r.publicos?.[pub] : undefined;
      const base = p.canal === "whatsapp" ? (est?.whatsapp ?? 0) : (est?.contatos ?? 0);
      const reenvio = p.reengajar
        ? { criterio: p.reengajar.criterio, ...faixaReenvio(base, p.reengajar.criterio, recentes) }
        : null;
      return {
        chave: p.chave,
        canal: p.canal,
        publico: pub,
        base,
        reenvio: reenvio && {
          criterio: reenvio.criterio,
          min: reenvio.min,
          max: reenvio.max,
          amostras: reenvio.amostras,
        },
      };
    }),
    campanha: r.campanha ?? { unicos: 0, mais_de_uma: 0 },
  };
}

/** Taxas das últimas 10 campanhas de e-mail enviadas (mesma função dos resultados). */
async function taxasRecentes(db: SupabaseClient) {
  const { data: ids } = await db
    .from("email_campanhas")
    .select("id")
    .eq("status", "enviada")
    .order("updated_at", { ascending: false })
    .limit(10);
  if (!ids?.length) return [];
  const { data } = await db.rpc("mkt_resultados_email", { _ids: ids.map((i) => i.id) });
  return ((data ?? []) as Array<{ enviados: number; aberturas: number; cliques: number }>).map(
    (c) => ({
      enviados: Number(c.enviados),
      aberturas: Number(c.aberturas),
      cliques: Number(c.cliques),
    }),
  );
}

/**
 * Link novo para o revisor sem derrubar os já enviados: o código anterior fica
 * guardado no evento ("hash_anterior") e a página pública ainda aceita. Só
 * desativar o revisor ou o fim do prazo bloqueiam o acesso.
 */
export async function trocarLinkDoRevisor(
  db: SupabaseClient,
  revisorId: string,
): Promise<{ token: string; hashAnterior: string | null }> {
  const { data } = await db
    .from("mkt_plano_revisores")
    .select("token_hash")
    .eq("id", revisorId)
    .maybeSingle();
  const token = novoToken();
  await db
    .from("mkt_plano_revisores")
    .update({ token_hash: hashToken(token) })
    .eq("id", revisorId);
  return { token, hashAnterior: (data as { token_hash: string } | null)?.token_hash ?? null };
}

/** Id do revisor de um link antigo (trocado depois): procura o código nos eventos. */
export async function revisorDeLinkAntigo(
  db: SupabaseClient,
  token: string,
): Promise<string | null> {
  const { data } = await db
    .from("mkt_revisor_eventos")
    .select("revisor_id")
    .in("tipo", ["novo_link", "reenviado"])
    .eq("detalhe->>hash_anterior", hashToken(token))
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as { revisor_id: string | null } | null)?.revisor_id ?? null;
}

export async function evento(
  db: SupabaseClient,
  e: {
    plano_id: string;
    revisor_id: string | null;
    tipo: string;
    peca_chave?: string | null;
    detalhe?: Record<string, unknown>;
  },
) {
  await db
    .from("mkt_revisor_eventos")
    .insert({ ...e, peca_chave: e.peca_chave ?? null, detalhe: e.detalhe ?? {} });
}

/** Sino + e-mail para quem criou o plano (direto na tabela: não há sessão na página pública). */
export async function avisarCriador(
  db: SupabaseClient,
  plano: PlanoLinha,
  titulo: string,
  corpo: string,
) {
  try {
    const link = `/marketing/gerador/${plano.id}`;
    await db.from("notificacoes").insert({
      user_id: plano.criado_por,
      tipo: "mencao",
      titulo: titulo.slice(0, 200),
      corpo: corpo.slice(0, 2000),
      link,
      deal_id: null,
      criado_por: null,
    });
    const { enviarMencaoPorEmail } = await import("@/lib/notificacoes-email.server");
    await enviarMencaoPorEmail({ para: [plano.criado_por], titulo, corpo, link });
  } catch (e) {
    console.error("[revisao] aviso", e instanceof Error ? e.message : e);
  }
}

/** E-mail com o link para o revisor; responder vai para quem criou o plano. */
/** Quem faz o agendamento final dos disparos (app_settings.mkt_agendamento_responsaveis); padrão: Talita e Letícia. */
const AGENDAMENTO_PADRAO = [
  "94382594-3268-40e0-9f64-3bdeba040f7d",
  "5adf9527-a843-43cc-b5e6-d5d9898887d1",
];
async function responsaveisAgendamento(db: SupabaseClient): Promise<string[]> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "mkt_agendamento_responsaveis")
    .maybeSingle();
  const v = (data as { value?: unknown } | null)?.value;
  return Array.isArray(v) && v.length ? v.map(String) : AGENDAMENTO_PADRAO;
}

/** Peça em uma linha: chave, canal, data e hora sugeridas e o assunto. */
export function descreverPeca(p: Plano["regua"][number]) {
  const canal = p.canal === "email" ? "E-mail" : p.canal === "whatsapp" ? "WhatsApp" : "Tarefa";
  const [a, m, d] = p.data.split("-");
  const titulo =
    p.canal === "email" ? p.assunto : p.canal === "whatsapp" ? p.cabecalho || p.assunto : p.titulo;
  return `${p.chave} · ${canal} · ${d}/${m}/${a} às ${p.hora}${titulo ? ` · ${titulo}` : ""}`;
}

/**
 * Avisa quem criou o plano e quem agenda os disparos (no Compass e por e-mail). O link de
 * revisão só confirma texto e data: o agendamento final é sempre feito por essas pessoas.
 */
export async function avisarResponsaveis(
  db: SupabaseClient,
  plano: PlanoLinha,
  titulo: string,
  corpo: string,
) {
  try {
    const para = [...new Set([plano.criado_por, ...(await responsaveisAgendamento(db))])];
    const link = `/marketing/gerador/${plano.id}`;
    await db.from("notificacoes").insert(
      para.map((user_id) => ({
        user_id,
        tipo: "mencao",
        titulo: titulo.slice(0, 200),
        corpo: corpo.slice(0, 2000),
        link,
        deal_id: null,
        criado_por: null,
      })),
    );
    const { enviarMencaoPorEmail } = await import("@/lib/notificacoes-email.server");
    await enviarMencaoPorEmail({ para, titulo, corpo, link });
  } catch (e) {
    console.error("[revisao] aviso", e instanceof Error ? e.message : e);
  }
}

export async function enviarLink(
  db: SupabaseClient,
  plano: PlanoLinha,
  revisor: { id: string; nome: string; email: string; expira_em: string },
  token: string,
  motivo: "novo" | "mudou" | "reenvio",
) {
  const { data: criador } = await db
    .from("profiles")
    .select("email,full_name")
    .eq("id", plano.criado_por)
    .maybeSingle();
  const link = linkDoRevisor(token);
  const prazo = new Date(revisor.expira_em).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const primeiro = revisor.nome.trim().split(/\s+/)[0];
  const frase =
    motivo === "mudou"
      ? `Algumas peças da campanha "${plano.nome}" mudaram depois da sua revisão. Pode dar uma olhada de novo? A página mostra o antes e o depois.`
      : motivo === "reenvio"
        ? `Segue de novo o seu link para revisar a campanha "${plano.nome}". Use este: o link anterior deixou de valer. O que você já comentou e aprovou continua lá.`
        : `Você foi convidado para revisar a campanha "${plano.nome}". Pelo link você vê as peças como vão chegar, a estimativa de quem recebe, comenta e aprova.`;
  const texto = `Olá, ${primeiro}!\n\n${frase}\n\n${link}\n\nPrazo para aprovar: ${prazo}.\n\nGrou`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111827;max-width:560px">
<p>Olá, ${esc(primeiro)}!</p><p>${esc(frase)}</p>
<p><a href="${link}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">Revisar a campanha</a></p>
<p style="color:#6b7280;font-size:13px">Prazo para aprovar: ${prazo}. Este link é só seu; não encaminhe.</p><p>Grou</p></div>`;
  let status = "ok";
  let erro: string | null = null;
  try {
    const { sendEmail } = await import("@/lib/sdr/meeting-invite.server");
    await sendEmail({
      from: REMETENTE,
      to: [revisor.email],
      replyTo: criador?.email ?? null,
      subject:
        motivo === "mudou"
          ? `Peças alteradas: ${plano.nome}`
          : `Revisão da campanha: ${plano.nome}`,
      html,
      text: texto,
    });
    await db
      .from("mkt_plano_revisores")
      .update({ enviado_em: new Date().toISOString() })
      .eq("id", revisor.id);
  } catch (e) {
    status = "erro";
    erro = e instanceof Error ? e.message : String(e);
  }
  await db.from("integration_logs").insert({
    provider: "resend",
    action: "mkt_revisao_email",
    status,
    detail: { plano_id: plano.id, revisor_id: revisor.id, motivo, erro },
  });
  return status === "ok";
}

/**
 * Depois de salvar o plano: compara a versão de cada peça com a que cada
 * revisor viu. Peça decidida que mudou volta a pendente, o revisor recebe um
 * link novo (o antigo continua valendo) e o plano deixa de estar "aprovado
 * pelos solicitantes".
 */
export async function sincronizarRevisoes(planoId: string) {
  const db = await admin();
  const plano = await carregarPlano(db, planoId);
  const { data: revisores } = await db
    .from("mkt_plano_revisores")
    .select(
      "id,plano_id,nome,email,criado_por,status,expira_em,revogado_em,ultimo_aviso_em,base_aprovada",
    )
    .eq("plano_id", planoId)
    .is("revogado_em", null);
  if (!revisores?.length) return { reenviados: 0 };
  const atuais = pecasRevisaveis(plano.plano).map((p) => ({
    chave: p.chave,
    hash: hashDaPeca(p),
    conteudo: conteudoDaPeca(p),
  }));
  let reenviados = 0;
  let algumMudou = false;
  for (const rev of revisores as Revisor[]) {
    const { data: salvas } = await db
      .from("mkt_revisor_pecas")
      .select("peca_chave,hash,status,anterior,conteudo")
      .eq("revisor_id", rev.id);
    const lista = (salvas ?? []) as Array<{
      peca_chave: string;
      hash: string;
      status: SituacaoRevisor;
      anterior: unknown;
      conteudo: unknown;
    }>;
    const r = reconciliar(
      lista,
      atuais,
      (c) => lista.find((s) => s.peca_chave === c)?.conteudo ?? null,
    );
    if (r.novas.length)
      await db.from("mkt_revisor_pecas").insert(
        r.novas.map((n) => ({
          revisor_id: rev.id,
          peca_chave: n.peca_chave,
          hash: n.hash,
          conteudo: atuais.find((a) => a.chave === n.peca_chave)!.conteudo,
        })),
      );
    // Só a hora mudou: guarda a versão nova e mantém a decisão do revisor.
    for (const h of r.soHora)
      await db
        .from("mkt_revisor_pecas")
        .update({
          hash: h.hash,
          conteudo: atuais.find((a) => a.chave === h.peca_chave)!.conteudo,
        })
        .eq("revisor_id", rev.id)
        .eq("peca_chave", h.peca_chave);
    for (const m of r.mudaram) {
      await db
        .from("mkt_revisor_pecas")
        .update({
          hash: m.hash,
          conteudo: atuais.find((a) => a.chave === m.peca_chave)!.conteudo,
          anterior: m.anterior,
          mudou_em: new Date().toISOString(),
          status: "pendente",
          decidido_em: null,
        })
        .eq("revisor_id", rev.id)
        .eq("peca_chave", m.peca_chave);
      await evento(db, {
        plano_id: planoId,
        revisor_id: rev.id,
        tipo: "peca_mudou",
        peca_chave: m.peca_chave,
        detalhe: { status_antes: m.status_antes },
      });
    }
    if (r.removidas.length)
      await db
        .from("mkt_revisor_pecas")
        .delete()
        .eq("revisor_id", rev.id)
        .in("peca_chave", r.removidas);
    const mudouAlgo = r.mudaram.length > 0 || r.novas.length > 0;
    if (mudouAlgo && rev.status !== "pendente") {
      const { data: pecas } = await db
        .from("mkt_revisor_pecas")
        .select("status")
        .eq("revisor_id", rev.id);
      const nova = situacaoDoRevisor((pecas ?? []) as Array<{ status: SituacaoRevisor }>, false);
      await db
        .from("mkt_plano_revisores")
        .update({ status: nova, decidido_em: null, updated_at: new Date().toISOString() })
        .eq("id", rev.id);
      algumMudou = true;
    }
    if (precisaReenviar(r) || (r.novas.length && rev.status === "aprovou")) {
      // Link novo por e-mail (só guardamos o hash, então não dá para reenviar o
      // antigo). O antigo continua valendo: o hash dele fica no evento.
      const { token, hashAnterior } = await trocarLinkDoRevisor(db, rev.id);
      if (await enviarLink(db, plano, rev, token, "mudou")) reenviados++;
      await evento(db, {
        plano_id: planoId,
        revisor_id: rev.id,
        tipo: "reenviado",
        detalhe: { motivo: "peca_mudou", hash_anterior: hashAnterior },
      });
    }
  }
  if (algumMudou && plano.status === "aprovado_solicitantes")
    await db
      .from("mkt_planos")
      .update({ status: "em_revisao" })
      .eq("id", planoId)
      .eq("status", "aprovado_solicitantes");
  return { reenviados };
}

/** Avisa os comentários do link ainda não avisados, no máximo a cada 10 min por revisor. */
export async function avisarComentarios(
  db: SupabaseClient,
  plano: PlanoLinha,
  rev: Revisor,
  forcar = false,
) {
  if (!forcar && !podeAvisarAgora(rev.ultimo_aviso_em)) return;
  const { data: pend } = await db
    .from("mkt_plano_comentarios")
    .select("id,peca_chave,texto")
    .eq("revisor_id", rev.id)
    .is("avisado_em", null);
  if (!pend?.length) return;
  const agora = new Date().toISOString();
  await db
    .from("mkt_plano_comentarios")
    .update({ avisado_em: agora })
    .in(
      "id",
      pend.map((c) => c.id),
    );
  await db.from("mkt_plano_revisores").update({ ultimo_aviso_em: agora }).eq("id", rev.id);
  const corpo = pend
    .slice(0, 5)
    .map((c) => `${c.peca_chave ?? "Geral"}: ${c.texto.slice(0, 200)}`)
    .join("\n");
  await avisarCriador(
    db,
    plano,
    pend.length === 1
      ? `${rev.nome} comentou em ${plano.nome}`
      : `${rev.nome} fez ${pend.length} comentários em ${plano.nome}`,
    corpo + (pend.length > 5 ? `\n… e mais ${pend.length - 5}` : ""),
  );
}

/**
 * Rotina (gancho das automações, de 5 em 5 minutos): avisa os comentários do link
 * que ficaram esperando a janela de 10 min, mesmo que o revisor tenha parado de
 * mexer na página.
 */
export async function avisarComentariosPendentes() {
  const db = await admin();
  const { data: pend, error } = await db
    .from("mkt_plano_comentarios")
    .select("revisor_id")
    .eq("origem", "link")
    .is("avisado_em", null)
    .not("revisor_id", "is", null)
    .limit(500);
  if (error) throw new Error(error.message);
  const ids = [...new Set((pend ?? []).map((c) => c.revisor_id as string))];
  if (!ids.length) return { avisados: 0 };
  const { data: revs } = await db
    .from("mkt_plano_revisores")
    .select(
      "id,plano_id,nome,email,criado_por,status,expira_em,revogado_em,ultimo_aviso_em,base_aprovada",
    )
    .in("id", ids);
  const lista = (revs ?? []) as Revisor[];
  const prontos = new Set(revisoresParaAvisar(pend ?? [], lista));
  let avisados = 0;
  const planos = new Map<string, PlanoLinha>();
  for (const rev of lista.filter((r) => prontos.has(r.id))) {
    try {
      if (!planos.has(rev.plano_id))
        planos.set(rev.plano_id, await carregarPlano(db, rev.plano_id));
      await avisarComentarios(db, planos.get(rev.plano_id)!, rev);
      avisados++;
    } catch (e) {
      console.error("[revisao] aviso pendente", e instanceof Error ? e.message : e);
    }
  }
  return { avisados };
}
