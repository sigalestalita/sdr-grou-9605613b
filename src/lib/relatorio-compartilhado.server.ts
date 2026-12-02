import * as nodeCrypto from "node:crypto";
import { getRequestIP, setResponseHeader } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import type { Database, Json } from "@/integrations/supabase/types";
import type { CtxNucleo } from "@/lib/nucleo";
import {
  expiracao,
  funilPublico,
  horasContinuas,
  htmlSemRastreio,
  linksPublicos,
  testesAb,
  totais,
  validadeDoRelatorio,
  type CriarRelatorio,
  type EmailNumeros,
} from "./marketing/relatorio";
import type {
  ListarRelatoriosSchema,
  RevogarRelatorioSchema,
  VerRelatorioSchema,
} from "./relatorio-compartilhado.functions";

/*
 * Núcleo do relatório compartilhável (só servidor). O link público lê pelo
 * service role a partir do hash do token e devolve só agregados: nenhum
 * contato, e-mail, telefone ou empresa sai daqui.
 */
type Db = SupabaseClient<Database>;
const n = (v: unknown) => Number(v ?? 0) || 0;
const hash = (t: string) => nodeCrypto.createHash("sha256").update(t).digest("hex");

function hashSenha(senha: string) {
  const sal = nodeCrypto.randomBytes(16);
  const h = nodeCrypto.scryptSync(senha, sal, 32);
  return `scrypt$${sal.toString("base64url")}$${h.toString("base64url")}`;
}
function confereSenha(senha: string, guardado: string) {
  const [, sal, h] = guardado.split("$");
  if (!sal || !h) return false;
  const esperado = Buffer.from(h, "base64url");
  const calc = nodeCrypto.scryptSync(senha, Buffer.from(sal, "base64url"), esperado.length);
  return nodeCrypto.timingSafeEqual(calc, esperado);
}

async function admin(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Db;
}

