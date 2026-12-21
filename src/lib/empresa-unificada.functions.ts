import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { desfechoDaProposta, tituloDaProposta } from "@/lib/propostas/titulo";
import { dataCriacaoDoNegocio, dataFechamentoDoNegocio } from "@/lib/empresa/data-original";

/*
 * Uma ficha por empresa, para todos os times.
 *
 * /empresas/$uid aceita o código da ficha do CS (ex.: SJCR) ou o id da empresa
 * na base. abrirFichaDaEmpresa diz qual ficha abrir: a ficha do cliente quando
 * existe (seguindo mescladas), ou a empresa da base quando ainda não é cliente.
 * tudoDaEmpresa junta o que os outros times têm dela: negócios, propostas,
 * leads do SDR, faturas e requerimentos.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const abrirFichaDaEmpresa = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ chave: z.string().min(1).max(80) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as unknown as import("@supabase/supabase-js").SupabaseClient;
    type Ficha = {
      client_uid: string;
      ativo: boolean | null;
      mesclado_em: string | null;
      company_id: string | null;
    };

    // Ficha do CS desativada de empresa que não é cliente (ex.: marcada
    // "Cliente" no RD sem venda): abre a página da empresa, não a do cliente.
    const naoEhCliente = async (companyId: string | null) => {
      if (!companyId) return false;
      const { data: emp } = await sb
        .from("companies")
        .select("lifecycle")
        .eq("id", companyId)
        .maybeSingle();
      const ciclo = (emp as { lifecycle: string | null } | null)?.lifecycle ?? null;
      return ciclo === "lead" || ciclo === "oportunidade";
    };

    if (!UUID.test(data.chave)) {
      // Código de ficha: segue as mescladas até a ficha que ficou. O código
      // é em maiúsculas (YD4X); o link digitado pode vir em minúsculas.
      let uid = data.chave.trim().toUpperCase();
      for (let i = 0; i < 5; i++) {
        const { data: f } = await sb
          .from("cs_clients")
          .select("client_uid, ativo, mesclado_em, company_id")
          .eq("client_uid", uid)
          .maybeSingle();
        const ficha = f as Ficha | null;
        if (!ficha) {
          // Sem ficha do CS: o código pode ser de uma empresa que ainda não é
          // cliente (21/12/2026 — /empresas/YD4X dava "só empresas clientes").
          if (i > 0) return { tipo: "nada" as const };
          const { data: emp } = await sb
            .from("companies")
            .select("id")
            .eq("uid", uid)
            .is("absorvido_por", null)
            .maybeSingle();
          const id = (emp as { id: string } | null)?.id;
          return id ? { tipo: "empresa" as const, companyId: id } : { tipo: "nada" as const };
        }
        if (!ficha.mesclado_em) {
          if (!ficha.ativo && ficha.company_id && (await naoEhCliente(ficha.company_id)))
            return { tipo: "empresa" as const, companyId: ficha.company_id };
          return { tipo: "cliente" as const, clientUid: ficha.client_uid };
        }
        uid = ficha.mesclado_em;
      }
      return { tipo: "cliente" as const, clientUid: uid };
    }

    // Id da empresa: a ficha ativa dela (a de contrato mais recente) ou, sem
    // ficha, a própria empresa.
    const { data: fichas } = await sb
      .from("cs_clients")
      .select("client_uid, ativo, mesclado_em, company_id")
      .eq("company_id", data.chave)
      .is("mesclado_em", null)
      .order("ativo", { ascending: false })
      .order("data_renovacao", { ascending: false, nullsFirst: false })
      .limit(1);
    const f = ((fichas ?? []) as Ficha[])[0];
    if (f && (f.ativo || !(await naoEhCliente(data.chave))))
      return { tipo: "cliente" as const, clientUid: f.client_uid };
    const { data: emp } = await sb
      .from("companies")
      .select("id")
      .eq("id", data.chave)
      .maybeSingle();
    return emp ? { tipo: "empresa" as const, companyId: data.chave } : { tipo: "nada" as const };
  });

export type TudoDaEmpresa = Awaited<ReturnType<typeof tudoDaEmpresaHandler>>;

/** Um e-mail da caixa como item da linha do tempo da empresa. */
export function linhaDeEmailDaEmpresa(
  m: {
    id: string;
    direction: string;
    from_email: string | null;
    from_name: string | null;
    to_emails: string[] | null;
    subject: string | null;
    snippet: string | null;
    received_at: string;
    owner_user_id: string | null;
  },
  nome: Map<string, string>,
) {
  const enviado = m.direction === "outbound";
  const dono = m.owner_user_id ? (nome.get(m.owner_user_id) ?? null) : null;
  const quem = enviado
    ? `Enviado para ${(m.to_emails ?? []).join(", ") || "—"}`
    : `Recebido de ${m.from_name || m.from_email || "—"}`;
  const assunto = (m.subject ?? "").trim() || "(sem assunto)";
  const trecho = (m.snippet ?? "").trim().slice(0, 220);
  return {
    id: `email:${m.id}`,
    tipo: "email",
    descricao: `${quem} · ${assunto}${trecho ? `\n${trecho}` : ""}`,
    quando: new Date(m.received_at).toISOString(),
    autor: enviado ? dono : dono ? `caixa de ${dono}` : null,
    funil: null as string | null,
  };
}

