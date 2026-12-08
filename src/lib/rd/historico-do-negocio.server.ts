import type { SupabaseClient } from "@supabase/supabase-js";

/*
 * Histórico do RD de um negócio só, sob demanda. A importação em massa
 * (Migração do RD) varre a coleção inteira e roda de vez em quando; negócio
 * criado depois dela (ex.: agenda nova que caiu no [C] Vendas) chegava sem
 * nada. Aqui, ao abrir o negócio, buscamos no RD as anotações e tarefas do
 * próprio card e dos cards de SDR da mesma empresa (o histórico da
 * qualificação, que no RD fica no card do funil de SDR).
 */

const RD_BASE = "https://crm.rdstation.com/api/v1";
/** Cards de SDR da mesma empresa abertos até este tempo antes do negócio. */
const JANELA_SDR_DIAS = 180;

type Item = {
  _id?: string;
  id?: string;
  text?: string;
  subject?: string;
  type?: string;
  notes?: string | null;
  done?: boolean;
  done_date?: string | null;
  date?: string | null;
  created_at?: string;
  user_id?: string;
  user_ids?: string[];
};

async function doCard(token: string, colecao: "activities" | "tasks", rdDealId: string) {
  const itens: Item[] = [];
  for (let pagina = 1; pagina <= 5; pagina++) {
    const qs = new URLSearchParams({
      token,
      deal_id: rdDealId,
      page: String(pagina),
      limit: "200",
    }).toString();
    const res = await fetch(`${RD_BASE}/${colecao}?${qs}`, {
      headers: { Accept: "application/json" },
    });
    if (res.status === 429) throw new Error("RD com limite de requisições: tente em 1 minuto");
    if (!res.ok) throw new Error(`RD ${res.status} em /${colecao}`);
    const json = (await res.json()) as Record<string, unknown>;
    const lote = (json[colecao] ?? []) as Item[];
    itens.push(...lote);
    if (json.has_more !== true || lote.length === 0) break;
  }
  return itens;
}

