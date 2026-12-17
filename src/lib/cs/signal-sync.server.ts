import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { mondayOf, type CsSignal } from "@/lib/cs-types";
import { corFinalDaSinaleira, normalizarCorSinaleira } from "@/lib/cs/sinaleira-cor";
import { atualizarCardsAbertosDaSemana } from "./cards-da-semana.server";
import { recomputeHealth } from "./cs-core.server";
import { camposDaSinaleira, tipoLeadDaPlanilha } from "./sinaleira-campos";
import {
  planejarCriacaoDaSinaleira,
  planejarSnapshotsDaSinaleira,
  type EmpresaDeSinaleira,
  type LinhaDeSinaleira,
} from "./sinaleira-sync";

const SPREADSHEET_ID = "191ZmqoIwCPrmtL2KxDMMSBpZ3_bSBuCp6_H6b8iRNmY";
const GATEWAY = "https://connector-gateway.lovable.dev/google_sheets/v4";

function gatewayHeaders() {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const key = process.env.GOOGLE_SHEETS_API_KEY;
  if (!lovableKey) throw new Error("LOVABLE_API_KEY ausente");
  if (!key)
    throw new Error("GOOGLE_SHEETS_API_KEY ausente — conecte o Google Sheets em Connectors");
  return {
    Accept: "application/json",
    Authorization: `Bearer ${lovableKey}`,
    "X-Connection-Api-Key": key,
  };
}

/** Títulos das abas, na ordem em que aparecem na planilha. */
export async function listSheetTabs(): Promise<string[]> {
  const url = `${GATEWAY}/spreadsheets/${SPREADSHEET_ID}?fields=sheets.properties.title`;
  const res = await fetch(url, { headers: gatewayHeaders() });
  if (!res.ok) throw new Error(`Google Sheets ${res.status}: ${await res.text()}`);
  const json = (await res.json()) as { sheets?: Array<{ properties?: { title?: string } }> };
  return (json.sheets ?? []).map((s) => s.properties?.title ?? "").filter(Boolean);
}

/** Aba mais recente: maior data detectada no título; sem data, a última da planilha. */
export function pickLatestTab(tabs: string[]): string | null {
  if (tabs.length === 0) return null;
  let best: { tab: string; score: number } | null = null;
  for (const tab of tabs) {
    const score = tabDateScore(tab);
    if (score !== null && (!best || score > best.score)) best = { tab, score };
  }
  if (best) return best.tab;
  const dataTabs = tabs.filter((t) => /sinaleira/i.test(t));
  const pool = dataTabs.length > 0 ? dataTabs : tabs;
  return pool[pool.length - 1];
}

/** Segunda-feira da semana da data no título da aba (ex.: "Sinaleira 2026-10-27"). */
export function weekOfTab(tab: string): string | null {
  const score = tabDateScore(tab);
  if (score === null) return null;
  const y = Math.floor(score / 10000);
  const m = Math.floor((score % 10000) / 100);
  const d = score % 100;
  return mondayOf(new Date(Date.UTC(y, m - 1, d)));
}