async function tudoDaEmpresaHandler(
  sb: import("@supabase/supabase-js").SupabaseClient,
  companyId: string,
) {
  const [empresa, deals, propostas, leads, faturas, reqs, stages, profiles, contatos, atividades] =
    await Promise.all([
      sb
        .from("companies")
        .select(
          "id, nome, cnpj, segmento, porte, cidade, estado, site_url, linkedin_url, telefone, lifecycle, owner_user_id, sdr_user_id, owner_original, sdr_original, fonte_original, num_funcionarios, created_at, created_at_original, provenance, tipo_lead, uid",
        )
        .eq("id", companyId)
        .maybeSingle(),
      sb
        .from("deals")
        .select(
          "id, nome, status, amount, stage_id, executivo_user_id, owner_user_id, sdr_user_id, owner_original, closed_at, closed_at_original, created_at, created_at_original, rd_deal_id, arquivado_em, exemplo, congelado_ate",
        )
        .eq("company_id", companyId)
        .is("absorvido_por", null)
        .order("created_at", { ascending: false })
        .limit(50),
      sb
        .from("propostas")
        .select(
          "id, numero, versao, deal_id, status, valor_final, enviada_em, aceita_em, created_at, rd_public_url, itens:conteudo->itens, nome_exibicao:conteudo->>nome_exibicao, deals:deal_id(nome, status, lost_reason)",
        )
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(30),
      sb
        .from("leads")
        .select(
          "id, name, position, stage_id, assigned_to, executivo_id, rd_owner, meeting_at, created_at",
        )
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(30),
      sb
        .from("faturas")
        .select("id, numero_nf, emitida_em, valor_liquido, status")
        .eq("company_id", companyId)
        .order("emitida_em", { ascending: false, nullsFirst: false })
        .limit(20),
      sb
        .from("requerimentos")
        .select("id, numero, status, servico, created_at")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(20),
      sb.from("pipeline_stages").select("id, nome, kind"),
      sb.from("profiles").select("id, full_name, email"),
      sb
        .from("contacts")
        .select("id, nome, email, telefone, cargo")
        .eq("company_id", companyId)
        .eq("ativo", true)
        .order("nome")
        .limit(200),
      // Histórico da própria empresa (notas e ligações do RD, registros feitos aqui).
      sb
        .from("company_activities")
        .select("id, tipo, descricao, occurred_at, author_id, rd_autor, rd_funil")
        .eq("company_id", companyId)
        .order("occurred_at", { ascending: false })
        .limit(200),
    ]);
  /*
   * E-mails trocados com a empresa (cópia das caixas da CipNet, ligada pelo
   * contato ou pelo domínio): entram na linha do tempo como "E-mail". A RLS
   * de cs_emails decide o que a pessoa vê (14/12/2026).
   */
  const { data: emailsDaEmpresa } = await sb
    .from("cs_emails")
    .select(
      "id, direction, from_email, from_name, to_emails, subject, snippet, received_at, owner_user_id",
    )
    .eq("company_id" as never, companyId)
    .order("received_at", { ascending: false })
    .limit(200);

  const etapa = new Map(
    ((stages.data ?? []) as Array<{ id: string; nome: string }>).map((s) => [s.id, s.nome]),
  );
  const nome = new Map(
    (
      (profiles.data ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>
    ).map((p) => [p.id, p.full_name || p.email || "—"]),
  );
  type Deal = {
    id: string;
    nome: string | null;
    status: string;
    amount: number | null;
    stage_id: string | null;
    executivo_user_id: string | null;
    owner_user_id: string | null;
    sdr_user_id: string | null;
    owner_original: string | null;
    closed_at: string | null;
    closed_at_original: string | null;
    created_at: string;
    created_at_original: string | null;
    rd_deal_id: string | null;
    arquivado_em: string | null;
    exemplo: boolean | null;
    congelado_ate: string | null;
  };
  type Lead = {
    id: string;
    name: string | null;
    position: string | null;
    stage_id: string | null;
    assigned_to: string | null;
    executivo_id: string | null;
    rd_owner: string | null;
    meeting_at: string | null;
    created_at: string;
  };
  const listaDeals = (deals.data ?? []) as Deal[];
  const rdIds = [...new Set(listaDeals.map((d) => d.rd_deal_id).filter((x): x is string => !!x))];
  const rdCriado = new Map<string, string>();
  if (rdIds.length) {
    const { data: espelho } = await sb
      .from("rd_deals")
      .select("rd_id, rd_created_at")
      .in("rd_id", rdIds);
    for (const r of (espelho ?? []) as Array<{ rd_id: string; rd_created_at: string | null }>) {
      if (r.rd_created_at) rdCriado.set(r.rd_id, r.rd_created_at);
    }
  }
  const e = empresa.data as {
    id: string;
    nome: string;
    cnpj: string | null;
    segmento: string | null;
    porte: string | null;
    cidade: string | null;
    estado: string | null;
    site_url: string | null;
    linkedin_url: string | null;
    telefone: string | null;
    lifecycle: string | null;
    owner_user_id: string | null;
    sdr_user_id: string | null;
    owner_original: string | null;
    sdr_original: string | null;
    fonte_original: string | null;
    created_at_original: string | null;
    tipo_lead: string | null;
    uid: string | null;
    num_funcionarios: number | null;
    created_at: string;
    provenance: Record<string, string> | null;
  } | null;

  return {
    empresa: e
      ? {
          ...e,
          dono: e.owner_user_id ? (nome.get(e.owner_user_id) ?? null) : null,
          sdr: e.sdr_user_id ? (nome.get(e.sdr_user_id) ?? null) : null,
        }
      : null,
    negocios: listaDeals.map((d) => ({
      id: d.id,
      nome: d.nome,
      status: d.status,
      valor: d.amount,
      etapa: d.stage_id ? (etapa.get(d.stage_id) ?? null) : null,
      responsavel: (() => {
        const r = d.executivo_user_id ?? d.owner_user_id;
        return r ? (nome.get(r) ?? null) : null;
      })(),
      // Data em que o negócio nasceu e fechou no RD, não o dia da importação.
      fechadoEm: dataFechamentoDoNegocio(d),
      criadoEm: dataCriacaoDoNegocio({
        ...d,
        rd_created_at: d.rd_deal_id ? (rdCriado.get(d.rd_deal_id) ?? null) : null,
      }),
      congelado: !!d.congelado_ate,
      arquivado: !!d.arquivado_em,
      exemplo: !!d.exemplo,
    })),
    propostas: (
      (propostas.data ?? []) as unknown as Array<{
        id: string;
        numero: string | number | null;
        versao: number | null;
        deal_id: string | null;
        status: string;
        valor_final: number | null;
        enviada_em: string | null;
        aceita_em: string | null;
        created_at: string;
        rd_public_url: string | null;
        itens: Array<{ nome: string; quantidade?: number }> | null;
        nome_exibicao: string | null;
        deals: { nome: string | null; status: string | null; lost_reason: string | null } | null;
      }>
    ).map((p) => ({
      ...p,
      titulo:
        p.nome_exibicao?.trim() || tituloDaProposta(p.itens, `Proposta ${p.numero ?? ""}`.trim()),
      negocio: p.deals?.nome ?? null,
      desfecho: desfechoDaProposta(p.status, p.deals),
    })) as Array<{
      titulo: string;
      negocio: string | null;
      desfecho: import("@/lib/propostas/titulo").Desfecho;
      versao: number | null;
      id: string;
      numero: string | number | null;
      deal_id: string | null;
      status: string;
      valor_final: number | null;
      enviada_em: string | null;
      aceita_em: string | null;
      created_at: string;
      rd_public_url: string | null;
    }>,
    leads: ((leads.data ?? []) as Lead[]).map((l) => ({
      id: l.id,
      nome: l.name,
      cargo: l.position,
      etapa: l.stage_id ? (etapa.get(l.stage_id) ?? null) : null,
      sdr: l.assigned_to ? (nome.get(l.assigned_to) ?? null) : null,
      rdOwner: l.rd_owner,
      executivoId: l.executivo_id,
      assignedTo: l.assigned_to,
      reuniao: l.meeting_at,
      criadoEm: l.created_at,
    })),
    faturas: (faturas.data ?? []) as Array<{
      id: string;
      numero_nf: string | null;
      emitida_em: string | null;
      valor_liquido: number | null;
      status: string;
    }>,
    requerimentos: (reqs.data ?? []) as Array<{
      id: string;
      numero: string | number | null;
      status: string;
      servico: string | null;
      created_at: string;
    }>,
    // Para escolher dono e SDR na ficha.
    pessoas: (
      (profiles.data ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>
    )
      .map((p) => ({ id: p.id, nome: p.full_name || p.email || "—" }))
      .sort((a, b) => a.nome.localeCompare(b.nome)),
    atividades: (
      (atividades.data ?? []) as Array<{
        id: string;
        tipo: string;
        descricao: string | null;
        occurred_at: string;
        author_id: string | null;
        rd_autor: string | null;
        rd_funil: string | null;
      }>
    )
      .map((a) => ({
        id: a.id,
        tipo: a.tipo,
        descricao: a.descricao,
        quando: a.occurred_at,
        autor: (a.author_id ? nome.get(a.author_id) : null) ?? a.rd_autor ?? null,
        funil: a.rd_funil,
      }))
      .concat(
        (
          (emailsDaEmpresa ?? []) as Array<{
            id: string;
            direction: string;
            from_email: string | null;
            from_name: string | null;
            to_emails: string[] | null;
            subject: string | null;
            snippet: string | null;
            received_at: string;
            owner_user_id: string | null;
          }>
        ).map((m) => linhaDeEmailDaEmpresa(m, nome)),
      )
      .sort((x, y) => y.quando.localeCompare(x.quando)),
    contatos: (contatos.data ?? []) as Array<{
      id: string;
      nome: string | null;
      email: string | null;
      telefone: string | null;
      cargo: string | null;
    }>,
  };
}

export const tudoDaEmpresa = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ companyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) =>
    tudoDaEmpresaHandler(
      context.supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      data.companyId,
    ),
  );

