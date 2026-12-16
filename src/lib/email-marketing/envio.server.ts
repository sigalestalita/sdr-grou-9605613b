import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { PUBLIC_SITE_URL } from "@/lib/propostas/site";
import { renderEmail, type Contato } from "./render";
import {
  pacoteParaEnvio,
  tabelaDeAssinaturaAusente,
  type LinhaAssinatura,
  type PacoteAssinatura,
} from "./assinatura";
import {
  escolherExecutivo,
  usaExecutivo,
  variaveisDoExecutivo,
  whatsappNormalizado,
  type Executivo,
} from "./executivo";
import { donoResolvido, modoResponderPara, replyToDoDestinatario } from "./responder-para";

/*
 * Envio das campanhas de e-mail pelo Resend (conector do Lovable).
 *
 * - iniciarCampanha: monta a lista (segmentação → email_envios, um por e-mail,
 *   sem descadastrados) e põe a campanha "enviando".
 * - processarFila: chamado a cada minuto pelo agendamento. Envia o próximo
 *   lote de cada campanha em envio, respeitando o limite diário configurado
 *   (app_settings.email_limite_diario; o plano gratuito do Resend aceita 100
 *   por dia, contando os e-mails automáticos do Compass) e o limite de 10
 *   chamadas por segundo. Quando acaba a lista, a campanha fica "enviada".
 * - responder_para_modo "executivo": cada destinatário responde para o
 *   e-mail do dono da empresa. "pessoa": responde para o usuário escolhido.
 *   Sem e-mail, vale o responder_para da campanha, ou marketing@ se estiver
 *   vazio. "fixo" (padrão) usa o endereço da campanha.
 * - A assinatura de quem responde (email_assinaturas) entra no HTML. Sem a
 *   tabela (migração 0052 ainda não aplicada), o envio segue sem assinatura.
 */
const GATEWAY = "https://connector-gateway.lovable.dev/resend/emails";
const db = () => supabaseAdmin as unknown as SupabaseClient;
type Row = Record<string, unknown>;

export const urlsDoEnvio = (token: string) => ({
  abertura: `${PUBLIC_SITE_URL}/api/public/email/abrir/${token}`,
  clique: (destino: string) =>
    `${PUBLIC_SITE_URL}/api/public/email/clique/${token}?u=${encodeURIComponent(destino)}`,
  descadastro: `${PUBLIC_SITE_URL}/descadastro?t=${token}`,
  descadastroUmClique: `${PUBLIC_SITE_URL}/api/public/email/descadastro?t=${token}`,
});

function chaves() {
  const lovable = process.env.LOVABLE_API_KEY;
  const resend = process.env.RESEND_API_KEY;
  if (!lovable || !resend)
    throw new Error("Resend não configurado (LOVABLE_API_KEY/RESEND_API_KEY)");
  return { lovable, resend };
}

type Campanha = {
  id: string;
  nome: string;
  assunto: string;
  preheader: string | null;
  imagem_topo?: string | null;
  corpo: string;
  formato: "texto" | "html";
  remetente_nome: string;
  remetente_email: string;
  responder_para: string | null;
  /** Ausente (coluna ainda não migrada) vale "fixo". */
  responder_para_modo?: string | null;
  /** Usuário do Compass quando o modo é "pessoa". Ausente antes da migração. */
  responder_para_usuario_id?: string | null;
  status: string;
  segmento_id: string | null;
  origem_campanha_id?: string | null;
  reengajar?: "nao_abriu" | "nao_clicou" | null;
  reengajar_ate?: string | null;
  /** "Enviar sem assinatura": o e-mail sai sem o bloco de assinatura. */
  sem_assinatura?: boolean | null;
};

