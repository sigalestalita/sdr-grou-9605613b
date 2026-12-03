import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getRdToken } from "@/lib/rd-token.server";
import {
  listarPropostasDoDeal,
  sincronizarPropostasRd,
  type NegocioParaProposta,
  type PlanoPropostas,
  type PropostaExistente,
  type ResultadoLista,
} from "./propostas-rd";

/*
 * Importação das propostas do RD para `propostas`.
 *
 * O CRM do Compass fala a API v1 (token na query). A lista de propostas é v2
 * (Bearer em api.rd.services). Se o token não passa (401/403/404), registra
 * um aviso e fica em pausa — o sync dos negócios não depende disso.
 * Cada passo pega um pedaço da fila (cursor em app_settings) para caber no
 * tempo do cron e no limite de requisições do RD.
 */

const CHAVE = "rd_propostas_import";
const LIMITE = 40;
const PAUSA_MS = 250;
const ORCAMENTO_MS = 25_000;
const PAUSA_SEM_ACESSO_H = 12;
const PAUSA_FIM_FILA_H = 6;

type Cursor = { ultimo: string | null; pausaAte: string | null; aviso: string | null };

const cursorVazio = (): Cursor => ({ ultimo: null, pausaAte: null, aviso: null });

async function lerCursor(): Promise<Cursor> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", CHAVE)
    .maybeSingle();
  const v = (data as { value?: Partial<Cursor> } | null)?.value;
  return {
    ultimo: v?.ultimo ?? null,
    pausaAte: v?.pausaAte ?? null,
    aviso: v?.aviso ?? null,
  };
}

async function salvarCursor(c: Cursor) {
  await supabaseAdmin
    .from("app_settings")
    .upsert({ key: CHAVE, value: c as never, updated_at: new Date().toISOString() } as never, {
      onConflict: "key",
    });
}

async function registrar(status: string, detail: Record<string, unknown>) {
  await supabaseAdmin.from("integration_logs").insert({
    provider: "rd_station",
    action: "proposta_rd_import",
    status,
    detail: detail as never,
  });
}

function colunaAusente(msg: string): boolean {
  return /rd_proposal_id|rd_public_url|schema cache|could not find/i.test(msg);
}

async function gravarPlano(
  plano: PlanoPropostas,
): Promise<{ inseridas: number; atualizadas: number }> {
  let inseridas = 0;
  let atualizadas = 0;
  for (const row of plano.inserir) {
    const payload = {
      deal_id: row.deal_id,
      company_id: row.company_id,
      status: row.status,
      versao: row.versao,
      conteudo: row.conteudo,
      valor_total: row.valor_total,
      valor_final: row.valor_final,
      enviada_em: row.enviada_em,
      aceita_em: row.aceita_em,
      rd_proposal_id: row.rd_proposal_id,
      rd_public_url: row.rd_public_url,
    };
    const { error } = await supabaseAdmin.from("propostas").insert(payload as never);
    if (!error) {
      inseridas++;
      continue;
    }
    if (colunaAusente(error.message)) throw new Error(error.message);
    if (error.code === "23505") {
      const { error: upd } = await supabaseAdmin
        .from("propostas")
        .update({
          company_id: row.company_id,
          status: row.status,
          valor_total: row.valor_total,
          valor_final: row.valor_final,
          enviada_em: row.enviada_em,
          aceita_em: row.aceita_em,
          rd_public_url: row.rd_public_url,
          conteudo: row.conteudo,
          updated_at: new Date().toISOString(),
        } as never)
        .eq("rd_proposal_id", row.rd_proposal_id);
      if (upd) {
        if (colunaAusente(upd.message)) throw new Error(upd.message);
        throw new Error(upd.message);
      }
      atualizadas++;
      continue;
    }
    throw new Error(error.message);
  }
  for (const row of plano.atualizar) {
    const { error } = await supabaseAdmin
      .from("propostas")
      .update({ ...row.patch, updated_at: new Date().toISOString() } as never)
      .eq("id", row.id);
    if (error) {
      if (colunaAusente(error.message)) throw new Error(error.message);
      throw new Error(error.message);
    }
    atualizadas++;
  }
  return { inseridas, atualizadas };
}

