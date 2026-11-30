/*
 * Leads do Meta Ads direto no kanban, sem a planilha no meio.
 *
 * O Meta avisa o webhook (/api/public/meta/leads) a cada formulário enviado,
 * só com o id do lead; os dados vêm da Graph API com o token da página. O lead
 * passa pelo mesmo caminho da planilha (ingerirLeads), com o mesmo lead_id, e
 * por isso a planilha pode continuar ligada como rede de segurança: o que já
 * entrou por aqui ela reconhece e pula.
 *
 * Como o Meta às vezes não avisa (webhook fora do ar, app sem assinatura,
 * formulário novo), a recuperação (`recuperarLeadsDoMeta`, a cada 10 min)
 * lê os leads recentes de TODOS os formulários da página pela Graph API e
 * grava o que faltar pelo mesmo caminho. Formulário novo não pede nada: entra
 * sozinho pelos dois caminhos.
 *
 * Configuração (variáveis de ambiente):
 *   META_LEADS_PAGE_TOKEN    token da página, ou de usuário do sistema com a página
 *                            (leads_retrieval, pages_manage_metadata, pages_show_list,
 *                            pages_read_engagement; ads_read para nome de campanha)
 *   META_LEADS_PAGE_ID       opcional: qual página, quando o token enxerga várias
 *   META_APP_ID / META_APP_SECRET  app do Meta (o do WhatsApp) — assina o webhook e
 *                            valida a assinatura; META_LEADS_APP_SECRET se for outro app
 *   META_LEADS_VERIFY_TOKEN  opcional: sem ele, deriva um do segredo do app
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { ingerirLeads, type BaseDeLeads, type LeadRow } from "./sheets-sync.server";

const GRAPH = "https://graph.facebook.com/v21.0";

export function configMetaLeads() {
  const appSecret =
    (process.env.META_LEADS_APP_SECRET || process.env.META_APP_SECRET)?.trim() || null;
  return {
    // Sem variável própria: um texto fixo derivado do segredo do app (ninguém
    // de fora adivinha, e o Compass o usa sozinho ao assinar o webhook).
    verifyToken:
      process.env.META_LEADS_VERIFY_TOKEN?.trim() ||
      (appSecret
        ? createHmac("sha256", appSecret).update("compass-meta-leads").digest("hex").slice(0, 32)
        : null),
    pageToken: process.env.META_LEADS_PAGE_TOKEN?.trim() || null,
    pageId: process.env.META_LEADS_PAGE_ID?.trim() || null,
    appId: process.env.META_APP_ID?.trim() || null,
    appSecret,
  };
}

export function assinaturaValida(rawBody: string, header: string | null, segredo: string): boolean {
  if (!header) return false;
  const dada = header.startsWith("sha256=") ? header.slice(7) : header;
  const esperada = createHmac("sha256", segredo).update(rawBody, "utf8").digest("hex");
  try {
    const a = Buffer.from(dada, "hex");
    const b = Buffer.from(esperada, "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export type AvisoDeLead = { leadgenId: string; pageId: string | null; formId: string | null };

/** Os avisos de lead dentro do corpo do webhook (objeto "page", campo "leadgen"). */
export function avisosDoWebhook(corpo: unknown): AvisoDeLead[] {
  const c = corpo as {
    entry?: Array<{
      id?: string;
      changes?: Array<{
        field?: string;
        value?: {
          leadgen_id?: string | number;
          page_id?: string | number;
          form_id?: string | number;
        };
      }>;
    }>;
  } | null;
  const out: AvisoDeLead[] = [];
  for (const e of c?.entry ?? []) {
    for (const ch of e.changes ?? []) {
      if (ch.field !== "leadgen" || !ch.value?.leadgen_id) continue;
      out.push({
        leadgenId: String(ch.value.leadgen_id),
        pageId: ch.value.page_id != null ? String(ch.value.page_id) : (e.id ?? null),
        formId: ch.value.form_id != null ? String(ch.value.form_id) : null,
      });
    }
  }
  return out;
}

