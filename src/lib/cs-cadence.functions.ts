import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { CadencePlan } from "@/lib/cs/cadence";

export type CsCadenceRow = {
  clientUid: string;
  clientName: string;
  tipoLead: string;
  stage: string;
  healthScore: number;
  aporte: number;
  ownerId: string | null;
  ownerName: string;
  execId: string | null;
  execName: string;
  renewal: string | null;
  contractStart: string | null;
  lastContactAt: string | null;
  history: string[];
  weeks: string[];
  tags: string[];
  /** Área de foco do cliente (recrutamento, desenvolvimento, ambos). */
  tagUso: string | null;
  plan: CadencePlan;
  /** Masterclass a oferecer agora (regra de cor/tempo), se houver. */
  masterclass: { moduleId: number; moduleName: string; motivo: string } | null;
};

export type CsCadenceData = {
  rows: CsCadenceRow[];
  owners: { id: string; name: string }[];
  totals: {
    clients: number;
    due: number;
    inGrace: number;
    goalAtRisk: number;
    escalateExecutivo: number;
    escalateDiretoria: number;
    byUrgency: Record<string, number>;
    byWeekday: Record<string, number>;
  };
};

/**
 * Motor de cadência do Playbook CS v2: para cada cliente ativo calcula cor,
 * semanas na cor, tendência, intervalo devido e a ação sugerida da semana.
 */
export const getCsCadence = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        ownerId: z.string().uuid().nullable().optional(),
        tipo: z.enum(["empresa", "consultoria", "all"]).default("empresa"),
        weeks: z.number().int().min(4).max(16).default(12),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<CsCadenceData> => {
    /*
     * Leitura com a sessão passava pela RLS linha a linha (cs_can_see_client
     * OU pode_ver_empresas) em ~45 mil eventos de timeline paginados por
     * offset: a última página levava 28 s e a tela ficava em "Calculando"
     * para quem não é gestão (Taís, 14/12/2026). Quem pode ver empresas — a
     * mesma permissão da política de leitura — lê com o cliente de serviço;
     * os demais continuam com a sessão.
     */
    const { data: podeVer } = await context.supabase.rpc("pode_ver_empresas", {
      _user_id: context.userId,
    });
    if (podeVer !== true) return calcularCadencia(context.supabase, data);
    /*
     * Resultado guardado (15/12/2026): para quem lê com o cliente de serviço o
     * resultado é o mesmo para todo mundo, então fica em `cache_calculos` e só
     * é refeito quando algo muda nas tabelas de origem ou vira o dia (ver
     * cs/cadencia-cache.ts). Antes cada abertura do Kanban recalculava tudo.
     */
    const admin = (await import("@/integrations/supabase/client.server"))
      .supabaseAdmin as unknown as typeof context.supabase;
    const { comCacheDaCadencia } = await import("@/lib/cs/cadencia-cache.server");
    const { chaveDaCadencia } = await import("@/lib/cs/cadencia-cache");
    return comCacheDaCadencia(chaveDaCadencia(data), () => calcularCadencia(admin, data));
  });