export type EmpresaDaBase = {
  id: string;
  nome: string;
  cnpj: string | null;
  segmento: string | null;
  cidade: string | null;
  estado: string | null;
  owner_user_id: string | null;
  sdr_user_id: string | null;
  negocios_abertos: number;
  negocios_ganhos: number;
  ultimo_negocio: string | null;
  contatos: number;
};

/** Empresas da base que ainda não têm ficha do CS (as que têm vêm pela ficha). */
export const listEmpresasDaBase = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { fetchAllRows } = await import("@/lib/cs/cs-core.server");
    const sb = context.supabase as unknown as {
      rpc(fn: string): {
        range(
          a: number,
          b: number,
        ): PromiseLike<{ data: EmpresaDaBase[] | null; error: { message: string } | null }>;
      };
    };
    return fetchAllRows<EmpresaDaBase>((from, to) => sb.rpc("empresas_da_base").range(from, to));
  });

/*
 * Ficha da empresa que ainda não é cliente: editar os dados e registrar o que
 * foi feito com ela, como no negócio. Editar marca o campo como "manual" para a
 * releitura do RD não desfazer. Quem pode editar é a regra do banco (gestão,
 * comercial, CS).
 */
const CAMPOS_EMPRESA = [
  "cnpj",
  "segmento",
  "porte",
  "cidade",
  "estado",
  "telefone",
  "site_url",
  "linkedin_url",
  "owner_user_id",
  "sdr_user_id",
] as const;

