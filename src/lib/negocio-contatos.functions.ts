import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PAPEIS_NA_CONTA, PAPEIS_NO_NEGOCIO } from "@/lib/negocio/papeis";

/*
 * Com quem a negociação foi tratada.
 *
 * O contato ficava só na empresa: abrindo o negócio, ninguém sabia com quem
 * tinha sido falado, quem decidiu ou quem fechou. A ligação já existia no
 * banco (deal_contacts, preenchida pelo RD em quase todos os negócios), só a
 * tela não mostrava nem deixava mudar.
 *
 * Um contato pode ser o principal do negócio — é o que vai para deals.contact_id
 * e o que propostas e faturamento já usam.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const papel = z.enum(PAPEIS_NO_NEGOCIO).nullable().optional();

type ContatoRow = {
  id: string;
  nome: string | null;
  cargo: string | null;
  email: string | null;
  telefone: string | null;
  phones: string[] | null;
  linkedin_url: string | null;
  ativo?: boolean | null;
  /** Papel na conta (não no negócio) e nota interna do time. */
  papel?: string | null;
  nota_interna?: string | null;
  nota_interna_por?: string | null;
  nota_interna_em?: string | null;
};
const COLS =
  "id, nome, cargo, email, telefone, phones, linkedin_url, ativo, papel, nota_interna, nota_interna_por, nota_interna_em";

/** Endereço do LinkedIn aceito: só linkedin.com, com https na frente. */
export function linkedinValido(v: string | null | undefined): string | null {
  const t = String(v ?? "").trim();
  if (!t) return null;
  const url = /^https?:\/\//i.test(t) ? t : `https://${t.replace(/^\/+/, "")}`;
  try {
    const u = new URL(url);
    return /(^|\.)linkedin\.com$/i.test(u.hostname)
      ? `https://${u.hostname}${u.pathname}`.replace(/\/$/, "")
      : null;
  } catch {
    return null;
  }
}

function semCuringa(s: string) {
  return s.replace(/[%_\\]/g, (c) => `\\${c}`);
}

/** Quem pode mexer nos contatos do negócio: gestão, comercial e CS (as mesmas regras do banco). */
async function podeEditar(db: Db, userId: string) {
  const [g, c, cs] = await Promise.all([
    db.rpc("is_manager", { _user_id: userId }),
    db.rpc("has_team", { _user_id: userId, _team: "comercial" }),
    db.rpc("has_team", { _user_id: userId, _team: "cs" }),
  ]);
  return !!(g.data || c.data || cs.data);
}

async function registrar(db: Db, dealId: string, userId: string, descricao: string) {
  await db.from("deal_activities").insert({
    deal_id: dealId,
    tipo: "nota",
    descricao,
    author_id: userId,
    occurred_at: new Date().toISOString(),
  });
}

async function definirPrincipal(db: Db, dealId: string, contactId: string) {
  await db
    .from("deal_contacts")
    .update({ principal: false })
    .eq("deal_id", dealId)
    .neq("contact_id", contactId);
  await db
    .from("deal_contacts")
    .update({ principal: true })
    .eq("deal_id", dealId)
    .eq("contact_id", contactId);
  const { error } = await db.from("deals").update({ contact_id: contactId }).eq("id", dealId);
  if (error) throw new Error(error.message);
}