/** O cálculo em si (sem cache). `supabase` é a sessão ou o cliente de serviço. */
async function calcularCadencia(
  supabase: SupabaseClient<Database>,
  data: { ownerId?: string | null; tipo: "empresa" | "consultoria" | "all"; weeks: number },
): Promise<CsCadenceData> {
  {
    const { fetchAllRows, getInicioOperacao } = await import("@/lib/cs/cs-core.server");
    const { computeCadence, historicoDaCadencia, URGENCY_ORDER } = await import("@/lib/cs/cadence");
    const { lastNWeeks } = await import("@/lib/cs-types");
    const { ancorar } = await import("@/lib/cs/inicio-operacao");
    const inicioOperacao = await getInicioOperacao(supabase);

    const weeks = lastNWeeks(data.weeks);
    const since240 = new Date(Date.now() - 240 * 86400000).toISOString();

    const { getMasterclassConfig } = await import("@/lib/cs/cs-core.server");
    const { suggestMasterclasses } = await import("@/lib/cs/masterclass");
    const [todosOsClientes, snapshots, timeline, tags, profilesRes, mcParts, mcCfg, analysts] =
      await Promise.all([
        fetchAllRows<Record<string, unknown>>((f, t) => {
          let q = supabase
            .from("cs_clients")
            .select(
              "client_uid, nome_empresa, tipo_lead, journey_stage, health_score, aporte_valor, cs_responsavel_id, comercial_responsavel_id, data_inicio_contrato, data_renovacao, last_contact_at, current_signal, pda_consumo_pct, ativo, tag_uso, diagnostico_causa",
            )
            .eq("ativo", true);
          // O tipo (empresa/consultoria) é filtrado depois, olhando também a
          // empresa: ver tipoEfetivo abaixo.
          if (data.ownerId) q = q.eq("cs_responsavel_id", data.ownerId);
          return q.range(f, t);
        }),
        fetchAllRows<Record<string, unknown>>((f, t) =>
          supabase
            .from("cs_signal_snapshots")
            .select("client_uid, week_start, signal, consumo_pct")
            .gte("week_start", weeks[0])
            .order("week_start", { ascending: true })
            .range(f, t),
        ),
        fetchAllRows<Record<string, unknown>>((f, t) =>
          supabase
            .from("cs_timeline_events")
            .select("client_uid, event_type, channel, metadata, occurred_at")
            .gte("occurred_at", since240)
            .lte("occurred_at", new Date().toISOString())
            .range(f, t),
        ),
        fetchAllRows<Record<string, unknown>>((f, t) =>
          supabase.from("cs_client_tags").select("client_uid, tag").range(f, t),
        ),
        supabase.from("profiles").select("id, full_name, email"),
        fetchAllRows<Record<string, unknown>>((f, t) =>
          supabase
            .from("cs_masterclass_participations")
            .select("client_uid, module_id, held_at, used_in_project")
            .range(f, t),
        ),
        getMasterclassConfig(supabase),
        fetchAllRows<Record<string, unknown>>((f, t) =>
          supabase
            .from("cs_contacts")
            .select("client_uid, created_at")
            .eq("analista_pda", true)
            .range(f, t),
        ),
      ]);
    /*
     * Consultoria é quem está marcado como consultoria na ficha do CS OU na
     * empresa (companies.tipo_lead): 44 consultorias tinham "empresa" na ficha
     * e entravam no Kanban semanal (04/12/2026). "all" quer dizer toda a
     * carteira de atendimento, e consultoria não faz parte dela: é acompanhada
     * só pela renovação, em aba separada.
     */
    const consultoriasPelaEmpresa = new Set(
      (
        await fetchAllRows<Record<string, unknown>>((f, t) =>
          supabase
            .from("companies")
            .select("uid")
            .eq("tipo_lead", "consultoria" as never)
            .not("uid", "is", null)
            .range(f, t),
        )
      ).map((c) => String(c["uid"])),
    );
    const tipoEfetivo = (c: Record<string, unknown>) =>
      c["tipo_lead"] === "consultoria" || consultoriasPelaEmpresa.has(String(c["client_uid"]))
        ? "consultoria"
        : (c["tipo_lead"] as string | null);
    /*
     * Ficha ativa de empresa que não é cliente (base não renovada = inativo no
     * RD, ou lead/oportunidade) não entra no quadro: a Marisol SA, inativa,
     * virou card na agenda da Marcela (07/12/2026).
     */
    const { carteiraDoCs } = await import("@/lib/cs/carteira-ativa.server");
    const { etapaPelaData, inicioDaLicenca } = await import("@/lib/cs/etapa-pela-data");
    const { fora: foraDaCarteira, licenca } = await carteiraDoCs(
      supabase,
      todosOsClientes.map((c) => String(c["client_uid"])),
    );
    const hojeSp = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
    // Etapa pela data de início da licença (sinaleira → última venda → ficha).
    const etapaDe = (c: Record<string, unknown>) =>
      etapaPelaData(
        inicioDaLicenca({
          expCreditos: licenca.get(String(c["client_uid"]))?.expCreditos,
          ultimaVenda: licenca.get(String(c["client_uid"]))?.ultimaVenda,
          inicioContrato: (c["data_inicio_contrato"] as string) ?? null,
          renovacao: (c["data_renovacao"] as string) ?? null,
        })?.inicio,
        hojeSp,
      );
    const clients = todosOsClientes.filter((c) => {
      if (foraDaCarteira.has(String(c["client_uid"]))) return false;
      const tipo = tipoEfetivo(c);
      if (data.tipo === "all") return tipo !== "consultoria";
      return tipo === data.tipo;
    });
    const newestAnalyst = new Map<string, number>();
    for (const a of analysts) {
      const uid = String(a["client_uid"]);
      const days = Math.floor(
        (Date.now() - new Date(String(a["created_at"])).getTime()) / 86400000,
      );
      newestAnalyst.set(uid, Math.min(newestAnalyst.get(uid) ?? Infinity, days));
    }
    const mcByClient = new Map<
      string,
      { module_id: number; held_at: string; used_in_project: boolean }[]
    >();
    for (const p of mcParts) {
      const uid = String(p["client_uid"]);
      mcByClient.set(uid, [
        ...(mcByClient.get(uid) ?? []),
        {
          module_id: Number(p["module_id"]),
          held_at: String(p["held_at"]),
          used_in_project: Boolean(p["used_in_project"]),
        },
      ]);
    }

    const nameById = new Map<string, string>();
    for (const p of profilesRes.data ?? []) {
      nameById.set(p.id as string, (p.full_name as string) || (p.email as string) || "—");
    }

    const snapsByClient = new Map<
      string,
      { week_start: string; signal: string; consumo_pct: number | null }[]
    >();
    for (const s of snapshots) {
      const uid = s["client_uid"] as string;
      const arr = snapsByClient.get(uid) ?? [];
      arr.push({
        week_start: s["week_start"] as string,
        signal: s["signal"] as string,
        consumo_pct: s["consumo_pct"] === null ? null : Number(s["consumo_pct"]),
      });
      snapsByClient.set(uid, arr);
    }

    /*
     * Card do Kanban concluído também é contato: vale o mais recente entre o
     * último contato da ficha e o último check (clientes concluídos antes
     * desta regra não voltam ao quadro na semana seguinte).
     */
    const ultimoCheck = new Map<string, string>();
    for (const t of await fetchAllRows<Record<string, unknown>>((f, t) =>
      supabase
        .from("cs_cadence_tasks")
        .select("client_uid, done_at")
        .eq("done", true)
        .gte("done_at", since240)
        .range(f, t),
    )) {
      const uid = t["client_uid"] as string;
      const em = t["done_at"] as string | null;
      if (em && em <= new Date().toISOString() && em > (ultimoCheck.get(uid) ?? ""))
        ultimoCheck.set(uid, em);
    }
    const ultimoContato = (c: Record<string, unknown>): string | null => {
      const ficha = (c["last_contact_at"] as string) ?? null;
      const check = ultimoCheck.get(c["client_uid"] as string) ?? null;
      if (!ficha) return check;
      if (!check) return ficha;
      return new Date(check).getTime() > new Date(ficha).getTime() ? check : ficha;
    };

    const responsesByClient = new Map<string, number>();
    for (const e of timeline) {
      const uid = e["client_uid"] as string;
      const meta = (e["metadata"] ?? {}) as Record<string, unknown>;
      const answered =
        meta["answered"] === true ||
        meta["engajamento"] === true ||
        // mensagem do cliente que chegou pela caixa de WhatsApp também é resposta
        e["event_type"] === "whatsapp_recebido" ||
        // e-mail do cliente que chegou pela cópia da caixa também é resposta
        e["event_type"] === "email_recebido" ||
        e["event_type"] === "agenda" ||
        e["event_type"] === "reuniao_realizada" ||
        e["event_type"] === "reuniao";
      if (!answered) continue;
      responsesByClient.set(uid, (responsesByClient.get(uid) ?? 0) + 1);
    }

    const tagsByClient = new Map<string, string[]>();
    for (const t of tags) {
      const uid = t["client_uid"] as string;
      const arr = tagsByClient.get(uid) ?? [];
      if (!arr.includes(t["tag"] as string)) arr.push(t["tag"] as string);
      tagsByClient.set(uid, arr);
    }

    const now = new Date();
    const rows: CsCadenceRow[] = clients.map((c) => {
      const uid = c["client_uid"] as string;
      const snaps = snapsByClient.get(uid) ?? [];
      const filled = historicoDaCadencia(
        weeks,
        snaps,
        c["current_signal"]
          ? {
              signal: String(c["current_signal"]),
              consumo_pct:
                c["pda_consumo_pct"] === null || c["pda_consumo_pct"] === undefined
                  ? null
                  : Number(c["pda_consumo_pct"]),
            }
          : null,
      );
      const plan = computeCadence({
        snapshots: filled,
        contractStart: (c["data_inicio_contrato"] as string) ?? null,
        renewal: (c["data_renovacao"] as string) ?? null,
        // Dia 1 do CS: a cadência conta a partir do início da operação.
        lastContactAt: ancorar(ultimoContato(c), inicioOperacao),
        contactsWithResponse: responsesByClient.get(uid) ?? 0,
        now,
      });
      const ownerId = (c["cs_responsavel_id"] as string) ?? null;
      const execId = (c["comercial_responsavel_id"] as string) ?? null;
      return {
        clientUid: uid,
        clientName: (c["nome_empresa"] as string) ?? uid,
        tipoLead: (c["tipo_lead"] as string) ?? "empresa",
        stage: etapaDe(c),
        healthScore: Number(c["health_score"] ?? 0),
        aporte: Number(c["aporte_valor"] ?? 0),
        ownerId,
        ownerName: ownerId ? (nameById.get(ownerId) ?? "—") : "Sem CS",
        execId,
        execName: execId ? (nameById.get(execId) ?? "—") : "—",
        renewal: (c["data_renovacao"] as string) ?? null,
        contractStart: (c["data_inicio_contrato"] as string) ?? null,
        lastContactAt: ultimoContato(c),
        history: filled.map((f) => f.signal as string),
        weeks,
        tags: tagsByClient.get(uid) ?? [],
        tagUso: (c["tag_uso"] as string | null) ?? null,
        plan,
        masterclass: (() => {
          const s = suggestMasterclasses(
            {
              history: filled.map((f) => f.signal as string),
              tagUso: c["tag_uso"] as string | null,
              diagCause: c["diagnostico_causa"] as string | null,
              contractStart: (c["data_inicio_contrato"] as string) ?? null,
              newAnalystDays: newestAnalyst.get(uid) ?? null,
              now,
            },
            mcByClient.get(uid) ?? [],
            mcCfg,
          )[0];
          return s ? { moduleId: s.moduleId, moduleName: s.moduleName, motivo: s.motivo } : null;
        })(),
      };
    });

    rows.sort((a, b) => {
      const ua = URGENCY_ORDER.indexOf(a.plan.urgency);
      const ub = URGENCY_ORDER.indexOf(b.plan.urgency);
      if (ua !== ub) return ua - ub;
      if (a.plan.due !== b.plan.due) return a.plan.due ? -1 : 1;
      return b.plan.overdueDays - a.plan.overdueDays;
    });

    const byUrgency: Record<string, number> = {};
    const byWeekday: Record<string, number> = {};
    let due = 0;
    let inGrace = 0;
    let goalAtRisk = 0;
    let escalateExecutivo = 0;
    let escalateDiretoria = 0;
    for (const r of rows) {
      byUrgency[r.plan.urgency] = (byUrgency[r.plan.urgency] ?? 0) + 1;
      if (r.plan.due) {
        due++;
        byWeekday[String(r.plan.suggestedWeekday)] =
          (byWeekday[String(r.plan.suggestedWeekday)] ?? 0) + 1;
      }
      if (r.plan.inGrace) inGrace++;
      if (r.plan.goalAtRisk) goalAtRisk++;
      if (r.plan.escalate === "executivo") escalateExecutivo++;
      if (r.plan.escalate === "diretoria") escalateDiretoria++;
    }

    const ownerMap = new Map<string, string>();
    for (const r of rows) if (r.ownerId) ownerMap.set(r.ownerId, r.ownerName);

    return {
      rows,
      owners: [...ownerMap.entries()]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      totals: {
        clients: rows.length,
        due,
        inGrace,
        goalAtRisk,
        escalateExecutivo,
        escalateDiretoria,
        byUrgency,
        byWeekday,
      },
    };
  }
}