export const salvarDadosDaEmpresa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        companyId: z.string().uuid(),
        campo: z.enum(CAMPOS_EMPRESA),
        valor: z.string().trim().max(300).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (
      (data.campo === "owner_user_id" || data.campo === "sdr_user_id") &&
      data.valor &&
      !z.string().uuid().safeParse(data.valor).success
    )
      throw new Error("Pessoa inválida");
    const sb = context.supabase as unknown as import("@supabase/supabase-js").SupabaseClient;
    if (data.campo === "owner_user_id" || data.campo === "sdr_user_id") {
      const { trocarResponsavelNucleo } =
        await import("@/lib/empresa/trocar-responsavel.functions");
      const { atualizados } = await trocarResponsavelNucleo(context.supabase, {
        entidade: "empresa",
        ids: [data.companyId],
        campo: data.campo,
        destino: data.valor,
      });
      if (!atualizados) {
        const { data: row } = await sb
          .from("companies")
          .select("id")
          .eq("id", data.companyId)
          .maybeSingle();
        if (!row) throw new Error("Você não tem permissão para editar esta empresa");
      }
      return { ok: true };
    }
    const { data: atual } = await sb
      .from("companies")
      .select("provenance")
      .eq("id", data.companyId)
      .maybeSingle();
    const prov = ((atual as { provenance?: Record<string, string> } | null)?.provenance ??
      {}) as Record<string, string>;
    const { data: feito, error } = await sb
      .from("companies")
      .update({
        [data.campo]: data.valor || null,
        provenance: { ...prov, [data.campo]: "manual" },
        updated_at: new Date().toISOString(),
      } as never)
      .eq("id", data.companyId)
      .select("id");
    if (error) throw new Error(error.message);
    if (!feito?.length) throw new Error("Você não tem permissão para editar esta empresa");
    return { ok: true };
  });

