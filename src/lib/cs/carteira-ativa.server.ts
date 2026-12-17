import type { SupabaseClient } from "@supabase/supabase-js";
import { dataDaPlanilha } from "./sinaleira-painel";
import { soComprouForaDoCs } from "./etapa-pela-data";

/** Ciclo de vida da empresa que tira a ficha do CS da carteira de atendimento. */
export const CICLOS_FORA_DA_CARTEIRA = ["inativo", "lead", "oportunidade"] as const;

/**
 * Tipos que não são carteira de atendimento do CS (regra da Talita, 09/12/2026):
 * consultoria (acompanhada na tela Consultorias) e pessoa física. Ficam fora do
 * Kanban e da agenda da semana, mesmo marcadas à mão como cliente.
 */
export const TIPOS_FORA_DA_CARTEIRA = ["consultoria", "pessoa_fisica"] as const;

export function tipoForaDaCarteira(tipo: string | null | undefined): boolean {
  return (TIPOS_FORA_DA_CARTEIRA as readonly string[]).includes(String(tipo ?? ""));
}

export function cicloForaDaCarteira(ciclo: string | null | undefined): boolean {
  return (CICLOS_FORA_DA_CARTEIRA as readonly string[]).includes(String(ciclo ?? ""));
}

/**
 * Renovação vencida e não renovada: a expiração dos créditos na leitura mais
 * recente da Sinaleira daquele cliente já passou. Se a base foi renovada, a
 * data da leitura nova muda para frente e o cliente volta. Sem data (Sicredi,
 * ilimitado, sem Sinaleira): não conta como vencida.
 */
export function renovacaoVencida(
  leituras: Array<{ week_start: string; exp: string | null }>,
  hoje: string,
): boolean {
  const ultima = [...leituras]
    .filter((l) => dataDaPlanilha(l.exp))
    .sort((a, b) => b.week_start.localeCompare(a.week_start))[0];
  const exp = ultima ? dataDaPlanilha(ultima.exp) : null;
  return Boolean(exp && exp < hoje);
}

function hojeEmSaoPaulo(): string {
  return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
}

/**
 * Códigos de cliente (uid) que não são carteira ativa do CS (regra da Talita,
 * 07/12/2026): empresa "inativo" no RD e/ou renovação vencida e não renovada
 * pela data da Sinaleira; lead/oportunidade também ficam de fora, e consultoria
 * e pessoa física (09/12/2026), pela ficha do CS ou pela empresa. A ficha do
 * CS pode seguir ativa por engano; o Kanban e a agenda da semana ignoram essas.
 */
export async function empresasForaDaCarteira(
  supabase: SupabaseClient,
  uids: string[],
  hoje: string = hojeEmSaoPaulo(),
): Promise<Set<string>> {
  return (await carteiraDoCs(supabase, uids, hoje)).fora;
}

/** O que a Sinaleira e as vendas dizem da licença de cada cliente (por uid). */
export type LicencaDoCliente = {
  /** Vencimento dos créditos na leitura mais recente que traz essa data. */
  expCreditos: string | null;
  /** Data da última venda ganha com valor. */
  ultimaVenda: string | null;
};

type VendaGanha = {
  company_id: string;
  closed_at: string | null;
  closed_at_original: string | null;
  produtos_texto: string | null;
  deal_products: Array<{ nome: string | null }> | null;
};

/** Vendas ganhas com valor das empresas, em páginas (a API devolve até 1000 linhas). */
async function vendasGanhas(supabase: SupabaseClient, companyIds: string[]) {
  const lotes: string[][] = [];
  for (let i = 0; i < companyIds.length; i += 40) lotes.push(companyIds.slice(i, i + 40));
  const partes = await Promise.all(
    lotes.map(async (lote) => {
      const out: VendaGanha[] = [];
      for (let de = 0; ; de += 1000) {
        const { data, error } = await supabase
          .from("deals")
          .select("company_id, closed_at, closed_at_original, produtos_texto, deal_products(nome)")
          .in("company_id", lote)
          .eq("status", "won")
          .gt("amount", 0)
          .is("arquivado_em", null)
          .order("id")
          .range(de, de + 999);
        if (error) throw new Error(error.message);
        out.push(...((data ?? []) as unknown as VendaGanha[]));
        if ((data ?? []).length < 1000) break;
      }
      return out;
    }),
  );
  return partes.flat();
}