export type LeadDoMeta = {
  id: string;
  created_time?: string;
  field_data?: Array<{ name?: string; values?: string[] }>;
  ad_id?: string;
  ad_name?: string;
  adset_id?: string;
  adset_name?: string;
  campaign_id?: string;
  campaign_name?: string;
  form_id?: string;
  platform?: string;
  is_organic?: boolean;
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const limpo = (v: string | undefined | null) => {
  const s = (v ?? "").trim();
  return s && s !== "." ? s : null;
};

function normalizarTelefone(raw: string | null): string | null {
  if (!raw) return null;
  const d = raw.replace(/\D+/g, "");
  if (!d) return null;
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) return `+${d}`;
  if (d.length >= 10 && d.length <= 11) return `+55${d}`;
  return `+${d}`;
}

/**
 * Cada pergunta do formulário → campo do lead.
 *
 * As perguntas personalizadas chegam com o nome que o Meta deu a elas (o texto
 * da pergunta em minúsculas), então o casamento é pelo sentido do nome; a
 * ordem importa ("porte_da_empresa" é porte, não empresa). O tipo de lead
 * também é reconhecido pela resposta (sou_de_empresa, interesse_pessoal…),
 * que é o mesmo valor que chegava na planilha. Toda resposta fica guardada
 * em form_payload.campos_meta, casada ou não.
 */
type Campo =
  | "nome"
  | "sobrenome"
  | "email"
  | "telefone"
  | "tipo"
  | "porte"
  | "area"
  | "cargo"
  | "dor"
  | "demo_free"
  | "empresa";

export function campoDaPergunta(nome: string, valor: string): Campo | null {
  const k = semAcento(nome);
  const v = semAcento(valor);
  if (k === "first_name") return "nome";
  if (k === "full_name") return "nome";
  if (k === "last_name") return "sobrenome";
  if (k === "email" || k.includes("e-mail") || k.includes("email")) return "email";
  if (/phone|telefone|whats|celular/.test(k)) return "telefone";
  if (k === "job_title" || /cargo|funcao|posicao/.test(k)) return "cargo";
  if (
    /^(sou_|interesse_pessoal)/.test(v) ||
    /^(sou|atuo) /.test(v) ||
    /tipo|pessoa_(fisica|juridica)|voce_e|perfil|onde voce atua/.test(k)
  )
    return "tipo";
  if (/porte|funcionario|colaborador|tamanho|empregado/.test(k)) return "porte";
  if (/demo|gratuit|free|teste/.test(k)) return "demo_free";
  if (/(^|_)area|segmento|setor|departamento/.test(k)) return "area";
  if (/(^|_)dor|desafio|problema|necessidade|objetivo/.test(k)) return "dor";
  if (k === "company_name" || /empresa/.test(k)) return "empresa";
  return null;
}

function demoFree(v: string | null): boolean | null {
  if (!v) return null;
  const t = semAcento(v);
  if (/^(sim|s|yes|y|true|1|x)$/.test(t) || t.startsWith("sim")) return true;
  if (/^(nao|n|no|false|0)$/.test(t) || t.startsWith("nao")) return false;
  return null;
}

/** Lead da Graph API → a mesma linha que a planilha produziria. */
export function leadDoMetaParaLinha(m: LeadDoMeta): LeadRow {
  const campos: Partial<Record<Campo, string>> = {};
  const brutos: Record<string, string> = {};
  for (const f of m.field_data ?? []) {
    const nome = f.name ?? "";
    const valor = limpo((f.values ?? []).join(", "));
    if (!nome || !valor) continue;
    brutos[nome] = valor;
    const campo = campoDaPergunta(nome, valor);
    if (campo && !campos[campo]) campos[campo] = valor;
  }
  const nomeCompleto = `${campos.nome ?? ""} ${campos.sobrenome ?? ""}`.trim() || "(sem nome)";
  const submittedAt = m.created_time ? new Date(m.created_time).toISOString() : null;
  const email = campos.email?.toLowerCase() ?? null;
  return {
    meta_lead_id: m.id,
    source: "meta_ads",
    channel: "meta_ads",
    payload: {
      name: nomeCompleto,
      email,
      phone: normalizarTelefone(campos.telefone ?? null),
      company_name: campos.empresa ?? null,
      position: campos.cargo ?? null,
      company_segment: campos.area ?? null,
      company_size: campos.porte ?? null,
      probable_pain: campos.dor ?? null,
      demo_free: demoFree(campos.demo_free ?? null),
      demo_free_raw: campos.demo_free ?? null,
      campaign: limpo(m.campaign_name),
      ad_name: limpo(m.ad_name),
      form_name: limpo(m.form_id),
      submitted_at: submittedAt,
      form_payload: {
        lead_id: m.id,
        via: "meta_webhook",
        form_id: limpo(m.form_id),
        lead_type: campos.tipo ?? null,
        demo_free_raw: campos.demo_free ?? null,
        ad_set: limpo(m.adset_name),
        platform: limpo(m.platform),
        is_organic: m.is_organic ?? null,
        meta_ids: {
          campaign_id: limpo(m.campaign_id),
          adset_id: limpo(m.adset_id),
          ad_id: limpo(m.ad_id),
        },
        campos_meta: brutos,
        submitted_at: submittedAt,
      },
    },
  };
}