export const TIPOS_ATIVIDADE_EMPRESA = [
  { valor: "nota", rotulo: "Nota" },
  { valor: "ligacao", rotulo: "Ligação" },
  { valor: "whatsapp", rotulo: "WhatsApp" },
  { valor: "email", rotulo: "E-mail" },
  { valor: "reuniao", rotulo: "Reunião" },
] as const;

export const registrarAtividadeDaEmpresa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        companyId: z.string().uuid(),
        tipo: z.enum(["nota", "ligacao", "whatsapp", "email", "reuniao"]),
        descricao: z.string().trim().min(1).max(5000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // O histórico da empresa só é gravado pelo servidor (sem política de escrita).
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (
      supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient
    )
      .from("company_activities")
      .insert({
        company_id: data.companyId,
        tipo: data.tipo,
        descricao: data.descricao,
        occurred_at: new Date().toISOString(),
        author_id: context.userId,
      });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/*
 * Empresa nova na base, sem virar cliente do CS. Cliente do CS só existe
 * depois de venda fechada; a empresa nasce aqui para o executivo abrir o
 * negócio e a proposta. Se já existe empresa com o mesmo CNPJ ou o mesmo
 * nome, devolve a que existe em vez de duplicar.
 */
const semCuringaEmpresa = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function empresaNaBase(
  sb: import("@supabase/supabase-js").SupabaseClient,
  userId: string,
  d: {
    nome: string;
    cnpj?: string | null;
    tipoLead?: "empresa" | "pessoa_fisica" | "consultoria";
    origem?: string | null;
    executivoId?: string | null;
    provenance?: Record<string, unknown>;
    porte?: string | null;
    numFuncionarios?: number | null;
    segmento?: string | null;
    siteUrl?: string | null;
    linkedinUrl?: string | null;
    cidade?: string | null;
    estado?: string | null;
  },
): Promise<{ id: string; uid: string | null; existia: boolean }> {
  const nome = d.nome.trim();
  const cnpj = (d.cnpj ?? "").replace(/\D/g, "") || null;
  if (cnpj) {
    const { data: porCnpj } = await sb
      .from("companies")
      .select("id, uid")
      .eq("cnpj", cnpj)
      .limit(1)
      .maybeSingle();
    if (porCnpj) return { ...(porCnpj as { id: string; uid: string | null }), existia: true };
  }
  const { data: porNome } = await sb
    .from("companies")
    .select("id, uid")
    .ilike("nome", semCuringaEmpresa(nome))
    .limit(1)
    .maybeSingle();
  if (porNome) return { ...(porNome as { id: string; uid: string | null }), existia: true };
  const { data: nova, error } = await sb
    .from("companies")
    .insert({
      nome,
      cnpj,
      tipo_lead: d.tipoLead ?? "empresa",
      fonte_original: d.origem ?? null,
      owner_user_id: d.executivoId || userId,
      created_by: userId,
      porte: d.porte || null,
      num_funcionarios: d.numFuncionarios ?? null,
      segmento: d.segmento?.trim() || null,
      site_url: d.siteUrl?.trim() || null,
      linkedin_url: d.linkedinUrl?.trim() || null,
      cidade: d.cidade?.trim() || null,
      estado: d.estado?.trim().toUpperCase() || null,
      provenance: d.provenance ?? { origem: "cadastro_manual" },
    } as never)
    .select("id, uid")
    .single();
  if (error) throw new Error(`Empresa: ${error.message}`);
  return { ...(nova as { id: string; uid: string | null }), existia: false };
}

export const criarEmpresaNaBase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        nome: z.string().trim().min(2).max(160),
        cnpj: z.string().trim().max(30).nullish(),
        tipoLead: z.enum(["empresa", "pessoa_fisica", "consultoria"]).default("empresa"),
        origem: z.string().trim().max(60).nullish(),
        executivoId: z.string().uuid().nullish(),
        porte: z.string().trim().max(40).nullish(),
        numFuncionarios: z.number().int().min(0).max(10_000_000).nullish(),
        segmento: z.string().trim().max(120).nullish(),
        siteUrl: z.string().trim().max(300).nullish(),
        linkedinUrl: z.string().trim().max(300).nullish(),
        cidade: z.string().trim().max(120).nullish(),
        estado: z.string().trim().max(2).nullish(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    empresaNaBase(
      context.supabase as unknown as import("@supabase/supabase-js").SupabaseClient,
      context.userId,
      data,
    ),
  );