/** Última renovação perdida de cada empresa (negócio perdido com "renova" no nome). */
async function renovacoesPerdidas(supabase: SupabaseClient, companyIds: string[]) {
  const ultima = new Map<string, string>();
  for (let i = 0; i < companyIds.length; i += 200) {
    const { data, error } = await supabase
      .from("deals")
      .select("company_id, closed_at, closed_at_original")
      .in("company_id", companyIds.slice(i, i + 200))
      .eq("status", "lost")
      .ilike("nome", "%renova%")
      .is("arquivado_em", null)
      .range(0, 999);
    if (error) throw new Error(error.message);
    for (const d of (data ?? []) as Array<{
      company_id: string;
      closed_at: string | null;
      closed_at_original: string | null;
    }>) {
      const dia = (d.closed_at_original ?? d.closed_at ?? "").slice(0, 10);
      if (!dia) continue;
      const antes = ultima.get(d.company_id);
      if (!antes || dia > antes) ultima.set(d.company_id, dia);
    }
  }
  return ultima;
}

/**
 * Só comprou DG, QR ou certificação/capacitação e não tem base no PDA: não é
 * carteira do CS. Com base no PDA fica (cooperativa que usa a base do grupo e
 * só comprou capacitação na própria empresa, por exemplo).
 */
/**
 * Conta PDA vencida (17/12/2026, limpeza pedida pela Marcela): a data de
 * expiração da conta na leitura mais recente da Sinaleira que traz essa data
 * já passou. 2100 = sem prazo. Sem data: não conta.
 */
export function contaPdaVencida(
  leituras: Array<{ week_start: string; expConta?: string | null }>,
  hoje: string,
): boolean {
  const ultima = [...leituras]
    .filter((l) => dataDaPlanilha(l.expConta ?? null))
    .sort((a, b) => b.week_start.localeCompare(a.week_start))[0];
  const exp = ultima ? dataDaPlanilha(ultima.expConta ?? null) : null;
  return Boolean(exp && exp < hoje);
}

/** Cooperativas usam a base do grupo no PDA: a ficha da unidade pode não ter leitura própria. */
export const ehCooperativa = (nome: string | null | undefined) =>
  /sicredi|ailos|unicred|cresol|sicoob|viacredi/i.test(nome ?? "");

/**
 * Sem base no PDA (nenhuma leitura na Sinaleira, mesmo com login escrito na
 * ficha) e sem nenhuma venda ganha com valor no CRM: não é cliente ativo do CS
 * (17/12/2026, limpeza pedida pela Marcela). Cooperativas ficam (base do grupo).
 */
export function semBaseESemVenda(d: {
  temBasePda: boolean;
  temVenda: boolean;
  nome: string | null | undefined;
}): boolean {
  return !d.temBasePda && !d.temVenda && !ehCooperativa(d.nome);
}

/**
 * Leitura da Sinaleira com base de verdade no PDA (17/12/2026, lista da
 * Marcela): a planilha também traz quem não tem base ("Sem Login PDA/baseId
 * vinculado", "Login sem correspondência única na API"), sem base_id. Leitura
 * antiga, de antes da coluna base_id, vale se tiver cor (não "sem dado").
 */
export function leituraComBase(l: {
  baseId?: string | null;
  temChaveBase?: boolean;
  signal?: string | null;
}): boolean {
  if ((l.baseId ?? "").trim()) return true;
  if (l.temChaveBase) return false;
  return !!l.signal && l.signal !== "sem_dado";
}

/**
 * Não renovou (17/12/2026, caso Sonepar): perdeu um negócio de renovação depois
 * da última venda ganha com valor e não aparece com base na Sinaleira nos
 * últimos 45 dias.
 */