/**
 * Busca o lead na Graph API. Nome de campanha, conjunto e anúncio pedem
 * permissão de anúncios além de leads_retrieval; sem ela o Meta recusa o
 * pedido inteiro, então tenta de novo só com o essencial.
 */
export async function buscarLeadNoMeta(
  leadgenId: string,
  token: string,
): Promise<{ ok: true; lead: LeadDoMeta } | { ok: false; erro: string }> {
  const completos =
    "id,created_time,field_data,form_id,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,is_organic";
  const basicos =
    "id,created_time,field_data,form_id,ad_id,adset_id,campaign_id,platform,is_organic";
  let ultimoErro = "";
  for (const fields of [completos, basicos]) {
    const url = `${GRAPH}/${encodeURIComponent(leadgenId)}?fields=${fields}&access_token=${encodeURIComponent(token)}`;
    const res = await fetch(url).catch(() => null);
    if (!res) {
      ultimoErro = "Falha de rede ao consultar o Meta";
      continue;
    }
    const json = (await res.json().catch(() => null)) as
      | (LeadDoMeta & { error?: { message?: string; code?: number } })
      | null;
    if (res.ok && json && !json.error) return { ok: true, lead: json };
    ultimoErro = `Meta ${res.status}: ${json?.error?.message ?? "resposta inválida"}`;
  }
  return { ok: false, erro: ultimoErro };
}

/** O que a base já tem deste lead: pelo lead_id (direto ou como reconversão) e pelo email. */
async function baseDoLead(linha: LeadRow): Promise<BaseDeLeads> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const existingIds = new Set<string>();
  const porEmail: BaseDeLeads["porEmail"] = new Map();
  const id = linha.meta_lead_id;
  const [direto, comoReconversao] = await Promise.all([
    supabaseAdmin.from("leads").select("id").eq("form_payload->>lead_id", id).limit(1),
    supabaseAdmin
      .from("leads")
      .select("id")
      .contains("form_payload", { reconversoes: [{ lead_id: id }] } as never)
      .limit(1),
  ]);
  if (direto.error) throw new Error(direto.error.message);
  if (comoReconversao.error) throw new Error(comoReconversao.error.message);
  if ((direto.data?.length ?? 0) > 0 || (comoReconversao.data?.length ?? 0) > 0)
    existingIds.add(id);
  const email = linha.payload.email;
  if (email) {
    const { data, error } = await supabaseAdmin
      .from("leads")
      .select("id, email, oculto_sdr")
      .ilike("email", email.replace(/([\\%_])/g, "\\$1"))
      .limit(1);
    if (error) throw new Error(error.message);
    const l = data?.[0] as { id: string; email: string; oculto_sdr: boolean | null } | undefined;
    if (l) porEmail.set(email.toLowerCase(), { id: l.id, oculto_sdr: l.oculto_sdr });
  }
  return { existingIds, porEmail };
}

async function registrar(status: string, detail: Record<string, unknown>) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("integration_logs").insert({
    provider: "meta_leads",
    action: "receber_lead",
    status,
    detail: detail as never,
  });
}

/** Nome dos formulários (o lead só traz o id), guardado enquanto o processo vive. */
const nomesDeFormulario = new Map<string, string | null>();
async function nomeDoFormulario(formId: string | undefined, token: string) {
  if (!formId) return null;
  if (nomesDeFormulario.has(formId)) return nomesDeFormulario.get(formId) ?? null;
  const r = await graph<{ name?: string }>(`/${encodeURIComponent(formId)}?fields=name`, token);
  const nome = r.ok ? (r.dados.name ?? null) : null;
  nomesDeFormulario.set(formId, nome);
  return nome;
}

