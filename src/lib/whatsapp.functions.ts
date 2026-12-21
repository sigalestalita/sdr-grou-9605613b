import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { nomeDaConversa } from "@/lib/whatsapp/nome-da-conversa";
import {
  juntarAntesDoCursor,
  LIMITE_DE_MENSAGENS,
  paginaCronologica,
} from "@/lib/whatsapp/pagina-de-mensagens";

/** Normaliza telefone para E.164 sem '+'. Números BR vindos como DDD+número recebem DDI 55. */
function normPhone(raw: string): string {
  const digits = raw.replace(/\D+/g, "").replace(/^0+/, "");
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) {
    return `55${digits}`;
  }
  return digits;
}

/** Lista conversas (com filtros) — respeita RLS. */
export const listConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        status: z.enum(["all", "open", "pending", "closed"]).optional(),
        assigned: z.enum(["all", "me", "unassigned"]).optional(),
        unread: z.boolean().optional(),
        search: z.string().optional(),
        /** Número: "todos" ou o id da conta. Vazio = a conta da própria pessoa. */
        accountId: z.string().optional(),
        /** Caixa: sdr (padrão) ou cs. É o que separa as duas áreas na mesma tabela. */
        area: z.enum(["sdr", "cs"]).optional(),
        /**
         * Atendimento humano de uma pessoa: conversas aguardando por ela
         * (pendentes e dela), as que passaram por ela como humana (escreveu ou
         * assumiu), ou as duas. Exige `pessoaId`.
         */
        humano: z.enum(["aguardando", "passou", "ambos"]).optional(),
        pessoaId: z.string().uuid().optional(),
        /**
         * Conversa aberta por link (?c=): entra na lista mesmo fora das 300 mais
         * recentes do número, para o link sempre abrir a conversa.
         */
        incluir: z.string().uuid().optional(),
      })
      .optional()
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const novaConsulta = () =>
      supabase
        .from("whatsapp_conversations")
        .select(
          "*, leads:lead_id(id,name,company_name,email,phone,priority,stage_id,assigned_to,lead_type,company_size), contato:contact_id(name,phone,phone_key)",
        )
        .order("last_message_at", { ascending: false, nullsFirst: false });
    // Os filtros viram funções para a mesma consulta poder rodar em lotes de ids
    // (filtro de atendimento humano) sem acumular condições.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const filtros: Array<(x: any) => any> = [];
    /*
     * A caixa do SDR não mostra conversa de cliente, e a do CS não mostra lead.
     * Sem isso a transferência não significaria nada: a conversa mudaria de
     * dono e continuaria aparecendo nos dois lugares.
     */
    const { temColunaArea } = await import("./whatsapp/area-da-conversa");
    const separaAreas = await temColunaArea(supabase);
    if (separaAreas) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      filtros.push((x) => x.eq("area", data?.area ?? "sdr"));
    } else if ((data?.area ?? "sdr") === "cs") {
      /*
       * Sem a coluna não existe caixa do CS. Devolver tudo aqui mostraria as
       * conversas de lead dentro do CS, que é pior do que mostrar nada.
       */
      return {
        conversations: [],
        profiles: [],
        windows: {},
        contas: [],
        padraoTodos: false,
      };
    }
    if (data?.status && data.status !== "all") {
      const st = data.status;
      filtros.push((x) => x.eq("status", st));
    }
    if (data?.assigned === "me") filtros.push((x) => x.eq("assigned_user_id", userId));
    if (data?.assigned === "unassigned") filtros.push((x) => x.is("assigned_user_id", null));
    if (data?.unread) filtros.push((x) => x.gt("unread_count", 0));
    /*
     * Filtro por número.
     *
     * Com a coexistência cada SDR tem o próprio número espelhado, e sem isso a
     * caixa de entrada vira a mistura das conversas de todo mundo. Sem valor
     * escolhido, mostra o número da própria pessoa; quem não é dono de número
     * nenhum continua vendo tudo, que é o caso da gestão.
     */
    const { data: minhasContas } = await supabase
      .from("whatsapp_accounts")
      .select("id, label, phone_number, owner_user_id, espelhada");
    const contas = (minhasContas ?? []) as Array<{
      id: string;
      label: string | null;
      phone_number: string;
      owner_user_id: string | null;
      espelhada: boolean | null;
    }>;
    // Número pessoal (coexistência): a IA não responde lá; quem atende é o dono.
    const espelhadas = new Set(contas.filter((c) => c.espelhada).map((c) => c.id));
    const { lerConfigIaCs } = await import("./cs-ai.functions");
    const cfgCs = await lerConfigIaCs(supabase);
    const iaCsLigada = cfgCs.enabled && cfgCs.autoReplyEnabled;
    const minhas = contas.filter((c) => c.owner_user_id === userId).map((c) => c.id);
    if (data?.accountId && data.accountId !== "todos") {
      const conta = data.accountId;
      filtros.push((x) => x.eq("account_id", conta));
    } else if (!data?.accountId && minhas.length > 0) {
      filtros.push((x) => x.in("account_id", minhas));
    }

    const aplicar = <T>(x: T): T => filtros.reduce((acc, f) => f(acc), x);
    let rows: Array<
      Awaited<ReturnType<typeof novaConsulta>>["data"] extends Array<infer R> | null ? R : never
    > = [];
    // Filtro de atendimento humano: só para a lista de e-mails (src/lib/uso.ts).
    let filtroHumano = false;
    if (data?.humano && data.pessoaId) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { podeVerFiltroHumanoWhatsapp } = await import("@/lib/uso");
      const { data: eu } = await supabaseAdmin.auth.admin.getUserById(userId);
      filtroHumano = podeVerFiltroHumanoWhatsapp(eu.user?.email);
    }
    if (filtroHumano && data?.humano && data.pessoaId) {
      const { conversasDaPessoa } = await import("./whatsapp/conversas-da-pessoa.server");
      const ids = [...(await conversasDaPessoa(supabase, data.pessoaId, data.humano))];
      for (let i = 0; i < ids.length; i += 100) {
        const { data: lote, error } = await aplicar(novaConsulta()).in("id", ids.slice(i, i + 100));
        if (error) throw new Error(error.message);
        rows.push(...((lote ?? []) as typeof rows));
      }
      rows.sort((a, b) =>
        String((b as { last_message_at?: string | null }).last_message_at ?? "").localeCompare(
          String((a as { last_message_at?: string | null }).last_message_at ?? ""),
        ),
      );
    } else {
      const { data: lote, error } = await aplicar(novaConsulta()).limit(300);
      if (error) throw new Error(error.message);
      rows = (lote ?? []) as typeof rows;
    }
    // A regra de acesso continua valendo: a consulta é a mesma, com o cliente da pessoa.
    if (data?.incluir && !rows.some((r) => (r as { id: string }).id === data.incluir)) {
      const { data: extra } = await novaConsulta().eq("id", data.incluir).limit(1);
      if (extra?.length) rows.push(...(extra as typeof rows));
    }
    let result = rows;
    /*
     * Lead oculto (base do RD, lista de evento com "não criar lead") some pela
     * regra de acesso, mas a conversa dele aparece: sem isso a caixa mostra
     * "Sem nome". Quem vê a conversa pode ver o nome de com quem fala.
     */
    const semLead = result.filter((r) => r.lead_id && !r.leads).map((r) => r.lead_id as string);
    if (semLead.length > 0) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: ocultos } = await supabaseAdmin
        .from("leads")
        .select(
          "id,name,company_name,email,phone,priority,stage_id,assigned_to,lead_type,company_size",
        )
        .in("id", [...new Set(semLead)]);
      const porId = new Map((ocultos ?? []).map((l) => [l.id, l]));
      result = result.map((r) =>
        r.lead_id && !r.leads && porId.has(r.lead_id)
          ? ({ ...r, leads: porId.get(r.lead_id) } as typeof r)
          : r,
      );
    }
    if (data?.search) {
      const s = data.search.toLowerCase();
      const digitos = s.replace(/\D+/g, "");
      result = result.filter((r) => {
        const lead = r.leads as { name?: string | null; company_name?: string | null } | null;
        const contato = (r as { contato?: { name?: string | null; phone?: string | null } | null })
          .contato;
        return (
          lead?.name?.toLowerCase().includes(s) ||
          lead?.company_name?.toLowerCase().includes(s) ||
          contato?.name?.toLowerCase().includes(s) ||
          (digitos.length >= 4 && !!contato?.phone?.includes(digitos)) ||
          r.last_preview?.toLowerCase().includes(s)
        );
      });
    }
    /*
     * Caixa privada: conversa atribuída a quem tem caixa reservada só aparece
     * para a própria pessoa. Fica fora da lista antes de qualquer contagem,
     * senão o número da tela entregaria que existe conversa escondida.
     */
    const { lerCaixasPrivadas, filtrarCaixasPrivadas } = await import("./whatsapp/caixa-privada");
    const privadas = await lerCaixasPrivadas(supabase);
    result = filtrarCaixasPrivadas(result, privadas, userId);

    /*
     * Conversa antiga tem mensagem de SDR e assumed_at vazio, porque marcar
     * quem envia é recente. Sem isso o selo diria "IA atendendo" numa conversa
     * que a pessoa já está tocando.
     */
    const { conversasComHumano } = await import("./whatsapp/conversas-com-humano.server");
    const comHumano = await conversasComHumano(
      supabase,
      result.map((c) => c.id as string),
    );

    const { data: profiles } = await supabase.from("profiles").select("id, full_name, email");

    /*
     * Janela de 24h por conversa, para o SDR ver na lista quais estão prestes a
     * fechar. Só as mensagens das últimas 25h importam: quem não aparece aqui
     * já está com a janela fechada, então nem precisa entrar na consulta.
     */
    const { serviceWindow } = await import("./whatsapp/service-window");
    const desde = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
    const { data: recentes } = await supabase
      .from("whatsapp_messages")
      .select("conversation_id, sender_type, created_at")
      .gte("created_at", desde)
      .order("created_at", { ascending: true })
      .limit(3000);

    const ultimoInbound = new Map<string, string>();
    const ultimoDeTodos = new Map<string, string>();
    for (const m of recentes ?? []) {
      const cid = m.conversation_id as string;
      if (!cid) continue;
      ultimoDeTodos.set(cid, m.sender_type as string);
      if (m.sender_type === "lead") ultimoInbound.set(cid, m.created_at as string);
    }

    const windows: Record<
      string,
      { state: string; label: string; msLeft: number; aguardandoResposta: boolean }
    > = {};
    for (const c of result) {
      const w = serviceWindow(ultimoInbound.get(c.id) ?? null);
      windows[c.id] = {
        state: w.state,
        label: w.label,
        msLeft: w.msLeft,
        // último a falar foi o lead: ninguém respondeu ainda
        aguardandoResposta: ultimoDeTodos.get(c.id) === "lead",
      };
    }

    /*
     * Papel da conversa (Prospect, Cliente, Lead, Interno, Pessoal, Sem
     * vínculo): separa a caixa de quem acumula SDR, executivo e CS. Se a
     * leitura dos vínculos falhar, a caixa abre sem o papel em vez de quebrar.
     */
    let papeis = new Map<string, import("./whatsapp/papel-da-conversa").Papel>();
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { papeisDasConversas } = await import("./whatsapp/papel-da-conversa.server");
      papeis = await papeisDasConversas(
        supabaseAdmin,
        result as unknown as import("./whatsapp/papel-da-conversa.server").ConversaParaPapel[],
      );
    } catch (e) {
      console.error("[whatsapp] papel das conversas", e);
    }

    return {
      conversations: result.map((c) => ({
        ...c,
        papel: papeis.get(c.id as string) ?? null,
        tem_mensagem_humana: comHumano.has(c.id as string),
        // Sem lead (número pessoal), o nome vem do contato do WhatsApp; sem ele, o número.
        nome_exibicao: nomeDaConversa(
          c.leads as { name?: string | null } | null,
          (c as { contato?: { name?: string | null; phone?: string | null } | null }).contato,
        ),
        /*
         * Número pessoal: lead tem a IA do SDR; cliente tem a IA do CS só para
         * suporte (se ligada); o resto (colega, fornecedor) não tem IA.
         */
        ...(() => {
          const pessoal = !!c.account_id && espelhadas.has(c.account_id as string);
          const cliente = !!(c as { client_uid?: string | null }).client_uid;
          return {
            sem_ia: pessoal && !c.lead_id && !(cliente && iaCsLigada),
            so_suporte: pessoal && cliente && iaCsLigada,
          };
        })(),
      })),
      profiles: profiles ?? [],
      windows,
      contas: contas.map((c) => ({
        id: c.id,
        nome: c.label || c.phone_number,
        minha: c.owner_user_id === userId,
      })),
      // Sem número próprio (gestão), o padrão é ver tudo.
      padraoTodos: minhas.length === 0,
    };
  });