/** Contatos ligados ao negócio + os da empresa que ainda podem ser ligados. */
export const listarContatosDoNegocio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ dealId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    const { data: deal, error } = await db
      .from("deals")
      .select("id, company_id, contact_id")
      .eq("id", data.dealId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!deal) throw new Error("Negócio não encontrado");

    const [{ data: ligados }, { data: daEmpresa }, pode] = await Promise.all([
      db
        .from("deal_contacts")
        .select(`principal, papel, contato:contact_id(${COLS})`)
        .eq("deal_id", data.dealId),
      deal.company_id
        ? db
            .from("contacts")
            .select(COLS)
            .eq("company_id", deal.company_id)
            .eq("ativo", true)
            .order("nome")
            .limit(300)
        : Promise.resolve({ data: [] }),
      podeEditar(db, context.userId),
    ]);

    const vinculados = (
      (ligados ?? []) as Array<{
        principal: boolean | null;
        papel: string | null;
        contato: ContatoRow | null;
      }>
    )
      .filter((l) => l.contato)
      .map((l) => ({
        ...(l.contato as ContatoRow),
        principal: !!l.principal || l.contato?.id === deal.contact_id,
        papelNaConta: l.contato?.papel ?? null,
        papel: l.papel,
        // Já ligado: sai da lista de novos, mas fica no negócio marcado.
        arquivado: l.contato?.ativo === false,
      }));

    // Negócio antigo com o contato só em deals.contact_id: entra como principal.
    if (deal.contact_id && !vinculados.some((v) => v.id === deal.contact_id)) {
      const { data: c } = await db
        .from("contacts")
        .select(COLS)
        .eq("id", deal.contact_id)
        .maybeSingle();
      if (c)
        vinculados.push({
          ...(c as ContatoRow),
          principal: true,
          papelNaConta: (c as ContatoRow).papel ?? null,
          papel: null,
          arquivado: (c as ContatoRow).ativo === false,
        });
    }
    vinculados.sort(
      (a, b) =>
        Number(b.principal) - Number(a.principal) || (a.nome ?? "").localeCompare(b.nome ?? ""),
    );
    // LinkedIn: quando o contato não tem, usa o do lead dele (formulário/anúncio).
    const semLinkedin = vinculados.filter((v) => !v.linkedin_url).map((v) => v.id);
    if (semLinkedin.length) {
      const { data: doLead } = await db
        .from("leads")
        .select("contact_id, linkedin_url")
        .in("contact_id", semLinkedin)
        .not("linkedin_url", "is", null)
        .limit(50);
      const porContato = new Map(
        ((doLead ?? []) as Array<{ contact_id: string; linkedin_url: string | null }>)
          .filter((l) => l.linkedin_url && /linkedin\.com/i.test(l.linkedin_url))
          .map((l) => [l.contact_id, l.linkedin_url as string]),
      );
      for (const v of vinculados)
        if (!v.linkedin_url && porContato.has(v.id)) v.linkedin_url = porContato.get(v.id)!;
    }
    const ja = new Set(vinculados.map((v) => v.id));
    return {
      vinculados,
      daEmpresa: ((daEmpresa ?? []) as ContatoRow[]).filter((c) => !ja.has(c.id)),
      podeEditar: pode,
      temEmpresa: !!deal.company_id,
    };
  });

/** Liga um contato que já existe ao negócio. */
export const vincularContatoAoNegocio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ dealId: z.string().uuid(), contactId: z.string().uuid(), papel }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    const { data: deal } = await db
      .from("deals")
      .select("contact_id")
      .eq("id", data.dealId)
      .maybeSingle();
    if (!deal) throw new Error("Negócio não encontrado");
    const { error } = await db
      .from("deal_contacts")
      .upsert(
        { deal_id: data.dealId, contact_id: data.contactId, papel: data.papel ?? null },
        { onConflict: "deal_id,contact_id" },
      );
    if (error) throw new Error(error.message);
    if (!deal.contact_id) await definirPrincipal(db, data.dealId, data.contactId);
    const { data: c } = await db
      .from("contacts")
      .select("nome")
      .eq("id", data.contactId)
      .maybeSingle();
    await registrar(
      db,
      data.dealId,
      context.userId,
      `Contato ${c?.nome ?? ""} ligado à negociação${data.papel ? ` (${data.papel})` : ""}.`,
    );
    return { ok: true };
  });

