/*
 * Motor das automações. Roda a cada 5 minutos (/api/public/hooks/automacoes):
 *   1. entrada: para cada automação ligada ou em teste, acha os registros que
 *      dispararam o gatilho desde a última olhada, filtra pelas condições e
 *      respeita o limite diário. Cada registro entra uma vez por "chave" (a
 *      renovação de cada ano, cada etapa…);
 *   2. fila: executa os passos de cada entrada até uma espera ou o fim.
 * Em teste, nada é feito de verdade: o histórico mostra o que seria feito e as
 * esperas são puladas, para a gestão ver o fluxo inteiro na hora.
 */
import {
  CAMPOS_EDITAVEIS,
  entrarNoRamo,
  passoNoCursor,
  proximoCursor,
  type Cursor,
  preencher,
  type Automacao,
  type Condicao,
  type Entidade,
  type Gatilho,
  type Passo,
} from "./modelo";
import { responsaveisDaEmpresa, campanhaSemRetorno } from "./campanha.server";
import { colunaDoEngajamento } from "./campanha";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;
type Linha = Record<string, unknown>;
type Pessoa = { id: string; nome: string; email: string | null };

const DIA = 86400000;
const s = (v: unknown) => (v == null ? null : String(v));
const brl = (v: unknown) =>
  v == null || v === ""
    ? ""
    : Number(v).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
const dataBr = (v: unknown) =>
  v ? new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "";
const primeiro = (n: unknown) => (s(n) ?? "").trim().split(/\s+/)[0] ?? "";