type Gravacao =
  | { ok: true; resultado: "novo" | "reconversao" | "ja_estava" }
  | { ok: false; erro: string };

/** Lead já lido do Meta → kanban (novo, reconversão ou já estava). */
async function gravarLeadDoMeta(
  lead: LeadDoMeta,
  token: string,
  origem: Record<string, unknown>,
  opcoes: { logarJaEstava?: boolean } = {},
): Promise<Gravacao> {
  const linha = leadDoMetaParaLinha(lead);
  const formulario = await nomeDoFormulario(lead.form_id, token).catch(() => null);
  if (formulario) linha.payload.form_payload.form_titulo = formulario;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const base = await baseDoLead(linha);
    if (base.existingIds.has(linha.meta_lead_id)) {
      if (opcoes.logarJaEstava !== false)
        await registrar("ok", { ...origem, resultado: "ja_estava", nome: linha.payload.name });
      return { ok: true, resultado: "ja_estava" };
    }
    const r = await ingerirLeads(supabaseAdmin, [linha], base);
    const resultado = r.inserted ? "novo" : r.reconversoes ? "reconversao" : "falhou";
    await registrar(resultado === "falhou" ? "error" : "ok", {
      ...origem,
      resultado,
      nome: linha.payload.name,
      email: linha.payload.email,
      campanha: linha.payload.campaign,
      formulario,
      sem_campo: Object.keys(
        (linha.payload.form_payload.campos_meta as Record<string, string>) ?? {},
      ).filter((k) => !campoDaPergunta(k, "")),
      erros: r.insertErrors,
    });
    if (resultado === "falhou") return { ok: false, erro: r.insertErrors[0] ?? "Lead não gravado" };
    return { ok: true, resultado };
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    await registrar("error", { ...origem, erro });
    return { ok: false, erro };
  }
}

/**
 * Um aviso do webhook → lead no kanban. Devolve ok=false quando vale o Meta
 * tentar de novo (falha ao buscar ou gravar); o erro fica no log de
 * integrações, que é o que a tela de Configurações mostra.
 */
export async function receberLeadDoMeta(aviso: AvisoDeLead): Promise<Gravacao> {
  const acesso = await acessoDaPagina();
  if (!acesso.ok) {
    await registrar("error", { ...aviso, erro: acesso.erro });
    return { ok: false, erro: acesso.erro };
  }
  const busca = await buscarLeadNoMeta(aviso.leadgenId, acesso.token);
  if (!busca.ok) {
    await registrar("error", { ...aviso, erro: busca.erro });
    return { ok: false, erro: busca.erro };
  }
  return gravarLeadDoMeta(busca.lead, acesso.token, { ...aviso, via: "webhook" });
}

/* ------------------------------ Graph API ----------------------------- */

async function graph<T>(
  caminho: string,
  token: string,
  init?: { method?: "GET" | "POST" | "DELETE"; corpo?: Record<string, string> },
): Promise<{ ok: true; dados: T } | { ok: false; erro: string; codigo?: number }> {
  const url = caminho.startsWith("http") ? new URL(caminho) : new URL(GRAPH + caminho);
  if (!url.searchParams.has("access_token")) url.searchParams.set("access_token", token);
  const res = await fetch(url, {
    method: init?.method ?? "GET",
    body: init?.corpo ? new URLSearchParams(init.corpo) : undefined,
  }).catch(() => null);
  if (!res) return { ok: false, erro: "Falha de rede ao falar com o Meta" };
  const json = (await res.json().catch(() => null)) as
    | (T & { error?: { message?: string; code?: number } })
    | null;
  if (!res.ok || !json || json.error)
    return {
      ok: false,
      erro: `Meta ${res.status}: ${json?.error?.message ?? "resposta inválida"}`,
      codigo: json?.error?.code,
    };
  return { ok: true, dados: json };
}

type Pagina = { id: string; name: string; access_token?: string };
let acessoEmCache: { em: number; v: Awaited<ReturnType<typeof lerAcesso>> } | null = null;

