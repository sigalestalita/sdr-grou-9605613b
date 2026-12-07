import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type CadenceTaskRow = {
  id: string;
  clientUid: string;
  weekStart: string;
  weekday: number;
  ownerId: string | null;
  title: string;
  urgency: string;
  color: string;
  done: boolean;
  doneAt: string | null;
  notes: string | null;
  /** Canal planejado; e-mail/WhatsApp só concluem pelo registro do canal. */
  channel: string | null;
  doneVia: "evidencia" | "manual" | "gestor" | null;
};

/** Tarefas de cadência (checklist do kanban semanal) de uma semana. */
export const listCadenceTasks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ weekStart: z.string().min(8) }).parse(d))
  .handler(async ({ data, context }): Promise<CadenceTaskRow[]> => {
    const { data: rows, error } = await context.supabase
      .from("cs_cadence_tasks")
      .select(
        "id, client_uid, week_start, weekday, owner_id, title, urgency, color, done, done_at, notes, channel, done_via",
      )
      .eq("week_start", data.weekStart);
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r) => ({
      id: r.id as string,
      clientUid: r.client_uid as string,
      weekStart: r.week_start as string,
      weekday: Number(r.weekday ?? 1),
      ownerId: (r.owner_id as string) ?? null,
      title: (r.title as string) ?? "",
      urgency: (r.urgency as string) ?? "normal",
      color: (r.color as string) ?? "sem_dado",
      done: Boolean(r.done),
      doneAt: (r.done_at as string) ?? null,
      notes: (r.notes as string) ?? null,
      channel: (r.channel as string) ?? null,
      doneVia: (r.done_via as "evidencia" | "manual" | "gestor" | null) ?? null,
    }));
  });

/** Cria/atualiza a tarefa da semana de um cliente (dia planejado, conclusão, notas). */
export const upsertCadenceTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clientUid: z.string().min(1),
        weekStart: z.string().min(8),
        weekday: z.number().int().min(1).max(5).optional(),
        ownerId: z.string().uuid().nullable().optional(),
        title: z.string().optional(),
        urgency: z.string().optional(),
        color: z.string().optional(),
        done: z.boolean().optional(),
        notes: z.string().nullable().optional(),
        channel: z.enum(["email", "whatsapp", "ligacao", "reuniao", "outro"]).nullable().optional(),
        /** Gestão concluindo ação de canal com justificativa em notes. */
        asManager: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const patch: Record<string, unknown> = {
      client_uid: data.clientUid,
      week_start: data.weekStart,
      created_by: context.userId,
    };
    if (data.weekday !== undefined) patch["weekday"] = data.weekday;
    if (data.ownerId !== undefined) patch["owner_id"] = data.ownerId;
    if (data.title !== undefined) patch["title"] = data.title;
    if (data.urgency !== undefined) patch["urgency"] = data.urgency;
    if (data.color !== undefined) patch["color"] = data.color;
    if (data.notes !== undefined) patch["notes"] = data.notes;
    if (data.channel !== undefined) patch["channel"] = data.channel;
    if (data.done !== undefined) {
      patch["done"] = data.done;
      patch["done_at"] = data.done ? new Date().toISOString() : null;
      patch["done_by"] = data.done ? context.userId : null;
      patch["done_via"] = data.done ? (data.asManager ? "gestor" : "manual") : null;
    }

    const { error } = await context.supabase
      .from("cs_cadence_tasks")
      .upsert(patch as never, { onConflict: "client_uid,week_start" });
    // O trigger cs_cadence_guard_manual recusa check manual em ação de e-mail/WhatsApp.
    if (error) throw new Error(error.message.replace(/^.*?(Tarefa de|Ação de)/, "$1"));

    // Concluir a ação também registra o contato na timeline do cliente.
    if (data.done) {
      /*
       * O check é contato feito: a cadência conta a partir dele. Antes só
       * e-mail/WhatsApp/reunião registrados atualizavam o último contato, e o
       * cliente concluído voltava ao quadro na semana seguinte (reunião CS
       * 04/12/2026).
       */
      const agora = new Date().toISOString();
      await context.supabase
        .from("cs_clients")
        .update({ last_contact_at: agora } as never)
        .eq("client_uid", data.clientUid)
        .or(`last_contact_at.is.null,last_contact_at.lt.${agora}`);
      await context.supabase.from("cs_timeline_events").insert({
        client_uid: data.clientUid,
        author_id: context.userId,
        event_type: "cadencia",
        title: data.title?.slice(0, 180) || "Ação de cadência concluída",
        description: data.notes ?? null,
        occurred_at: new Date().toISOString(),
        metadata: { source: "cadencia_kanban", week_start: data.weekStart } as never,
      } as never);
    }
    return { ok: true };
  });