async function db(): Promise<Admin> {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

/* ------------------------------ Registros ------------------------------ */

/** O registro achatado (para condições e variáveis) e os papéis de quem cuida. */
export type Registro = {
  entidade: Entidade;
  id: string;
  dados: Linha;
  papeis: {
    responsavel: string | null;
    cs: string | null;
    executivo: string | null;
    sdr: string | null;
  };
  contato: { nome: string | null; email: string | null };
  empresa: string | null;
  companyId: string | null;
  clientUid: string | null;
  link: string;
  data: string | null;
};

export async function carregarRegistro(
  admin: Admin,
  entidade: Entidade,
  id: string,
): Promise<Registro | null> {
  if (entidade === "lead") {
    const { data: l } = await admin
      .from("leads")
      .select(
        "id, name, email, phone, company_name, lead_type, company_size, priority, source, campaign, form_name, assigned_to, executivo_id, stage_id, company_id, created_at",
      )
      .eq("id", id)
      .maybeSingle();
    if (!l) return null;
    return {
      entidade,
      id,
      dados: l,
      papeis: {
        responsavel: l.assigned_to,
        cs: null,
        executivo: l.executivo_id,
        sdr: l.assigned_to,
      },
      contato: { nome: l.name, email: l.email },
      empresa: l.company_name,
      companyId: l.company_id,
      clientUid: null,
      link: `/lead/${id}`,
      data: null,
    };
  }
  if (entidade === "negocio") {
    const { data: d } = await admin
      .from("deals")
      .select(
        "id, nome, status, amount, pipeline_id, stage_id, temperatura, fonte, produtos_texto, executivo_user_id, owner_user_id, sdr_user_id, company_id, contact_id, reuniao_em, provenance, companies:company_id(nome), contacts:contact_id(nome, email)",
      )
      .eq("id", id)
      .maybeSingle();
    if (!d) return null;
    let contato = d.contacts as { nome?: string | null; email?: string | null } | null;
    if (!contato?.email && d.company_id) {
      const { data: c } = await admin
        .from("contacts")
        .select("nome, email")
        .eq("company_id", d.company_id)
        .eq("ativo", true)
        .not("email", "is", null)
        .limit(1)
        .maybeSingle();
      contato = c ?? contato;
    }
    const { data: ficha } = d.company_id
      ? await admin
          .from("cs_clients")
          .select("client_uid, cs_responsavel_id")
          .eq("company_id", d.company_id)
          .is("mesclado_em", null)
          .order("ativo", { ascending: false })
          .limit(1)
          .maybeSingle()
      : { data: null };
    const exec = d.executivo_user_id ?? d.owner_user_id;
    return {
      entidade,
      id,
      dados: d,
      papeis: {
        responsavel: exec,
        cs: ficha?.cs_responsavel_id ?? null,
        executivo: exec,
        sdr: d.sdr_user_id,
      },
      contato: { nome: contato?.nome ?? null, email: contato?.email ?? null },
      empresa: (d.companies as { nome?: string } | null)?.nome ?? null,
      companyId: d.company_id,
      clientUid: ficha?.client_uid ?? null,
      link: `/negocio/${id}`,
      data: d.reuniao_em,
    };
  }
  if (entidade === "cliente") {
    const { data: c } = await admin
      .from("cs_clients")
      .select(
        "client_uid, nome_empresa, tipo_servico, journey_stage, current_signal, health_score, aporte_valor, porte, setor, cs_responsavel_id, comercial_responsavel_id, company_id, data_renovacao, last_contact_at",
      )
      .eq("client_uid", id)
      .maybeSingle();
    if (!c) return null;
    const { data: ct } = await admin
      .from("cs_contacts")
      .select("nome, email")
      .eq("client_uid", id)
      .eq("ativo_no_cliente", true)
      .not("email", "is", null)
      .limit(1)
      .maybeSingle();
    return {
      entidade,
      id,
      dados: c,
      papeis: {
        responsavel: c.cs_responsavel_id,
        cs: c.cs_responsavel_id,
        executivo: c.comercial_responsavel_id,
        sdr: null,
      },
      contato: { nome: ct?.nome ?? null, email: ct?.email ?? null },
      empresa: c.nome_empresa,
      companyId: c.company_id,
      clientUid: id,
      link: `/empresas/${id}`,
      data: c.data_renovacao,
    };
  }
  const { data: t } = await admin
    .from("cs_tickets")
    .select(
      "id, numero, titulo, prioridade, categoria, status, responsavel_id, client_uid, cs_clients:client_uid(nome_empresa, cs_responsavel_id, comercial_responsavel_id, company_id)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!t) return null;
  const cli = t.cs_clients as {
    nome_empresa?: string;
    cs_responsavel_id?: string | null;
    comercial_responsavel_id?: string | null;
    company_id?: string | null;
  } | null;
  return {
    entidade,
    id,
    dados: t,
    papeis: {
      responsavel: t.responsavel_id ?? cli?.cs_responsavel_id ?? null,
      cs: cli?.cs_responsavel_id ?? null,
      executivo: cli?.comercial_responsavel_id ?? null,
      sdr: null,
    },
    contato: { nome: null, email: null },
    empresa: cli?.nome_empresa ?? null,
    companyId: cli?.company_id ?? null,
    clientUid: t.client_uid,
    link: "/cs-tickets",
    data: null,
  };
}

function variaveis(r: Registro, pessoas: Map<string, Pessoa>): Record<string, string> {
  const nome =
    r.entidade === "negocio"
      ? s(r.dados.nome)
      : r.entidade === "ticket"
        ? s(r.dados.titulo)
        : r.entidade === "lead"
          ? s(r.dados.name)
          : r.empresa;
  return {
    nome: nome ?? "",
    primeiro_nome: primeiro(r.contato.nome ?? (r.entidade === "lead" ? r.dados.name : "")),
    empresa: r.empresa ?? "",
    responsavel:
      primeiro(r.papeis.responsavel ? pessoas.get(r.papeis.responsavel)?.nome : "") ||
      "Equipe Grou",
    valor: brl(r.entidade === "cliente" ? r.dados.aporte_valor : r.dados.amount),
    data: dataBr(r.data),
    link: `https://compass.grougp.com${r.link}`,
  };
}

/* ------------------------------- Entrada ------------------------------- */

type Candidato = { id: string; chave: string };

/**
 * Quais ids passam no filtro (todas as condições, no banco: automacao_filtrar).
 * Sem condições, todos passam.
 */
async function filtrarNoBanco(
  admin: Admin,
  entidade: Entidade,
  condicoes: Condicao[],
  ids: string[],
): Promise<Set<string>> {
  if (!condicoes.length || !ids.length) return new Set(ids);
  const { data, error } = await (
    admin as unknown as {
      rpc: (f: string, a: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;
    }
  ).rpc("automacao_filtrar", {
    _entidade: entidade,
    _condicoes: condicoes,
    _ids: ids,
    _limite: ids.length,
  });
  if (error) throw new Error(`Filtro: ${error.message}`);
  return new Set(((data ?? []) as unknown[]).map((x) => String(x)));
}

async function candidatos(admin: Admin, g: Gatilho, desde: string): Promise<Candidato[]> {
  const LIM = 500;
  if (g.tipo === "criado") {
    if (g.entidade === "lead") {
      const { data } = await admin
        .from("leads")
        .select("id")
        .gt("created_at", desde)
        .eq("exemplo", false)
        .eq("oculto_sdr", false)
        .order("created_at")
        .limit(LIM);
      return (data ?? []).map((x: Linha) => ({ id: String(x.id), chave: "" }));
    }
    if (g.entidade === "negocio") {
      const { data } = await admin
        .from("deals")
        .select("id")
        .gt("created_at", desde)
        .eq("exemplo", false)
        .order("created_at")
        .limit(LIM);
      return (data ?? []).map((x: Linha) => ({ id: String(x.id), chave: "" }));
    }
    if (g.entidade === "cliente") {
      const { data } = await admin
        .from("cs_clients")
        .select("client_uid")
        .gt("created_at", desde)
        .eq("exemplo", false)
        .is("mesclado_em", null)
        .order("created_at")
        .limit(LIM);
      return (data ?? []).map((x: Linha) => ({ id: String(x.client_uid), chave: "" }));
    }
    const { data } = await admin
      .from("cs_tickets")
      .select("id")
      .gt("created_at", desde)
      .order("created_at")
      .limit(LIM);
    return (data ?? []).map((x: Linha) => ({ id: String(x.id), chave: "" }));
  }

  if (g.tipo === "etapa") {
    const etapas = g.etapas ?? [];
    if (!etapas.length) return [];
    if (g.entidade === "lead") {
      const { data } = await admin
        .from("leads")
        .select("id, stage_id")
        .in("stage_id", etapas)
        .gt("stage_entered_at", desde)
        .eq("exemplo", false)
        .limit(LIM);
      return (data ?? []).map((x: Linha) => ({ id: String(x.id), chave: String(x.stage_id) }));
    }
    const { data } = await admin
      .from("deal_activities")
      .select("deal_id, para_stage_id")
      .eq("tipo", "etapa")
      .in("para_stage_id", etapas)
      .gt("occurred_at", desde)
      .limit(LIM);
    return (data ?? []).map((x: Linha) => ({
      id: String(x.deal_id),
      chave: String(x.para_stage_id),
    }));
  }

  if (g.tipo === "ganho" || g.tipo === "perdido") {
    const { data } = await admin
      .from("deals")
      .select("id")
      .eq("status", g.tipo === "ganho" ? "won" : "lost")
      .gt("closed_at", desde)
      .eq("exemplo", false)
      .limit(LIM);
    return (data ?? []).map((x: Linha) => ({ id: String(x.id), chave: "" }));
  }

  if (g.tipo === "data") {
    const alvo = new Date(Date.now() + (g.dias ?? 0) * DIA);
    const dia = alvo.toISOString().slice(0, 10);
    if (g.entidade === "cliente") {
      const { data } = await admin
        .from("cs_clients")
        .select("client_uid, data_renovacao")
        .eq("data_renovacao", dia)
        .eq("ativo", true)
        .is("mesclado_em", null)
        .limit(LIM);
      return (data ?? []).map((x: Linha) => ({
        id: String(x.client_uid),
        chave: String(x.data_renovacao),
      }));
    }
    const { data } = await admin
      .from("deals")
      .select("id, reuniao_em")
      .gte("reuniao_em", `${dia}T00:00:00-03:00`)
      .lte("reuniao_em", `${dia}T23:59:59-03:00`)
      .eq("status", "open")
      .limit(LIM);
    return (data ?? []).map((x: Linha) => ({ id: String(x.id), chave: String(x.reuniao_em) }));
  }

  if (g.tipo === "email_aberto" || g.tipo === "email_clicado") {
    const coluna = colunaDoEngajamento(g);
    let q = admin
      .from("email_envios")
      .select("id, lead_id, entidade, registro_id")
      .gt(coluna, desde)
      .order(coluna)
      .limit(LIM);
    if (g.campanha_id) q = q.eq("campanha_id", g.campanha_id);
    if (g.automacao_id) q = q.eq("automacao_id", g.automacao_id);
    if (g.min_aberturas) q = q.gte("aberturas", g.min_aberturas);
    const { data } = await q;
    const out: Candidato[] = [];
    for (const x of (data ?? []) as Linha[]) {
      // E-mail de automação sabe de qual registro é; o de campanha, só do lead.
      const id =
        x.entidade === g.entidade && x.registro_id
          ? String(x.registro_id)
          : g.entidade === "lead" && x.lead_id
            ? String(x.lead_id)
            : null;
      if (id) out.push({ id, chave: String(x.id) });
    }
    return out;
  }

  // sem_atividade
  const dias = g.dias ?? 30;
  const corte = new Date(Date.now() - dias * DIA).toISOString();
  if (g.entidade === "cliente") {
    const { data } = await admin
      .from("cs_clients")
      .select("client_uid, last_contact_at, created_at")
      .eq("ativo", true)
      .is("mesclado_em", null)
      .eq("exemplo", false)
      .or(`last_contact_at.lt."${corte}",and(last_contact_at.is.null,created_at.lt."${corte}")`)
      .limit(LIM);
    return (data ?? []).map((x: Linha) => ({
      id: String(x.client_uid),
      chave: String(x.last_contact_at ?? x.created_at),
    }));
  }
  if (g.entidade === "negocio") {
    const { data } = await admin.rpc("automacao_negocios_parados", { _dias: dias, _limite: LIM });
    return (data ?? []).map((x: Linha) => ({ id: String(x.deal_id), chave: String(x.ultima) }));
  }
  const recente = new Date(Date.now() - 180 * DIA).toISOString();
  const { data } = await admin
    .from("leads")
    .select("id, last_touch_at, created_at")
    .eq("exemplo", false)
    .eq("oculto_sdr", false)
    .gt("created_at", recente)
    .or(`last_touch_at.lt."${corte}",and(last_touch_at.is.null,created_at.lt."${corte}")`)
    .limit(LIM);
  return (data ?? []).map((x: Linha) => ({
    id: String(x.id),
    chave: String(x.last_touch_at ?? x.created_at),
  }));
}

type LinhaAutomacao = {
  id: string;
  nome: string;
  estado: "desligada" | "teste" | "ligada";
  gatilho: Gatilho;
  condicoes: Condicao[];
  passos: Passo[];
  limite_diario: number;
  ultimo_check: string | null;
};

async function entrada(admin: Admin, a: LinhaAutomacao): Promise<number> {
  const agora = new Date().toISOString();
  const desde = a.ultimo_check ?? agora;
  let lista: Candidato[];
  if (a.gatilho.tipo === "publico") {
    // Público: quem passa no filtro agora e ainda não entrou (já vem filtrado).
    const { data, error } = await (
      admin as unknown as {
        rpc: (
          f: string,
          x: unknown,
        ) => Promise<{ data: unknown; error: { message: string } | null }>;
      }
    ).rpc("automacao_filtrar", {
      _entidade: a.gatilho.entidade,
      _condicoes: a.condicoes,
      _automacao: a.id,
      // Até 200 por rodada (a cada 5 min); o limite diário segura o resto.
      _limite: Math.max(1, Math.min(200, a.limite_diario)),
    });
    if (error) throw new Error(`Público: ${error.message}`);
    lista = ((data ?? []) as unknown[]).map((x) => ({ id: String(x), chave: "publico" }));
  } else {
    lista = await candidatos(admin, a.gatilho, desde);
  }
  let entraram = 0;
  if (lista.length) {
    const inicioDoDia = new Date(new Date().toISOString().slice(0, 10)).toISOString();
    const { count } = await admin
      .from("automacao_execucoes")
      .select("id", { count: "exact", head: true })
      .eq("automacao_id", a.id)
      .gte("created_at", inicioDoDia);
    let vagas = a.limite_diario - (count ?? 0);
    // Quem já entrou com a mesma chave não entra de novo.
    const { data: ja } = await admin
      .from("automacao_execucoes")
      .select("registro_id, chave")
      .eq("automacao_id", a.id)
      .in(
        "registro_id",
        lista.map((c) => c.id),
      );
    const vistos = new Set((ja ?? []).map((x: Linha) => `${x.registro_id}|${x.chave}`));
    const passam =
      a.gatilho.tipo === "publico"
        ? new Set(lista.map((c) => c.id))
        : await filtrarNoBanco(admin, a.gatilho.entidade, a.condicoes, [
            ...new Set(lista.filter((c) => !vistos.has(`${c.id}|${c.chave}`)).map((c) => c.id)),
          ]);
    for (const c of lista) {
      if (vagas <= 0) break;
      if (vistos.has(`${c.id}|${c.chave}`)) continue;
      const r = await carregarRegistro(admin, a.gatilho.entidade, c.id);
      if (!r || !passam.has(c.id)) continue;
      const titulo =
        s(r.dados.name ?? r.dados.nome ?? r.dados.titulo ?? r.dados.nome_empresa) ?? r.empresa;
      const { error } = await admin.from("automacao_execucoes").insert({
        automacao_id: a.id,
        entidade: a.gatilho.entidade,
        registro_id: c.id,
        chave: c.chave,
        teste: a.estado === "teste",
        titulo: titulo?.slice(0, 200) ?? null,
      });
      if (!error) {
        entraram++;
        vagas--;
      }
    }
  }
  await admin.from("automacoes").update({ ultimo_check: agora }).eq("id", a.id);
  return entraram;
}

/* -------------------------------- Ações -------------------------------- */

async function destinatarios(admin: Admin, para: string, r: Registro): Promise<string[]> {
  if (para === "cs_empresa" || para === "comercial_empresa") {
    const donos = await responsaveisDaEmpresa(admin, r.companyId);
    const dono = para === "cs_empresa" ? donos.cs : donos.comercial;
    return dono ? [dono] : [];
  }
  if (para === "gestao") {
    const { data } = await admin.from("user_roles").select("user_id").in("role", ["gestao"]);
    return [...new Set((data ?? []).map((x: Linha) => String(x.user_id)))] as string[];
  }
  if (para in r.papeis) {
    const v = r.papeis[para as keyof Registro["papeis"]];
    return v ? [v] : [];
  }
  return /^[0-9a-f-]{36}$/i.test(para) ? [para] : [];
}

async function enviarTemplateAoLead(
  admin: Admin,
  r: Registro,
  templateId: string,
): Promise<string> {
  const lead = r.dados as {
    id: string;
    name: string | null;
    phone: string | null;
    company_name: string | null;
    assigned_to: string | null;
  };
  if (!lead.phone) throw new Error("Lead sem telefone");
  const { data: tmpl } = await admin
    .from("whatsapp_templates")
    .select("*")
    .eq("id", templateId)
    .maybeSingle();
  if (!tmpl?.provider_template_name || tmpl.status !== "approved")
    throw new Error("Template inexistente ou não aprovado na Meta");
  const { contaParaOLead } = await import("@/lib/whatsapp/conta-da-dona.server");
  const { templateNaConta } = await import("@/lib/whatsapp/templates-por-waba.server");
  const { resolveTemplateSendParams } = await import("@/lib/whatsapp/template-send.server");
  const { garantirContato } = await import("@/lib/whatsapp/automations-engine.server");
  const { getProvider } = await import("@/lib/whatsapp/provider-registry.server");
  const { renderTemplate } = await import("@/lib/whatsapp-templates.functions");

  const contaDaSdr = await contaParaOLead(admin, lead.id, lead.assigned_to);
  const naConta = contaDaSdr ? await templateNaConta(admin, contaDaSdr, tmpl) : null;
  const conta =
    (naConta ? contaDaSdr : null) ??
    (await admin.from("whatsapp_accounts").select("*").eq("is_default", true).maybeSingle()).data;
  if (!conta) throw new Error("Sem conta de WhatsApp");
  const { data: sdr } = lead.assigned_to
    ? await admin.from("profiles").select("full_name").eq("id", lead.assigned_to).maybeSingle()
    : { data: null };
  const assinatura = primeiro(sdr?.full_name) || "Equipe Grou";
  const contactId = await garantirContato(lead);
  let convId: string | null =
    (await admin.from("whatsapp_conversations").select("id").eq("lead_id", lead.id).maybeSingle())
      .data?.id ?? null;
  if (!convId) {
    const { data: nova } = await admin
      .from("whatsapp_conversations")
      .insert({
        lead_id: lead.id,
        contact_id: contactId,
        account_id: conta.id,
        assigned_user_id: lead.assigned_to,
        status: "open",
      })
      .select("id")
      .single();
    convId = nova?.id ?? null;
  }
  if (!convId) throw new Error("Falha ao abrir a conversa");
  const { headerParams, bodyParams, headerMedia, erro } = await resolveTemplateSendParams({
    account: { access_token: conta.access_token ?? "", provider_base_url: conta.provider_base_url },
    metaTemplateId:
      naConta && conta === contaDaSdr ? naConta.metaTemplateId : tmpl.meta_template_id,
    storedVariables: tmpl.variables,
    headerMediaUrl: tmpl.header_media_url ?? null,
    lead: { name: lead.name, company_name: lead.company_name },
    responsavel: assinatura,
    extras: {},
  });
  if (erro) throw new Error(erro);
  const texto = renderTemplate(tmpl.body ?? "", {
    nome: lead.name ?? "",
    primeiro_nome: primeiro(lead.name),
    empresa: lead.company_name ?? "",
    sdr: assinatura,
    responsavel: assinatura,
  }).trim();
  const { data: msg } = await admin
    .from("whatsapp_messages")
    .insert({
      conversation_id: convId,
      lead_id: lead.id,
      sender_type: "automation",
      message_type: "template",
      body: texto || null,
      metadata: {
        source: "automacao",
        template_id: templateId,
        template_name: tmpl.provider_template_name,
      },
      status: "sending",
    })
    .select("id")
    .single();
  const res = await getProvider(conta.provider).sendMessage({
    account: {
      id: conta.id,
      phone_number: conta.phone_number,
      provider: conta.provider,
      provider_instance_id: conta.provider_instance_id,
      provider_base_url: conta.provider_base_url,
      access_token: conta.access_token,
      webhook_secret: conta.webhook_secret,
    },
    to: lead.phone.replace(/\D+/g, ""),
    type: "template",
    templateName: tmpl.provider_template_name,
    templateLanguage: tmpl.language ?? "pt_BR",
    templateHeaderParams: headerParams,
    templateHeaderMedia: headerMedia,
    templateParams: bodyParams,
  });
  if (msg?.id)
    await admin
      .from("whatsapp_messages")
      .update({
        provider_message_id: res.providerMessageId,
        status: res.status === "failed" ? "failed" : "sent",
        error: res.error ?? null,
        sent_at: new Date().toISOString(),
      })
      .eq("id", msg.id);
  if (res.status === "failed") throw new Error(res.error ?? "O WhatsApp recusou o envio");
  await admin
    .from("whatsapp_conversations")
    .update({
      last_message_at: new Date().toISOString(),
      last_preview: (texto || `[HSM] ${tmpl.provider_template_name}`).slice(0, 200),
    })
    .eq("id", convId);
  return `Template "${tmpl.provider_template_name}" enviado`;
}

/** Executa um passo de verdade. Devolve o que foi feito, em português. */
async function executar(
  admin: Admin,
  p: Passo,
  r: Registro,
  vars: Record<string, string>,
  pessoas: Map<string, Pessoa>,
  ctx: { automacaoId: string; execucaoId: string },
): Promise<string> {
  const t = (x: string) => preencher(x, vars);
  const automacaoId = ctx.automacaoId;
  switch (p.tipo) {
    case "esperar":
      return "Esperou";
    case "se":
      return "Ramo";
    case "notificar": {
      const para = await destinatarios(admin, p.para, r);
      if (!para.length) return "Ninguém para avisar (papel vazio no registro)";
      const { error } = await admin.from("notificacoes").insert(
        para.map((u) => ({
          user_id: u,
          tipo: "automacao",
          titulo: t(p.titulo).slice(0, 200),
          corpo: p.mensagem ? t(p.mensagem).slice(0, 2000) : null,
          link: r.link,
          deal_id: r.entidade === "negocio" ? r.id : null,
        })),
      );
      if (error) throw new Error(error.message);
      return `Avisou ${para.map((u) => pessoas.get(u)?.nome ?? "alguém").join(", ")}`;
    }
    case "criar_tarefa": {
      const [dono] = await destinatarios(admin, p.para, r);
      const prazo = p.vencimento_em ?? new Date(Date.now() + p.prazo_dias * DIA).toISOString();
      const titulo = t(p.titulo).slice(0, 300);
      if (p.para === "cs_empresa" || p.para === "comercial_empresa" || p.instrucao) {
        if (!dono || !r.companyId)
          throw new Error("Empresa ou responsável não definido; nenhuma tarefa criada.");
        const donos = await responsaveisDaEmpresa(admin, r.companyId);
        if (
          p.para === "cs_empresa" ||
          (donos.clientUid && dono === donos.cs && p.para !== "comercial_empresa")
        ) {
          if (!donos.clientUid) throw new Error("A empresa não possui uma ficha ativa do CS.");
          const { ajustarDataDaTarefa } = await import("@/lib/cs/agenda-tarefas.server");
          const vencimento = await ajustarDataDaTarefa(admin, dono, prazo);
          const { error } = await admin.from("cs_tasks").insert({
            client_uid: donos.clientUid,
            owner_id: dono,
            title: titulo,
            notes: p.instrucao ?? null,
            task_type: "outro",
            due_at: vencimento.iso,
            status: "pendente",
            source: "automacao",
            source_ref: automacaoId,
          });
          if (error) throw new Error(error.message);
        } else {
          const { error } = await admin.from("company_activities").insert({
            company_id: r.companyId,
            author_id: dono,
            tipo: "tarefa",
            descricao: `${titulo}\n${p.instrucao ?? ""}\nPrazo: ${prazo}`,
            occurred_at: prazo,
          });
          if (error) throw new Error(error.message);
        }
        const { error } = await admin.from("notificacoes").insert({
          user_id: dono,
          tipo: "automacao",
          titulo: `Tarefa: ${titulo}`.slice(0, 200),
          corpo: p.instrucao ?? null,
          link: `/empresas/${r.companyId}`,
        });
        if (error) throw new Error(error.message);
        return `Tarefa na empresa para ${pessoas.get(dono)?.nome ?? "responsável"}`;
      }
      if (r.entidade === "cliente" || (r.clientUid && r.entidade === "ticket")) {
        const { error } = await admin.from("cs_tasks").insert({
          client_uid: r.clientUid,
          owner_id: dono ?? null,
          title: titulo,
          task_type: "outro",
          due_at: prazo,
          status: "pendente",
          source: "automacao",
          source_ref: automacaoId,
        });
        if (error) throw new Error(error.message);
      } else if (r.entidade === "negocio") {
        const { error } = await admin
          .from("deals")
          .update({ proximo_passo: titulo, proximo_passo_em: prazo })
          .eq("id", r.id);
        if (error) throw new Error(error.message);
      } else if (r.entidade === "lead") {
        const { error } = await admin
          .from("leads")
          .update({ next_action: titulo, next_follow_up_at: prazo })
          .eq("id", r.id);
        if (error) throw new Error(error.message);
      }
      if (dono)
        await admin.from("notificacoes").insert({
          user_id: dono,
          tipo: "automacao",
          titulo: `Tarefa: ${titulo}`.slice(0, 200),
          link: r.link,
          deal_id: r.entidade === "negocio" ? r.id : null,
        });
      return `Tarefa "${titulo}" para ${dono ? (pessoas.get(dono)?.nome ?? "alguém") : "sem dono"}`;
    }
    case "enviar_email": {
      let para: string | null = null;
      if (p.para === "contato") para = r.contato.email;
      else {
        const [u] = await destinatarios(admin, p.para, r);
        para = u ? (pessoas.get(u)?.email ?? null) : null;
      }
      if (!para) return "Sem e-mail para enviar (pulou)";
      const { data: desc } = await admin
        .from("email_descadastros")
        .select("email")
        .ilike("email", para)
        .limit(1)
        .maybeSingle();
      if (desc) return `${para} pediu descadastro (pulou)`;
      const resp = r.papeis.responsavel ? pessoas.get(r.papeis.responsavel) : null;
      const doTime = !!resp?.email && /@grougp\.com\.br$/i.test(resp.email);
      const from =
        p.remetente === "personalizado" && p.remetente_email
          ? `${(p.remetente_nome || "Grou").replace(/["<>]/g, "")} <${p.remetente_email}>`
          : p.remetente === "responsavel" && doTime
            ? `${resp!.nome} <${resp!.email}>`
            : "Grou <marketing@grougp.com.br>";
      const replyTo =
        p.responder_para ??
        (p.remetente === "responsavel" && doTime
          ? resp!.email
          : p.remetente === "personalizado"
            ? (p.remetente_email ?? null)
            : null);
      /*
       * Rastreado como o e-mail marketing (email_envios): é o que permite "se
       * abriu" / "se clicou" no fluxo e o gatilho "quando abre um e-mail".
       * O conteúdo sai pelo mesmo modelo do e-mail marketing (renderEmail).
       */
      const { data: envio, error: eEnvio } = await admin
        .from("email_envios")
        .insert({
          campanha_id: null,
          automacao_id: automacaoId,
          execucao_id: ctx.execucaoId,
          passo_id: p.id ?? null,
          entidade: r.entidade,
          registro_id: r.id,
          lead_id: r.entidade === "lead" ? r.id : null,
          email: para,
          nome: r.contato.nome,
          empresa: r.empresa,
          assunto: t(p.assunto),
          status: "pendente",
        })
        .select("id, token")
        .single();
      if (eEnvio) throw new Error(eEnvio.message);
      const { urlsDoEnvio } = await import("@/lib/email-marketing/envio.server");
      const { renderEmail } = await import("@/lib/email-marketing/render");
      const urls = urlsDoEnvio(envio.token);
      const email = renderEmail({
        assunto: p.assunto,
        preheader: p.preheader ?? null,
        corpo: p.corpo,
        formato: p.formato ?? "texto",
        imagemTopo: p.imagem_topo ?? null,
        contato: {
          nome: p.para === "contato" ? r.contato.nome : null,
          empresa: r.empresa,
          email: para,
        },
        extras: vars,
        urlClique: urls.clique,
        urlAbertura: urls.abertura,
        urlDescadastro: urls.descadastro,
      });
      const { sendEmail } = await import("@/lib/sdr/meeting-invite.server");
      try {
        const resendId = await sendEmail({
          from,
          to: [para],
          replyTo,
          subject: email.assunto,
          html: email.html,
          text: email.texto,
        });
        await admin
          .from("email_envios")
          .update({ status: "enviado", resend_id: resendId, enviado_em: new Date().toISOString() })
          .eq("id", envio.id);
      } catch (err) {
        await admin
          .from("email_envios")
          .update({ status: "falhou", erro: err instanceof Error ? err.message : String(err) })
          .eq("id", envio.id);
        throw err;
      }
      // Fica no histórico do registro.
      if (r.entidade === "negocio")
        await admin.from("deal_activities").insert({
          deal_id: r.id,
          tipo: "email",
          descricao: `E-mail automático "${t(p.assunto)}" para ${para}`,
          occurred_at: new Date().toISOString(),
        });
      if (r.entidade === "cliente")
        await admin.from("cs_timeline_events").insert({
          client_uid: r.clientUid,
          event_type: "email_enviado",
          channel: "email",
          title: `E-mail automático: ${t(p.assunto)}`,
          description: `Para ${para}`,
          occurred_at: new Date().toISOString(),
          // Automático: não conta como contato humano do CS (último contato, tarefas, cards).
          metadata: { origem: "automacao" },
        });
      return `E-mail "${t(p.assunto)}" enviado para ${para}`;
    }
    case "enviar_whatsapp":
      if (r.entidade !== "lead") return "WhatsApp automático só para lead (pulou)";
      return enviarTemplateAoLead(admin, r, p.template_id);
    case "mudar_campo": {
      if (!CAMPOS_EDITAVEIS[r.entidade].includes(p.campo))
        throw new Error(`Campo ${p.campo} não pode ser mudado`);
      const tabela = {
        lead: "leads",
        negocio: "deals",
        cliente: "cs_clients",
        ticket: "cs_tickets",
      }[r.entidade];
      const chave = r.entidade === "cliente" ? "client_uid" : "id";
      const patch: Linha = { [p.campo]: p.valor || null };
      if (r.entidade === "negocio")
        patch.provenance = { ...((r.dados.provenance as Linha) ?? {}), [p.campo]: "manual" };
      if (r.entidade === "lead" && p.campo === "stage_id")
        patch.stage_entered_at = new Date().toISOString();
      const { error } = await admin.from(tabela).update(patch).eq(chave, r.id);
      if (error) throw new Error(error.message);
      return `Mudou ${p.campo}`;
    }
    case "adicionar_tag": {
      if (!r.clientUid) return "Sem ficha de cliente (pulou)";
      const { data: ja } = await admin
        .from("cs_client_tags")
        .select("id")
        .eq("client_uid", r.clientUid)
        .ilike("tag", p.tag)
        .limit(1)
        .maybeSingle();
      if (!ja) await admin.from("cs_client_tags").insert({ client_uid: r.clientUid, tag: p.tag });
      return `Tag "${p.tag}"`;
    }
    case "criar_negocio": {
      if (!r.companyId) throw new Error("Registro sem empresa para abrir o negócio");
      const { data: funis } = await admin
        .from("pipelines")
        .select("id")
        .eq("tipo", "comercial")
        .order("ordem")
        .limit(1);
      const pipelineId = p.pipeline_id ?? funis?.[0]?.id ?? null;
      const { data: etapa } = pipelineId
        ? await admin
            .from("pipeline_stages")
            .select("id")
            .eq("pipeline_id", pipelineId)
            .eq("kind", "open")
            .order("ordem")
            .limit(1)
            .maybeSingle()
        : { data: null };
      const [dono] = await destinatarios(admin, p.para, r);
      const { data: novo, error } = await admin
        .from("deals")
        .insert({
          nome: t(p.nome).slice(0, 200),
          company_id: r.companyId,
          pipeline_id: pipelineId,
          stage_id: etapa?.id ?? null,
          status: "open",
          amount: p.valor ?? 0,
          executivo_user_id: dono ?? null,
          owner_user_id: dono ?? null,
          fonte: "Automação",
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      if (dono)
        await admin.from("notificacoes").insert({
          user_id: dono,
          tipo: "automacao",
          titulo: `Negócio aberto: ${t(p.nome)}`.slice(0, 200),
          link: `/negocio/${novo.id}`,
          deal_id: novo.id,
        });
      return `Negócio "${t(p.nome)}" aberto`;
    }
    case "abrir_ticket": {
      if (!r.clientUid) return "Sem ficha de cliente (pulou)";
      const { data: tk, error } = await admin
        .from("cs_tickets")
        .insert({
          client_uid: r.clientUid,
          titulo: t(p.titulo).slice(0, 200),
          prioridade: p.prioridade,
          canal: "manual",
          responsavel_id: r.papeis.cs,
        })
        .select("numero")
        .single();
      if (error) throw new Error(error.message);
      return `Ticket #${tk.numero} aberto`;
    }
    case "webhook": {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 10000);
      try {
        const res = await fetch(p.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            automacao_id: automacaoId,
            entidade: r.entidade,
            id: r.id,
            dados: r.dados,
            variaveis: vars,
          }),
          signal: ctl.signal,
        });
        if (!res.ok) throw new Error(`O sistema respondeu ${res.status}`);
        return `Chamou ${new URL(p.url).host}`;
      } finally {
        clearTimeout(timer);
      }
    }
  }
}

/** O que o passo faria, para o modo teste. */
function simular(p: Passo, vars: Record<string, string>): string {
  const t = (x: string) => preencher(x, vars);
  switch (p.tipo) {
    case "esperar":
      return `Esperaria ${p.dias}d ${p.horas}h (pulado no teste)`;
    case "notificar":
      return `Avisaria (${p.para}): ${t(p.titulo)}`;
    case "criar_tarefa":
      return `Criaria a tarefa (${p.para}): ${t(p.titulo)}`;
    case "enviar_email":
      return `Enviaria o e-mail "${t(p.assunto)}" para ${p.para}`;
    case "enviar_whatsapp":
      return "Enviaria o template de WhatsApp";
    case "mudar_campo":
      return `Mudaria ${p.campo} para ${p.valor}`;
    case "adicionar_tag":
      return `Adicionaria a tag "${p.tag}"`;
    case "criar_negocio":
      return `Abriria o negócio "${t(p.nome)}"`;
    case "abrir_ticket":
      return `Abriria o ticket "${t(p.titulo)}"`;
    case "webhook":
      return `Chamaria ${p.url}`;
    case "se":
      return "Ramo";
  }
}

async function avaliarRamo(
  admin: Admin,
  p: Extract<Passo, { tipo: "se" }>,
  execucaoId: string,
  r: Registro,
  teste: boolean,
): Promise<{ sim: boolean; detalhe: string }> {
  const cond = p.condicao;
  if (cond.tipo === "campanha_sem_retorno") {
    const sim =
      teste || (await campanhaSemRetorno(admin, execucaoId, r.id, r.contato.email, r.companyId));
    return {
      sim,
      detalhe: teste
        ? "Teste: simula nutrição sem resposta ou negócio"
        : sim
          ? "Sem resposta, compra ou negócio aberto"
          : "Nutrição interrompida: resposta, compra, descadastro ou negócio",
    };
  }
  if (cond.tipo === "campos") {
    const sim = (await filtrarNoBanco(admin, r.entidade, cond.condicoes, [r.id])).has(r.id);
    return { sim, detalhe: `Condição nos campos: ${sim ? "sim" : "não"}` };
  }
  if (teste) return { sim: false, detalhe: "Teste: sem e-mail de verdade, seguiria pelo “não”" };
  const { data } = await admin
    .from("email_envios")
    .select("aberto_em, clicado_em")
    .eq("execucao_id", execucaoId)
    .eq("passo_id", cond.passo)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const sim = cond.tipo === "abriu_email" ? !!data?.aberto_em : !!data?.clicado_em;
  return {
    sim,
    detalhe: `${cond.tipo === "abriu_email" ? "Abriu" : "Clicou n"}o e-mail? ${sim ? "sim" : "não"}`,
  };
}

/* --------------------------------- Fila -------------------------------- */

async function processarFila(admin: Admin, pessoas: Map<string, Pessoa>): Promise<number> {
  const agora = new Date();
  const { data: fila } = await admin
    .from("automacao_execucoes")
    .select("id, automacao_id, entidade, registro_id, teste, passo_atual, cursor, log")
    .eq("status", "agendada")
    .lte("proxima_em", agora.toISOString())
    .order("proxima_em")
    .limit(60);
  let feitos = 0;
  const cache = new Map<string, LinhaAutomacao | null>();
  for (const e of (fila ?? []) as Array<{
    id: string;
    automacao_id: string;
    entidade: Entidade;
    registro_id: string;
    teste: boolean;
    passo_atual: number;
    cursor: Cursor | null;
    log: unknown[];
  }>) {
    if (!cache.has(e.automacao_id)) {
      const { data } = await admin
        .from("automacoes")
        .select("*")
        .eq("id", e.automacao_id)
        .maybeSingle();
      cache.set(e.automacao_id, data ?? null);
    }
    const a = cache.get(e.automacao_id);
    // Desligada: a fila espera (religar continua de onde parou).
    if (!a || a.estado === "desligada") continue;
    // Reserva a entrada para outra rodada não pegar a mesma.
    await admin
      .from("automacao_execucoes")
      .update({ proxima_em: new Date(Date.now() + 10 * 60000).toISOString() })
      .eq("id", e.id);
    const log = [...(e.log ?? [])] as Array<Record<string, unknown>>;
    const r = await carregarRegistro(admin, e.entidade, e.registro_id);
    if (!r) {
      await admin
        .from("automacao_execucoes")
        .update({
          status: "cancelada",
          erro: "O registro não existe mais",
          updated_at: new Date().toISOString(),
        })
        .eq("id", e.id);
      continue;
    }
    const vars = variaveis(r, pessoas);
    let cursor: Cursor | null = e.cursor?.length ? e.cursor : [e.passo_atual];
    let feitosAqui = e.passo_atual;
    let status: "agendada" | "concluida" | "erro" = "concluida";
    let proxima = new Date().toISOString();
    let erro: string | null = null;
    const registrar = (p: Passo, ok: boolean, detalhe: string) =>
      log.push({ passo: feitosAqui, tipo: p.tipo, ok, detalhe, em: new Date().toISOString() });
    for (let guarda = 0; cursor && guarda < 60; guarda++) {
      const p = passoNoCursor(a.passos, cursor);
      if (!p) {
        cursor = null;
        break;
      }
      if (p.tipo === "esperar" && !e.teste) {
        const ms = (p.dias * 24 + p.horas) * 3600000;
        status = "agendada";
        proxima = new Date(Date.now() + ms).toISOString();
        registrar(
          p,
          true,
          `Esperando até ${new Date(proxima).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
        );
        feitosAqui++;
        cursor = proximoCursor(a.passos, cursor);
        if (!cursor) status = "concluida";
        break;
      }
      try {
        if (p.tipo === "se") {
          const { sim, detalhe } = await avaliarRamo(admin, p, e.id, r, e.teste);
          registrar(p, true, `${e.teste ? "" : ""}${detalhe} → ${sim ? "Sim" : "Não"}`);
          feitosAqui++;
          cursor = entrarNoRamo(a.passos, cursor, sim ? "entao" : "senao");
          continue;
        }
        const detalhe = e.teste
          ? `Teste: ${simular(p, vars)}`
          : await executar(admin, p, r, vars, pessoas, { automacaoId: a.id, execucaoId: e.id });
        registrar(p, true, detalhe);
        feitosAqui++;
        cursor = proximoCursor(a.passos, cursor);
      } catch (err) {
        erro = err instanceof Error ? err.message : String(err);
        registrar(p, false, erro);
        status = "erro";
        break;
      }
    }
    await admin
      .from("automacao_execucoes")
      .update({
        status,
        passo_atual: feitosAqui,
        cursor: cursor ?? null,
        proxima_em: proxima,
        log,
        erro,
        updated_at: new Date().toISOString(),
      })
      .eq("id", e.id);
    feitos++;
  }
  return feitos;
}

export async function rodarAutomacoes(): Promise<{
  entraram: number;
  executadas: number;
  automacoes: number;
}> {
  const admin = await db();
  const { data: ativas } = await admin
    .from("automacoes")
    .select("id, nome, estado, gatilho, condicoes, passos, limite_diario, ultimo_check")
    .in("estado", ["teste", "ligada"]);
  let entraram = 0;
  for (const a of (ativas ?? []) as LinhaAutomacao[]) {
    try {
      entraram += await entrada(admin, a);
    } catch (e) {
      console.error("[automacoes] entrada", a.nome, e);
    }
  }
  const { data: perfis } = await admin.from("profiles").select("id, full_name, email");
  const pessoas = new Map<string, Pessoa>(
    ((perfis ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>).map(
      (p) => [p.id, { id: p.id, nome: p.full_name || p.email || "—", email: p.email }],
    ),
  );
  const executadas = await processarFila(admin, pessoas);
  return { entraram, executadas, automacoes: (ativas ?? []).length };
}

export type { Automacao };