function tabDateScore(tab: string): number | null {
  const iso = tab.match(/(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return y * 10000 + m * 100 + d;
  }
  const dmy = tab.match(/(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const yRaw = dmy[3] ? Number(dmy[3]) : new Date().getUTCFullYear();
    const y = yRaw < 100 ? 2000 + yRaw : yRaw;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return y * 10000 + m * 100 + d;
  }
  return null;
}

function norm(s: unknown): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function parseSignal(raw: unknown, consumo: number | null): CsSignal {
  return normalizarCorSinaleira(raw, consumo);
}

/** Número em formato pt-BR ("1.234,5" -> 1234.5). */
function parseNum(raw: unknown): number | null {
  const s = String(raw ?? "")
    .replace(/%/g, "")
    .replace(/\s/g, "")
    .replace(/\./g, "")
    .replace(",", ".")
    .trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Percentual: aceita "85%", "0,85" e "1,2" (razão consumo/meta). */
function parsePct(raw: unknown): number | null {
  const txt = String(raw ?? "");
  const n = parseNum(txt);
  if (n == null) return null;
  if (txt.includes("%")) return n / 100;
  return n > 5 ? n / 100 : n;
}

type SyncResult = {
  ok: boolean;
  tab?: string;
  weekStart?: string;
  rows?: number;
  matched?: number;
  created?: number;
  unmatched?: string[];
  /** Linhas de consultoria: sem snapshot, sem sinal e sem ficha nova. */
  ignoradosConsultoria?: number;
  /** Cards abertos da semana corrente cuja cor/título/urgência foram regravados. */
  cardsAtualizados?: number;
  error?: string;
};

/** Lê a aba mais recente da planilha da sinaleira e grava o snapshot da semana. */
export async function syncSignalFromSheet(opts?: {
  tab?: string;
  weekStart?: string;
  /** Cria no CS os clientes da planilha que ainda não existem (padrão: sim). */
  createMissing?: boolean;
  /**
   * Parte das fichas a atualizar (posições na aba, ex.: 0–400). Atualizar
   * ~1.500 fichas numa chamada passa do limite de tempo do servidor; o
   * agendamento chama em partes. Sem isso, atualiza todas.
   */
  fatia?: { inicio: number; fim: number };
}): Promise<SyncResult> {
  try {
    const tabs = await listSheetTabs();
    const tab = opts?.tab ?? pickLatestTab(tabs);
    if (!tab) return { ok: false, error: "Nenhuma aba encontrada na planilha" };

    const url = `${GATEWAY}/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(`${tab}!A1:AZ5000`)}`;
    const res = await fetch(url, { headers: gatewayHeaders() });
    if (!res.ok) throw new Error(`Google Sheets ${res.status}: ${await res.text()}`);
    const json = (await res.json()) as { values?: unknown[][] };
    const values = json.values ?? [];
    if (values.length < 2) return { ok: false, tab, error: "Aba sem dados" };

    const rawHeader = (values[0] ?? []).map((h) => String(h ?? "").trim());
    const header = rawHeader.map(norm);
    // Padrões em ordem de prioridade: o primeiro padrão que casar decide a coluna.
    const findCol = (patterns: RegExp[]) => {
      for (const p of patterns) {
        const idx = header.findIndex((h) => p.test(h));
        if (idx >= 0) return idx;
      }
      return -1;
    };

    const colEmpresa = findCol([/nome da conta/, /empresa|cliente|razao|conta/]);
    const colUid = findCol([/client_uid/, /^codigo|\bcod\b|\buid\b/]);
    const colLogin = findCol([/login/]);
    const colSignal = findCol([/^sinaleira/, /sinaleira|farol|\bcor\b/]);
    const colConsumo = findCol([/comparativo/, /consumo|uso|utilizacao|%/]);
    const colMotivo = findCol([/motivo/]);
    const colResponsavel = findCol([/^responsavel/, /responsavel/]);
    const colSaldo = findCol([/saldo atual|^saldo/]);
    const colTipo = findCol([/tipo do lead|tipo de conta/]);
    const colCiclo = findCol([/ciclo de vida/]);
    const colCsAtend = findCol([/atendimento sucesso do cliente|sucesso do cliente|^\[cs\]/]);
    const colTipoConta = findCol([/tipo de conta/]);
    const colExpCred = findCol([/expiracao dos creditos/]);
    const colMeses = findCol([/meses restantes/]);
    const colMeta = findCol([/meta mensal/]);
    const colConsumoMes = findCol([/consumo ultimo mes/]);
    const colCredUsados = findCol([/creditos utilizados/]);
    const colExpConta = findCol([/expiracao da conta/]);
    const colStatusDados = findCol([/status dos dados/]);
    const colDesabilitada = findCol([/conta desabilitada/]);
    const colBaseId = findCol([/^baseid$/, /baseid/]);
    const colDominio = findCol([/dominio/]);

    if (colEmpresa < 0 && colUid < 0 && colLogin < 0) {
      return { ok: false, tab, error: "Não encontrei coluna de empresa/código/login na aba" };
    }

    const txt = (row: unknown[], idx: number) =>
      idx >= 0 ? String(row[idx] ?? "").trim() || null : null;
    /** Data pt-BR (dd/mm/aaaa) -> ISO, para gravar em colunas date. */
    const parseDateBr = (raw: unknown): string | null => {
      const m = String(raw ?? "").match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
      if (!m) return null;
      const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
      return `${y}-${String(Number(m[2])).padStart(2, "0")}-${String(Number(m[1])).padStart(2, "0")}`;
    };

    const loadClients = async () => {
      // Paginação obrigatória: o Data API limita a 1000 linhas por consulta.
      const data: Array<{
        client_uid: string;
        nome_empresa: string;
        login_pda: string | null;
        mesclado_em: string | null;
        tipo_lead: string | null;
        company_id: string | null;
        data_renovacao: string | null;
        provenance: unknown;
      }> = [];
      const PAGE = 1000;
      for (let from = 0; ; from += PAGE) {
        const { data: page, error } = await supabaseAdmin
          .from("cs_clients")
          .select(
            "client_uid, nome_empresa, login_pda, mesclado_em, tipo_lead, company_id, data_renovacao, provenance",
          )
          .order("client_uid")
          .range(from, from + PAGE - 1);
        if (error) throw new Error(error.message);
        data.push(...((page ?? []) as typeof data));
        if (!page || page.length < PAGE) break;
      }
      /** Ficha ativa: tipo e renovação atuais, para não reverter edição manual. */
      const fichas = new Map<
        string,
        { tipo_lead: string | null; data_renovacao: string | null; provenance: unknown }
      >();
      for (const c of data) {
        if (c.mesclado_em) continue;
        fichas.set(c.client_uid, {
          tipo_lead: c.tipo_lead,
          data_renovacao: c.data_renovacao,
          provenance: c.provenance,
        });
      }
      return { fichas, lista: data };
    };

    const loadEmpresas = async (): Promise<EmpresaDeSinaleira[]> => {
      const empresas: EmpresaDeSinaleira[] = [];
      for (let from = 0; ; from += 1000) {
        const { data: page, error } = await supabaseAdmin
          .from("companies")
          .select("id, uid, nome, tipo_lead")
          .order("id")
          .range(from, from + 999);
        if (error) throw new Error(error.message);
        empresas.push(...((page ?? []) as EmpresaDeSinaleira[]));
        if (!page || page.length < 1000) break;
      }
      return empresas;
    };

    let { fichas, lista } = await loadClients();

    const dataRows = values.slice(1).filter((row) => {
      if (colCiclo < 0) return true;
      const ciclo = norm(row[colCiclo]);
      return !ciclo || /cliente/.test(ciclo);
    });

    const hoje = new Date().toISOString().slice(0, 10);
    const linhas: LinhaDeSinaleira[] = dataRows.map((row) => {
      const nome = colEmpresa >= 0 ? String(row[colEmpresa] ?? "").trim() : "";
      const uid = colUid >= 0 ? String(row[colUid] ?? "").trim() : "";
      const login = colLogin >= 0 ? String(row[colLogin] ?? "").trim() : "";
      const consumo = colConsumo >= 0 ? parsePct(row[colConsumo]) : null;
      const sheet: Record<string, string> = {};
      rawHeader.forEach((h, i) => {
        if (!h) return;
        const v = String(row[i] ?? "").trim();
        if (v) sheet[h] = v;
      });
      const dominio = txt(row, colDominio);
      const expCred = parseDateBr(row[colExpCred]);
      const tipoLead = tipoLeadDaPlanilha(txt(row, colTipo));
      const desabilitada = /^sim$/i.test(txt(row, colDesabilitada) ?? "");
      const expConta = parseDateBr(row[colExpConta]);
      return {
        nome,
        uid,
        login,
        tipoRaw: txt(row, colTipo),
        // Preto só quando expirou (conta desabilitada, conta ou créditos
        // vencidos); conta válida com saldo zerado fica verde.
        signal: corFinalDaSinaleira({
          daPlanilha: parseSignal(colSignal >= 0 ? row[colSignal] : null, consumo),
          desabilitada,
          expConta,
          expCreditos: expCred,
          hoje,
        }),
        consumo_pct: consumo,
        cadastro: {
          login_pda: login || null,
          ...(dominio ? { site_url: dominio } : {}),
          ...(expCred ? { data_renovacao: expCred } : {}),
          ...(tipoLead ? { tipo_lead: tipoLead } : {}),
          // "Conta desabilitada" é a conta do PDA, não DG: não grava dg_ativo
          // (17/12/2026 — marcava "DG ativo" em quase todas as fichas).
        },
        metadata: {
          tab,
          nome_planilha: nome || null,
          login_pda: login || null,
          motivo: txt(row, colMotivo),
          responsavel: txt(row, colResponsavel),
          cs_atendimento: txt(row, colCsAtend),
          tipo_conta: txt(row, colTipoConta),
          tipo: txt(row, colTipo),
          saldo_atual: colSaldo >= 0 ? parseNum(row[colSaldo]) : null,
          meta_mensal: colMeta >= 0 ? parseNum(row[colMeta]) : null,
          consumo_ultimo_mes: colConsumoMes >= 0 ? parseNum(row[colConsumoMes]) : null,
          creditos_utilizados: colCredUsados >= 0 ? parseNum(row[colCredUsados]) : null,
          meses_restantes: colMeses >= 0 ? parseNum(row[colMeses]) : null,
          data_expiracao_creditos: txt(row, colExpCred),
          data_expiracao_conta: txt(row, colExpConta),
          status_dados: txt(row, colStatusDados),
          conta_desabilitada: txt(row, colDesabilitada),
          base_id: txt(row, colBaseId),
          dominio,
          ciclo_vida: txt(row, colCiclo),
          sheet,
        },
      };
    });

    const empresas = await loadEmpresas();
    // Consultoria não vira ficha de sinaleira. Empresa achada pelo nome liga a
    // ficha que já existe, ou nasce com o código da empresa.
    const criacao = planejarCriacaoDaSinaleira({
      linhas,
      clientes: lista,
      empresas,
      createMissing: opts?.createMissing !== false,
    });
    let created = 0;
    for (let i = 0; i < criacao.criar.length; i += 200) {
      const chunk = criacao.criar.slice(i, i + 200);
      const { error } = await supabaseAdmin.from("cs_clients").insert(chunk as never);
      if (error) throw new Error(`Falha ao criar clientes: ${error.message}`);
      created += chunk.length;
    }
    if (created > 0) ({ fichas, lista } = await loadClients());

    // A leitura vale para a semana da data da aba, não para a semana em que foi lida.
    const weekStart = opts?.weekStart ?? weekOfTab(tab) ?? mondayOf();
    // Aba antiga (reprocessar histórico) só grava o snapshot: não troca a cor atual.
    const ehAMaisRecente = tab === pickLatestTab(tabs);
    const plano = planejarSnapshotsDaSinaleira({
      linhas,
      clientes: lista,
      empresas,
      apelidos: criacao.apelidos,
      weekStart,
      source: `planilha:${tab}`,
    });
    const rows = plano.snapshots;
    const clientUpdates = plano.atualizacoes;
    const unmatched = plano.unmatched;
    const { ligadasAEmpresa, apelidos } = criacao;
    const ignoradosConsultoria = plano.ignoradosConsultoria;

    if (rows.length > 0) {
      const { error } = await supabaseAdmin
        .from("cs_signal_snapshots")
        .upsert(rows as never, { onConflict: "client_uid,week_start" });
      if (error) throw new Error(error.message);
    }

    const paraAtualizar = opts?.fatia ? rows.slice(opts.fatia.inicio, opts.fatia.fim) : rows;
    /*
     * Consultoria compra créditos avulsos ("Credits"): não tem "Data de
     * expiração dos créditos", e a renovação é a "Data Expiracao da Conta".
     * Sem isto, 73 consultorias ficavam sem data (04/12/2026).
     */
    const consultorias = new Set<string>();
    if (paraAtualizar.length > 0 && ehAMaisRecente) {
      for (const [uid, f] of fichas) if (f.tipo_lead === "consultoria") consultorias.add(uid);
      for (let from = 0; ; from += 1000) {
        const { data: page } = await supabaseAdmin
          .from("companies")
          .select("uid")
          .eq("tipo_lead", "consultoria")
          .range(from, from + 999);
        for (const c of (page ?? []) as Array<{ uid: string | null }>)
          if (c.uid) consultorias.add(c.uid);
        if (!page || page.length < 1000) break;
      }
    }
    const expiracaoDaConta = (r: { client_uid: string; metadata?: unknown }): string | null => {
      if (!consultorias.has(r.client_uid)) return null;
      const bruto = (r.metadata as { data_expiracao_conta?: unknown } | null)?.data_expiracao_conta;
      return parseDateBr(bruto) ?? null;
    };

    if (paraAtualizar.length > 0 && ehAMaisRecente) {
      // Atualiza em lotes paralelos para não estourar o tempo da requisição.
      // 40 por vez: com ~1.500 fichas, 12 por vez passava de 5 minutos.
      const CONCURRENCY = 40;
      for (let i = 0; i < paraAtualizar.length; i += CONCURRENCY) {
        await Promise.all(
          paraAtualizar.slice(i, i + CONCURRENCY).map(async (r) => {
            const proposto = clientUpdates.get(r.client_uid) ?? {};
            const { tipo_lead: tipoProposto, data_renovacao: dataProposta, ...resto } = proposto;
            const protegidos = camposDaSinaleira(fichas.get(r.client_uid), {
              tipo_lead: typeof tipoProposto === "string" ? tipoProposto : null,
              data_renovacao: typeof dataProposta === "string" ? dataProposta : expiracaoDaConta(r),
            });
            await supabaseAdmin
              .from("cs_clients")
              .update({
                current_signal: r.signal,
                pda_consumo_pct: r.consumo_pct,
                ...resto,
                ...protegidos,
              } as never)
              .eq("client_uid", r.client_uid);
            await recomputeHealth(supabaseAdmin, r.client_uid);
          }),
        );
      }
    }

    // Card aberto da semana corrente nasce com a cor da criação (o upsert do
    // kanban não regrava). A ficha mudou de cor: o card acompanha.
    let cardsAtualizados = 0;
    if (ehAMaisRecente && paraAtualizar.length > 0) {
      cardsAtualizados = (
        await atualizarCardsAbertosDaSemana(supabaseAdmin, {
          clientUids: paraAtualizar.map((r) => r.client_uid),
        })
      ).atualizados;
    }

    await supabaseAdmin.from("integration_logs").insert({
      provider: "cs_signal",
      action: "sheet_sync",
      status: "success",
      detail: {
        tab,
        weekStart,
        ehAMaisRecente,
        fatia: opts?.fatia ?? null,
        ligadasAEmpresa,
        apelidos: apelidos.size,
        ignoradosConsultoria,
        atualizadas: ehAMaisRecente ? paraAtualizar.length : 0,
        cardsAtualizados,
        created,
        matched: rows.length,
        unmatched: unmatched.slice(0, 50),
      } as never,
    });

    return {
      ok: true,
      tab,
      weekStart,
      rows: values.length - 1,
      matched: rows.length,
      created,
      cardsAtualizados,
      ignoradosConsultoria,
      unmatched: Array.from(new Set(unmatched)).slice(0, 50),
    };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await supabaseAdmin.from("integration_logs").insert({
      provider: "cs_signal",
      action: "sheet_sync",
      status: "error",
      detail: { error } as never,
    });
    return { ok: false, error };
  }
}
