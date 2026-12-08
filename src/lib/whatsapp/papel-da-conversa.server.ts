/*
 * Junta, em lote, os fatos que decidem o papel de cada conversa da caixa
 * (ver papel-da-conversa.ts). A caixa recarrega a cada 15 s com até 300
 * conversas: são poucas consultas por lote de ids, nunca uma por conversa.
 *
 * Usa o cliente de serviço só para ler vínculos (lead, empresa, negócio,
 * ficha do CS) e devolve apenas o rótulo do papel; nenhum dado dessas
 * tabelas sai daqui.
 */

import { phoneKey } from "./phone";
import { decidirPapel, type Papel } from "./papel-da-conversa";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Cliente = { from: (tabela: string) => any };

const LOTE = 150;

export type ConversaParaPapel = {
  id: string;
  lead_id?: string | null;
  client_uid?: string | null;
  papel_manual?: string | null;
  contato?: { phone?: string | null; phone_key?: string | null } | null;
};

function lotes<T>(xs: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += LOTE) out.push(xs.slice(i, i + LOTE));
  return out;
}

async function emLotes<R>(
  ids: string[],
  consulta: (lote: string[]) => Promise<{ data: R[] | null; error: { message: string } | null }>,
): Promise<R[]> {
  const unicos = [...new Set(ids.filter(Boolean))];
  const out: R[] = [];
  for (const lote of lotes(unicos)) {
    const { data, error } = await consulta(lote);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
  }
  return out;
}

