import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { mondayOf, type CsSignal } from "@/lib/cs-types";
import { recomputeHealth } from "./cs-core.server";
import { acharEmpresaPorNome } from "./empresa-por-nome";
import { camposDaSinaleira, tipoLeadDaPlanilha } from "./sinaleira-campos";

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
  const v = norm(raw);
  if (!v || /^n\/?d$|^nd$|sem dado|indispon/.test(v)) {
    if (consumo == null) return "sem_dado";
  }
  if (/verde|green|\bok\b|bom/.test(v)) return "verde";
  if (/amarel|yellow|atencao|medio/.test(v)) return "amarelo";
  if (/preto|black|inativ|vencid|desabilit|cancelad/.test(v)) return "preto";
  if (/vermelh|red|critic|ruim/.test(v)) return "vermelho";
  if (consumo != null) {
    if (consumo >= 0.7) return "verde";
    if (consumo >= 0.3) return "amarelo";
    return "vermelho";
  }
  return "sem_dado";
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
        data_renovacao: string | null;
        provenance: unknown;
      }> = [];
      const PAGE = 1000;
      for (let from = 0; ; from += PAGE) {
        const { data: page, error } = await supabaseAdmin
          .from("cs_clients")
          .select(
            "client_uid, nome_empresa, login_pda, mesclado_em, tipo_lead, data_renovacao, provenance",
          )
          .order("client_uid")
          .range(from, from + PAGE - 1);
        if (error) throw new Error(error.message);
        data.push(...((page ?? []) as typeof data));
        if (!page || page.length < PAGE) break;
      }
      const byName = new Map<string, string>();
      const byUid = new Map<string, string>();
      const byLogin = new Map<string, string>();
      /** Ficha ativa: tipo e renovação atuais, para não reverter edição manual. */
      const fichas = new Map<
        string,
        { tipo_lead: string | null; data_renovacao: string | null; provenance: unknown }
      >();
      /*
       * Ficha mesclada segue para a que ficou (mesclado_em, em cadeia). A planilha
       * guarda o código da ficha antiga: sem isso a sinaleira continuaria indo para
       * a ficha desativada e a que ficou pararia de receber consumo e sinal.
       * Nome e login apontam para a ficha ativa (a mesclada não disputa a chave).
       */
      const destino = new Map(data.map((c) => [c.client_uid, c.mesclado_em]));
      const final = (uid: string) => {
        let atual = uid;
        for (let i = 0; i < 10; i++) {
          const prox = destino.get(atual);
          if (!prox || prox === atual) break;
          atual = prox;
        }
        return atual;
      };
      for (const c of data ?? []) byUid.set(norm(c.client_uid), final(c.client_uid));
      for (const c of [...data].sort((a, b) => Number(!a.mesclado_em) - Number(!b.mesclado_em))) {
        byName.set(norm(c.nome_empresa), final(c.client_uid));
        if (c.login_pda) byLogin.set(norm(c.login_pda), final(c.client_uid));
      }
      for (const c of data) {
        if (c.mesclado_em) continue;
        fichas.set(c.client_uid, {
          tipo_lead: c.tipo_lead,
          data_renovacao: c.data_renovacao,
          provenance: c.provenance,
        });
      }
      return { byName, byUid, byLogin, fichas };
    };

    let { byName, byUid, byLogin, fichas } = await loadClients();

    const dataRows = values.slice(1).filter((row) => {
      if (colCiclo < 0) return true;
      const ciclo = norm(row[colCiclo]);
      return !ciclo || /cliente/.test(ciclo);
    });

    const keyOf = (row: unknown[]) => ({
      nome: colEmpresa >= 0 ? String(row[colEmpresa] ?? "").trim() : "",
      uid: colUid >= 0 ? String(row[colUid] ?? "").trim() : "",
      login: colLogin >= 0 ? String(row[colLogin] ?? "").trim() : "",
    });
    const resolve = (k: { nome: string; uid: string; login: string }) =>
      (k.uid && byUid.get(norm(k.uid))) ||
      (k.login && byLogin.get(norm(k.login))) ||
      (k.nome && byName.get(norm(k.nome))) ||
      null;

    // Cria os clientes que ainda não existem no CS a partir da planilha.
    let created = 0;
    let ligadasAEmpresa = 0;
    /** Nome da planilha → ficha existente achada pela empresa. */
    const apelidos = new Map<string, string>();
    if (opts?.createMissing !== false) {
      const seen = new Set<string>();
      const toCreate: Array<Record<string, unknown>> = [];
      for (const row of dataRows) {
        const k = keyOf(row);
        if (!k.nome || resolve(k)) continue;
        const dedupe = norm(k.nome);
        if (seen.has(dedupe)) continue;
        seen.add(dedupe);
        const tipoRaw = colTipo >= 0 ? String(row[colTipo] ?? "") : "";
        toCreate.push({
          nome_empresa: k.nome,
          login_pda: k.login || null,
          tipo_lead: tipoLeadDaPlanilha(tipoRaw) ?? "empresa",
          origem: "marketing",
        });
      }
      // Antes de criar uma ficha solta, procura a empresa pelo nome: se ela já
      // tem ficha de CS, a linha passa a apontar para essa ficha; se não tem,
      // a ficha nasce ligada à empresa (mesmo código).
      if (toCreate.length > 0) {
        const empresas: Array<{ id: string; uid: string; nome: string }> = [];
        for (let from = 0; ; from += 1000) {
          const { data: page, error } = await supabaseAdmin
            .from("companies")
            .select("id, uid, nome")
            .order("id")
            .range(from, from + 999);
          if (error) throw new Error(error.message);
          empresas.push(...((page ?? []) as typeof empresas));
          if (!page || page.length < 1000) break;
        }
        const fichaPorEmpresa = new Map<string, string>();
        for (let from = 0; ; from += 1000) {
          const { data: page, error } = await supabaseAdmin
            .from("cs_clients")
            .select("client_uid, company_id")
            .not("company_id", "is", null)
            .is("mesclado_em", null)
            .order("client_uid")
            .range(from, from + 999);
          if (error) throw new Error(error.message);
          for (const c of (page ?? []) as Array<{ client_uid: string; company_id: string }>)
            fichaPorEmpresa.set(c.company_id, c.client_uid);
          if (!page || page.length < 1000) break;
        }
        for (const item of toCreate) {
          const emp = acharEmpresaPorNome(String(item.nome_empresa), empresas);
          if (!emp) continue;
          const ficha = fichaPorEmpresa.get(emp.id);
          if (ficha) {
            apelidos.set(norm(item.nome_empresa), ficha);
            item.__pular = true;
          } else {
            item.client_uid = emp.uid;
            item.company_id = emp.id;
            item.nome_empresa = emp.nome;
            fichaPorEmpresa.set(emp.id, emp.uid);
            ligadasAEmpresa++;
          }
        }
      }
      const novas = toCreate.filter((t) => !t.__pular).map(({ __pular: _p, ...t }) => t);
      for (let i = 0; i < novas.length; i += 200) {
        const chunk = novas.slice(i, i + 200);
        const { error } = await supabaseAdmin.from("cs_clients").insert(chunk as never);
        if (error) throw new Error(`Falha ao criar clientes: ${error.message}`);
        created += chunk.length;
      }
      if (created > 0) ({ byName, byUid, byLogin, fichas } = await loadClients());
      for (const [nome, uid] of apelidos) byName.set(nome, uid);
    }

    // A leitura vale para a semana da data da aba, não para a semana em que foi lida.
    const weekStart = opts?.weekStart ?? weekOfTab(tab) ?? mondayOf();
    // Aba antiga (reprocessar histórico) só grava o snapshot: não troca a cor atual.
    const ehAMaisRecente = tab === pickLatestTab(tabs);
    const rows: Array<{
      client_uid: string;
      week_start: string;
      signal: CsSignal;
      consumo_pct: number | null;
      source: string;
      metadata: Record<string, unknown>;
    }> = [];
    /** Campos da planilha refletidos no próprio cadastro do cliente. */
    const clientUpdates = new Map<string, Record<string, unknown>>();
    const unmatched: string[] = [];

    const seenSnapshot = new Set<string>();
    for (const row of dataRows) {
      const { nome, uid, login } = keyOf(row);
      if (!nome && !uid && !login) continue;

      const clientUid = resolve({ nome, uid, login });
      if (!clientUid) {
        if (nome || uid || login) unmatched.push(nome || uid || login);
        continue;
      }

      if (seenSnapshot.has(clientUid)) continue;
      seenSnapshot.add(clientUid);

      const consumo = colConsumo >= 0 ? parsePct(row[colConsumo]) : null;
      // Todas as colunas da aba, na íntegra, para exibição no card.
      const sheet: Record<string, string> = {};
      rawHeader.forEach((h, i) => {
        if (!h) return;
        const v = String(row[i] ?? "").trim();
        if (v) sheet[h] = v;
      });
      const dominio = txt(row, colDominio);
      const expCred = parseDateBr(row[colExpCred]);
      const tipoLead = tipoLeadDaPlanilha(txt(row, colTipo));

      clientUpdates.set(clientUid, {
        login_pda: login || null,
        ...(dominio ? { site_url: dominio } : {}),
        ...(expCred ? { data_renovacao: expCred } : {}),
        ...(tipoLead ? { tipo_lead: tipoLead } : {}),
        ...(colDesabilitada >= 0
          ? { dg_ativo: !/^sim$/i.test(txt(row, colDesabilitada) ?? "") }
          : {}),
      });

      rows.push({
        client_uid: clientUid,
        week_start: weekStart,
        // Conta desabilitada ou expirada = preto, independente da leitura de consumo.
        signal:
          /^sim$/i.test(txt(row, colDesabilitada) ?? "") ||
          (() => {
            const exp = parseDateBr(row[colExpConta]);
            return !!exp && exp < new Date().toISOString().slice(0, 10);
          })()
            ? "preto"
            : parseSignal(colSignal >= 0 ? row[colSignal] : null, consumo),
        consumo_pct: consumo,
        source: `planilha:${tab}`,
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
      });
    }

    if (rows.length > 0) {
      const { error } = await supabaseAdmin
        .from("cs_signal_snapshots")
        .upsert(rows as never, { onConflict: "client_uid,week_start" });
      if (error) throw new Error(error.message);
    }

    const paraAtualizar = opts?.fatia ? rows.slice(opts.fatia.inicio, opts.fatia.fim) : rows;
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
              data_renovacao: typeof dataProposta === "string" ? dataProposta : null,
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
        atualizadas: ehAMaisRecente ? paraAtualizar.length : 0,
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