/**
 * Promove o contato de uma conversa espelhada a lead.
 *
 * A conversa do número pessoal de trabalho nasce sem lead de propósito — lá
 * escreve muita gente que não é lead. Quando a SDR reconhece que aquele
 * contato é de verdade, este é o caminho: cria o lead, liga a conversa e o
 * contato a ele, e aí sim o pipeline passa a enxergar.
 */
export const promoverConversaALead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        conversationId: z.string().uuid(),
        nome: z.string().min(1).max(200),
        empresa: z.string().max(200).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: conv, error: convErr } = await supabase
      .from("whatsapp_conversations")
      .select("id, lead_id, contact_id, assigned_user_id")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (convErr) throw new Error(convErr.message);
    if (!conv) throw new Error("Conversa não encontrada");
    if (conv.lead_id) throw new Error("Esta conversa já tem lead.");

    const { data: contato } = await supabase
      .from("whatsapp_contacts")
      .select("id, phone, name")
      .eq("id", conv.contact_id ?? "")
      .maybeSingle();
    if (!contato?.phone) throw new Error("Conversa sem telefone — não dá para criar o lead.");

    // Pode já existir lead com esse número, criado por outro caminho.
    const { acharLeadPorTelefone } = await import("./whatsapp/lead-match.server");
    const existente = await acharLeadPorTelefone(supabase, contato.phone);

    let leadId = existente?.id ?? null;
    if (!leadId) {
      const { data: stage } = await supabase
        .from("stages")
        .select("id")
        .eq("slug", "novo")
        .maybeSingle();
      const { data: novo, error } = await supabase
        .from("leads")
        .insert({
          name: data.nome.trim(),
          company_name: data.empresa?.trim() || null,
          phone: contato.phone,
          source: "whatsapp_espelho",
          channel: "whatsapp",
          assigned_to: conv.assigned_user_id ?? userId,
          stage_id: stage?.id ?? null,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      leadId = novo.id;
    }

    await supabase.from("whatsapp_contacts").update({ lead_id: leadId }).eq("id", contato.id);
    const { error: upErr } = await supabase
      .from("whatsapp_conversations")
      .update({ lead_id: leadId })
      .eq("id", conv.id);
    if (upErr) throw new Error(upErr.message);

    await supabase
      .from("whatsapp_messages")
      .update({ lead_id: leadId })
      .is("lead_id", null)
      .eq("conversation_id", conv.id);

    return { ok: true, leadId };
  });

