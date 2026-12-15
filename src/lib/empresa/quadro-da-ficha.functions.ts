import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fetchAllRows } from "@/lib/cs/cs-core.server";

/*
 * Negócios, contatos e leads da empresa com dono, data original do RD e itens.
 * A ficha usa isto nas abas Negócios, Vendas, Contatos e na linha do tempo.
 */

export type NegocioDaFicha = {
  id: string;
  nome: string | null;
  status: string;
  valor: number | null;
  etapa: string | null;
  ownerUserId: string | null;
  executivoUserId: string | null;
  sdrUserId: string | null;
  ownerOriginal: string | null;
  rdOwner: string | null;
  createdAt: string;
  createdAtOriginal: string | null;
  rdCreatedAt: string | null;
  closedAt: string | null;
  closedAtOriginal: string | null;
  arquivadoEm: string | null;
  exemplo: boolean;
  itens: string[];
  produtosTexto: string | null;
};

export type ContatoDono = {
  id: string;
  nome: string | null;
  email: string | null;
  telefone: string | null;
  cargo: string | null;
  ownerUserId: string | null;
  sdrUserId: string | null;
  ownerOriginal: string | null;
  /** Papel na conta e nota interna do time (colunas de 15/12/2026). */
  papel: string | null;
  notaInterna: string | null;
  notaInternaPor: string | null;
  notaInternaEm: string | null;
};

export type LeadDono = {
  id: string;
  nome: string | null;
  cargo: string | null;
  assignedTo: string | null;
  executivoId: string | null;
  rdOwner: string | null;
  contactId: string | null;
  lastTouchAt: string | null;
  criadoEm: string;
};

export type HistoricoResponsavel = {
  id: string;
  entidade: string;
  entityId: string;
  field: string;
  fromUser: string | null;
  toUser: string | null;
  changedBy: string | null;
  changedAt: string;
  motivo: string | null;
};

export type QuadroDaFicha = {
  negocios: NegocioDaFicha[];
  contatos: ContatoDono[];
  leads: LeadDono[];
  historico: HistoricoResponsavel[];
};

type DB = SupabaseClient;
type Linha = Record<string, unknown>;

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const s = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

async function emLotes<T>(ids: string[], ler: (parte: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 150) out.push(...(await ler(ids.slice(i, i + 150))));
  return out;
}