export async function puxarHistoricoRdDoNegocio(dealId: string): Promise<{
  gravadas: number;
  cards: number;
  semRd?: boolean;
}> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { getRdTokenInfo } = await import("@/lib/rd-token.server");
  const { fetchUsuariosRd } = await import("@/lib/rd/rd-api.server");
  const { linhaDaAnotacaoRd, linhaDaTarefaRd } = await import("@/lib/rd/conferencia");
  const { userMatcher, carregarRegrasDeDono } = await import("@/lib/rd/rd-transform.server");
  const db = supabaseAdmin as unknown as SupabaseClient;

  const { data: deal } = await db
    .from("deals")
    .select("id, rd_deal_id")
    .eq("id", dealId)
    .maybeSingle();
  const rdId = (deal as { rd_deal_id: string | null } | null)?.rd_deal_id ?? null;
  if (!rdId) return { gravadas: 0, cards: 0, semRd: true };

  const { token } = await getRdTokenInfo();
  if (!token) throw new Error("RD Station não conectado");

  // O card do negócio e os cards de SDR da mesma empresa, abertos antes dele.
  const { data: card } = await db
    .from("rd_deals")
    .select("rd_id, rd_org_id, rd_created_at")
    .eq("rd_id", rdId)
    .maybeSingle();
  const c = card as { rd_org_id: string | null; rd_created_at: string | null } | null;
  const cards: Array<{ id: string; funil: string | null }> = [{ id: rdId, funil: null }];
  if (c?.rd_org_id) {
    const ate = c.rd_created_at ? new Date(c.rd_created_at) : new Date();
    const de = new Date(ate.getTime() - JANELA_SDR_DIAS * 86400000);
    const { data: sdr } = await db
      .from("rd_deals")
      .select("rd_id, pipeline, rd_created_at")
      .eq("rd_org_id", c.rd_org_id)
      .ilike("pipeline", "%[SDR]%")
      .gte("rd_created_at", de.toISOString())
      .lte("rd_created_at", new Date(ate.getTime() + 86400000).toISOString())
      .order("rd_created_at", { ascending: false })
      .limit(3);
    for (const s of (sdr ?? []) as Array<{ rd_id: string; pipeline: string | null }>)
      if (s.rd_id !== rdId) cards.push({ id: s.rd_id, funil: s.pipeline });
  }

  const [nomesRd, { data: profiles }, regras] = await Promise.all([
    fetchUsuariosRd(token),
    db.from("profiles").select("id, full_name, email"),
    carregarRegrasDeDono(),
  ]);
  const userOf = userMatcher(
    (profiles ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>,
    regras,
  );

  const linhas: Array<Record<string, unknown>> = [];
  // Tarefas ainda abertas no card do próprio negócio: a mais próxima vira o próximo passo.
  const pendentes: Item[] = [];
  for (const k of cards) {
    for (const colecao of ["activities", "tasks"] as const) {
      const itens = await doCard(token, colecao, k.id);
      if (colecao === "tasks" && !k.funil)
        for (const t of itens) if (!t.done && t.date && (t.subject ?? "").trim()) pendentes.push(t);
      for (const item of itens) {
        const linha =
          colecao === "activities"
            ? linhaDaAnotacaoRd(item as never)
            : linhaDaTarefaRd(item as never);
        if (!linha) continue;
        const rdAutor = (colecao === "activities" ? item.user_id : item.user_ids?.[0]) ?? null;
        const nomeAutor = rdAutor ? (nomesRd.get(rdAutor) ?? null) : null;
        linhas.push({
          ...linha,
          // Do card de SDR: fica claro de onde veio.
          descricao: k.funil ? `[${k.funil}] ${linha.descricao}` : linha.descricao,
          deal_id: dealId,
          occurred_at: linha.occurred_at ?? new Date().toISOString(),
          author_id: nomeAutor ? userOf(nomeAutor) : null,
          rd_autor: nomeAutor,
        });
      }
    }
  }

  if (linhas.length) {
    const { error } = await db
      .from("deal_activities")
      .upsert(linhas as never, { onConflict: "rd_activity_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
  await db.from("deals").update({ rd_historico_em: new Date().toISOString() }).eq("id", dealId);
  await proximoPassoDaTarefaRd(db, dealId, pendentes);
  return { gravadas: linhas.length, cards: cards.length };
}

/**
 * A tarefa aberta no RD vira o próximo passo do negócio, que no Compass tem o
 * visto de concluir (a Tais procurava onde dar o visto numa tarefa que só
 * aparecia como anotação). Escolhe a primeira a partir de hoje; se todas já
 * passaram, a mais recente. Não passa por cima de um próximo passo futuro
 * definido aqui, e não traz de volta uma tarefa já concluída no Compass.
 */
export function escolherTarefaPendente(
  pendentes: Array<{ _id?: string; id?: string; subject?: string; date?: string | null }>,
  agora = Date.now(),
) {
  const comData = pendentes
    .map((t) => ({
      id: String(t._id ?? t.id ?? ""),
      assunto: (t.subject ?? "").trim(),
      em: t.date ?? "",
    }))
    .filter((t) => t.id && t.assunto && !Number.isNaN(new Date(t.em).getTime()))
    .sort((a, b) => a.em.localeCompare(b.em));
  const hoje = agora - 12 * 3600 * 1000;
  return (
    comData.find((t) => new Date(t.em).getTime() >= hoje) ?? comData[comData.length - 1] ?? null
  );
}

async function proximoPassoDaTarefaRd(
  db: SupabaseClient,
  dealId: string,
  pendentes: Array<{ _id?: string; id?: string; subject?: string; date?: string | null }>,
) {
  const { data } = await db
    .from("deals")
    .select("status, proximo_passo, proximo_passo_em, provenance")
    .eq("id", dealId)
    .maybeSingle();
  const d = data as {
    status: string;
    proximo_passo: string | null;
    proximo_passo_em: string | null;
    provenance: Record<string, string> | null;
  } | null;
  if (!d || d.status !== "open") return;
  const prov = d.provenance ?? {};
  const feitas = new Set((prov.tarefas_rd_feitas ?? "").split(",").filter(Boolean));
  const t = escolherTarefaPendente(pendentes.filter((p) => !feitas.has(String(p._id ?? p.id))));
  if (!t || prov.proximo_passo_rd === t.id) return;
  const atualFuturo = d.proximo_passo_em && new Date(d.proximo_passo_em).getTime() > Date.now();
  // Próximo passo futuro posto aqui (não veio do RD) fica.
  if (atualFuturo && !prov.proximo_passo_rd) return;
  await db
    .from("deals")
    .update({
      proximo_passo: t.assunto.slice(0, 500),
      proximo_passo_em: new Date(t.em).toISOString(),
      provenance: { ...prov, proximo_passo: "rd", proximo_passo_rd: t.id },
    } as never)
    .eq("id", dealId);
}