/** Busca/cria conversa para um lead. */
export const getOrCreateConversationForLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ leadId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { ensureLeadRouted } = await import("./lead-routing.server");
    const { data: lead, error: leadErr } = await supabase
      .from("leads")
      .select("id, name, phone, assigned_to")
      .eq("id", data.leadId)
      .maybeSingle();
    if (leadErr) throw new Error(leadErr.message);
    if (!lead) throw new Error("Lead não encontrado");
    if (!lead.phone)
      throw new Error("Lead sem telefone — adicione um número para iniciar a conversa");

    const routedUserId = await ensureLeadRouted({ supabase, leadId: lead.id, actorUserId: userId });

    const { data: existing } = await supabase
      .from("whatsapp_conversations")
      .select("*")
      .eq("lead_id", data.leadId)
      .maybeSingle();
    if (existing) return { conversation: existing };

    // garante contato se houver telefone
    let contactId: string | null = null;
    if (lead.phone) {
      const phone = normPhone(lead.phone);
      // O mesmo número em outro formato já é contato: reaproveita em vez de criar outro.
      const { acharContatoPorTelefone } = await import("./whatsapp/lead-match.server");
      const jaExiste = (await acharContatoPorTelefone(supabase, phone)) as {
        id: string;
        lead_id: string | null;
      } | null;
      if (jaExiste) {
        contactId = jaExiste.id;
        if (!jaExiste.lead_id)
          await supabase
            .from("whatsapp_contacts")
            .update({ lead_id: lead.id })
            .eq("id", jaExiste.id);
      } else {
        const { data: contact } = await supabase
          .from("whatsapp_contacts")
          .upsert({ phone, lead_id: lead.id, name: lead.name }, { onConflict: "phone" })
          .select("id")
          .maybeSingle();
        contactId = contact?.id ?? null;
      }
    }

    // Conversa nova nasce no número da dona do lead, se ela tiver um conectado.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { contaDaDona } = await import("./whatsapp/conta-da-dona.server");
    const daDona = await contaDaDona(supabaseAdmin, lead.assigned_to ?? routedUserId ?? null);
    const { data: account } = daDona
      ? { data: daDona }
      : await supabase.from("whatsapp_accounts").select("id").eq("is_default", true).maybeSingle();

    const { data: created, error } = await supabase
      .from("whatsapp_conversations")
      .insert({
        lead_id: lead.id,
        contact_id: contactId,
        account_id: account?.id ?? null,
        assigned_user_id: lead.assigned_to ?? routedUserId ?? userId,
        status: "open",
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return { conversation: created };
  });

/** Apenas busca a conversa existente do lead (sem criar). */
export const findConversationForLead = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ leadId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: existing, error } = await supabase
      .from("whatsapp_conversations")
      .select("*")
      .eq("lead_id", data.leadId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { conversation: existing ?? null };
  });

type MensagemWa = Database["public"]["Tables"]["whatsapp_messages"]["Row"];