async function existentesDos(dealIds: string[]): Promise<PropostaExistente[]> {
  const out: PropostaExistente[] = [];
  for (let i = 0; i < dealIds.length; i += 100) {
    const part = dealIds.slice(i, i + 100);
    const { data, error } = await supabaseAdmin
      .from("propostas")
      .select("id, rd_proposal_id, deal_id, versao")
      .in("deal_id", part);
    if (error) {
      if (colunaAusente(error.message)) throw new Error(error.message);
      throw new Error(error.message);
    }
    for (const r of (data ?? []) as Array<{
      id: string;
      rd_proposal_id: string | null;
      deal_id: string;
      versao: number;
    }>) {
      out.push(r);
    }
  }
  return out;
}

const esperar = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function buscarComPausa(token: string, rdDealId: string): Promise<ResultadoLista> {
  const r = await listarPropostasDoDeal(rdDealId, token, { esperar });
  await esperar(PAUSA_MS);
  return r;
}

async function executar(
  negocios: NegocioParaProposta[],
  token: string,
): Promise<{
  inseridas: number;
  atualizadas: number;
  vazias: number;
  processados: number;
  indisponivel: boolean;
  avisos: string[];
}> {
  const inicio = Date.now();
  const fatia: NegocioParaProposta[] = [];
  for (const n of negocios) {
    if (Date.now() - inicio > ORCAMENTO_MS) break;
    fatia.push(n);
    // O orçamento vale para a busca, que é o que demora. A fatia inteira
    // entra; a sincronia percorre em ordem e o cursor para no que couber.
  }
  // Corta pela estimativa: cada negócio gasta a pausa mais a ida na API.
  const cabe = Math.max(1, Math.floor(ORCAMENTO_MS / (PAUSA_MS + 200)));
  const leva = fatia.slice(0, Math.min(fatia.length, cabe));
  const existentes = await existentesDos(leva.map((n) => n.id));
  const sinc = await sincronizarPropostasRd({
    negocios: leva,
    existentes,
    buscar: (rdDealId) => buscarComPausa(token, rdDealId),
  });
  if (sinc.plano.inserir.length || sinc.plano.atualizar.length) {
    const g = await gravarPlano(sinc.plano);
    return {
      ...g,
      vazias: sinc.vazias,
      processados: sinc.processados,
      indisponivel: sinc.indisponivel,
      avisos: sinc.avisos,
    };
  }
  return {
    inseridas: 0,
    atualizadas: 0,
    vazias: sinc.vazias,
    processados: sinc.processados,
    indisponivel: sinc.indisponivel,
    avisos: sinc.avisos,
  };
}

function pausa(horas: number) {
  return new Date(Date.now() + horas * 3600_000).toISOString();
}