/** Cadastra um contato novo na empresa do negócio e já liga à negociação. */
export const novoContatoNoNegocio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        dealId: z.string().uuid(),
        nome: z.string().trim().min(2).max(160),
        cargo: z.string().trim().max(160).optional(),
        email: z.string().trim().email().max(200).optional().or(z.literal("")),
        telefone: z.string().trim().max(40).optional(),
        linkedin: z.string().trim().max(300).optional(),
        papel,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    const { data: deal } = await db
      .from("deals")
      .select("company_id, contact_id")
      .eq("id", data.dealId)
      .maybeSingle();
    if (!deal) throw new Error("Negócio não encontrado");
    const email = data.email ? data.email.toLowerCase() : null;

    // Mesmo e-mail já cadastrado: usa o contato que existe, não duplica.
    let contactId: string | null = null;
    if (email) {
      const { data: existe } = await db
        .from("contacts")
        .select("id, company_id")
        .ilike("email", semCuringa(email))
        .limit(1)
        .maybeSingle();
      if (existe) {
        contactId = existe.id;
        if (!existe.company_id && deal.company_id)
          await db.from("contacts").update({ company_id: deal.company_id }).eq("id", contactId);
      }
    }
    if (!contactId) {
      const { data: novo, error } = await db
        .from("contacts")
        .insert({
          nome: data.nome,
          cargo: data.cargo || null,
          email,
          emails: email ? [email] : [],
          telefone: data.telefone || null,
          phones: data.telefone ? [data.telefone] : [],
          linkedin_url: linkedinValido(data.linkedin),
          company_id: deal.company_id,
          created_by: context.userId,
          provenance: { origem: "negocio" },
        })
        .select("id")
        .single();
      if (error) throw new Error(`Contato: ${error.message}`);
      contactId = novo.id as string;
    }
    if (deal.company_id)
      await db
        .from("company_contacts")
        .upsert(
          { company_id: deal.company_id, contact_id: contactId },
          { onConflict: "company_id,contact_id", ignoreDuplicates: true },
        );
    const { error: e2 } = await db
      .from("deal_contacts")
      .upsert(
        { deal_id: data.dealId, contact_id: contactId, papel: data.papel ?? null },
        { onConflict: "deal_id,contact_id" },
      );
    if (e2) throw new Error(e2.message);
    if (!deal.contact_id) await definirPrincipal(db, data.dealId, contactId as string);
    await registrar(
      db,
      data.dealId,
      context.userId,
      `Contato ${data.nome} cadastrado e ligado à negociação${data.papel ? ` (${data.papel})` : ""}.`,
    );
    return { ok: true, contactId };
  });

/** Muda o papel do contato no negócio ou o torna o principal. */
export const atualizarContatoDoNegocio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        dealId: z.string().uuid(),
        contactId: z.string().uuid(),
        papel,
        principal: z.literal(true).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    // Garante a linha (negócio antigo pode ter o contato só em deals.contact_id).
    const { error } = await db
      .from("deal_contacts")
      .upsert(
        { deal_id: data.dealId, contact_id: data.contactId },
        { onConflict: "deal_id,contact_id", ignoreDuplicates: true },
      );
    if (error) throw new Error(error.message);
    if (data.papel !== undefined) {
      const { error: e } = await db
        .from("deal_contacts")
        .update({ papel: data.papel })
        .eq("deal_id", data.dealId)
        .eq("contact_id", data.contactId);
      if (e) throw new Error(e.message);
      // Sem papel na conta ainda: o do negócio vira o da conta (não sobrescreve).
      if (data.papel && (PAPEIS_NA_CONTA as readonly string[]).includes(data.papel))
        await db
          .from("contacts")
          .update({ papel: data.papel })
          .eq("id", data.contactId)
          .is("papel", null);
    }
    if (data.principal) await definirPrincipal(db, data.dealId, data.contactId);
    return { ok: true };
  });

/**
 * Tira o contato da negociação (o contato continua na empresa). Apagar a
 * ligação no banco é só da gestão; quem é do comercial ou do CS pode tirar
 * pela tela, então a remoção passa pelo servidor depois de conferir isso.
 */
export const removerContatoDoNegocio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ dealId: z.string().uuid(), contactId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    if (!(await podeEditar(db, context.userId)))
      throw new Error("Só gestão, comercial e CS mexem nos contatos do negócio");
    const { data: deal } = await db
      .from("deals")
      .select("contact_id")
      .eq("id", data.dealId)
      .maybeSingle();
    if (!deal) throw new Error("Negócio não encontrado");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as Db;
    const { error } = await admin
      .from("deal_contacts")
      .delete()
      .eq("deal_id", data.dealId)
      .eq("contact_id", data.contactId);
    if (error) throw new Error(error.message);
    if (deal.contact_id === data.contactId) {
      // O principal saiu: o próximo ligado assume, se houver.
      const { data: outro } = await admin
        .from("deal_contacts")
        .select("contact_id")
        .eq("deal_id", data.dealId)
        .limit(1)
        .maybeSingle();
      if (outro) await definirPrincipal(admin, data.dealId, outro.contact_id);
      else await admin.from("deals").update({ contact_id: null }).eq("id", data.dealId);
    }
    const { data: c } = await db
      .from("contacts")
      .select("nome")
      .eq("id", data.contactId)
      .maybeSingle();
    await registrar(
      db,
      data.dealId,
      context.userId,
      `Contato ${c?.nome ?? ""} tirado da negociação.`,
    );
    return { ok: true };
  });