async function mensagensMaisRecentes(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  conversationId: string,
  limite: number,
  antes?: string,
  antesId?: string,
): Promise<MensagemWa[]> {
  if (!antes || !antesId) {
    const { data: rows, error } = await supabase
      .from("whatsapp_messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limite + 1);
    if (error) throw new Error(error.message);
    return (rows ?? []) as MensagemWa[];
  }

  // Mesmo segundo (histórico espelhado) e id menor: o instante sozinho empataria.
  const mesmo = await supabase
    .from("whatsapp_messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .eq("created_at", antes)
    .lt("id", antesId)
    .order("id", { ascending: false })
    .limit(limite + 1);
  if (mesmo.error) throw new Error(mesmo.error.message);
  const noMesmoInstante = (mesmo.data ?? []) as MensagemWa[];
  if (noMesmoInstante.length > limite) return noMesmoInstante;

  const antigas = await supabase
    .from("whatsapp_messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .lt("created_at", antes)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limite - noMesmoInstante.length + 1);
  if (antigas.error) throw new Error(antigas.error.message);
  return juntarAntesDoCursor(noMesmoInstante, (antigas.data ?? []) as MensagemWa[], limite);
}

/**
 * Lista mensagens de uma conversa.
 *
 * Sempre as mais recentes. `antes` + `antesId` pedem a página anterior, para
 * o chat não esconder a resposta nova atrás das 500 primeiras.
 */
export const listMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        conversationId: z.string().uuid(),
        antes: z.string().min(1).optional(),
        antesId: z.string().uuid().optional(),
      })
      .refine((v) => (v.antes == null) === (v.antesId == null), {
        message: "O cursor da página anterior precisa de data e id.",
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { renderTemplate } = await import("./whatsapp-templates.functions");
    const limite = LIMITE_DE_MENSAGENS;
    const rows = await mensagensMaisRecentes(
      supabase,
      data.conversationId,
      limite,
      data.antes,
      data.antesId,
    );
    const pagina = paginaCronologica(rows, limite);

    /*
     * Mensagem escondida sai do histórico.
     *
     * Quando a IA manda algo que não deveria, a SDR tira da vista para a
     * conversa não confundir quem for atender. A mensagem continua no banco —
     * ela foi entregue no celular do lead e apagar o registro seria perder o
     * que a pessoa de fato leu.
     */
    const messageRows = pagina.mensagens.filter(
      (row) => ((row.metadata ?? {}) as { oculta_no_crm?: boolean }).oculta_no_crm !== true,
    );
    const templateRows = messageRows.filter((row) => {
      const metadata = (row.metadata ?? {}) as { template_id?: string | null };
      return row.message_type === "template" && !row.body && metadata.template_id;
    });

    let hydratedRows = messageRows;
    if (templateRows.length > 0) {
      const templateIds = [
        ...new Set(
          templateRows
            .map((row) => ((row.metadata ?? {}) as { template_id?: string | null }).template_id)
            .filter(Boolean),
        ),
      ] as string[];
      const leadIds = [
        ...new Set(templateRows.map((row) => row.lead_id).filter(Boolean)),
      ] as string[];

      const [{ data: templates }, { data: leads }] = await Promise.all([
        supabase.from("whatsapp_templates").select("id, body").in("id", templateIds),
        supabase.from("leads").select("id, name, company_name").in("id", leadIds),
      ]);

      const templateMap = new Map((templates ?? []).map((template) => [template.id, template]));
      const leadMap = new Map((leads ?? []).map((lead) => [lead.id, lead]));

      hydratedRows = messageRows.map((row) => {
        const metadata = (row.metadata ?? {}) as {
          template_id?: string | null;
          rendered_body?: string | null;
        };
        if (row.message_type !== "template" || row.body || !metadata.template_id) return row;

        const template = templateMap.get(metadata.template_id);
        const lead = row.lead_id ? leadMap.get(row.lead_id) : null;
        const renderedBody =
          metadata.rendered_body ??
          (template?.body
            ? renderTemplate(template.body, {
                nome: lead?.name ?? "",
                primeiro_nome: (lead?.name ?? "").split(" ")[0] ?? "",
                empresa: lead?.company_name ?? "",
              }).trim()
            : null);

        if (!renderedBody) return row;
        return {
          ...row,
          body: renderedBody,
          metadata: {
            ...metadata,
            rendered_body: renderedBody,
          },
        };
      });
    }

    const rowsWithFreshMediaUrls = await Promise.all(
      hydratedRows.map(async (row) => {
        const metadata = (row.metadata ?? {}) as {
          storage_bucket?: string | null;
          storage_path?: string | null;
        };
        if (metadata.storage_bucket !== "whatsapp-media" || !metadata.storage_path) return row;

        const { data: signed } = await supabase.storage
          .from("whatsapp-media")
          .createSignedUrl(metadata.storage_path, 60 * 60 * 12);

        return signed?.signedUrl ? { ...row, media_url: signed.signedUrl } : row;
      }),
    );

    // quem é o lead — para assinar as mensagens recebidas com o nome dele
    const { data: conv } = await supabase
      .from("whatsapp_conversations")
      .select("lead_id, unread_count, leads:lead_id(id, name, company_name)")
      .eq("id", data.conversationId)
      .maybeSingle();
    let leadRow = (conv?.leads ?? null) as {
      id: string;
      name: string | null;
      company_name: string | null;
    } | null;
    // Lead oculto: a regra de acesso esconde o lead, mas não a conversa.
    if (!leadRow && conv?.lead_id) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: oculto } = await supabaseAdmin
        .from("leads")
        .select("id, name, company_name")
        .eq("id", conv.lead_id)
        .maybeSingle();
      leadRow = oculto ?? null;
    }

    // Janela de 24h: vale a última mensagem do lead na conversa inteira, não só
    // nas 500 carregadas acima.
    const { serviceWindow } = await import("./whatsapp/service-window");
    const { data: lastInbound } = await supabase
      .from("whatsapp_messages")
      .select("created_at")
      .eq("conversation_id", data.conversationId)
      .eq("sender_type", "lead")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    return {
      messages: rowsWithFreshMediaUrls,
      lead: leadRow,
      window: serviceWindow(lastInbound?.created_at ?? null),
      temMais: pagina.temMais,
      antes: pagina.antes,
      naoLidas: conv?.unread_count ?? 0,
    };
  });

/**
 * Zera as não lidas. Só a tela chama, e só com a conversa visível, em foco e
 * no fim — abrir ou buscar a mensagem não é ler.
 */
export const marcarComoLida = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ conversationId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { error } = await supabase
      .from("whatsapp_conversations")
      .update({ unread_count: 0 })
      .eq("id", data.conversationId)
      .gt("unread_count", 0);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Envia mensagem via provider configurado. */
