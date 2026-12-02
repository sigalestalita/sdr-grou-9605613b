import { createServerFn } from "@tanstack/react-start";
import { getRequestIP, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";

/*
 * Página pública /revisao/<token>, sem login. Tudo pelo service role e sempre
 * a partir do hash do token. Nunca devolve contatos, só números da base; o
 * link nunca publica, agenda nem envia campanha.
 */
const Token = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Link inválido");
export const VerRevisaoSchema = z.object({ token: Token });
export const ComentarLinkSchema = z.object({
  token: Token,
  peca_chave: z.string().max(60).nullable(),
  texto: z.string().trim().min(1).max(3000),
  trecho: z.string().max(2000).nullable().default(null),
  trecho_inicio: z.number().int().min(0).nullable().default(null),
  trecho_fim: z.number().int().min(0).nullable().default(null),
});
export const DecidirPecaSchema = z
  .object({
    token: Token,
    peca_chave: z.string().max(60),
    decisao: z.enum(["aprovou", "pediu_ajuste"]),
    comentario: z.string().trim().max(3000).default(""),
  })
  .refine(
    (d) => d.decisao === "aprovou" || d.comentario.length > 0,
    "Explique o ajuste no comentário.",
  );

async function contexto(token: string) {
  setResponseHeader("Cache-Control", "private, no-store");
  setResponseHeader("X-Robots-Tag", "noindex, nofollow");
  const s = await import("./marketing/revisao.server");
  const db = await s.admin();
  const ip = getRequestIP({ xForwardedFor: true }) ?? "sem-ip";
  const { data: livre } = await db.rpc("mkt_registrar_tentativa", {
    _ip: `revisao:${ip}`,
    _max: 120,
    _janela_min: 10,
  });
  if (livre === false) throw new Error("Muitas tentativas. Aguarde alguns minutos.");
  const { data: rev } = await db
    .from("mkt_plano_revisores")
    .select(
      "id,plano_id,nome,email,criado_por,status,expira_em,revogado_em,ultimo_aviso_em,base_aprovada",
    )
    .eq("token_hash", s.hashToken(token))
    .maybeSingle();
  const { validadeDoLink } = await import("./marketing/revisao");
  const v = validadeDoLink(rev as { revogado_em: string | null; expira_em: string } | null);
  if (v !== "ok")
    throw new Error(
      v === "revogado"
        ? "Este link foi desativado."
        : v === "expirado"
          ? "O prazo deste link terminou."
          : "Link inválido.",
    );
  const revisor = rev as import("./marketing/revisao.server").Revisor;
  const plano = await s.carregarPlano(db, revisor.plano_id);
  return { s, db, revisor, plano };
}

async function garantirPecas(c: Awaited<ReturnType<typeof contexto>>) {
  const { conteudoDaPeca } = await import("./marketing/revisao");
  const { data } = await c.db
    .from("mkt_revisor_pecas")
    .select("peca_chave")
    .eq("revisor_id", c.revisor.id);
  const tem = new Set((data ?? []).map((x) => x.peca_chave));
  const faltam = c.plano.plano.regua.filter((p) => !tem.has(p.chave));
  if (faltam.length)
    await c.db.from("mkt_revisor_pecas").insert(
      faltam.map((p) => ({
        revisor_id: c.revisor.id,
        peca_chave: p.chave,
        hash: c.s.hashDaPeca(p),
        conteudo: conteudoDaPeca(p),
      })),
    );
}

const primeiroNome = (s: string | null | undefined) => (s ?? "").trim().split(/\s+/)[0] || "Grou";

export async function verRevisaoNucleo(data: z.infer<typeof VerRevisaoSchema>) {
  const c = await contexto(data.token);
  await garantirPecas(c);
  await c.db
    .from("mkt_plano_revisores")
    .update({ ultimo_acesso_em: new Date().toISOString() })
    .eq("id", c.revisor.id);
  const { renderEmail } = await import("./email-marketing/render");
  const { conteudoDaPeca } = await import("./marketing/revisao");
  const p = c.plano.plano;
  const [estimativa, pecasDb, comentarios] = await Promise.all([
    c.s.estimarBase(c.db, p),
    c.db
      .from("mkt_revisor_pecas")
      .select("peca_chave,status,decidido_em,anterior,mudou_em")
      .eq("revisor_id", c.revisor.id),
    c.db
      .from("mkt_plano_comentarios")
      .select("id,peca_chave,texto,trecho,origem,revisor_id,resposta_de,autor,created_at")
      .eq("plano_id", c.plano.id)
      .order("created_at"),
  ]);
  const todos = comentarios.data ?? [];
  const meus = todos.filter((x) => x.revisor_id === c.revisor.id && !x.resposta_de);
  const idsMeus = new Set(meus.map((m) => m.id));
  const respostas = todos.filter((x) => x.resposta_de && idsMeus.has(x.resposta_de));
  const autores = [...new Set(respostas.map((r) => r.autor))];
  const { data: perfis } = autores.length
    ? await c.db.from("profiles").select("id,full_name").in("id", autores)
    : { data: [] as Array<{ id: string; full_name: string | null }> };
  const nomePublico = (k: string | null) =>
    p.publicos.find((x) => x.chave === k)?.nome ?? "Sem público definido";
  const semLinks = (html: string) =>
    html.replace(
      /href="([^"]*)"/gi,
      (_, u: string) => `title="Destino: ${u}" style="cursor:help" data-destino="${u}"`,
    );
  const pecas = p.regua.map((x) => {
    const est = estimativa.pecas.find((e) => e.chave === x.chave)!;
    const base = {
      chave: x.chave,
      canal: x.canal,
      data: x.data,
      hora: x.hora,
      publico: nomePublico(est.publico),
      estimativa: est,
      reengajar: x.reengajar,
      objetivo: x.objetivo_da_peca,
      atual: Object.fromEntries(
        Object.entries(conteudoDaPeca(x)).map(([k, v]) => [k, JSON.stringify(v ?? null)]),
      ) as Record<string, string>,
      email: null as null | { assunto: string; preheader: string; html: string; texto: string },
      whatsapp: null as null | {
        cabecalho: string;
        modelo: string;
        rodape: string;
        botoes: string[];
      },
      tarefa: null as null | { titulo: string; texto: string },
    };
    if (x.canal === "email") {
      const r = renderEmail({
        assunto: x.assunto,
        preheader: x.preheader,
        corpo: x.corpo,
        formato: x.formato,
        contato: { email: "" },
        urlClique: null,
        urlAbertura: null,
        urlDescadastro: "https://compass.grougp.com",
        imagemTopo: x.imagem_topo,
      });
      return {
        ...base,
        email: {
          assunto: r.assunto,
          preheader: x.preheader,
          html: semLinks(r.html),
          texto: r.texto,
        },
      };
    }
    if (x.canal === "whatsapp")
      return {
        ...base,
        whatsapp: {
          cabecalho: x.cabecalho,
          modelo: x.modelo,
          rodape: x.rodape,
          botoes: x.botoes.map((b) => b.text),
        },
      };
    const para =
      x.para === "cs_responsavel"
        ? "o CS responsável pela empresa"
        : x.para === "comercial_responsavel"
          ? "o comercial responsável pela empresa"
          : "uma pessoa do time";
    const gatilho = {
      clicou: "clicar",
      abriu_2x: "abrir duas vezes",
      respondeu_whatsapp_quero: "responder com interesse no WhatsApp",
    }[x.gatilho];
    return {
      ...base,
      tarefa: {
        titulo: x.titulo,
        texto: `Quando o contato ${gatilho} na peça ${x.referencia ?? "principal"}, ${para} recebe a tarefa: ${x.instrucao}`,
      },
    };
  });
  return {
    plano: {
      nome: c.plano.nome,
      solicitante: c.plano.solicitante,
      inicio: c.plano.inicio,
      fim: c.plano.fim,
      remetente: `${p.remetente_nome} <${p.remetente_email}>`,
      nutricao: p.nutricao
        ? {
            texto: `Quem clicar em ${p.nutricao.principal} e não responder nem abrir negócio em ${p.nutricao.dias} dias recebe ${p.nutricao.emails.length} e-mails de nutrição. A sequência para quem responder ou abrir negócio.`,
            emails: p.nutricao.emails.map((e) => ({
              chave: e.chave,
              dias: e.dias,
              assunto: e.assunto,
            })),
          }
        : null,
    },
    revisor: {
      nome: primeiroNome(c.revisor.nome),
      status: c.revisor.status,
      expira_em: c.revisor.expira_em,
    },
    estimativa,
    pecas,
    estados: pecasDb.data ?? [],
    comentarios: meus.map((m) => ({
      id: m.id,
      peca_chave: m.peca_chave,
      texto: m.texto,
      trecho: m.trecho,
      created_at: m.created_at,
      respostas: respostas
        .filter((r) => r.resposta_de === m.id)
        .map((r) => ({
          id: r.id,
          texto: r.texto,
          created_at: r.created_at,
          autor: primeiroNome(perfis?.find((x) => x.id === r.autor)?.full_name),
        })),
    })),
  };
}
export const verRevisao = createServerFn({ method: "POST" })
  .inputValidator((d) => VerRevisaoSchema.parse(d))
  .handler(({ data }) => verRevisaoNucleo(data));