/** Executivos com WhatsApp cadastrado (app_settings.executivos_contato = { user_id: { whatsapp } }). */
async function executivosCadastrados(): Promise<Map<string, Executivo>> {
  const { data } = await db()
    .from("app_settings")
    .select("value")
    .eq("key", "executivos_contato")
    .maybeSingle();
  const cfg = ((data as { value?: Record<string, { whatsapp?: string }> } | null)?.value ??
    {}) as Record<string, { whatsapp?: string }>;
  const ids = Object.keys(cfg);
  if (!ids.length) return new Map();
  const { data: perfis } = await db().from("profiles").select("id, full_name, email").in("id", ids);
  const m = new Map<string, Executivo>();
  for (const p of (perfis ?? []) as Row[]) {
    const w = whatsappNormalizado(String(cfg[String(p.id)]?.whatsapp ?? ""));
    if (w && p.full_name)
      m.set(String(p.id), {
        id: String(p.id),
        nome: String(p.full_name),
        email: (p.email as string) ?? null,
        whatsapp: w,
      });
  }
  return m;
}

/** Executivo de cada lead: comercial do CS (cliente ativo), dono da empresa, dono no RD. */
async function executivosDosLeads(
  leadIds: string[],
  cadastrados: Map<string, Executivo>,
): Promise<Map<string, Executivo>> {
  const r = new Map<string, Executivo>();
  if (!leadIds.length || !cadastrados.size) return r;
  const { data: leads } = await db()
    .from("leads")
    .select("id, company_id, rd_owner")
    .in("id", leadIds);
  const ls = (leads ?? []) as Row[];
  const empresas = [...new Set(ls.map((l) => l.company_id).filter(Boolean))] as string[];
  const [cs, co] = empresas.length
    ? await Promise.all([
        db()
          .from("cs_clients")
          .select("company_id, comercial_responsavel_id")
          .in("company_id", empresas)
          .eq("ativo", true),
        db().from("companies").select("id, owner_user_id").in("id", empresas),
      ])
    : [{ data: [] }, { data: [] }];
  const doCs = new Map<string, string>();
  for (const x of (cs.data ?? []) as Row[])
    if (x.comercial_responsavel_id && !doCs.has(String(x.company_id)))
      doCs.set(String(x.company_id), String(x.comercial_responsavel_id));
  const dono = new Map(
    ((co.data ?? []) as Row[]).map((x) => [String(x.id), x.owner_user_id as string | null]),
  );
  const porNome = new Map([...cadastrados.values()].map((e) => [e.nome.toLowerCase(), e.id]));
  for (const l of ls) {
    const emp = l.company_id ? String(l.company_id) : "";
    const e = escolherExecutivo(
      [doCs.get(emp), dono.get(emp), porNome.get(String(l.rd_owner ?? "").toLowerCase())],
      cadastrados,
    );
    if (e) r.set(String(l.id), e);
  }
  return r;
}

/**
 * E-mail do dono da empresa de cada lead (companies.owner_user_id → profiles.email).
 * Lead sem empresa, empresa sem dono ou dono sem e-mail não entram no mapa.
 */
async function emailsDosDonos(leadIds: string[]): Promise<Map<string, string>> {
  const r = new Map<string, string>();
  const ids = [...new Set(leadIds)];
  if (!ids.length) return r;
  const leadEmpresa = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db()
      .from("leads")
      .select("id, company_id")
      .in("id", ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as Row[]) {
      if (row.company_id) leadEmpresa.set(String(row.id), String(row.company_id));
    }
  }
  const empresas = [...new Set(leadEmpresa.values())];
  const donoDaEmpresa = new Map<string, string>();
  for (let i = 0; i < empresas.length; i += 200) {
    const { data, error } = await db()
      .from("companies")
      .select("id, owner_user_id")
      .in("id", empresas.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as Row[]) {
      if (row.owner_user_id) donoDaEmpresa.set(String(row.id), String(row.owner_user_id));
    }
  }
  const donos = [...new Set(donoDaEmpresa.values())];
  const emailDoUsuario = new Map<string, string>();
  for (let i = 0; i < donos.length; i += 200) {
    const { data, error } = await db()
      .from("profiles")
      .select("id, email")
      .in("id", donos.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as Row[]) {
      const email = donoResolvido(row.email as string | null);
      if (email) emailDoUsuario.set(String(row.id), email);
    }
  }
  for (const [lead, empresa] of leadEmpresa) {
    const email = emailDoUsuario.get(donoDaEmpresa.get(empresa) ?? "");
    if (email) r.set(lead, email);
  }
  return r;
}