export async function quadroDaFichaNucleo(supabase: DB, companyId: string): Promise<QuadroDaFicha> {
  const sb = supabase as unknown as DB;
  const negocios = await fetchAllRows<Linha>((from, to) =>
    sb
      .from("deals")
      .select(
        "id, nome, status, amount, stage_id, owner_user_id, executivo_user_id, sdr_user_id, owner_original, created_at, created_at_original, closed_at, closed_at_original, rd_deal_id, arquivado_em, exemplo, produtos_texto",
      )
      .eq("company_id", companyId)
      .is("absorvido_por", null)
      .order("id", { ascending: true })
      .range(from, to),
  );

  const rdIds = [...new Set(negocios.map((n) => s(n.rd_deal_id)).filter((x): x is string => !!x))];
  const dealIds = negocios.map((n) => String(n.id));

  const [espelho, itens, etapas, contatos, leads] = await Promise.all([
    emLotes<Linha>(rdIds, async (parte) => {
      const { data, error } = await sb
        .from("rd_deals")
        .select("rd_id, rd_created_at, owner_name")
        .in("rd_id", parte);
      if (error) throw new Error(error.message);
      return (data ?? []) as Linha[];
    }),
    emLotes<Linha>(dealIds, async (parte) => {
      const { data, error } = await sb
        .from("deal_products")
        .select("deal_id, nome")
        .in("deal_id", parte);
      if (error) throw new Error(error.message);
      return (data ?? []) as Linha[];
    }),
    sb.from("pipeline_stages").select("id, nome"),
    (async () => {
      const comPapel = await sb
        .from("contacts")
        .select(
          "id, nome, email, telefone, cargo, owner_user_id, sdr_user_id, owner_original, papel, nota_interna, nota_interna_por, nota_interna_em",
        )
        .eq("company_id", companyId)
        .eq("ativo", true)
        .order("nome")
        .limit(300);
      if (!comPapel.error) return { data: (comPapel.data ?? []) as Linha[], error: null };
      const cheio = await sb
        .from("contacts")
        .select("id, nome, email, telefone, cargo, owner_user_id, sdr_user_id, owner_original")
        .eq("company_id", companyId)
        .eq("ativo", true)
        .order("nome")
        .limit(300);
      // A coluna owner_user_id chega com a migração. Antes dela a ficha abre do mesmo jeito.
      if (cheio.error && /owner_user_id/i.test(cheio.error.message)) {
        const base = await sb
          .from("contacts")
          .select("id, nome, email, telefone, cargo, sdr_user_id, owner_original")
          .eq("company_id", companyId)
          .eq("ativo", true)
          .order("nome")
          .limit(300);
        if (base.error) throw new Error(base.error.message);
        return { data: (base.data ?? []) as Linha[], error: null };
      }
      if (cheio.error) throw new Error(cheio.error.message);
      return { data: (cheio.data ?? []) as Linha[], error: null };
    })(),
    sb
      .from("leads")
      .select(
        "id, name, position, assigned_to, executivo_id, rd_owner, contact_id, last_touch_at, created_at",
      )
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(80),
  ]);

  const rdPorId = new Map(espelho.map((r) => [String(r.rd_id), r]));
  const itensPorDeal = new Map<string, string[]>();
  for (const item of itens) {
    const id = String(item.deal_id);
    const nome = s(item.nome);
    if (!nome) continue;
    const lista = itensPorDeal.get(id) ?? [];
    lista.push(nome);
    itensPorDeal.set(id, lista);
  }
  const etapa = new Map(
    (((etapas as { data: Linha[] | null }).data ?? []) as Linha[]).map((e) => [
      String(e.id),
      s(e.nome),
    ]),
  );

  const idsHistorico = [
    companyId,
    ...dealIds,
    ...((contatos.data ?? []) as Linha[]).map((c) => String(c.id)),
    ...((leads.data ?? []) as Linha[]).map((l) => String(l.id)),
  ].slice(0, 300);

  let historico: HistoricoResponsavel[] = [];
  if (idsHistorico.length) {
    const { data, error } = await sb
      .from("historico_responsaveis")
      .select("id, entidade, entity_id, field, from_user, to_user, changed_by, changed_at, motivo")
      .in("entity_id", idsHistorico)
      .order("changed_at", { ascending: false })
      .limit(40);
    if (error && !/historico_responsaveis|schema cache|does not exist/i.test(error.message)) {
      throw new Error(error.message);
    }
    historico = ((data ?? []) as Linha[]).map((h) => ({
      id: String(h.id),
      entidade: String(h.entidade),
      entityId: String(h.entity_id),
      field: String(h.field),
      fromUser: s(h.from_user),
      toUser: s(h.to_user),
      changedBy: s(h.changed_by),
      changedAt: String(h.changed_at),
      motivo: s(h.motivo),
    }));
  }

  return {
    negocios: negocios.map((n) => {
      const rd = n.rd_deal_id ? rdPorId.get(String(n.rd_deal_id)) : undefined;
      return {
        id: String(n.id),
        nome: s(n.nome),
        status: String(n.status ?? "open"),
        valor: num(n.amount),
        etapa: n.stage_id ? (etapa.get(String(n.stage_id)) ?? null) : null,
        ownerUserId: s(n.owner_user_id),
        executivoUserId: s(n.executivo_user_id),
        sdrUserId: s(n.sdr_user_id),
        ownerOriginal: s(n.owner_original),
        rdOwner: s(rd?.owner_name) ?? s(n.owner_original),
        createdAt: String(n.created_at),
        createdAtOriginal: s(n.created_at_original),
        rdCreatedAt: s(rd?.rd_created_at),
        closedAt: s(n.closed_at),
        closedAtOriginal: s(n.closed_at_original),
        arquivadoEm: s(n.arquivado_em),
        exemplo: n.exemplo === true,
        itens: itensPorDeal.get(String(n.id)) ?? [],
        produtosTexto: s(n.produtos_texto),
      };
    }),
    contatos: ((contatos.data ?? []) as Linha[]).map((c) => ({
      id: String(c.id),
      nome: s(c.nome),
      email: s(c.email),
      telefone: s(c.telefone),
      cargo: s(c.cargo),
      ownerUserId: s(c.owner_user_id),
      sdrUserId: s(c.sdr_user_id),
      ownerOriginal: s(c.owner_original),
      papel: s(c.papel),
      notaInterna: s(c.nota_interna),
      notaInternaPor: s(c.nota_interna_por),
      notaInternaEm: s(c.nota_interna_em),
    })),
    leads: ((leads.data ?? []) as Linha[]).map((l) => ({
      id: String(l.id),
      nome: s(l.name),
      cargo: s(l.position),
      assignedTo: s(l.assigned_to),
      executivoId: s(l.executivo_id),
      rdOwner: s(l.rd_owner),
      contactId: s(l.contact_id),
      lastTouchAt: s(l.last_touch_at),
      criadoEm: String(l.created_at),
    })),
    historico,
  };
}

export const quadroDaFicha = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ companyId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => quadroDaFichaNucleo(context.supabase, data.companyId));