/**
 * Novo contato direto na ficha da empresa (aba Contatos). Mesmo e-mail já
 * cadastrado não duplica: sem empresa, o contato passa para esta; em outra
 * empresa, avisa e não mexe (trocar de empresa é decisão de quem cuida dela).
 * O responsável começa como o dono da empresa.
 */
export const novoContatoNaEmpresa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        companyId: z.string().uuid(),
        nome: z.string().trim().min(2).max(160),
        cargo: z.string().trim().max(160).optional(),
        email: z.string().trim().email().max(200).optional().or(z.literal("")),
        telefone: z.string().trim().max(40).optional(),
        linkedin: z.string().trim().max(300).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    const { data: empresa } = await db
      .from("companies")
      .select("id, owner_user_id")
      .eq("id", data.companyId)
      .maybeSingle();
    if (!empresa) throw new Error("Empresa não encontrada");
    const email = data.email ? data.email.toLowerCase() : null;

    if (email) {
      const { data: existe } = await db
        .from("contacts")
        .select("id, company_id, nome, companies:company_id(nome)")
        .ilike("email", semCuringa(email))
        .limit(1)
        .maybeSingle();
      if (existe) {
        if (existe.company_id === data.companyId)
          return { contactId: existe.id as string, situacao: "ja_na_empresa" as const };
        if (existe.company_id) {
          const outra = (existe.companies as { nome?: string } | null)?.nome ?? "outra empresa";
          throw new Error(
            `Este e-mail já é de ${existe.nome || "um contato"}, da empresa ${outra}.`,
          );
        }
        await db
          .from("contacts")
          .update({ company_id: data.companyId, ativo: true })
          .eq("id", existe.id);
        await db
          .from("company_contacts")
          .upsert(
            { company_id: data.companyId, contact_id: existe.id },
            { onConflict: "company_id,contact_id", ignoreDuplicates: true },
          );
        return { contactId: existe.id as string, situacao: "ligado" as const };
      }
    }

    const { data: novo, error } = await db
      .from("contacts")
      .insert({
        nome: data.nome,
        cargo: data.cargo || null,
        email,
        emails: email ? [email] : [],
        telefone: data.telefone || null,
        phones: data.telefone ? [data.telefone] : [],
        company_id: data.companyId,
        linkedin_url: linkedinValido(data.linkedin),
        owner_user_id: empresa.owner_user_id ?? null,
        created_by: context.userId,
        provenance: { origem: "empresa" },
      })
      .select("id")
      .single();
    if (error) throw new Error(`Contato: ${error.message}`);
    await db
      .from("company_contacts")
      .upsert(
        { company_id: data.companyId, contact_id: novo.id },
        { onConflict: "company_id,contact_id", ignoreDuplicates: true },
      );
    return { contactId: novo.id as string, situacao: "criado" as const };
  });

/** Grava o LinkedIn de um contato (a partir do negócio ou da empresa). */
export const salvarLinkedinDoContato = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ contactId: z.string().uuid(), linkedin: z.string().trim().max(300) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    const url = linkedinValido(data.linkedin);
    if (data.linkedin && !url) throw new Error("Use um endereço do linkedin.com");
    const { error } = await db
      .from("contacts")
      .update({ linkedin_url: url })
      .eq("id", data.contactId);
    if (error) throw new Error(error.message);
    return { linkedin: url };
  });

/**
 * Corrige os dados do contato (nome, cargo, e-mail, telefone, LinkedIn). Vale
 * para o contato em todo lugar (empresa, outros negócios), não só neste.
 */