export const sendMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        conversationId: z.string().uuid(),
        body: z.string().min(1).max(4096).optional(),
        mediaUrl: z.string().url().optional(),
        mediaMime: z.string().optional(),
        messageType: z
          .enum(["text", "image", "file", "audio", "video", "template"])
          .default("text"),
        templateName: z.string().optional(),
        templateVariables: z.record(z.string(), z.string()).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: conv, error: convErr } = await supabase
      .from("whatsapp_conversations")
      .select("*, leads:lead_id(id,name,phone)")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (convErr) throw new Error(convErr.message);
    if (!conv) throw new Error("Conversa não encontrada");

    const lead = conv.leads as { id: string; phone: string | null; name: string | null } | null;
    if (!lead?.phone) throw new Error("Lead sem telefone — não dá pra enviar via WhatsApp");

    // 1) cria registro local em "sending"
    const { data: msg, error: msgErr } = await supabase
      .from("whatsapp_messages")
      .insert({
        conversation_id: data.conversationId,
        lead_id: conv.lead_id,
        sender_type: "sdr",
        sender_user_id: userId,
        message_type: data.messageType,
        body: data.body ?? null,
        media_url: data.mediaUrl ?? null,
        media_mime: data.mediaMime ?? null,
        status: "sending",
      })
      .select("*")
      .single();
    if (msgErr) throw new Error(msgErr.message);

    // 2) dispara via provider — admin import dentro do handler (regra de boundary)
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { getProvider } = await import("./whatsapp/provider-registry.server");

      // Responde pelo número em que o lead escreveu (conta-de-resposta.ts).
      const { contasParaResponder } = await import("./whatsapp/conta-de-resposta.server");
      const { ehErroDeJanela } = await import("./whatsapp/conta-de-resposta");
      const contas = await contasParaResponder(supabaseAdmin as never, {
        id: conv.id,
        account_id: conv.account_id,
      });
      if (!contas.length) throw new Error("Nenhuma conta de WhatsApp configurada");

      let result!: Awaited<ReturnType<ReturnType<typeof getProvider>["sendMessage"]>>;
      let usada = contas[0];
      for (const account of contas) {
        usada = account;
        result = await getProvider(account.provider as never).sendMessage({
          account: {
            id: account.id,
            phone_number: account.phone_number as string,
            provider: account.provider as never,
            provider_instance_id: account.provider_instance_id as never,
            provider_base_url: account.provider_base_url as never,
            access_token: account.access_token as never,
            webhook_secret: account.webhook_secret as never,
          },
          to: normPhone(lead.phone),
          type: data.messageType,
          body: data.body,
          mediaUrl: data.mediaUrl,
          mediaMime: data.mediaMime,
          templateName: data.templateName,
          templateVariables: data.templateVariables,
        });
        if (result.status !== "failed" || !ehErroDeJanela(result.error)) break;
      }

      await supabaseAdmin
        .from("whatsapp_messages")
        .update({
          provider_message_id: result.providerMessageId,
          status: result.status === "failed" ? "failed" : "sent",
          error: result.error ?? null,
          sent_at: new Date().toISOString(),
          metadata: { account_id: usada.id } as never,
        })
        .eq("id", msg.id);

      if (result.status === "failed") {
        throw new Error(result.error ?? "Falha ao enviar mensagem pelo WhatsApp");
      }

      await supabaseAdmin
        .from("whatsapp_conversations")
        .update({
          last_message_at: new Date().toISOString(),
          last_preview: data.body?.slice(0, 200) ?? `[${data.messageType}]`,
          status: "open",
          unread_count: 0,
        })
        .eq("id", data.conversationId);
      await marcarComoAssumida(supabaseAdmin, data.conversationId, userId);

      return { ok: true, messageId: msg.id, providerMessageId: result.providerMessageId };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Falha desconhecida";
      await supabase
        .from("whatsapp_messages")
        .update({ status: "failed", error: message })
        .eq("id", msg.id);
      throw new Error(message);
    }
  });

/** Cria signed URL para arquivo já enviado ao bucket whatsapp-media e dispara como mensagem. */
/**
 * Envia um template aprovado (HSM) na conversa — é o que funciona quando a
 * janela de 24h fechou ou o lead nunca respondeu. As variáveis são resolvidas
 * pela posição real do modelo na Meta, igual às automações.
 */