/** E-mail atual de um usuário do Compass. */
async function emailDaPessoaEscolhida(userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  const { data, error } = await db()
    .from("profiles")
    .select("email")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return donoResolvido((data as Row | null)?.email as string | null);
}

/**
 * Catálogo das assinaturas. null = a tabela ainda não existe: o envio segue.
 * Outro erro da leitura sobe, para este minuto não sair sem assinatura por
 * uma falha transitória (a fila tenta de novo).
 */
async function lerCatalogoDeAssinaturas(): Promise<LinhaAssinatura[] | null> {
  const { data, error } = await db()
    .from("email_assinaturas")
    .select("email, nome_exibicao, cargo, telefone, foto_url, ativo");
  if (error) {
    if (tabelaDeAssinaturaAusente(error)) return null;
    throw new Error(error.message);
  }
  return ((data ?? []) as Row[]).map((row) => ({
    email: String(row.email ?? ""),
    nome_exibicao: String(row.nome_exibicao ?? ""),
    cargo: String(row.cargo ?? ""),
    telefone: row.telefone ? String(row.telefone) : null,
    foto_url: row.foto_url ? String(row.foto_url) : null,
    ativo: row.ativo !== false,
  }));
}

function assinaturaDoEnvio(
  c: Campanha,
  emailDoDono: string | null,
  emailDaPessoa: string | null,
  linhas: LinhaAssinatura[] | null,
): PacoteAssinatura | null {
  return pacoteParaEnvio({
    modo: c.responder_para_modo,
    fixo: c.responder_para,
    emailDoDono,
    emailDaPessoa,
    remetente: c.remetente_email,
    linhas,
    semAssinatura: c.sem_assinatura === true,
  });
}

/** Dono da empresa do contato com este e-mail, para o envio de teste. */
async function emailDoDonoPeloEmail(email: string): Promise<string | null> {
  const limpo = email.trim().replace(/[%_\\]/g, "");
  if (!limpo) return null;
  const { data, error } = await db().from("leads").select("id").ilike("email", limpo).limit(20);
  if (error) throw new Error(error.message);
  const ids = ((data ?? []) as Row[]).map((l) => String(l.id));
  const donos = await emailsDosDonos(ids);
  for (const id of ids) {
    const achado = donos.get(id);
    if (achado) return achado;
  }
  return null;
}

async function enviarUm(
  c: Campanha,
  contato: Contato,
  token: string | null,
  executivo: Executivo | null = null,
  emailDoDono: string | null = null,
  emailDaPessoa: string | null = null,
  assinatura: PacoteAssinatura | null = null,
): Promise<
  | { ok: true; id: string | null; responder_para: string | null }
  | { ok: false; erro: string; status: number }
> {
  const { lovable, resend } = chaves();
  const urls = token ? urlsDoEnvio(token) : null;
  const r = renderEmail({
    assunto: c.assunto,
    preheader: c.preheader,
    imagemTopo: c.imagem_topo ?? null,
    corpo: c.corpo,
    formato: c.formato,
    contato,
    urlClique: urls?.clique ?? null,
    urlAbertura: urls?.abertura ?? null,
    urlDescadastro: urls?.descadastro ?? `${PUBLIC_SITE_URL}/descadastro`,
    extras: variaveisDoExecutivo(executivo),
    assinatura,
  });
  const responderPara = replyToDoDestinatario({
    modo: c.responder_para_modo,
    fixo: c.responder_para,
    emailDoDono,
    emailDaPessoa,
    usaVariavelExecutivo: usaExecutivo(c.corpo, c.assunto, c.preheader),
    emailDaVariavelExecutivo: executivo?.email,
  });
  const res = await fetch(GATEWAY, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${lovable}`,
      "X-Connection-Api-Key": resend,
    },
    body: JSON.stringify({
      from: `${c.remetente_nome} <${c.remetente_email}>`,
      to: [contato.email],
      subject: token ? r.assunto : `[TESTE] ${r.assunto}`,
      html: r.html,
      text: r.texto,
      ...(responderPara ? { reply_to: responderPara } : {}),
      headers: urls
        ? {
            "List-Unsubscribe": `<${urls.descadastroUmClique}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          }
        : undefined,
    }),
  });
  if (!res.ok) return { ok: false, erro: (await res.text()).slice(0, 300), status: res.status };
  const j = (await res.json().catch(() => ({}))) as { id?: string };
  return { ok: true, id: j.id ?? null, responder_para: responderPara };
}