export async function papeisDasConversas(
  admin: Cliente,
  conversas: ConversaParaPapel[],
): Promise<Map<string, Papel>> {
  const resultado = new Map<string, Papel>();
  if (conversas.length === 0) return resultado;

  const chaveDe = (c: ConversaParaPapel) => c.contato?.phone_key || phoneKey(c.contato?.phone);

  // 1. Leads ligados à conversa e leads com o mesmo número.
  type LeadMin = {
    id: string;
    company_id: string | null;
    contact_id: string | null;
    phone_key: string | null;
  };
  const colunasLead = "id, company_id, contact_id, phone_key";
  const ligados = await emLotes<LeadMin>(
    conversas.map((c) => c.lead_id ?? ""),
    (l) => admin.from("leads").select(colunasLead).in("id", l),
  );
  const chaves = conversas.map((c) => chaveDe(c) ?? "");
  const pelaChave = await emLotes<LeadMin>(chaves, (l) =>
    admin.from("leads").select(colunasLead).in("phone_key", l).limit(2000),
  );
  const leadPorId = new Map(ligados.map((l) => [l.id, l]));
  const leadsPorChave = new Map<string, LeadMin[]>();
  for (const l of pelaChave) {
    if (!l.phone_key) continue;
    leadsPorChave.set(l.phone_key, [...(leadsPorChave.get(l.phone_key) ?? []), l]);
  }

  // 2. Contato do CS com o mesmo número.
  const csContatos = await emLotes<{ phone_key: string | null; client_uid: string | null }>(
    chaves,
    (l) => admin.from("cs_contacts").select("phone_key, client_uid").in("phone_key", l),
  );

  const uidsPorChave = new Map<string, string[]>();
  for (const x of csContatos) {
    if (!x.phone_key || !x.client_uid) continue;
    uidsPorChave.set(x.phone_key, [...(uidsPorChave.get(x.phone_key) ?? []), x.client_uid]);
  }

  // Empresas e contatos (CRM) de cada conversa.
  const empresasDe = new Map<string, Set<string>>();
  const contatosDe = new Map<string, Set<string>>();
  const uidsDe = new Map<string, Set<string>>();
  for (const c of conversas) {
    const emp = new Set<string>();
    const ctt = new Set<string>();
    const uids = new Set<string>();
    const k = chaveDe(c);
    const leads = [
      ...(c.lead_id && leadPorId.has(c.lead_id) ? [leadPorId.get(c.lead_id)!] : []),
      ...(k ? (leadsPorChave.get(k) ?? []) : []),
    ];
    for (const l of leads) {
      if (l.company_id) emp.add(l.company_id);
      if (l.contact_id) ctt.add(l.contact_id);
    }
    if (c.client_uid) uids.add(c.client_uid);
    for (const uid of (k && uidsPorChave.get(k)) || []) uids.add(uid);
    empresasDe.set(c.id, emp);
    contatosDe.set(c.id, ctt);
    uidsDe.set(c.id, uids);
  }
  const todasEmpresas = [...new Set([...empresasDe.values()].flatMap((s) => [...s]))];
  const todosContatos = [...new Set([...contatosDe.values()].flatMap((s) => [...s]))];
  const todosUids = [...new Set([...uidsDe.values()].flatMap((s) => [...s]))];

  // 3. Fichas ativas do CS (pela empresa ou pelo código do cliente).
  type Ficha = { client_uid: string; company_id: string | null };
  const fichasPorEmpresa = await emLotes<Ficha>(todasEmpresas, (l) =>
    admin
      .from("cs_clients")
      .select("client_uid, company_id")
      .in("company_id", l)
      .eq("ativo", true)
      .is("mesclado_em", null),
  );
  const fichasPorUid = await emLotes<Ficha>(todosUids, (l) =>
    admin
      .from("cs_clients")
      .select("client_uid, company_id")
      .in("client_uid", l)
      .eq("ativo", true)
      .is("mesclado_em", null),
  );
  const empresasCliente = new Set(fichasPorEmpresa.map((f) => f.company_id).filter(Boolean));
  const uidsAtivos = new Set(fichasPorUid.map((f) => f.client_uid));

  // 4. Negócios abertos em funil comercial (sem atendimento CS nem carteira).
  const { data: funis } = await admin.from("pipelines").select("id, tipo");
  const naoComercial = new Set(
    ((funis ?? []) as Array<{ id: string; tipo: string | null }>)
      .filter((p) => p.tipo && p.tipo !== "comercial")
      .map((p) => p.id),
  );
  type NegocioMin = {
    company_id: string | null;
    contact_id: string | null;
    pipeline_id: string | null;
  };
  const colunasNegocio = "company_id, contact_id, pipeline_id";
  const negociosEmp = await emLotes<NegocioMin>(todasEmpresas, (l) =>
    admin.from("deals").select(colunasNegocio).eq("status", "open").in("company_id", l),
  );
  const negociosCtt = await emLotes<NegocioMin>(todosContatos, (l) =>
    admin.from("deals").select(colunasNegocio).eq("status", "open").in("contact_id", l),
  );
  const comercial = (n: NegocioMin) => !n.pipeline_id || !naoComercial.has(n.pipeline_id);
  const empresasComNegocio = new Set(
    negociosEmp
      .filter(comercial)
      .map((n) => n.company_id)
      .filter(Boolean),
  );
  const contatosComNegocio = new Set(
    negociosCtt
      .filter(comercial)
      .map((n) => n.contact_id)
      .filter(Boolean),
  );

  // 5. Números do próprio time.
  const { data: contas } = await admin.from("whatsapp_accounts").select("phone_number");
  const doTime = new Set(
    ((contas ?? []) as Array<{ phone_number: string | null }>)
      .map((c) => phoneKey(c.phone_number))
      .filter(Boolean),
  );

  for (const c of conversas) {
    const emp = empresasDe.get(c.id) ?? new Set<string>();
    const ctt = contatosDe.get(c.id) ?? new Set<string>();
    const uids = uidsDe.get(c.id) ?? new Set<string>();
    const k = phoneKey(c.contato?.phone);
    resultado.set(
      c.id,
      decidirPapel({
        manual: c.papel_manual,
        interno: !!k && doTime.has(k),
        negocioAberto:
          [...emp].some((e) => empresasComNegocio.has(e)) ||
          [...ctt].some((x) => contatosComNegocio.has(x)),
        cliente:
          [...uids].some((u) => uidsAtivos.has(u)) || [...emp].some((e) => empresasCliente.has(e)),
        conhecido:
          !!c.lead_id || emp.size > 0 || ctt.size > 0 || leadsPorChave.has(chaveDe(c) ?? ""),
      }),
    );
  }
  return resultado;
}