export const sendTemplateToConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ conversationId: z.string().uuid(), templateId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: conv, error: convErr } = await supabase
      .from("whatsapp_conversations")
      .select("id, lead_id, account_id, leads:lead_id(id, name, company_name, phone)")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (convErr) throw new Error(convErr.message);
    if (!conv) throw new Error("Conversa não encontrada");
    const lead = conv.leads as {
      id: string;
      name: string | null;
      company_name: string | null;
      phone: string | null;
    } | null;
    if (!lead?.phone) throw new Error("Lead sem telefone — não dá pra enviar via WhatsApp");

    const { data: tmpl, error: tmplErr } = await supabase
      .from("whatsapp_templates")
      .select("*")
      .eq("id", data.templateId)
      .maybeSingle();
    if (tmplErr) throw new Error(tmplErr.message);
    if (!tmpl) throw new Error("Template não encontrado");
    if (tmpl.status !== "approved") {
      throw new Error("Só dá para enviar template aprovado pela Meta");
    }
    const providerName = tmpl.provider_template_name ?? tmpl.name;
    if (!providerName) throw new Error("Template sem nome registrado na Meta");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getProvider } = await import("./whatsapp/provider-registry.server");
    const { resolveTemplateSendParams } = await import("./whatsapp/template-send.server");
    const { renderTemplate } = await import("./whatsapp-templates.functions");

    const accountQuery = conv.account_id
      ? supabaseAdmin.from("whatsapp_accounts").select("*").eq("id", conv.account_id).maybeSingle()
      : supabaseAdmin.from("whatsapp_accounts").select("*").eq("is_default", true).maybeSingle();
    const { data: account } = await accountQuery;
    if (!account) throw new Error("Nenhuma conta de WhatsApp configurada");

    // Conversa no número de uma SDR: o template precisa estar aprovado no WABA dela.
    const { templateNaConta } = await import("./whatsapp/templates-por-waba.server");
    const naConta = await templateNaConta(supabaseAdmin, account, tmpl);
    if (!naConta) {
      throw new Error(
        `O template "${providerName}" ainda não está aprovado no WhatsApp de ${account.label || account.phone_number}. ` +
          "Copie em WhatsApp → Contas e aguarde a aprovação da Meta.",
      );
    }

    const {
      headerParams,
      bodyParams,
      headerMedia,
      erro: erroDeMidia,
    } = await resolveTemplateSendParams({
      account: {
        access_token: account.access_token ?? "",
        provider_base_url: account.provider_base_url,
      },
      metaTemplateId: naConta.metaTemplateId,
      storedVariables: tmpl.variables,
      headerMediaUrl: (tmpl as { header_media_url?: string | null }).header_media_url ?? null,
      lead: { name: lead.name, company_name: lead.company_name },
    });
    // Avisa antes de a Meta recusar: o erro dela (#132012) não diz o que fazer.
    if (erroDeMidia) throw new Error(erroDeMidia);

    const renderedBody = tmpl.body
      ? renderTemplate(tmpl.body, {
          nome: lead.name ?? "",
          primeiro_nome: (lead.name ?? "").split(" ")[0] ?? "",
          empresa: lead.company_name ?? "",
        }).trim()
      : null;

    const { data: msg, error: msgErr } = await supabase
      .from("whatsapp_messages")
      .insert({
        conversation_id: data.conversationId,
        lead_id: conv.lead_id,
        sender_type: "sdr",
        sender_user_id: userId,
        message_type: "template",
        body: renderedBody,
        metadata: {
          source: "inbox_template",
          template_id: tmpl.id,
          template_name: providerName,
          rendered_body: renderedBody,
          account_id: account.id,
        },
        status: "sending",
      })
      .select("id")
      .single();
    if (msgErr) throw new Error(msgErr.message);

    try {
      const provider = getProvider(account.provider);
      const result = await provider.sendMessage({
        account: {
          id: account.id,
          phone_number: account.phone_number,
          provider: account.provider,
          provider_instance_id: account.provider_instance_id,
          provider_base_url: account.provider_base_url,
          access_token: account.access_token,
          webhook_secret: account.webhook_secret,
        },
        to: normPhone(lead.phone),
        type: "template",
        templateName: providerName,
        templateLanguage: tmpl.language ?? "pt_BR",
        templateHeaderParams: headerParams,
        templateHeaderMedia: headerMedia,
        templateParams: bodyParams,
      });

      await supabaseAdmin
        .from("whatsapp_messages")
        .update({
          provider_message_id: result.providerMessageId,
          status: result.status === "failed" ? "failed" : "sent",
          error: result.error ?? null,
          sent_at: new Date().toISOString(),
        })
        .eq("id", msg.id);

      if (result.status === "failed") {
        throw new Error(result.error ?? "Falha ao enviar o template pelo WhatsApp");
      }

      await supabaseAdmin
        .from("whatsapp_conversations")
        .update({
          last_message_at: new Date().toISOString(),
          last_preview: (renderedBody ?? `[${providerName}]`).slice(0, 200),
          status: "open",
          unread_count: 0,
        })
        .eq("id", data.conversationId);
      await marcarComoAssumida(supabaseAdmin, data.conversationId, userId);

      return { ok: true, messageId: msg.id };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Falha desconhecida";
      await supabase
        .from("whatsapp_messages")
        .update({ status: "failed", error: message })
        .eq("id", msg.id);
      throw new Error(message);
    }
  });

export const sendMediaFromStorage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        conversationId: z.string().uuid(),
        storagePath: z.string().min(1),
        mime: z.string().min(1),
        caption: z.string().max(1024).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: conv, error: convErr } = await supabase
      .from("whatsapp_conversations")
      .select("*, leads:lead_id(id,name,phone)")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (convErr) throw new Error(convErr.message);
    if (!conv) throw new Error("Conversa não encontrada");
    const lead = conv.leads as { phone: string | null } | null;
    if (!lead?.phone) throw new Error("Lead sem telefone");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getProvider } = await import("./whatsapp/provider-registry.server");

    // signed URL com validade longa (Meta busca em segundos, mas deixamos 24h por segurança)
    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from("whatsapp-media")
      .createSignedUrl(data.storagePath, 60 * 60 * 24);
    if (signErr || !signed?.signedUrl)
      throw new Error(signErr?.message ?? "Falha ao gerar URL do anexo");

    const messageType: "image" | "video" | "audio" | "file" = data.mime.startsWith("image/")
      ? "image"
      : data.mime.startsWith("video/")
        ? "video"
        : data.mime.startsWith("audio/")
          ? "audio"
          : "file";

    const { data: msg, error: msgErr } = await supabase
      .from("whatsapp_messages")
      .insert({
        conversation_id: data.conversationId,
        lead_id: conv.lead_id,
        sender_type: "sdr",
        sender_user_id: userId,
        message_type: messageType,
        body: data.caption ?? null,
        media_url: signed.signedUrl,
        media_mime: data.mime,
        metadata: {
          storage_bucket: "whatsapp-media",
          storage_path: data.storagePath,
        },
        status: "sending",
      })
      .select("*")
      .single();
    if (msgErr) throw new Error(msgErr.message);

    try {
      const { contasParaResponder } = await import("./whatsapp/conta-de-resposta.server");
      const { ehErroDeJanela } = await import("./whatsapp/conta-de-resposta");
      const contas = await contasParaResponder(supabaseAdmin as never, {
        id: conv.id,
        account_id: conv.account_id,
      });
      if (!contas.length) throw new Error("Nenhuma conta de WhatsApp configurada");

      let result!: Awaited<ReturnType<ReturnType<typeof getProvider>["sendMessage"]>>;
      let usada = contas[0];
      for (const account of contas) {
        usada = account;
        result = await getProvider(account.provider as never).sendMessage({
          account: {
            id: account.id,
            phone_number: account.phone_number as string,
            provider: account.provider as never,
            provider_instance_id: account.provider_instance_id as never,
            provider_base_url: account.provider_base_url as never,
            access_token: account.access_token as never,
            webhook_secret: account.webhook_secret as never,
          },
          to: normPhone(lead.phone),
          type: messageType,
          body: data.caption,
          mediaUrl: signed.signedUrl,
          mediaMime: data.mime,
        });
        if (result.status !== "failed" || !ehErroDeJanela(result.error)) break;
      }

      await supabaseAdmin
        .from("whatsapp_messages")
        .update({
          provider_message_id: result.providerMessageId,
          status: result.status === "failed" ? "failed" : "sent",
          error: result.error ?? null,
          sent_at: new Date().toISOString(),
          metadata: { account_id: usada.id } as never,
        })
        .eq("id", msg.id);

      if (result.status === "failed") {
        throw new Error(result.error ?? "Falha ao enviar anexo pelo WhatsApp");
      }

      await supabaseAdmin
        .from("whatsapp_conversations")
        .update({
          last_message_at: new Date().toISOString(),
          last_preview: data.caption?.slice(0, 200) ?? `[${messageType}]`,
          status: "open",
          unread_count: 0,
        })
        .eq("id", data.conversationId);
      await marcarComoAssumida(supabaseAdmin, data.conversationId, userId);

      return { ok: true, messageId: msg.id };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Falha desconhecida";
      await supabase
        .from("whatsapp_messages")
        .update({ status: "failed", error: message })
        .eq("id", msg.id);
      throw new Error(message);
    }
  });