export type CsPlaybookBlock = {
  id: string;
  tipo: string;
  titulo: string;
  corpo: string;
  cor: string;
  ordem: number;
  ativo: boolean;
};

/** Blocos do Playbook CS (gatilhos, playbooks, ofertas e conteúdos de contato). */
export const listCsPlaybook = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CsPlaybookBlock[]> => {
    // Playbook CS v4: entra uma vez, na primeira abertura depois da publicação.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { importarPlaybookV4SeFaltar } = await import("@/lib/cs/playbook-v4.server");
      await importarPlaybookV4SeFaltar(supabaseAdmin as never);
    } catch (e) {
      console.error("playbook v4", e);
    }
    const { data, error } = await context.supabase
      .from("cs_playbook_blocks")
      .select("id, tipo, titulo, corpo, cor, ordem, ativo")
      .order("ordem", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as CsPlaybookBlock[];
  });

/**
 * Os e-mails das Jornadas Reais, só para leitura, para o time de CS saber o
 * que o cliente recebe em cada marco (pedido no treinamento). Editar continua
 * nas Configurações CS, com a gestão.
 */
export const listarEmailsDaJornada = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { getJourneyConfigDb } = await import("@/lib/cs/cs-core.server");
    const cfg = await getJourneyConfigDb(context.supabase);
    return {
      modo: cfg.modo,
      assinatura: cfg.assinatura,
      emails: cfg.emails
        .filter((e) => e.ativo)
        .sort((a, b) => a.dia - b.dia)
        .map((e) => ({
          id: e.id,
          dia: e.dia,
          titulo: e.titulo,
          assunto: e.assunto,
          paraQuem: e.para_quem,
          corpo: e.corpo,
        })),
    };
  });

/** Apaga um bloco do playbook (somente gestão pelas policies). */
export const deleteCsPlaybookBlock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("cs_playbook_blocks").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Cria ou atualiza um bloco do playbook (somente gestão pelas policies). */
export const saveCsPlaybookBlock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid().optional(),
        tipo: z.enum(["gatilho_descricao", "playbook", "oferta", "conteudo_contato"]),
        titulo: z.string().min(2),
        corpo: z.string().min(2),
        cor: z.enum(["geral", "verde", "amarelo", "vermelho"]).default("geral"),
        ordem: z.number().int().min(0).default(0),
        ativo: z.boolean().default(true),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("cs_playbook_blocks").upsert({
      ...(data.id ? { id: data.id } : {}),
      tipo: data.tipo,
      titulo: data.titulo,
      corpo: data.corpo,
      cor: data.cor,
      ordem: data.ordem,
      ativo: data.ativo,
    } as never);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