async function lerCampanha(id: string): Promise<Campanha> {
  const { data, error } = await db().from("email_campanhas").select("*").eq("id", id).single();
  if (error || !data) throw new Error("Campanha não encontrada");
  return data as Campanha;
}

/** Envio de teste para um endereço (sem rastreio, assunto com [TESTE]). */
export async function enviarTeste(campanhaId: string, para: string, nome?: string | null) {
  const c = await lerCampanha(campanhaId);
  // O teste não tem lead. No modo executivo, procura este e-mail na base
  // e usa o dono da empresa dele; se não achar, cai no endereço fixo.
  const modo = modoResponderPara(c.responder_para_modo);
  const emailDoDono = modo === "executivo" ? await emailDoDonoPeloEmail(para) : null;
  const emailDaPessoa =
    modo === "pessoa" ? await emailDaPessoaEscolhida(c.responder_para_usuario_id) : null;
  const linhas = await lerCatalogoDeAssinaturas();
  const r = await enviarUm(
    c,
    { email: para, nome: nome ?? null, empresa: "Empresa Exemplo" },
    null,
    null,
    emailDoDono,
    emailDaPessoa,
    assinaturaDoEnvio(c, emailDoDono, emailDaPessoa, linhas),
  );
  if (!r.ok) throw new Error(`Resend ${r.status}: ${r.erro}`);
  return { ok: true, responder_para: r.responder_para };
}