export function naoRenovou(d: {
  ultimaVenda: string | null;
  ultimaRenovacaoPerdida: string | null;
  ultimaLeituraComBase: string | null;
  hoje: string;
}): boolean {
  if (!d.ultimaVenda || !d.ultimaRenovacaoPerdida) return false;
  if (d.ultimaRenovacaoPerdida <= d.ultimaVenda) return false;
  const limite = new Date(`${d.hoje}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() - 45);
  const corte = limite.toISOString().slice(0, 10);
  return !d.ultimaLeituraComBase || d.ultimaLeituraComBase < corte;
}

export function foraPorProduto(vendas: string[][], temBasePda: boolean): boolean {
  return !temBasePda && soComprouForaDoCs(vendas);
}

/**
 * Fora da carteira + as datas da licença de cada cliente. Além das regras
 * acima, fica fora quem só comprou DG, QR ou certificação/capacitação e não
 * tem base no PDA (regra da Talita, 16/12/2026). Marcada à mão como cliente
 * continua no quadro.
 */
export async function carteiraDoCs(
  supabase: SupabaseClient,
  uids: string[],
  hoje: string = hojeEmSaoPaulo(),
): Promise<{ fora: Set<string>; licenca: Map<string, LicencaDoCliente> }> {
  const fora = new Set<string>();
  const uidDaEmpresa = new Map<string, string>();
  const cliente = new Set<string>();
  // Marcada à mão como cliente (selo do ciclo de vida): fica, mesmo com a
  // Sinaleira ainda sem a data da renovação nova.
  const manual = new Set<string>();
  const porTipo = new Set<string>();
  // Tem base no PDA: alguma leitura da Sinaleira com base de verdade
  // (leituraComBase). Login escrito na ficha não basta.
  const comBasePda = new Set<string>();
  const ultimaComBase = new Map<string, string>();
  const leituras = new Map<
    string,
    Array<{ week_start: string; exp: string | null; expConta: string | null }>
  >();
  const nomeDaFicha = new Map<string, string | null>();
  const unicos = [...new Set(uids.filter(Boolean))];
  for (let i = 0; i < unicos.length; i += 200) {
    const lote = unicos.slice(i, i + 200);
    // Leituras da Sinaleira em lotes de 40 clientes: a API devolve até 1000 linhas.
    const [emp, fichas, ...sins] = await Promise.all([
      supabase
        .from("companies")
        .select("id, uid, lifecycle, lifecycle_manual, tipo_lead")
        .in("uid", lote)
        .is("absorvido_por", null),
      supabase
        .from("cs_clients")
        .select("client_uid, nome_empresa, tipo_lead, login_pda")
        .in("client_uid", lote),
      ...[0, 40, 80, 120, 160].map((j) =>
        lote.length > j
          ? supabase
              .from("cs_signal_snapshots")
              .select(
                "client_uid, week_start, signal, baseId:metadata->>base_id, statusDados:metadata->>status_dados, exp:metadata->>data_expiracao_creditos, expConta:metadata->>data_expiracao_conta",
              )
              .in("client_uid", lote.slice(j, j + 40))
              .order("week_start", { ascending: false })
              .range(0, 999)
          : Promise.resolve({ data: [], error: null }),
      ),
    ]);
    if (emp.error) throw new Error(emp.error.message);
    if (fichas.error) throw new Error(fichas.error.message);
    for (const f of (fichas.data ?? []) as Array<{
      client_uid: string;
      nome_empresa: string | null;
      tipo_lead: string | null;
      login_pda: string | null;
    }>) {
      nomeDaFicha.set(f.client_uid, f.nome_empresa);
      if (tipoForaDaCarteira(f.tipo_lead)) porTipo.add(f.client_uid);
    }
    const sin = { data: sins.flatMap((r) => (r.data ?? []) as unknown[]) };
    for (const r of sins) if (r.error) throw new Error(r.error.message);
    for (const r of (emp.data ?? []) as Array<{
      id: string;
      uid: string | null;
      lifecycle: string | null;
      lifecycle_manual: string | null;
      tipo_lead: string | null;
    }>) {
      if (!r.uid) continue;
      uidDaEmpresa.set(r.id, r.uid);
      if (tipoForaDaCarteira(r.tipo_lead)) porTipo.add(r.uid);
      if (r.lifecycle_manual === "cliente") manual.add(r.uid);
      if (cicloForaDaCarteira(r.lifecycle)) fora.add(r.uid);
      else cliente.add(r.uid);
    }
    for (const s of (sin.data ?? []) as unknown as Array<{
      client_uid: string;
      week_start: string;
      exp: string | null;
      expConta: string | null;
      signal: string | null;
      baseId: string | null;
      statusDados: string | null;
    }>) {
      const lista = leituras.get(s.client_uid) ?? [];
      lista.push({ week_start: s.week_start, exp: s.exp, expConta: s.expConta });
      leituras.set(s.client_uid, lista);
      if (
        leituraComBase({
          baseId: s.baseId,
          temChaveBase: s.statusDados != null,
          signal: s.signal,
        })
      ) {
        comBasePda.add(s.client_uid);
        const antes = ultimaComBase.get(s.client_uid);
        if (!antes || s.week_start > antes) ultimaComBase.set(s.client_uid, s.week_start);
      }
    }
  }
  // Mesmo código em mais de uma empresa: basta uma ser cliente.
  for (const uid of cliente) fora.delete(uid);
  for (const [uid, lista] of leituras)
    if (renovacaoVencida(lista, hoje) || contaPdaVencida(lista, hoje)) fora.add(uid);

  // Vendas ganhas com valor: a data da última e os itens de cada uma.
  const vendasPorUid = new Map<string, { ultima: string | null; itens: string[][] }>();
  for (const v of await vendasGanhas(supabase, [...uidDaEmpresa.keys()])) {
    const uid = uidDaEmpresa.get(v.company_id);
    if (!uid) continue;
    const atual = vendasPorUid.get(uid) ?? { ultima: null, itens: [] };
    const dia = (v.closed_at_original ?? v.closed_at ?? "").slice(0, 10) || null;
    if (dia && (!atual.ultima || dia > atual.ultima)) atual.ultima = dia;
    const itens = (v.deal_products ?? []).map((i) => (i.nome ?? "").trim()).filter(Boolean);
    // Negócio antigo do RD sem itens: vale o texto de produtos, se houver.
    atual.itens.push(
      itens.length
        ? itens
        : (v.produtos_texto ?? "")
            .split(/[,;|\n]+/)
            .map((t) => t.trim())
            .filter(Boolean),
    );
    vendasPorUid.set(uid, atual);
  }
  for (const uid of unicos)
    if (
      semBaseESemVenda({
        temBasePda: comBasePda.has(uid),
        temVenda: vendasPorUid.has(uid),
        nome: nomeDaFicha.get(uid),
      })
    )
      fora.add(uid);
  // Renovação perdida depois da última venda e sem base recente: não renovou.
  const perdidas = await renovacoesPerdidas(supabase, [...uidDaEmpresa.keys()]);
  for (const [companyId, dia] of perdidas) {
    const uid = uidDaEmpresa.get(companyId);
    if (!uid) continue;
    if (
      naoRenovou({
        ultimaVenda: vendasPorUid.get(uid)?.ultima ?? null,
        ultimaRenovacaoPerdida: dia,
        ultimaLeituraComBase: ultimaComBase.get(uid) ?? null,
        hoje,
      })
    )
      fora.add(uid);
  }
  for (const [uid, v] of vendasPorUid)
    if (foraPorProduto(v.itens, comBasePda.has(uid))) fora.add(uid);

  for (const uid of manual) fora.delete(uid);
  for (const uid of porTipo) fora.add(uid);

  const licenca = new Map<string, LicencaDoCliente>();
  for (const uid of unicos) {
    const ultimaComData = [...(leituras.get(uid) ?? [])]
      .filter((l) => dataDaPlanilha(l.exp))
      .sort((a, b) => b.week_start.localeCompare(a.week_start))[0];
    licenca.set(uid, {
      expCreditos: ultimaComData ? dataDaPlanilha(ultimaComData.exp) : null,
      ultimaVenda: vendasPorUid.get(uid)?.ultima ?? null,
    });
  }
  return { fora, licenca };
}