async function inserirComentario(
  c: Awaited<ReturnType<typeof contexto>>,
  d: {
    peca_chave: string | null;
    texto: string;
    trecho?: string | null;
    trecho_inicio?: number | null;
    trecho_fim?: number | null;
  },
) {
  if (d.peca_chave && !c.plano.plano.regua.some((x) => x.chave === d.peca_chave))
    throw new Error("Peça não encontrada.");
  const { error } = await c.db.from("mkt_plano_comentarios").insert({
    plano_id: c.plano.id,
    peca_chave: d.peca_chave,
    // autor é obrigatório: fica quem criou o plano; o nome mostrado é o do revisor.
    autor: c.plano.criado_por,
    revisor_id: c.revisor.id,
    origem: "link",
    texto: d.texto,
    trecho: d.trecho ?? null,
    trecho_inicio: d.trecho_inicio ?? null,
    trecho_fim: d.trecho_fim ?? null,
  });
  if (error) throw new Error("Não foi possível salvar o comentário.");
}

export async function comentarPeloLinkNucleo(data: z.infer<typeof ComentarLinkSchema>) {
  const c = await contexto(data.token);
  await inserirComentario(c, data);
  await c.s.avisarComentarios(c.db, c.plano, c.revisor);
  return { ok: true };
}
export const comentarPeloLink = createServerFn({ method: "POST" })
  .inputValidator((d) => ComentarLinkSchema.parse(d))
  .handler(({ data }) => comentarPeloLinkNucleo(data));