/**
 * Token da página a partir do que estiver configurado: um token de página
 * serve direto; um de usuário (ou usuário do sistema) lista as páginas que
 * enxerga e pega o token da escolhida (META_LEADS_PAGE_ID, ou a única).
 */
async function lerAcesso(): Promise<
  | { ok: true; pageId: string; pageName: string; token: string; paginas: Pagina[] }
  | { ok: false; erro: string; paginas?: Pagina[] }
> {
  const { pageToken, pageId } = configMetaLeads();
  if (!pageToken) return { ok: false, erro: "META_LEADS_PAGE_TOKEN não configurado" };
  const contas = await graph<{ data?: Pagina[] }>(
    "/me/accounts?fields=id,name,access_token&limit=100",
    pageToken,
  );
  if (contas.ok && (contas.dados.data?.length ?? 0) > 0) {
    const paginas = contas.dados.data!;
    const escolhida = pageId
      ? paginas.find((p) => p.id === pageId)
      : paginas.length === 1
        ? paginas[0]
        : null;
    if (!escolhida)
      return {
        ok: false,
        erro: pageId
          ? `O token não enxerga a página ${pageId}`
          : "O token enxerga várias páginas: defina META_LEADS_PAGE_ID",
        paginas: paginas.map(({ id, name }) => ({ id, name })),
      };
    return {
      ok: true,
      pageId: escolhida.id,
      pageName: escolhida.name,
      token: escolhida.access_token ?? pageToken,
      paginas: paginas.map(({ id, name }) => ({ id, name })),
    };
  }
  // Token de página: /me é a própria página.
  const eu = await graph<{ id: string; name: string }>("/me?fields=id,name", pageToken);
  if (!eu.ok) return { ok: false, erro: eu.erro };
  if (pageId && eu.dados.id !== pageId)
    return { ok: false, erro: `O token é de ${eu.dados.name}, não da página ${pageId}` };
  return { ok: true, pageId: eu.dados.id, pageName: eu.dados.name, token: pageToken, paginas: [] };
}

export async function acessoDaPagina() {
  if (acessoEmCache && Date.now() - acessoEmCache.em < 10 * 60000 && acessoEmCache.v.ok)
    return acessoEmCache.v;
  const v = await lerAcesso();
  acessoEmCache = { em: Date.now(), v };
  return v;
}

export type Formulario = { id: string; name: string; status: string; leads_count?: number };

export async function formulariosDaPagina(pageId: string, token: string) {
  const out: Formulario[] = [];
  let prox: string | null = `/${pageId}/leadgen_forms?fields=id,name,status,leads_count&limit=100`;
  for (let i = 0; prox && i < 10; i++) {
    const r: Awaited<
      ReturnType<typeof graph<{ data?: Formulario[]; paging?: { next?: string } }>>
    > = await graph(prox, token);
    if (!r.ok) {
      if (!out.length) throw new Error(r.erro);
      break;
    }
    out.push(...(r.dados.data ?? []));
    prox = r.dados.paging?.next ?? null;
  }
  return out;
}

async function leadsDoFormulario(formId: string, desde: Date, token: string) {
  const filtro = JSON.stringify([
    {
      field: "time_created",
      operator: "GREATER_THAN",
      value: Math.floor(desde.getTime() / 1000),
    },
  ]);
  const campos = [
    "id,created_time,field_data,form_id,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,is_organic",
    "id,created_time,field_data,form_id,ad_id,adset_id,campaign_id,platform,is_organic",
  ];
  let ultimoErro = "";
  for (const fields of campos) {
    const out: LeadDoMeta[] = [];
    let prox: string | null =
      `/${formId}/leads?fields=${fields}&filtering=${encodeURIComponent(filtro)}&limit=100`;
    let falhou = false;
    for (let i = 0; prox && i < 20; i++) {
      const r: Awaited<
        ReturnType<typeof graph<{ data?: LeadDoMeta[]; paging?: { next?: string } }>>
      > = await graph(prox, token);
      if (!r.ok) {
        ultimoErro = r.erro;
        falhou = true;
        break;
      }
      out.push(...(r.dados.data ?? []).map((l) => ({ ...l, form_id: l.form_id ?? formId })));
      prox = r.dados.paging?.next ?? null;
    }
    if (!falhou) return out;
  }
  throw new Error(ultimoErro);
}

