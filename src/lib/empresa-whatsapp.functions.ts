import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { phoneKey } from "@/lib/whatsapp/phone";

/*
 * Conversas de WhatsApp de uma empresa, de todos os números da Grou.
 *
 * Uma conversa é da empresa quando:
 *  - está ligada ao cliente (whatsapp_conversations.client_uid = companies.uid);
 *  - é com um lead da empresa (leads.company_id);
 *  - ou o telefone do contato do WhatsApp é de alguém da empresa (contatos do
 *    CRM ou do CS), pela mesma chave de telefone do resto do sistema.
 * Para cada conversa: com quem (contato), por qual número da Grou (e de quem
 * é), quem da Grou escreveu, quantas mensagens e a última. Leitura com a
 * sessão de quem abre (RLS): conversa que a pessoa não pode ver não aparece.
 */

type Linha = Record<string, unknown>;

export const conversasWhatsappDaEmpresa = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ companyId: z.string().uuid().optional(), clientUid: z.string().optional() })
      .refine((v) => v.companyId || v.clientUid, "Informe a empresa")
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabase as any;
    const { data: empresa } = await db
      .from("companies")
      .select("id, uid, nome")
      .eq(data.companyId ? "id" : "uid", data.companyId ?? data.clientUid)
      .maybeSingle();
    const companyId: string | null = empresa?.id ?? data.companyId ?? null;
    const uid: string | null = empresa?.uid ?? data.clientUid ?? null;

    const [leadsR, contatosR, csContatosR] = await Promise.all([
      companyId
        ? db.from("leads").select("id, name, phone").eq("company_id", companyId).limit(2000)
        : { data: [] },
      companyId
        ? db
            .from("contacts")
            .select("id, nome, cargo, telefone, phones")
            .eq("company_id", companyId)
            .limit(2000)
        : { data: [] },
      uid
        ? db.from("cs_contacts").select("nome, cargo, whatsapp").eq("client_uid", uid).limit(2000)
        : { data: [] },
    ]);
    const leads = (leadsR.data ?? []) as Array<{ id: string; name: string; phone: string | null }>;
    // Quem é quem pelo telefone (nome e cargo de quem a empresa cadastrou).
    const pessoaPorChave = new Map<string, { nome: string; cargo: string | null }>();
    const guardar = (tel: string | null | undefined, nome: string, cargo: string | null) => {
      const k = phoneKey(tel);
      if (k && !pessoaPorChave.has(k)) pessoaPorChave.set(k, { nome, cargo });
    };
    for (const c of (contatosR.data ?? []) as Array<{
      nome: string;
      cargo: string | null;
      telefone: string | null;
      phones: string[] | null;
    }>) {
      guardar(c.telefone, c.nome, c.cargo);
      for (const p of c.phones ?? []) guardar(p, c.nome, c.cargo);
    }
    for (const c of (csContatosR.data ?? []) as Array<{
      nome: string;
      cargo: string | null;
      whatsapp: string | null;
    }>)
      guardar(c.whatsapp, c.nome, c.cargo);
    for (const l of leads) guardar(l.phone, l.name, null);

    const chaves = [...pessoaPorChave.keys()];
    const [porCliente, porLead, porTelefone] = await Promise.all([
      uid ? db.from("whatsapp_conversations").select("id").eq("client_uid", uid) : { data: [] },
      // Em lotes: rede grande (Sicredi) tem centenas de leads e a URL estoura.
      (async () => {
        const saida: Array<{ id: string }> = [];
        for (let i = 0; i < leads.length; i += 150) {
          const { data: r } = await db
            .from("whatsapp_conversations")
            .select("id")
            .in(
              "lead_id",
              leads.slice(i, i + 150).map((l) => l.id),
            );
          saida.push(...((r ?? []) as Array<{ id: string }>));
        }
        return { data: saida };
      })(),
      chaves.length
        ? db.from("whatsapp_contacts").select("id").in("phone_key", chaves.slice(0, 300))
        : { data: [] },
    ]);
    const contatoIds = ((porTelefone.data ?? []) as Array<{ id: string }>).map((c) => c.id);
    const doTelefone = { data: [] as Array<{ id: string }> };
    for (let i = 0; i < contatoIds.length; i += 150) {
      const { data: r } = await db
        .from("whatsapp_conversations")
        .select("id")
        .in("contact_id", contatoIds.slice(i, i + 150));
      doTelefone.data.push(...((r ?? []) as Array<{ id: string }>));
    }
    const ids = [
      ...new Set(
        [porCliente.data, porLead.data, doTelefone.data]
          .flatMap((r) => (r ?? []) as Array<{ id: string }>)
          .map((r) => r.id),
      ),
    ];
    if (!ids.length) return { conversas: [] };

    const [convsR, contasR, perfisR] = await Promise.all([
      db
        .from("whatsapp_conversations")
        .select(
          "id, account_id, lead_id, status, last_message_at, last_preview, assigned_user_id, contato:contact_id(name, phone, phone_key), leads:lead_id(name)",
        )
        .in("id", ids.slice(0, 200))
        .order("last_message_at", { ascending: false, nullsFirst: false }),
      db.from("whatsapp_accounts").select("id, label, phone_number, owner_user_id, espelhada"),
      db.from("profiles").select("id, full_name, email"),
    ]);
    if (convsR.error) throw new Error(convsR.error.message);
    const convs = (convsR.data ?? []) as Linha[];
    const contas = new Map(
      ((contasR.data ?? []) as Linha[]).map((a) => [String(a.id), a] as const),
    );
    const nome = new Map(
      ((perfisR.data ?? []) as Linha[]).map(
        (p) => [String(p.id), String(p.full_name || p.email || "—")] as const,
      ),
    );

    // Quem da Grou escreveu e quantas mensagens, por conversa (até 5 mil msgs).
    const stats = new Map<
      string,
      {
        total: number;
        doCliente: number;
        primeira: string | null;
        pessoas: Set<string>;
        ia: boolean;
      }
    >();
    const convIds = convs.map((c) => String(c.id));
    for (let de = 0; de < 5000 && convIds.length; de += 1000) {
      const { data: msgs } = await db
        .from("whatsapp_messages")
        .select("conversation_id, sender_type, sender_user_id, created_at")
        .in("conversation_id", convIds)
        .order("created_at", { ascending: true })
        .range(de, de + 999);
      const lista = (msgs ?? []) as Array<{
        conversation_id: string;
        sender_type: string;
        sender_user_id: string | null;
        created_at: string;
      }>;
      for (const m of lista) {
        const s = stats.get(m.conversation_id) ?? {
          total: 0,
          doCliente: 0,
          primeira: null,
          pessoas: new Set<string>(),
          ia: false,
        };
        s.total++;
        if (m.sender_type === "lead") s.doCliente++;
        if (!s.primeira) s.primeira = m.created_at;
        if (m.sender_type === "sdr" && m.sender_user_id) s.pessoas.add(m.sender_user_id);
        if (m.sender_type === "bot" || m.sender_type === "ai") s.ia = true;
        stats.set(m.conversation_id, s);
      }
      if (lista.length < 1000) break;
    }

    return {
      conversas: convs.map((c) => {
        const contato = c.contato as { name?: string; phone?: string; phone_key?: string } | null;
        const lead = c.leads as { name?: string } | null;
        const conta = contas.get(String(c.account_id));
        const pessoa = pessoaPorChave.get(contato?.phone_key ?? phoneKey(contato?.phone) ?? "");
        const s = stats.get(String(c.id));
        const dono = conta?.owner_user_id ? nome.get(String(conta.owner_user_id)) : null;
        return {
          id: String(c.id),
          contaId: (c.account_id as string | null) ?? null,
          leadId: (c.lead_id as string | null) ?? null,
          contato: {
            nome: pessoa?.nome ?? lead?.name ?? contato?.name ?? contato?.phone ?? "Sem nome",
            cargo: pessoa?.cargo ?? null,
            telefone: contato?.phone ?? null,
          },
          numeroGrou: conta
            ? {
                nome: String(conta.label ?? conta.phone_number ?? "Número"),
                dono: conta.espelhada ? (dono ?? null) : null,
                pessoal: conta.espelhada === true,
              }
            : null,
          pessoasGrou: [...(s?.pessoas ?? [])].map((id) => nome.get(id) ?? "—"),
          comIa: s?.ia ?? false,
          responsavel: c.assigned_user_id ? (nome.get(String(c.assigned_user_id)) ?? null) : null,
          mensagens: s?.total ?? 0,
          doCliente: s?.doCliente ?? 0,
          primeiraEm: s?.primeira ?? null,
          ultimaEm: (c.last_message_at as string | null) ?? null,
          ultimaPrevia: (c.last_preview as string | null) ?? null,
        };
      }),
    };
  });