export async function decidirPecaNucleo(data: z.infer<typeof DecidirPecaSchema>) {
  const c = await contexto(data.token);
  await garantirPecas(c);
  const peca = c.plano.plano.regua.find((x) => x.chave === data.peca_chave);
  if (!peca) throw new Error("Peça não encontrada.");
  if (data.comentario)
    await inserirComentario(c, { peca_chave: data.peca_chave, texto: data.comentario });
  const agora = new Date().toISOString();
  await c.db
    .from("mkt_revisor_pecas")
    .update({ status: data.decisao, decidido_em: agora, hash: c.s.hashDaPeca(peca) })
    .eq("revisor_id", c.revisor.id)
    .eq("peca_chave", data.peca_chave);
  const { situacaoDoRevisor } = await import("./marketing/revisao");
  const { data: pecas } = await c.db
    .from("mkt_revisor_pecas")
    .select("status")
    .eq("revisor_id", c.revisor.id);
  const status = situacaoDoRevisor(
    (pecas ?? []) as Array<{ status: "pendente" | "aprovou" | "pediu_ajuste" }>,
    false,
  );
  await c.db
    .from("mkt_plano_revisores")
    .update({ status, decidido_em: status === "pendente" ? null : agora, updated_at: agora })
    .eq("id", c.revisor.id);
  await c.s.evento(c.db, {
    plano_id: c.plano.id,
    revisor_id: c.revisor.id,
    tipo: data.decisao === "aprovou" ? "aprovou_peca" : "ajuste_peca",
    peca_chave: data.peca_chave,
  });
  if (data.decisao === "pediu_ajuste") {
    if (c.plano.status === "aprovado_solicitantes")
      await c.db
        .from("mkt_planos")
        .update({ status: "em_revisao" })
        .eq("id", c.plano.id)
        .eq("status", "aprovado_solicitantes");
    await c.s.avisarComentarios(c.db, c.plano, c.revisor, true);
    await c.s.avisarCriador(
      c.db,
      c.plano,
      `${c.revisor.nome} pediu ajuste em ${data.peca_chave}`,
      `${c.plano.nome}: ${data.comentario}`,
    );
  }
  return { ok: true, status };
}
export const decidirPeca = createServerFn({ method: "POST" })
  .inputValidator((d) => DecidirPecaSchema.parse(d))
  .handler(({ data }) => decidirPecaNucleo(data));

