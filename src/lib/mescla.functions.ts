import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { atualizarCardsAbertosDaSemana } from "@/lib/cs/cards-da-semana.server";
import {
  camposDa,
  empresaPodeEntrarNaMescla,
  linhasDaPrevia,
  unificarRegistros,
  type Entidade,
  type LinhaPrevia,
} from "@/lib/mescla/regras";

/*
 * Mescla de duplicados. Quem pode: gestão, super admin ou o time
 * administrativo — o banco confere de novo em mesclar_registros.
 * A prévia usa as mesmas regras puras que a função aplica.
 * Consultoria não entra.
 */

const solto = (s: unknown) => s as SupabaseClient;

const entidadeSchema = z.enum(["empresa", "contato", "negocio"]);

const TABELA: Record<Entidade, "companies" | "contacts" | "deals"> = {
  empresa: "companies",
  contato: "contacts",
  negocio: "deals",
};

const RD: Record<Entidade, string> = {
  empresa: "rd_org_id",
  contato: "rd_contact_id",
  negocio: "rd_deal_id",
};

const VINCULOS: Record<Entidade, Array<{ tabela: string; coluna: string; rotulo: string }>> = {
  empresa: [
    { tabela: "contacts", coluna: "company_id", rotulo: "Contatos" },
    { tabela: "deals", coluna: "company_id", rotulo: "Negócios" },
    { tabela: "leads", coluna: "company_id", rotulo: "Leads" },
    { tabela: "propostas", coluna: "company_id", rotulo: "Propostas" },
    { tabela: "company_activities", coluna: "company_id", rotulo: "Atividades da empresa" },
  ],
  contato: [
    { tabela: "deal_contacts", coluna: "contact_id", rotulo: "Vínculos em negócios" },
    { tabela: "deals", coluna: "contact_id", rotulo: "Negócios em que é o principal" },
    { tabela: "leads", coluna: "contact_id", rotulo: "Leads" },
    { tabela: "company_contacts", coluna: "contact_id", rotulo: "Vínculos com empresas" },
  ],
  negocio: [
    { tabela: "deal_products", coluna: "deal_id", rotulo: "Itens" },
    { tabela: "propostas", coluna: "deal_id", rotulo: "Propostas" },
    { tabela: "deal_activities", coluna: "deal_id", rotulo: "Atividades" },
    { tabela: "deal_contacts", coluna: "deal_id", rotulo: "Contatos" },
  ],
};

function avisoDeMigration(mensagem: string): never {
  if (
    /absorvido_por|mesclar_registros|registros_mesclados|schema cache|does not exist/i.test(
      mensagem,
    )
  ) {
    throw new Error(
      "A mescla ainda não está no banco. É preciso aplicar a migration antes de usar.",
    );
  }
  throw new Error(mensagem);
}

async function exigirPermissao(db: SupabaseClient, userId: string) {
  const { data, error } = await db.rpc("pode_mesclar_registros", { _user_id: userId });
  if (error) avisoDeMigration(error.message);
  if (data !== true) {
    throw new Error("Só a gestão, o administrativo e o super admin mesclam registros");
  }
}

function colunas(entidade: Entidade): string {
  const nomes = new Set<string>([
    "id",
    "nome",
    "absorvido_por",
    RD[entidade],
    ...camposDa(entidade).map((c) => c.nome),
  ]);
  if (entidade === "empresa") {
    nomes.add("tipo_lead");
    nomes.add("ativo");
    nomes.add("uid");
  }
  if (entidade === "contato") nomes.add("ativo");
  if (entidade === "negocio") {
    nomes.add("status");
    nomes.add("company_id");
  }
  return [...nomes].join(", ");
}

async function lerRegistros(db: SupabaseClient, entidade: Entidade, ids: string[]) {
  const { data, error } = await db.from(TABELA[entidade]).select(colunas(entidade)).in("id", ids);
  if (error) avisoDeMigration(error.message);
  const linhas = (data ?? []) as unknown as Array<
    Record<string, unknown> & { id: string; nome: string }
  >;
  if (linhas.length !== ids.length) throw new Error("Algum registro não foi encontrado");
  return linhas;
}