/** Monta a lista de destinatários e põe a campanha em envio. */
export async function iniciarCampanha(campanhaId: string) {
  const c = await lerCampanha(campanhaId);
  if (!["rascunho", "agendada", "pausada"].includes(c.status))
    throw new Error("Esta campanha já foi enviada ou cancelada");
  if (!c.assunto.trim() || !c.corpo.trim()) throw new Error("Falta assunto ou conteúdo");
  if (c.status !== "pausada") {
    // Reengajamento: a lista é quem não abriu/não clicou a campanha de origem.
    const reengajar = c.origem_campanha_id && c.reengajar;
    if (!reengajar && !c.segmento_id) throw new Error("Escolha a segmentação");
    const seg = reengajar
      ? null
      : (await db().from("email_segmentos").select("regras").eq("id", c.segmento_id!).single())
          .data;
    if (!reengajar && !seg) throw new Error("Segmentação não encontrada");
    /*
     * O banco devolve no máximo 1.000 linhas por chamada: a lista vem em
     * páginas. Sem isso, uma segmentação de 1.371 pessoas virava uma campanha
     * de 1.000 (aconteceu na turma Sicredi de 18/11).
     */
    const lista: Row[] = [];
    const PAGINA = 1000;
    for (let de = 0; ; de += PAGINA) {
      const { data: pagina, error } = await (
        reengajar
          ? db().rpc("email_reengajamento", {
              origem: c.origem_campanha_id,
              criterio: c.reengajar,
              ate: c.reengajar_ate ?? null,
            })
          : db().rpc("email_segmento_leads", { regras: (seg as Row).regras, limite: null })
      ).range(de, de + PAGINA - 1);
      if (error) throw new Error(error.message);
      const linhasDaPagina = (pagina ?? []) as Row[];
      lista.push(...linhasDaPagina);
      if (linhasDaPagina.length < PAGINA) break;
    }
    const linhas = lista.map((l) => ({
      campanha_id: c.id,
      lead_id: l.lead_id,
      email: String(l.email),
      nome: (l.nome as string) ?? null,
      empresa: (l.empresa as string) ?? null,
    }));
    for (let i = 0; i < linhas.length; i += 1000) {
      const { error: e } = await db()
        .from("email_envios")
        .upsert(linhas.slice(i, i + 1000), {
          onConflict: "campanha_id,email",
          ignoreDuplicates: true,
        });
      if (e) throw new Error(e.message);
    }
    await db()
      .from("email_campanhas")
      .update({
        status: "enviando",
        destinatarios: linhas.length,
        iniciada_em: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", c.id);
    return { destinatarios: linhas.length };
  }
  await db()
    .from("email_campanhas")
    .update({ status: "enviando", updated_at: new Date().toISOString() })
    .eq("id", c.id);
  return { destinatarios: null };
}

/** Limite diário configurado pela gestão; null = sem limite no Compass. */
async function limiteDiario(): Promise<number | null> {
  const { data } = await db()
    .from("app_settings")
    .select("value")
    .eq("key", "email_limite_diario")
    .maybeSingle();
  const v = Number((data as { value?: { valor?: number | null } } | null)?.value?.valor);
  return Number.isFinite(v) && v > 0 ? v : null;
}

async function enviadosHoje(): Promise<number> {
  const inicio = new Date();
  // Dia em Brasília (UTC-3).
  inicio.setUTCHours(3, 0, 0, 0);
  if (inicio.getTime() > Date.now()) inicio.setUTCDate(inicio.getUTCDate() - 1);
  const { count } = await db()
    .from("email_envios")
    .select("id", { count: "exact", head: true })
    .gte("enviado_em", inicio.toISOString());
  return count ?? 0;
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function processarFila(opts?: { tempoMaxMs?: number }) {
  const inicio = Date.now();
  const tempoMax = opts?.tempoMaxMs ?? 40_000;
  const linhasAssinatura = await lerCatalogoDeAssinaturas();

  // Agendadas cujo horário chegou começam agora.
  const { data: agendadas } = await db()
    .from("email_campanhas")
    .select("id")
    .eq("status", "agendada")
    .lte("agendada_para", new Date().toISOString());
  for (const a of (agendadas ?? []) as Row[]) {
    try {
      await iniciarCampanha(String(a.id));
    } catch {
      /* fica agendada; aparece na tela */
    }
  }

  const [limite, hoje] = await Promise.all([limiteDiario(), enviadosHoje()]);
  let saldo = limite == null ? Number.MAX_SAFE_INTEGER : Math.max(0, limite - hoje);
  // O provedor recusou por cota (429): para nesta rodada e tenta na próxima.
  let barrado = false;
  const resumo = { enviados: 0, falhas: 0, suprimidos: 0, concluidas: 0, saldo, limite };

  const { data: campanhas } = await db()
    .from("email_campanhas")
    .select("*")
    .eq("status", "enviando")
    .order("iniciada_em");
  for (const c of (campanhas ?? []) as Campanha[]) {
    const { data: pend } = await db()
      .from("email_envios")
      .select("id, email, nome, empresa, token, lead_id")
      .eq("campanha_id", c.id)
      .eq("status", "pendente")
      .limit(Math.min(saldo, 300));
    const lista = (pend ?? []) as Row[];
    const modo = modoResponderPara(c.responder_para_modo);
    const executivos = usaExecutivo(c.corpo, c.assunto, c.preheader)
      ? await executivosDosLeads(
          lista.map((l) => l.lead_id).filter(Boolean) as string[],
          await executivosCadastrados(),
        )
      : new Map<string, Executivo>();
    const donos =
      modo === "executivo"
        ? await emailsDosDonos(lista.map((l) => l.lead_id).filter(Boolean) as string[])
        : new Map<string, string>();
    const emailDaPessoa =
      modo === "pessoa" ? await emailDaPessoaEscolhida(c.responder_para_usuario_id) : null;
    if (!lista.length) {
      const { count } = await db()
        .from("email_envios")
        .select("id", { count: "exact", head: true })
        .eq("campanha_id", c.id)
        .eq("status", "pendente");
      if (!count) {
        await db()
          .from("email_campanhas")
          .update({ status: "enviada", concluida_em: new Date().toISOString() })
          .eq("id", c.id);
        resumo.concluidas++;
      }
      continue;
    }
    // Quem se descadastrou depois de a lista ser montada não recebe.
    const { data: desc } = await db()
      .from("email_descadastros")
      .select("email")
      .in(
        "email",
        lista.map((l) => String(l.email)),
      );
    const bloqueados = new Set(((desc ?? []) as Row[]).map((d) => String(d.email)));
    for (let i = 0; i < lista.length && saldo > 0 && !barrado; i += 8) {
      if (Date.now() - inicio > tempoMax) break;
      const lote = lista.slice(i, i + 8);
      await Promise.all(
        lote.map(async (l) => {
          if (bloqueados.has(String(l.email))) {
            await db().from("email_envios").update({ status: "suprimido" }).eq("id", String(l.id));
            resumo.suprimidos++;
            return;
          }
          if (saldo <= 0 || barrado) return;
          saldo--;
          const emailDoDono = modo === "executivo" ? (donos.get(String(l.lead_id)) ?? null) : null;
          const r = await enviarUm(
            c,
            { email: String(l.email), nome: l.nome as string, empresa: l.empresa as string },
            String(l.token),
            executivos.get(String(l.lead_id)) ?? null,
            emailDoDono,
            emailDaPessoa,
            assinaturaDoEnvio(c, emailDoDono, emailDaPessoa, linhasAssinatura),
          );
          if (r.ok) {
            resumo.enviados++;
            await db()
              .from("email_envios")
              .update({ status: "enviado", enviado_em: new Date().toISOString(), resend_id: r.id })
              .eq("id", String(l.id));
            // Coluna nova, à parte: se a migração ainda não rodou, o envio
            // já ficou "enviado" e esta gravação só falha em silêncio.
            if (modo === "executivo" || modo === "pessoa") {
              await db()
                .from("email_envios")
                .update({ responder_para_usado: r.responder_para })
                .eq("id", String(l.id));
            }
          } else if (r.status === 429) {
            saldo++; // continua pendente e sai na próxima rodada
            barrado = true;
          } else {
            resumo.falhas++;
            await db()
              .from("email_envios")
              .update({ status: "falhou", erro: r.erro })
              .eq("id", String(l.id));
          }
        }),
      );
      await espera(1000);
    }
    if (saldo <= 0 || barrado || Date.now() - inicio > tempoMax) break;
  }
  return { ...resumo, saldo };
}

/**
 * Quantos destinatários do público teriam reply-to do dono da empresa
 * e quantos cairiam no endereço fixo. Não envia nada.
 */
export async function contarResponderPara(opts: {
  segmento_id: string | null;
  origem_campanha_id?: string | null;
  reengajar?: "nao_abriu" | "nao_clicou" | null;
  reengajar_ate?: string | null;
}): Promise<{ total: number; comExecutivo: number; fallback: number }> {
  const reengajar = !!(opts.origem_campanha_id && opts.reengajar);
  if (!reengajar && !opts.segmento_id) return { total: 0, comExecutivo: 0, fallback: 0 };
  const seg = reengajar
    ? null
    : (await db().from("email_segmentos").select("regras").eq("id", opts.segmento_id!).single())
        .data;
  if (!reengajar && !seg) throw new Error("Segmentação não encontrada");
  const lista: Row[] = [];
  const PAGINA = 1000;
  for (let de = 0; ; de += PAGINA) {
    const { data: pagina, error } = await (
      reengajar
        ? db().rpc("email_reengajamento", {
            origem: opts.origem_campanha_id,
            criterio: opts.reengajar,
            ate: opts.reengajar_ate ?? null,
          })
        : db().rpc("email_segmento_leads", { regras: (seg as Row).regras, limite: null })
    ).range(de, de + PAGINA - 1);
    if (error) throw new Error(error.message);
    const linhas = (pagina ?? []) as Row[];
    lista.push(...linhas);
    if (linhas.length < PAGINA) break;
  }
  const donos = await emailsDosDonos(lista.map((l) => l.lead_id).filter(Boolean) as string[]);
  let comExecutivo = 0;
  for (const l of lista) if (donos.has(String(l.lead_id))) comExecutivo++;
  return { total: lista.length, comExecutivo, fallback: lista.length - comExecutivo };
}