const erro = <T>(r: { data: T; error: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

/** Monta o relatório. Usa o cliente que recebe (o da pessoa na foto, o service role ao vivo). */
async function montar(
  db: Db,
  r: { titulo: string; tipo: string; plano_id: string | null; email_ids: string[]; whatsapp_ids: string[] },
) {
  const emailIds = r.email_ids;
  const waIds = r.whatsapp_ids;
  const [numeros, meta, links, horas, dias, whats, plano, funil] = await Promise.all([
    emailIds.length ? db.rpc("mkt_resultados_email", { _ids: emailIds }).then(erro) : [],
    emailIds.length
      ? db
          .from("email_campanhas")
          .select(
            "id,nome,assunto,preheader,corpo,formato,imagem_topo,remetente_nome,destinatarios,iniciada_em",
          )
          .in("id", emailIds)
          .then(erro)
      : [],
    emailIds.length ? db.rpc("mkt_cliques_por_link", { _ids: emailIds }).then(erro) : [],
    emailIds.length ? db.rpc("mkt_linha_por_hora", { _emails: emailIds }).then(erro) : [],
    db.rpc("mkt_linha_do_tempo", { _emails: emailIds, _whats: waIds }).then(erro),
    waIds.length ? db.rpc("mkt_resultados_whatsapp", { _ids: waIds }).then(erro) : [],
    r.plano_id
      ? db.from("mkt_planos").select("nome,inicio,fim").eq("id", r.plano_id).maybeSingle().then(erro)
      : null,
    r.plano_id
      ? db.rpc("mkt_funil_plano", { _plano: r.plano_id, _limite: 0, _offset: 0 }).then(erro)
      : null,
  ]);

  const emails: EmailNumeros[] = emailIds
    .map((id) => (numeros ?? []).find((e) => e.campanha_id === id))
    .filter((e) => !!e)
    .map((e) => ({
      campanha_id: e.campanha_id,
      nome: e.nome,
      assunto: e.assunto,
      enviados: n(e.enviados),
      falhas: n(e.falhas),
      aberturas: n(e.aberturas),
      cliques: n(e.cliques),
      descadastros: n(e.descadastros),
      respostas: n(e.respostas),
      aberturas_brutas: n(e.aberturas_brutas),
      cliques_brutos: n(e.cliques_brutos),
    }));

  const { renderEmail } = await import("./email-marketing/render");
  const pecas = emails.map((e) => {
    const m = (meta ?? []).find((x) => x.id === e.campanha_id);
    if (!m) return null;
    const html = renderEmail({
      assunto: m.assunto,
      preheader: m.preheader,
      corpo: m.corpo,
      formato: m.formato === "html" ? "html" : "texto",
      contato: { email: "" },
      urlClique: null,
      urlAbertura: null,
      urlDescadastro: "#",
      imagemTopo: m.imagem_topo,
    }).html;
    return {
      campanha_id: e.campanha_id,
      nome: m.nome,
      remetente: m.remetente_nome,
      assunto: m.assunto,
      preheader: m.preheader ?? "",
      base: n(m.destinatarios),
      iniciada_em: m.iniciada_em,
      html: htmlSemRastreio(html),
    };
  });

  const funilTotais =
    funil && typeof funil === "object" && !Array.isArray(funil)
      ? ((funil as Record<string, Json>).totais as Record<string, unknown> | null)
      : null;

  return {
    titulo: r.titulo,
    tipo: r.tipo,
    gerado_em: new Date().toISOString(),
    plano: plano ? { nome: plano.nome, inicio: plano.inicio, fim: plano.fim } : null,
    emails,
    pecas: pecas.filter((p) => !!p),
    totais: totais(emails),
    testes: testesAb(emails),
    links: linksPublicos(
      (links ?? []).map((l) => ({
        campanha_id: l.campanha_id,
        url: l.url,
        humanos: n(l.humanos),
        cliques: n(l.cliques),
      })),
    ),
    horas: horasContinuas(
      (horas ?? []).map((h) => ({
      hora: h.hora,
      envios: n(h.envios),
      aberturas: n(h.aberturas),
      cliques: n(h.cliques),
      })),
    ),
    dias: (dias ?? []).map((d) => ({
      dia: d.dia,
      envios: n(d.envios),
      aberturas: n(d.aberturas),
      cliques: n(d.cliques),
      respostas: n(d.respostas),
    })),
    whatsapp: (whats ?? []).map((w) => ({
      nome: w.nome,
      enviados: n(w.enviados),
      entregues: n(w.entregues),
      lidos: n(w.lidos),
      respostas: n(w.respostas),
      falhas: n(w.falhas),
      botoes: Object.entries((w.botoes ?? {}) as Record<string, unknown>).map(([texto, q]) => ({
        texto,
        cliques: n(q),
      })),
    })),
    funil: r.plano_id ? funilPublico(funilTotais) : null,
  };
}
export type RelatorioPublico = Awaited<ReturnType<typeof montar>>;

export async function criarRelatorioNucleo(ctx: CtxNucleo, d: CriarRelatorio) {
  let emailIds = [...new Set(d.email_ids)];
  let waIds = [...new Set(d.whatsapp_ids)];
  if (d.plano_id) {
    const [em, wa] = await Promise.all([
      ctx.supabase.from("email_campanhas").select("id").eq("plano_id", d.plano_id).then(erro),
      ctx.supabase.from("whatsapp_campaigns").select("id").eq("plano_id", d.plano_id).then(erro),
    ]);
    emailIds = [...new Set([...emailIds, ...(em ?? []).map((x) => x.id)])].slice(0, 8);
    waIds = [...new Set([...waIds, ...(wa ?? []).map((x) => x.id)])].slice(0, 4);
  }
  if (emailIds.length + waIds.length === 0)
    throw new Error("Escolha ao menos uma campanha com envios.");
  // A pessoa precisa enxergar as campanhas (RLS) para compartilhá-las.
  const vistas = emailIds.length
    ? ((await ctx.supabase.from("email_campanhas").select("id").in("id", emailIds).then(erro)) ?? [])
    : [];
  if (vistas.length !== emailIds.length) throw new Error("Campanha não encontrada.");

  const base = {
    titulo: d.titulo,
    tipo: d.tipo,
    plano_id: d.plano_id,
    email_ids: emailIds,
    whatsapp_ids: waIds,
  };
  const foto = d.modo === "foto" ? await montar(ctx.supabase, base) : null;
  const token = nodeCrypto.randomBytes(32).toString("base64url");
  const { data, error } = await ctx.supabase
    .from("relatorios_compartilhados")
    .insert({
      ...base,
      marca: d.marca,
      modo: d.modo,
      foto: foto as unknown as Json,
      foto_em: foto ? foto.gerado_em : null,
      token_hash: hash(token),
      senha_hash: d.senha ? hashSenha(d.senha) : null,
      expira_em: expiracao(d.validade_dias),
      criado_por: ctx.userId,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { id: data.id, token };
}

export async function listarRelatoriosNucleo(
  ctx: CtxNucleo,
  d: z.infer<typeof ListarRelatoriosSchema>,
) {
  let q = ctx.supabase
    .from("relatorios_compartilhados")
    .select(
      "id,titulo,tipo,marca,modo,expira_em,revogado_em,acessos,ultimo_acesso_em,created_at,criado_por,senha_hash",
    )
    .order("created_at", { ascending: false })
    .limit(20);
  if (d.plano_id) q = q.eq("plano_id", d.plano_id);
  if (d.email_id) q = q.contains("email_ids", [d.email_id]);
  const linhas = (await q.then(erro)) ?? [];
  return linhas.map(({ senha_hash, ...l }) => ({
    ...l,
    com_senha: !!senha_hash,
    estado: validadeDoRelatorio(l),
    meu: l.criado_por === ctx.userId,
  }));
}

export async function revogarRelatorioNucleo(
  ctx: CtxNucleo,
  d: z.infer<typeof RevogarRelatorioSchema>,
) {
  const { data, error } = await ctx.supabase
    .from("relatorios_compartilhados")
    .update({ revogado_em: new Date().toISOString() })
    .eq("id", d.id)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Só quem criou o link ou a gestão pode desativá-lo.");
  return { ok: true };
}

export async function verRelatorioNucleo(d: z.infer<typeof VerRelatorioSchema>) {
  setResponseHeader("Cache-Control", "private, no-store");
  setResponseHeader("X-Robots-Tag", "noindex, nofollow");
  const db = await admin();
  const ip = getRequestIP({ xForwardedFor: true }) ?? "sem-ip";
  const { data: livre } = await db.rpc("mkt_registrar_tentativa", {
    _ip: `relatorio:${ip}`,
    _max: 120,
    _janela_min: 10,
  });
  if (livre === false) throw new Error("Muitas tentativas. Aguarde alguns minutos.");

  const { data: r } = await db
    .from("relatorios_compartilhados")
    .select(
      "id,titulo,tipo,marca,modo,plano_id,email_ids,whatsapp_ids,foto,foto_em,senha_hash,expira_em,revogado_em,acessos",
    )
    .eq("token_hash", hash(d.token))
    .maybeSingle();
  const v = validadeDoRelatorio(r);
  if (v !== "ok" || !r)
    throw new Error(
      v === "revogado"
        ? "Este link foi desativado."
        : v === "expirado"
          ? "O prazo deste link terminou."
          : "Link inválido.",
    );

  if (r.senha_hash) {
    if (!d.senha) return { precisa_senha: true as const, titulo: r.titulo, marca: r.marca };
    const { data: ok } = await db.rpc("mkt_registrar_tentativa", {
      _ip: `relatorio-senha:${ip}`,
      _max: 10,
      _janela_min: 15,
    });
    if (ok === false) throw new Error("Muitas tentativas de senha. Aguarde alguns minutos.");
    if (!confereSenha(d.senha, r.senha_hash))
      return { precisa_senha: true as const, titulo: r.titulo, marca: r.marca, senha_errada: true };
  }

  const relatorio =
    r.modo === "foto" && r.foto
      ? (r.foto as unknown as RelatorioPublico)
      : await montar(db, {
          titulo: r.titulo,
          tipo: r.tipo,
          plano_id: r.plano_id,
          email_ids: r.email_ids ?? [],
          whatsapp_ids: r.whatsapp_ids ?? [],
        });
  await db
    .from("relatorios_compartilhados")
    .update({ acessos: (r.acessos ?? 0) + 1, ultimo_acesso_em: new Date().toISOString() })
    .eq("id", r.id);
  return {
    precisa_senha: false as const,
    marca: r.marca as "grou" | "lumi" | "neutra",
    modo: r.modo as "ao_vivo" | "foto",
    foto_em: r.foto_em,
    relatorio: { ...relatorio, titulo: r.titulo },
  };
}