function conferirEscolha(
  entidade: Entidade,
  principal: Record<string, unknown>,
  secundarios: Record<string, unknown>[],
) {
  if (principal.absorvido_por) {
    throw new Error("O registro principal já foi mesclado em outro. Abra o registro que ficou.");
  }
  for (const s of secundarios) {
    if (s.absorvido_por) throw new Error("Um dos registros escolhidos já foi mesclado.");
  }
  if (entidade !== "empresa") return;
  const tipos = [principal, ...secundarios].map((r) => r.tipo_lead as string | null);
  if (tipos.some((t) => !empresaPodeEntrarNaMescla(t))) {
    throw new Error("O Compass mescla empresas, não consultorias");
  }
}

export type CandidatoMescla = { id: string; nome: string; detalhe: string };

export const euPossoMesclar = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = solto(context.supabase);
    const { data, error } = await db.rpc("pode_mesclar_registros", { _user_id: context.userId });
    if (error) return { pode: false as const };
    return { pode: data === true };
  });

export const buscarParaMesclar = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        entidade: entidadeSchema,
        q: z.string().trim().min(2).max(80),
        exceto: z.array(z.string().uuid()).max(21).default([]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    await exigirPermissao(db, context.userId);
    const b = data.q.replace(/[%,()]/g, " ").trim();
    const dig = b.replace(/\D/g, "");
    let pedido;
    if (data.entidade === "empresa") {
      pedido = db
        .from("companies")
        .select("id, nome, cnpj, cidade, estado, dominio")
        .eq("ativo", true)
        .is("absorvido_por", null)
        .neq("tipo_lead", "consultoria")
        .or(
          [
            `nome.ilike.%${b}%`,
            dig.length >= 4 ? `cnpj.ilike.%${dig}%` : null,
            `dominio.ilike.%${b}%`,
          ]
            .filter(Boolean)
            .join(","),
        );
    } else if (data.entidade === "contato") {
      pedido = db
        .from("contacts")
        .select("id, nome, email, telefone, cargo")
        .eq("ativo", true)
        .is("absorvido_por", null)
        .or(
          [
            `nome.ilike.%${b}%`,
            `email.ilike.%${b}%`,
            dig.length >= 4 ? `telefone.ilike.%${dig}%` : null,
          ]
            .filter(Boolean)
            .join(","),
        );
    } else {
      pedido = db
        .from("deals")
        .select("id, nome, status, amount, companies:company_id(nome)")
        .eq("exemplo", false)
        .is("absorvido_por", null)
        .ilike("nome", `%${b}%`);
    }
    if (data.exceto.length) pedido = pedido.not("id", "in", `(${data.exceto.join(",")})`);
    const { data: rows, error } = await pedido.order("nome").limit(15);
    if (error) avisoDeMigration(error.message);
    return ((rows ?? []) as Array<Record<string, unknown>>).map((r): CandidatoMescla => {
      if (data.entidade === "empresa") {
        return {
          id: String(r.id),
          nome: String(r.nome ?? "Sem nome"),
          detalhe: [r.cnpj, r.dominio, [r.cidade, r.estado].filter(Boolean).join("/")]
            .filter(Boolean)
            .join(" · "),
        };
      }
      if (data.entidade === "contato") {
        return {
          id: String(r.id),
          nome: String(r.nome ?? "Sem nome"),
          detalhe: [r.cargo, r.email, r.telefone].filter(Boolean).join(" · "),
        };
      }
      const empresa = (r.companies as { nome?: string } | null)?.nome ?? null;
      const valor = Number(r.amount ?? 0);
      return {
        id: String(r.id),
        nome: String(r.nome ?? "Sem nome"),
        detalhe: [
          empresa,
          r.status,
          valor > 0
            ? `R$ ${valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : null,
        ]
          .filter(Boolean)
          .join(" · "),
      };
    });
  });

export type PreviaMescla = {
  linhas: LinhaPrevia[];
  vinculos: Array<{ rotulo: string; quantidade: number }>;
  registros: Array<{ id: string; nome: string }>;
};

export const previaDaMescla = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        entidade: entidadeSchema,
        ficaId: z.string().uuid(),
        saiIds: z.array(z.string().uuid()).min(1).max(20),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<PreviaMescla> => {
    const db = solto(context.supabase);
    await exigirPermissao(db, context.userId);
    const ids = [data.ficaId, ...data.saiIds.filter((id) => id !== data.ficaId)];
    const linhas = await lerRegistros(db, data.entidade, ids);
    const porId = new Map(linhas.map((r) => [r.id, r]));
    const principal = porId.get(data.ficaId);
    const secundarios = data.saiIds
      .map((id) => porId.get(id))
      .filter((r): r is NonNullable<typeof r> => !!r);
    if (!principal || secundarios.length !== data.saiIds.length) {
      throw new Error("Algum registro não foi encontrado");
    }
    conferirEscolha(data.entidade, principal, secundarios);
    const campos = camposDa(data.entidade);
    const { resultado } = unificarRegistros(
      principal,
      secundarios.map((s) => ({ id: s.id, campos: s })),
      campos,
      data.ficaId,
    );
    const vinculos: PreviaMescla["vinculos"] = [];
    for (const item of VINCULOS[data.entidade]) {
      let quantidade = 0;
      for (const s of secundarios) {
        const { count, error } = await db
          .from(item.tabela as "contacts")
          .select("*", { count: "exact", head: true })
          .eq(item.coluna as "id", s.id);
        if (error) quantidade = 0;
        else quantidade += count ?? 0;
      }
      if (quantidade > 0) vinculos.push({ rotulo: item.rotulo, quantidade });
    }
    return {
      linhas: linhasDaPrevia(principal, secundarios, resultado, campos).filter(
        (l) => l.mudou || l.principal !== "—" || l.secundarios.some((s) => s !== "—"),
      ),
      vinculos,
      registros: [principal, ...secundarios].map((r) => ({
        id: r.id,
        nome: String(r.nome ?? "Sem nome"),
      })),
    };
  });

async function alinharCards(companyId: string) {
  try {
    const { data, error } = await supabaseAdmin
      .from("cs_clients")
      .select("client_uid")
      .eq("company_id", companyId)
      .eq("ativo", true)
      .limit(100);
    if (error) return;
    const uids = ((data ?? []) as Array<{ client_uid: string }>).map((r) => r.client_uid);
    if (uids.length === 0) return;
    await atualizarCardsAbertosDaSemana(supabaseAdmin, { clientUids: uids });
  } catch (e) {
    console.error("[mescla] cards da semana", e instanceof Error ? e.message : e);
  }
}

export const mesclarRegistros = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        entidade: entidadeSchema,
        ficaId: z.string().uuid(),
        saiIds: z.array(z.string().uuid()).min(1).max(20),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    await exigirPermissao(db, context.userId);
    const saiIds = data.saiIds.filter((id) => id !== data.ficaId);
    if (saiIds.length === 0) throw new Error("Escolha ao menos um registro para arquivar");
    const linhas = await lerRegistros(db, data.entidade, [data.ficaId, ...saiIds]);
    const porId = new Map(linhas.map((r) => [r.id, r]));
    const principal = porId.get(data.ficaId);
    if (!principal) throw new Error("Registro principal não encontrado");
    conferirEscolha(
      data.entidade,
      principal,
      saiIds.map((id) => porId.get(id)).filter((r): r is NonNullable<typeof r> => !!r),
    );
    const { data: r, error } = await db.rpc("mesclar_registros", {
      _entidade: data.entidade,
      _fica: data.ficaId,
      _sais: saiIds,
    });
    if (error) avisoDeMigration(error.message);
    if (data.entidade === "empresa") await alinharCards(data.ficaId);
    return { ok: true as const, resultado: r };
  });

export const situacaoDaMescla = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ entidade: entidadeSchema, id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const { data: row, error } = await db
      .from(TABELA[data.entidade])
      .select("id, nome, absorvido_por, arquivado_em")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !row?.absorvido_por) {
      return { arquivado: false as const, em: null, principal: null };
    }
    const { data: principal } = await db
      .from(TABELA[data.entidade])
      .select("id, nome")
      .eq("id", row.absorvido_por)
      .maybeSingle();
    return {
      arquivado: true as const,
      em: row.arquivado_em,
      principal: principal
        ? { id: principal.id, nome: principal.nome }
        : { id: row.absorvido_por, nome: "o registro principal" },
    };
  });
