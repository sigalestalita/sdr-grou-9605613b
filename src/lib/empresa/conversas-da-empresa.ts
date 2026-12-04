import { phoneKey } from "@/lib/whatsapp/phone";

/*
 * Quais conversas de WhatsApp são de uma empresa (todas as contas da Grou):
 *  - ligadas ao cliente (whatsapp_conversations.client_uid = companies.uid);
 *  - com um lead da empresa (leads.company_id), em lotes de 150;
 *  - ou cujo contato do WhatsApp tem a phone_key de alguém da empresa
 *    (contatos do CRM, do CS ou telefone dos leads).
 * Usado pela aba WhatsApp da ficha (empresa-whatsapp.functions.ts) e pela
 * linha do tempo do cliente (getCsClient). Roda com o cliente que receber:
 * com a sessão, a RLS decide o que a pessoa vê.
 */
export async function conversasDaEmpresa(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  data: { companyId?: string | null; clientUid?: string | null },
) {
  const { data: empresa } = await db
    .from("companies")
    .select("id, uid, nome")
    .eq(data.companyId ? "id" : "uid", data.companyId ?? data.clientUid ?? "")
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
  return { companyId, uid, ids, pessoaPorChave };
}