export async function aprovarCampanhaNucleo(data: z.infer<typeof VerRevisaoSchema>) {
  const c = await contexto(data.token);
  const { podeAprovarCampanha } = await import("./marketing/revisao");
  const { data: pecas } = await c.db
    .from("mkt_revisor_pecas")
    .select("peca_chave,status")
    .eq("revisor_id", c.revisor.id);
  const chaves = c.plano.plano.regua.map((x) => x.chave);
  if (
    !podeAprovarCampanha(
      chaves,
      (pecas ?? []) as Array<{
        peca_chave: string;
        status: "pendente" | "aprovou" | "pediu_ajuste";
      }>,
    )
  )
    throw new Error("Aprove todas as peças antes de aprovar a campanha.");
  const est = await c.s.estimarBase(c.db, c.plano.plano);
  const agora = new Date().toISOString();
  await c.db
    .from("mkt_plano_revisores")
    .update({
      status: "aprovou",
      decidido_em: agora,
      updated_at: agora,
      base_aprovada: Object.fromEntries(est.pecas.map((p) => [p.chave, p.base])),
    })
    .eq("id", c.revisor.id);
  await c.s.evento(c.db, {
    plano_id: c.plano.id,
    revisor_id: c.revisor.id,
    tipo: "aprovou_campanha",
    detalhe: { unicos: est.campanha.unicos },
  });
  await c.s.avisarComentarios(c.db, c.plano, c.revisor, true);
  const { data: todos } = await c.db
    .from("mkt_plano_revisores")
    .select("status")
    .eq("plano_id", c.plano.id)
    .is("revogado_em", null);
  const todosAprovaram = (todos ?? []).every((r) => r.status === "aprovou");
  if (todosAprovaram)
    await c.db
      .from("mkt_planos")
      .update({ status: "aprovado_solicitantes" })
      .eq("id", c.plano.id)
      .in("status", ["rascunho", "em_revisao"]);
  await c.s.avisarCriador(
    c.db,
    c.plano,
    todosAprovaram
      ? `Solicitantes aprovaram ${c.plano.nome}`
      : `${c.revisor.nome} aprovou ${c.plano.nome}`,
    todosAprovaram
      ? "Todos os revisores aprovaram. A gestão pode aprovar e publicar."
      : "Aprovação registrada pelo link de revisão.",
  );
  return { ok: true, todosAprovaram };
}
export const aprovarCampanha = createServerFn({ method: "POST" })
  .inputValidator((d) => VerRevisaoSchema.parse(d))
  .handler(({ data }) => aprovarCampanhaNucleo(data));