export const editarDadosDoContato = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        dealId: z.string().uuid().optional(),
        contactId: z.string().uuid(),
        nome: z.string().trim().min(1, "Informe o nome").max(200),
        cargo: z.string().trim().max(200).optional(),
        email: z.string().trim().max(200).optional(),
        telefone: z.string().trim().max(60).optional(),
        linkedin: z.string().trim().max(300).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    if (!(await podeEditar(db, context.userId)))
      throw new Error("Só gestão, comercial e CS editam contatos.");
    const email = (data.email ?? "").toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("E-mail inválido");
    const linkedin = data.linkedin ? linkedinValido(data.linkedin) : null;
    if (data.linkedin && !linkedin) throw new Error("Use um endereço do linkedin.com");
    const { data: antes } = await db
      .from("contacts")
      .select("nome, emails, phones")
      .eq("id", data.contactId)
      .maybeSingle();
    if (!antes) throw new Error("Contato não encontrado");
    const a = antes as { nome: string | null; emails: string[] | null; phones: string[] | null };
    // O principal vai na frente; os outros endereços continuam guardados.
    const emails = email
      ? [email, ...(a.emails ?? []).filter((e) => e.toLowerCase() !== email)]
      : (a.emails ?? []);
    const tel = data.telefone || null;
    const phones = tel ? [tel, ...(a.phones ?? []).filter((p) => p !== tel)] : (a.phones ?? []);
    const { error } = await db
      .from("contacts")
      .update({
        nome: data.nome,
        cargo: data.cargo || null,
        email: email || null,
        emails,
        telefone: tel,
        phones,
        // Tela que não mostra o LinkedIn não manda o campo: o que está gravado fica.
        ...(data.linkedin !== undefined ? { linkedin_url: linkedin } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.contactId);
    if (error) throw new Error(error.message);
    if (data.dealId)
      await registrar(
        db,
        data.dealId,
        context.userId,
        `Dados do contato ${data.nome} atualizados.`,
      );
    return { ok: true };
  });

/**
 * Papel do contato na conta e nota interna do time (15/12/2026). Fica no
 * contato (vale para a empresa, a ficha do cliente e os negócios) e é só do
 * time: nenhuma tela pública, proposta ou e-mail lê esses campos.
 */
export const papelENotaDoContato = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        contactId: z.string().uuid(),
        papel: z.enum(PAPEIS_NA_CONTA).nullable().optional(),
        notaInterna: z.string().trim().max(2000).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as Db;
    if (!(await podeEditar(db, context.userId)))
      throw new Error("Só gestão, comercial e CS editam contatos.");
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.papel !== undefined) patch.papel = data.papel;
    if (data.notaInterna !== undefined) {
      patch.nota_interna = data.notaInterna || null;
      patch.nota_interna_por = data.notaInterna ? context.userId : null;
      patch.nota_interna_em = data.notaInterna ? new Date().toISOString() : null;
    }
    const { error } = await db.from("contacts").update(patch).eq("id", data.contactId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export type PapelENota = {
  papel: string | null;
  notaInterna: string | null;
  notaInternaPor: string | null;
  notaInternaEm: string | null;
};

/** Papel na conta e nota interna de vários contatos (fichas que leem cs_contacts). */
export const papeisENotasDosContatos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ids: z.array(z.string().uuid()).max(500) }).parse(d))
  .handler(async ({ data, context }): Promise<Record<string, PapelENota>> => {
    if (!data.ids.length) return {};
    const db = context.supabase as Db;
    const { data: linhas, error } = await db
      .from("contacts")
      .select("id, papel, nota_interna, nota_interna_por, nota_interna_em")
      .in("id", data.ids);
    // Antes da migração as colunas não existem: a ficha abre sem papel/nota.
    if (error) return {};
    const out: Record<string, PapelENota> = {};
    for (const l of (linhas ?? []) as Array<Record<string, string | null>>)
      out[String(l.id)] = {
        papel: l.papel ?? null,
        notaInterna: l.nota_interna ?? null,
        notaInternaPor: l.nota_interna_por ?? null,
        notaInternaEm: l.nota_interna_em ?? null,
      };
    return out;
  });