/** Atribuir conversa a um usuário. */
export const assignConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        conversationId: z.string().uuid(),
        userId: z.string().uuid().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: conversation, error: convError } = await supabase
      .from("whatsapp_conversations")
      .select("id, lead_id, assigned_user_id")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (convError) throw new Error(convError.message);
    if (!conversation) throw new Error("Conversa não encontrada");

    const { error } = await supabase
      .from("whatsapp_conversations")
      .update({ assigned_user_id: data.userId })
      .eq("id", data.conversationId);
    if (error) throw new Error(error.message);

    // Conversa espelhada não tem lead: transfere só o atendimento.
    if (conversation.lead_id) {
      const leadId = conversation.lead_id;
      const { error: leadError } = await supabase
        .from("leads")
        .update({ assigned_to: data.userId, last_action_at: new Date().toISOString() })
        .eq("id", leadId);
      if (leadError) throw new Error(leadError.message);

      await supabase.from("lead_interactions").insert({
        lead_id: leadId,
        author_id: userId,
        type: "routing",
        content: data.userId
          ? "Conversa transferida para outra SDR."
          : "Conversa enviada para fila geral.",
        metadata: {
          previous_assignee_user_id: conversation.assigned_user_id,
          assignee_user_id: data.userId,
          source: "whatsapp_inbox",
        },
      });
    }

    return { ok: true };
  });

/** Assume manualmente a conversa e derruba novos handoffs automáticos. */
export const assumeConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        conversationId: z.string().uuid(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const assumedAt = new Date().toISOString();

    const { data: conversation, error: convError } = await supabase
      .from("whatsapp_conversations")
      .select("id, lead_id, assigned_user_id, assumed_by_user_id, assumed_at")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (convError) throw new Error(convError.message);
    if (!conversation) throw new Error("Conversa não encontrada");

    const { error } = await supabase
      .from("whatsapp_conversations")
      .update({
        assigned_user_id: userId,
        status: "open",
        assumed_by_user_id: userId,
        assumed_at: assumedAt,
      })
      .eq("id", data.conversationId);
    if (error) throw new Error(error.message);

    if (conversation.lead_id) {
      const leadId = conversation.lead_id;
      const { error: leadError } = await supabase
        .from("leads")
        .update({ assigned_to: userId, last_action_at: assumedAt })
        .eq("id", leadId);
      if (leadError) throw new Error(leadError.message);

      await supabase.from("lead_interactions").insert({
        lead_id: leadId,
        author_id: userId,
        type: "routing",
        content: "Conversa assumida manualmente por uma SDR.",
        metadata: {
          previous_assignee_user_id: conversation.assigned_user_id,
          assignee_user_id: userId,
          assumed_by_user_id: userId,
          assumed_at: assumedAt,
          source: "whatsapp_manual_assume",
        },
      });

      // Assumir é a primeira abordagem humana: o card sai de "Novo lead" ou
      // "Em qualificação" e vai para "Em contato", como na passagem da IA.
      const { moverEtapaDoLead } = await import("./whatsapp/automations-engine.server");
      await moverEtapaDoLead(leadId, "em_contato");
    }

    return { ok: true, assumedAt };
  });

/*
 * Escrever é assumir.
 *
 * A conversa podia ficar com assumed_at vazio enquanto a SDR já respondia, e
 * aí nada distinguia "a IA está atendendo" de "a pessoa está atendendo" — nem
 * na tela, nem na trava que cala a IA. Quem escreve primeiro fica com ela; as
 * mensagens seguintes não trocam o dono.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function marcarComoAssumida(db: any, conversationId: string, userId: string) {
  await db
    .from("whatsapp_conversations")
    .update({ assumed_by_user_id: userId, assumed_at: new Date().toISOString() })
    .eq("id", conversationId)
    .is("assumed_at", null);
  // Escrever também move o card para "Em contato" (só para frente): antes a
  // conversa ficava "Com humano" e o card parado em "Novo lead".
  const { data: conversa } = await db
    .from("whatsapp_conversations")
    .select("lead_id")
    .eq("id", conversationId)
    .maybeSingle();
  if (conversa?.lead_id) {
    const { moverEtapaDoLead } = await import("./whatsapp/automations-engine.server");
    await moverEtapaDoLead(conversa.lead_id as string, "em_contato");
  }
}

/**
 * Tira uma mensagem do histórico do CRM, ou traz de volta.
 *
 * Não apaga do WhatsApp: a API da Meta não tem exclusão, e a mensagem já está
 * no celular de quem recebeu. Aqui é só a vista da SDR que fica limpa, e o
 * registro segue no banco para quem precisar auditar.
 */
export const ocultarMensagemNoCrm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ messageId: z.string().uuid(), oculta: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: atual, error: erroLeitura } = await supabase
      .from("whatsapp_messages")
      .select("id, metadata, sender_type")
      .eq("id", data.messageId)
      .maybeSingle();
    if (erroLeitura) throw new Error(erroLeitura.message);
    if (!atual) throw new Error("Mensagem não encontrada");
    // Mensagem do lead nunca some: é o que ele disse, e some contexto sem isso.
    if (atual.sender_type === "lead") {
      throw new Error("Mensagem do lead não pode ser escondida.");
    }

    const anterior = (atual.metadata ?? {}) as Record<string, unknown>;
    const { error } = await supabase
      .from("whatsapp_messages")
      .update({
        metadata: {
          ...anterior,
          oculta_no_crm: data.oculta,
          oculta_por: data.oculta ? userId : null,
          oculta_em: data.oculta ? new Date().toISOString() : null,
        } as never,
      })
      .eq("id", data.messageId);
    if (error) throw new Error(error.message);
    return { ok: true, oculta: data.oculta };
  });