/** Um passo da fila: os próximos negócios com rd_deal_id, sem derrubar o sync. */
export async function passoDePropostasRd(): Promise<{ detalhe: string }> {
  try {
    const cur = await lerCursor();
    if (cur.pausaAte && Date.parse(cur.pausaAte) > Date.now()) {
      return { detalhe: cur.aviso ?? "importação de propostas do RD em pausa" };
    }
    const token = await getRdToken();
    if (!token) {
      const aviso = "RD sem token; propostas não importadas";
      await salvarCursor({ ultimo: cur.ultimo, pausaAte: pausa(PAUSA_SEM_ACESSO_H), aviso });
      await registrar("skipped", { aviso });
      return { detalhe: aviso };
    }
    let q = supabaseAdmin
      .from("deals")
      .select("id, rd_deal_id, company_id")
      .not("rd_deal_id", "is", null)
      .order("rd_deal_id", { ascending: true })
      .limit(LIMITE);
    if (cur.ultimo) q = q.gt("rd_deal_id", cur.ultimo);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Array<{
      id: string;
      rd_deal_id: string | null;
      company_id: string | null;
    }>;
    if (rows.length === 0) {
      const aviso = "fila de propostas do RD recomeça depois da pausa";
      await salvarCursor({ ultimo: null, pausaAte: pausa(PAUSA_FIM_FILA_H), aviso });
      return { detalhe: aviso };
    }
    const negocios: NegocioParaProposta[] = rows
      .filter((r) => r.rd_deal_id)
      .map((r) => ({ id: r.id, rdDealId: String(r.rd_deal_id), companyId: r.company_id }));
    const r = await executar(negocios, token);
    if (
      r.avisos.some((a) => colunaAusente(a)) ||
      r.avisos.some((a) => /column|schema cache/i.test(a))
    ) {
      const aviso = "migração de propostas do RD ainda não aplicada";
      await salvarCursor({ ultimo: cur.ultimo, pausaAte: pausa(PAUSA_SEM_ACESSO_H), aviso });
      await registrar("skipped", { aviso });
      return { detalhe: aviso };
    }
    const ultimo =
      r.processados > 0 ? (negocios[r.processados - 1]?.rdDealId ?? cur.ultimo) : cur.ultimo;
    const fim = rows.length < LIMITE && r.processados >= negocios.length;
    const aviso = r.indisponivel
      ? (r.avisos[0] ?? "API v2 de propostas indisponível")
      : fim
        ? "fila de propostas do RD concluída nesta volta"
        : null;
    await salvarCursor({
      ultimo: r.indisponivel && r.processados === 0 ? cur.ultimo : fim ? null : ultimo,
      pausaAte: r.indisponivel ? pausa(PAUSA_SEM_ACESSO_H) : fim ? pausa(PAUSA_FIM_FILA_H) : null,
      aviso,
    });
    await registrar(r.indisponivel ? "skipped" : "ok", {
      lidos: r.processados,
      inseridas: r.inseridas,
      atualizadas: r.atualizadas,
      vazias: r.vazias,
      avisos: r.avisos.slice(0, 5),
    });
    return {
      detalhe: r.indisponivel
        ? aviso!
        : `propostas do RD: +${r.inseridas} novas, ${r.atualizadas} atualizadas`,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (colunaAusente(msg)) {
      const aviso = "migração de propostas do RD ainda não aplicada";
      await salvarCursor({
        ultimo: (await lerCursor()).ultimo,
        pausaAte: pausa(PAUSA_SEM_ACESSO_H),
        aviso,
      }).catch(() => undefined);
      await registrar("skipped", { aviso, erro: msg.slice(0, 200) }).catch(() => undefined);
      return { detalhe: aviso };
    }
    await registrar("partial", { erro: msg.slice(0, 300) }).catch(() => undefined);
    return { detalhe: `propostas do RD: ${msg.slice(0, 160)}` };
  }
}

/**
 * Negócios recém-criados no Compass a partir do RD. Não mexe no cursor da
 * fila. Falha de acesso só pausa a importação.
 */
export async function importarPropostasDestesNegocios(
  negocios: NegocioParaProposta[],
): Promise<void> {
  if (!negocios.length) return;
  try {
    const cur = await lerCursor();
    if (cur.pausaAte && Date.parse(cur.pausaAte) > Date.now()) return;
    const token = await getRdToken();
    if (!token) return;
    const r = await executar(negocios.slice(0, 30), token);
    if (r.indisponivel) {
      await salvarCursor({
        ultimo: cur.ultimo,
        pausaAte: pausa(PAUSA_SEM_ACESSO_H),
        aviso: r.avisos[0] ?? "API v2 de propostas indisponível",
      });
    }
    if (r.inseridas || r.atualizadas || r.indisponivel) {
      await registrar(r.indisponivel ? "skipped" : "ok", {
        origem: "negocio_novo",
        inseridas: r.inseridas,
        atualizadas: r.atualizadas,
        avisos: r.avisos.slice(0, 5),
      });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await registrar(colunaAusente(msg) ? "skipped" : "partial", { erro: msg.slice(0, 300) }).catch(
      () => undefined,
    );
  }
}