/**
 * Fixa a agenda da semana: grava as tarefas que o kanban montou e ainda não
 * estão salvas (8 por dia por analista). Assim a semana não muda de lugar à
 * medida que os atendimentos são feitos, e a conclusão por evidência do canal
 * (e-mail, WhatsApp, reunião) já encontra a tarefa. O que já existe não muda
 * de dia nem de conclusão. Cor, título e urgência de card aberto da semana
 * corrente são atualizados pelo sync da sinaleira e na mescla de fichas —
 * este upsert não regrava, para uma tela aberta com a cor antiga não passar
 * por cima.
 */
export const fixarSemanaCs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        weekStart: z.string().min(8),
        itens: z
          .array(
            z.object({
              clientUid: z.string().min(1),
              weekday: z.number().int().min(1).max(5),
              ownerId: z.string().uuid(),
              title: z.string().max(500),
              urgency: z.string().max(40),
              color: z.string().max(40),
              /** Atendimentos por dia dessa pessoa (agenda de tarefas). */
              cap: z.number().int().min(1).max(50).optional(),
            }),
          )
          .max(2000),
        /**
         * Cards pendentes que já existiam e mudaram de dia (o dia ficou
         * indisponível na agenda de tarefas: feriado, férias, folga).
         */
        mover: z
          .array(
            z.object({ clientUid: z.string().min(1), weekday: z.number().int().min(1).max(5) }),
          )
          .max(2000)
          .default([]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    for (const m of data.mover) {
      await context.supabase
        .from("cs_cadence_tasks")
        .update({ weekday: m.weekday } as never)
        .eq("client_uid", m.clientUid)
        .eq("week_start", data.weekStart)
        .eq("done", false);
    }
    if (data.itens.length === 0) return { gravadas: 0 };
    /*
     * O limite por dia é conferido aqui, contra o que já está gravado — não
     * contra a cópia da tela. Duas pessoas com o quadro aberto (a analista e a
     * gestão) gravavam a semana cada uma com a sua versão e o dia passava de 8;
     * o excesso fazia os cards trocarem de dia a cada atualização.
     */
    const donos = [...new Set(data.itens.map((i) => i.ownerId))];
    const { data: existentes, error: errEx } = await context.supabase
      .from("cs_cadence_tasks")
      .select("client_uid, owner_id, weekday")
      .eq("week_start", data.weekStart)
      .in("owner_id", donos);
    if (errEx) throw new Error(errEx.message);
    /*
     * Card de consultoria que ficou gravado (antes de 04/12/2026 elas entravam
     * no quadro) não aparece mais e não ocupa vaga do dia.
     */
    const uidsGravados = [
      ...new Set(((existentes ?? []) as Array<{ client_uid: string }>).map((e) => e.client_uid)),
    ];
    const consultorias = new Set<string>();
    for (let i = 0; i < uidsGravados.length; i += 200) {
      const lote = uidsGravados.slice(i, i + 200);
      const [cs, emp] = await Promise.all([
        context.supabase
          .from("cs_clients")
          .select("client_uid")
          .in("client_uid", lote)
          .eq("tipo_lead", "consultoria"),
        context.supabase
          .from("companies")
          .select("uid")
          .in("uid", lote)
          .eq("tipo_lead", "consultoria" as never),
      ]);
      for (const r of (cs.data ?? []) as Array<{ client_uid: string }>)
        consultorias.add(r.client_uid);
      for (const r of (emp.data ?? []) as Array<{ uid: string | null }>)
        if (r.uid) consultorias.add(r.uid);
    }
    // Empresa que não é cliente (base não renovada, lead) também não ocupa vaga.
    const { empresasForaDaCarteira } = await import("@/lib/cs/carteira-ativa.server");
    for (const uid of await empresasForaDaCarteira(context.supabase, uidsGravados))
      consultorias.add(uid);
    const jaTem = new Set(
      ((existentes ?? []) as Array<{ client_uid: string }>).map((e) => e.client_uid),
    );
    const ocupado = new Map<string, number>();
    for (const e of (existentes ?? []) as Array<{
      owner_id: string;
      weekday: number;
      client_uid: string;
    }>)
      if (!consultorias.has(e.client_uid))
        ocupado.set(
          `${e.owner_id}:${e.weekday}`,
          (ocupado.get(`${e.owner_id}:${e.weekday}`) ?? 0) + 1,
        );
    const cabem = data.itens.filter((i) => {
      if (jaTem.has(i.clientUid)) return false;
      const k = `${i.ownerId}:${i.weekday}`;
      const n = ocupado.get(k) ?? 0;
      if (n >= (i.cap ?? 8)) return false;
      ocupado.set(k, n + 1);
      jaTem.add(i.clientUid);
      return true;
    });
    if (cabem.length === 0) return { gravadas: 0 };
    const linhas = cabem.map((i) => ({
      client_uid: i.clientUid,
      week_start: data.weekStart,
      weekday: i.weekday,
      owner_id: i.ownerId,
      title: i.title,
      urgency: i.urgency,
      color: i.color,
      created_by: context.userId,
    }));
    const { error } = await context.supabase
      .from("cs_cadence_tasks")
      .upsert(linhas as never, { onConflict: "client_uid,week_start", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return { gravadas: linhas.length };
  });

/**
 * "Registrar contato" no card do Kanban: grava o contato na ficha do cliente
 * (mesmo registro da linha do tempo). Contato por canal (ligação, WhatsApp,
 * e-mail, reunião, presencial) conclui o card da semana; uma observação só
 * fica anotada no card e na ficha, sem concluir — escrever uma nota não é
 * prova de atendimento (reunião CS 04/12/2026).
 */
export const registrarContatoDoCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        clientUid: z.string().min(1),
        weekStart: z.string().min(8),
        canal: z.enum(["ligacao", "whatsapp", "email", "reuniao", "presencial", "observacao"]),
        texto: z.string().max(4000).optional(),
        // O card pode ainda não estar gravado (semana recém-montada).
        weekday: z.number().int().min(1).max(5),
        ownerId: z.string().uuid().nullable().optional(),
        title: z.string().optional(),
        urgency: z.string().optional(),
        color: z.string().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { addCsTimelineEntryNucleo } = await import("@/lib/cs.functions");
    const { CS_CONTACT_TYPE_LABEL } = await import("@/lib/cs-types");
    const texto = data.texto?.trim() || null;
    const ehContato = data.canal !== "observacao";
    await addCsTimelineEntryNucleo(context, {
      clientUid: data.clientUid,
      channel: data.canal,
      title: ehContato
        ? `Contato por ${CS_CONTACT_TYPE_LABEL[data.canal] ?? data.canal} (Kanban)`
        : "Observação (Kanban)",
      description: texto,
      countsAsContact: ehContato,
    });
    const { data: atual } = await context.supabase
      .from("cs_cadence_tasks")
      .select("id, done")
      .eq("client_uid", data.clientUid)
      .eq("week_start", data.weekStart)
      .maybeSingle();
    const patch: Record<string, unknown> = {
      client_uid: data.clientUid,
      week_start: data.weekStart,
    };
    if (!atual) {
      patch["weekday"] = data.weekday;
      patch["owner_id"] = data.ownerId ?? null;
      patch["title"] = data.title ?? "Atendimento de cadência";
      patch["urgency"] = data.urgency ?? "normal";
      patch["color"] = data.color ?? "sem_dado";
      patch["created_by"] = context.userId;
    }
    if (texto) patch["notes"] = texto;
    if (ehContato && !(atual as { done?: boolean } | null)?.done) {
      patch["done"] = true;
      patch["done_at"] = new Date().toISOString();
      patch["done_by"] = context.userId;
      patch["done_via"] = "manual";
    }
    if (Object.keys(patch).length > 2) {
      const { error } = await context.supabase
        .from("cs_cadence_tasks")
        .upsert(patch as never, { onConflict: "client_uid,week_start" });
      if (error) throw new Error(error.message.replace(/^.*?(Tarefa de|Ação de)/, "$1"));
    }
    return { concluiu: ehContato };
  });

/** Contatos do cliente para mandar um modelo do playbook pelo card (analista PDA primeiro). */
export const contatosParaModelo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ clientUid: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("cs_contacts")
      .select("id, nome, email, whatsapp, cargo, analista_pda, ativo_no_cliente")
      .eq("client_uid", data.clientUid);
    if (error) throw new Error(error.message);
    return ((rows ?? []) as Array<Record<string, unknown>>)
      .filter((r) => r.ativo_no_cliente !== false)
      .map((r) => ({
        id: String(r.id),
        nome: (r.nome as string) || "Sem nome",
        email: (r.email as string) || null,
        whatsapp: (r.whatsapp as string) || null,
        cargo: (r.cargo as string) || null,
        analistaPda: r.analista_pda === true,
      }))
      .sort(
        (a, b) => Number(b.analistaPda) - Number(a.analistaPda) || a.nome.localeCompare(b.nome),
      );
  });