/** Muda status (open/pending/closed). */
export const setConversationStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        conversationId: z.string().uuid(),
        status: z.enum(["open", "pending", "closed"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { error } = await supabase
      .from("whatsapp_conversations")
      .update({ status: data.status })
      .eq("id", data.conversationId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Marca à mão o papel da conversa (Lead, Prospect, Cliente, Interno, Pessoal)
 * ou volta para o automático (null). A marca manual sempre vence a regra.
 */
export const marcarPapelDaConversa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        conversationId: z.string().uuid(),
        papel: z.enum(["lead", "prospect", "cs", "interno", "pessoal"]).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    // Pelo cliente da pessoa: só marca quem pode ver e mexer na conversa.
    const { data: feito, error } = await supabase
      .from("whatsapp_conversations")
      .update({ papel_manual: data.papel })
      .eq("id", data.conversationId)
      .select("id");
    if (error) throw new Error(error.message);
    if (!feito?.length) throw new Error("Sem permissão para marcar esta conversa.");
    return { ok: true };
  });

/** Busca/cria conversa por telefone para teste manual. */
export const getOrCreateConversationForPhone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        phone: z.string().min(8).max(30),
        name: z.string().max(200).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const phone = normPhone(data.phone);

    let contactId: string | null = null;
    let leadId: string | null = null;

    // Pela chave do número: "5551999…", "555199…" e "51999…" são a mesma pessoa.
    const { acharContatoPorTelefone } = await import("./whatsapp/lead-match.server");
    const existingContact = (await acharContatoPorTelefone(supabase, phone)) as {
      id: string;
      lead_id: string | null;
    } | null;

    if (existingContact) {
      contactId = existingContact.id;
      leadId = existingContact.lead_id ?? null;
    }

    if (!leadId) {
      const { acharLeadPorTelefone } = await import("@/lib/whatsapp/lead-match.server");
      const existingLead = await acharLeadPorTelefone(supabase, phone);
      if (existingLead) leadId = existingLead.id;
    }

    if (!leadId) {
      const { data: stage } = await supabase
        .from("stages")
        .select("id")
        .eq("slug", "novo")
        .maybeSingle();

      const { data: createdLead, error: leadCreateErr } = await supabase
        .from("leads")
        .insert({
          name: data.name?.trim() || `Teste WhatsApp ${phone.slice(-4)}`,
          phone,
          source: "whatsapp_ai_test",
          channel: "whatsapp",
          assigned_to: userId,
          stage_id: stage?.id ?? null,
        })
        .select("id")
        .single();
      if (leadCreateErr) throw new Error(leadCreateErr.message);
      leadId = createdLead.id;
    }

    if (!contactId) {
      const { data: createdContact, error: contactCreateErr } = await supabase
        .from("whatsapp_contacts")
        .upsert(
          {
            phone,
            lead_id: leadId,
            name: data.name?.trim() || null,
          },
          { onConflict: "phone" },
        )
        .select("id")
        .single();
      if (contactCreateErr) throw new Error(contactCreateErr.message);
      contactId = createdContact.id;
    } else if (leadId) {
      await supabase.from("whatsapp_contacts").update({ lead_id: leadId }).eq("id", contactId);
    }

    const { data: existingConversation, error: convLookupErr } = await supabase
      .from("whatsapp_conversations")
      .select("*")
      .eq("lead_id", leadId)
      .maybeSingle();
    if (convLookupErr) throw new Error(convLookupErr.message);
    if (existingConversation) return { conversation: existingConversation, leadId };

    const { data: account } = await supabase
      .from("whatsapp_accounts")
      .select("id")
      .eq("is_default", true)
      .maybeSingle();

    const { data: createdConversation, error: convCreateErr } = await supabase
      .from("whatsapp_conversations")
      .insert({
        lead_id: leadId,
        contact_id: contactId,
        account_id: account?.id ?? null,
        assigned_user_id: userId,
        status: "open",
      })
      .select("*")
      .single();
    if (convCreateErr) throw new Error(convCreateErr.message);

    return { conversation: createdConversation, leadId };
  });

/** Lista perfis (p/ atribuição). */
export const listProfilesForAssignment = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .order("full_name");
    if (error) throw new Error(error.message);
    return { profiles: data ?? [] };
  });

/*
 * Reagir a uma mensagem do cliente pelo Compass, como no celular. A reação sai
 * pela conta da conversa e fica no balão (metadata.reacoes, lado "time").
 * Emoji vazio tira a reação.
 */
export const reagirMensagem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        messageId: z.string().uuid(),
        emoji: z.string().max(16),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // Lê com o login de quem reage: só reage quem enxerga a mensagem.
    const { data: msg, error } = await context.supabase
      .from("whatsapp_messages")
      .select("id, provider_message_id, conversation_id")
      .eq("id", data.messageId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const m = msg as {
      id: string;
      provider_message_id: string | null;
      conversation_id: string;
    } | null;
    if (!m?.provider_message_id)
      throw new Error("Esta mensagem não tem id do WhatsApp para reagir");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: conv } = await supabaseAdmin
      .from("whatsapp_conversations")
      .select("account_id, leads:lead_id(phone), contato:contact_id(phone)")
      .eq("id", m.conversation_id)
      .maybeSingle();
    const c = conv as {
      account_id: string | null;
      leads: { phone: string | null } | null;
      contato: { phone: string | null } | null;
    } | null;
    const telefone = c?.contato?.phone ?? c?.leads?.phone ?? null;
    if (!c?.account_id || !telefone) throw new Error("Conversa sem número para reagir");
    const { data: account } = await supabaseAdmin
      .from("whatsapp_accounts")
      .select("*")
      .eq("id", c.account_id)
      .maybeSingle();
    if (!account) throw new Error("Conta de WhatsApp não encontrada");
    const { getProvider } = await import("./whatsapp/provider-registry.server");
    const r = await getProvider(account.provider).sendMessage({
      account: {
        id: account.id,
        phone_number: account.phone_number,
        provider: account.provider,
        provider_instance_id: account.provider_instance_id,
        provider_base_url: account.provider_base_url,
        access_token: account.access_token,
        webhook_secret: account.webhook_secret,
      },
      to: normPhone(telefone),
      type: "reaction",
      reactionTo: m.provider_message_id,
      body: data.emoji,
    });
    if (r.status === "failed") throw new Error(r.error ?? "O WhatsApp recusou a reação");
    const { aplicarAcaoEmMensagem } = await import("./whatsapp/acoes-em-mensagem.server");
    await aplicarAcaoEmMensagem(
      supabaseAdmin,
      { tipo: "reacao", alvo: m.provider_message_id, emoji: data.emoji },
      "time",
      new Date().toISOString(),
    );
    return { ok: true };
  });