/* ---------------------------- Recuperação ----------------------------- */

const CHAVE_ESTADO = "meta_leads_recuperacao";

/**
 * Lê os leads recentes de todos os formulários ativos da página e grava os
 * que faltam. Sem `desde`, continua de onde parou (com 1h de folga, porque o
 * Meta às vezes demora a mostrar o lead); na primeira vez, últimas 24h.
 */
export async function recuperarLeadsDoMeta(opcoes: { desde?: Date } = {}) {
  const acesso = await acessoDaPagina();
  if (!acesso.ok) return { ok: false as const, configurado: false, erro: acesso.erro };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as {
    from: (t: string) => ReturnType<typeof supabaseAdmin.from>;
  };
  const { data: est } = await db
    .from("app_settings")
    .select("value")
    .eq("key", CHAVE_ESTADO)
    .maybeSingle();
  const estado = (est?.value ?? {}) as { ultimo?: string };
  const inicio = new Date();
  const desde =
    opcoes.desde ??
    (estado.ultimo
      ? new Date(new Date(estado.ultimo).getTime() - 60 * 60000)
      : new Date(Date.now() - 24 * 3600000));
  const formularios = (await formulariosDaPagina(acesso.pageId, acesso.token)).filter(
    (f) => f.status === "ACTIVE",
  );
  const conta = {
    formularios: formularios.length,
    lidos: 0,
    novos: 0,
    reconversoes: 0,
    ja_estavam: 0,
    erros: 0,
  };
  const erros: string[] = [];
  for (const f of formularios) {
    nomesDeFormulario.set(f.id, f.name);
    let leads: LeadDoMeta[];
    try {
      leads = await leadsDoFormulario(f.id, desde, acesso.token);
    } catch (e) {
      conta.erros++;
      erros.push(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    for (const lead of leads) {
      conta.lidos++;
      const g = await gravarLeadDoMeta(
        lead,
        acesso.token,
        { leadgenId: lead.id, pageId: acesso.pageId, formId: f.id, via: "recuperacao" },
        { logarJaEstava: false },
      );
      if (!g.ok) {
        conta.erros++;
        erros.push(g.erro);
      } else if (g.resultado === "novo") conta.novos++;
      else if (g.resultado === "reconversao") conta.reconversoes++;
      else conta.ja_estavam++;
    }
  }
  // Só avança se leu todos os formulários; senão a próxima rodada tenta de novo.
  if (!erros.length || conta.lidos > 0)
    await db.from("app_settings").upsert(
      {
        key: CHAVE_ESTADO,
        value: { ultimo: inicio.toISOString(), ...conta, erros: erros.slice(0, 5) } as never,
        updated_at: new Date().toISOString(),
      } as never,
      { onConflict: "key" },
    );
  return {
    ok: true as const,
    configurado: true,
    pagina: acesso.pageName,
    desde: desde.toISOString(),
    ...conta,
    mensagensDeErro: erros.slice(0, 5),
  };
}

/* -------------------------- Diagnóstico e assinatura -------------------------- */

const PERMISSOES_NECESSARIAS = [
  "leads_retrieval",
  "pages_manage_metadata",
  "pages_show_list",
  "pages_read_engagement",
];

/** O que o Compass enxerga do Meta, para a tela de Configurações. */
export async function diagnosticoMetaLeads() {
  const cfg = configMetaLeads();
  const acesso = await lerAcesso();
  acessoEmCache = { em: Date.now(), v: acesso };
  const out: {
    pagina: string | null;
    paginaId: string | null;
    paginas: Pagina[];
    erro: string | null;
    permissoes: string[] | null;
    faltamPermissoes: string[];
    expira: string | null;
    tipoToken: string | null;
    formularios: Formulario[];
    appAssinado: boolean | null;
    camposAssinados: string[];
    webhookDoApp: { url: string | null; campos: string[] } | null;
  } = {
    pagina: acesso.ok ? acesso.pageName : null,
    paginaId: acesso.ok ? acesso.pageId : null,
    paginas: acesso.paginas ?? [],
    erro: acesso.ok ? null : acesso.erro,
    permissoes: null,
    faltamPermissoes: [],
    expira: null,
    tipoToken: null,
    formularios: [],
    appAssinado: null,
    camposAssinados: [],
    webhookDoApp: null,
  };
  const tokenDoApp = cfg.appId && cfg.appSecret ? `${cfg.appId}|${cfg.appSecret}` : null;
  if (cfg.pageToken && tokenDoApp) {
    const dbg = await graph<{
      data?: { scopes?: string[]; expires_at?: number; type?: string; is_valid?: boolean };
    }>(`/debug_token?input_token=${encodeURIComponent(cfg.pageToken)}`, tokenDoApp);
    if (dbg.ok && dbg.dados.data) {
      out.permissoes = dbg.dados.data.scopes ?? [];
      out.faltamPermissoes = PERMISSOES_NECESSARIAS.filter((p) => !out.permissoes!.includes(p));
      out.tipoToken = dbg.dados.data.type ?? null;
      out.expira = dbg.dados.data.expires_at
        ? new Date(dbg.dados.data.expires_at * 1000).toISOString()
        : "nunca";
    }
  }
  if (tokenDoApp) {
    const subs = await graph<{
      data?: Array<{
        object: string;
        callback_url: string;
        fields: Array<{ name: string }> | string[];
        active?: boolean;
      }>;
    }>(`/${cfg.appId}/subscriptions`, tokenDoApp);
    if (subs.ok) {
      const pag = (subs.dados.data ?? []).find((x) => x.object === "page");
      out.webhookDoApp = pag
        ? {
            url: pag.callback_url,
            campos: (pag.fields ?? []).map((f) => (typeof f === "string" ? f : f.name)),
          }
        : { url: null, campos: [] };
    }
  }
  if (acesso.ok) {
    try {
      out.formularios = await formulariosDaPagina(acesso.pageId, acesso.token);
    } catch (e) {
      out.erro = e instanceof Error ? e.message : String(e);
    }
    const ass = await graph<{
      data?: Array<{ id?: string; name?: string; subscribed_fields?: string[] }>;
    }>(`/${acesso.pageId}/subscribed_apps`, acesso.token);
    if (ass.ok) {
      const nosso = (ass.dados.data ?? []).find((a) => !cfg.appId || a.id === cfg.appId);
      out.appAssinado = !!nosso?.subscribed_fields?.includes("leadgen");
      out.camposAssinados = nosso?.subscribed_fields ?? [];
    }
  }
  return out;
}

/**
 * Faz no Meta o que o webhook precisa: cadastra o endereço no app (objeto
 * "page", campo "leadgen") e assina o app na página. As duas são idempotentes.
 */
export async function assinarWebhookDoMeta(webhookUrl: string) {
  const cfg = configMetaLeads();
  const passos: Array<{ passo: string; ok: boolean; erro?: string }> = [];
  if (cfg.appId && cfg.appSecret && cfg.verifyToken) {
    const r = await graph<{ success?: boolean }>(
      `/${cfg.appId}/subscriptions`,
      `${cfg.appId}|${cfg.appSecret}`,
      {
        method: "POST",
        corpo: {
          object: "page",
          callback_url: webhookUrl,
          fields: "leadgen",
          verify_token: cfg.verifyToken,
          include_values: "true",
        },
      },
    );
    passos.push({ passo: "Endereço do webhook no app", ok: r.ok, erro: r.ok ? undefined : r.erro });
  } else {
    passos.push({
      passo: "Endereço do webhook no app",
      ok: false,
      erro: "META_APP_ID/META_APP_SECRET não configurados",
    });
  }
  const acesso = await lerAcesso();
  acessoEmCache = { em: Date.now(), v: acesso };
  if (!acesso.ok) {
    passos.push({ passo: "Assinar a página", ok: false, erro: acesso.erro });
  } else {
    const r = await graph<{ success?: boolean }>(
      `/${acesso.pageId}/subscribed_apps`,
      acesso.token,
      {
        method: "POST",
        corpo: { subscribed_fields: "leadgen" },
      },
    );
    passos.push({
      passo: `Assinar a página ${acesso.pageName}`,
      ok: r.ok,
      erro: r.ok ? undefined : r.erro,
    });
  }
  await registrar(passos.every((p) => p.ok) ? "ok" : "error", { resultado: "assinatura", passos });
  return passos;
}
