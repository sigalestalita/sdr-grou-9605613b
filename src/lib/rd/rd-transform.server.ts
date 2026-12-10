import {
  acharContato,
  chaveDoNovo,
  chavesDoCard,
  indexarContatos,
  lembrarContato,
  type ContatoConhecido,
  type ContatoDoCard,
} from "./contato-do-card";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import fieldMap from "../../../docs/rd-field-map.json";
import { tipoPeloSegmento } from "./tipo-pelo-segmento";
import { faturamentoDoRd } from "./faturamento-rd";
import { rdId, type Json, type RdCustomField } from "./rd-api.server";
import {
  destinoDoFunilRd,
  ehFunilDeAliancas,
  SLUG_FUNIL_ALIANCAS,
  slugDaEtapa,
  viraNegocioNoCompass,
  type DestinoRd,
} from "./funis";
import { notaDaReleitura } from "@/lib/comercial/notas-de-valor";
import { adotarPorEmail, indicePorEmail } from "./contato-por-email";
import { destinoDoRd, type RegistroRd } from "@/lib/mescla/regras";
import { valorUnicoRd } from "./valor-do-negocio";
import {
  deveImportarItens,
  itensDeProdutosRd,
  itensIguais,
  planejarCatalogo,
  resolverItem,
  type LinhaDeItemRd,
  type ProdutoConhecido,
} from "./produtos-rd";

/*
 * Transformação staging → objetos (onda 2).
 *
 * Lê rd_organizations / rd_contacts / rd_deals (espelho cru do RD, mantido
 * pelo sync do Lovable) e projeta em companies / contacts / deals segundo
 * docs/rd-field-map.json. Regras:
 *
 *  - Idempotente: cada objeto guarda o rd_id de origem; rodar de novo só
 *    atualiza. Empresas sem rd_id (vindas do CS) são ligadas por CNPJ,
 *    domínio ou nome normalizado — chaves exatas; o resto vai para a
 *    fila dedupe_candidates, nunca é fundido sozinho.
 *  - Origem por campo: provenance[campo] = 'rd' | 'manual' | …. A
 *    transformação nunca sobrescreve um campo marcado 'manual'.
 *  - O mapeamento é configuração: mudou o JSON, roda de novo.
 */

type MapEntry = {
  rd: string;
  type: string;
  fill: number;
  action: "column" | "merge" | "tag" | "derived" | "history" | "contact" | "drop";
  target?: string;
  values?: Record<string, string>;
  merge_with?: string[];
  note?: string;
  /** Código do campo no RD. Contatos chegam só com custom_field_id, sem rótulo. */
  rd_id?: string;
};
type FieldMap = { organization: MapEntry[]; contact: MapEntry[]; deal: MapEntry[] };
const MAP = fieldMap as unknown as FieldMap;
/** custom_field_id → rótulo, para os campos que o RD devolve sem rótulo. */
const ROTULO_POR_ID = new Map(
  [...MAP.organization, ...MAP.contact, ...MAP.deal]
    .filter((e) => e.rd_id)
    .map((e) => [e.rd_id as string, e.rd]),
);

export interface RdTransformResult {
  companies: {
    total: number;
    created: number;
    updated: number;
    linkedByKey: number;
    /** Clientes de CS (cs_clients) que receberam campos do RD (ex.: tag_uso). */
    csClientsUpdated: number;
  };
  contacts: {
    total: number;
    created: number;
    updated: number;
    semEmpresa: number;
    adotados?: number;
  };
  deals: {
    total: number;
    created: number;
    updated: number;
    wonFromStage: number;
    /** Cards dos funis do SDR: são leads (rd-sync), não negócios. */
    leadsDoSdr: number;
    /** Cards de funis ainda sem destino (não importados). */
    ignorados: number;
    /** Cards de "Gestão da Carteira Comercial" → company_funis. */
    carteira: number;
    /** Empresas em cards abertos dos funis [CS] → carteira do CS (cs_clients). */
    carteiraCs: number;
    /** Dessas, as que ainda não tinham ficha no CS e ganharam uma. */
    fichasCsCriadas: number;
    /** Carteira/CS sem empresa no RD: não há onde pôr. */
    semEmpresa: number;
    /** Etapas do RD que não existiam aqui e foram criadas. */
    etapasCriadas: number;
  };
  products: number;
  dedupe: { company: number; parent: number };
  errors: string[];
  dryRun: boolean;
}

type Row = Record<string, unknown>;
const chunk = <T>(arr: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

type LinhaGravada = LinhaDeItemRd & { ordem: number };

/** Itens já gravados, por negócio, na ordem da ficha. */
async function linhasDeItens(ids: string[]): Promise<Map<string, LinhaGravada[]>> {
  const map = new Map<string, LinhaGravada[]>();
  for (const part of chunk(ids, 50)) {
    for (let from = 0; from < 20000; from += 1000) {
      const { data, error } = await supabaseAdmin
        .from("deal_products")
        .select(
          "deal_id, nome, product_id, quantidade, valor_unitario, desconto_tipo, desconto, recorrencia, total, ordem",
        )
        .in("deal_id", part)
        .order("deal_id")
        .order("ordem")
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as Array<LinhaGravada & { deal_id: string }>;
      for (const r of rows) {
        const list = map.get(r.deal_id) ?? [];
        list.push({
          nome: String(r.nome ?? ""),
          product_id: r.product_id ?? null,
          quantidade: Number(r.quantidade ?? 0),
          valor_unitario: Number(r.valor_unitario ?? 0),
          desconto_tipo: r.desconto_tipo,
          desconto: Number(r.desconto ?? 0),
          recorrencia: r.recorrencia,
          total: Number(r.total ?? 0),
          ordem: Number(r.ordem ?? 0),
        });
        map.set(r.deal_id, list);
      }
      if (rows.length < 1000) break;
    }
  }
  for (const list of map.values()) list.sort((a, b) => a.ordem - b.ordem);
  return map;
}

/** Negócios com ao menos uma proposta feita no Compass (sem rd_proposal_id). */
async function dealsComPropostaCompass(ids: string[]): Promise<Set<string>> {
  const tem = new Set<string>();
  for (const part of chunk(ids, 80)) {
    for (let from = 0; from < 20000; from += 1000) {
      const { data, error } = await supabaseAdmin
        .from("propostas")
        .select("deal_id")
        .in("deal_id", part)
        .is("rd_proposal_id", null)
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as Array<{ deal_id: string }>;
      for (const r of rows) if (r.deal_id) tem.add(r.deal_id);
      if (rows.length < 1000) break;
    }
  }
  return tem;
}
const clean = (s: unknown) =>
  String(s ?? "")
    .replace(/[\u200b-\u200f\ufeff]/g, "")
    .trim();
const norm = (s: unknown) =>
  clean(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const digits = (s: unknown) => clean(s).replace(/\D/g, "");
const domainOf = (s: unknown) => {
  const v = clean(s)
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "");
  const d = v.split(/[/?#]/)[0] ?? "";
  return d.includes(".") ? d : null;
};
const emailDomain = (e: string | null) => {
  const d = (e ?? "").split("@")[1]?.toLowerCase() ?? "";
  if (!d || /gmail|hotmail|outlook|yahoo|icloud|live\.|uol\.|bol\.|terra\./.test(d)) return null;
  return d;
};
/** dd/mm/aaaa ou ISO → aaaa-mm-dd. */
const toDate = (s: unknown): string | null => {
  const v = clean(s);
  const br = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = v.match(/^(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : null;
};
/**
 * Número escrito à brasileira ("1.500,00") ou com ponto decimal ("1500.00").
 * Antes todo ponto era tratado como milhar, e "1500.00" virava 150000 — os
 * valores de "[backup] Valor" chegavam 100× maiores.
 */
export const toNumber = (s: unknown): number | null => {
  let v = clean(s).replace(/[R$\s]/g, "");
  if (!v) return null;
  if (v.includes(",")) {
    // vírgula é o decimal; pontos são milhar
    v = v.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(v)) {
    // só pontos, em grupos de três: milhar ("1.500", "12.000.000")
    v = v.replace(/\./g, "");
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** {label: valor} dos campos customizados de um registro cru do RD. */
export function customFields(raw: Json): Record<string, string> {
  const list = [
    ...((raw.custom_fields as RdCustomField[] | undefined) ?? []),
    ...((raw.organization_custom_fields as RdCustomField[] | undefined) ?? []),
    ...((raw.contact_custom_fields as RdCustomField[] | undefined) ?? []),
    ...((raw.deal_custom_fields as RdCustomField[] | undefined) ?? []),
  ];
  const out: Record<string, string> = {};
  for (const f of list) {
    const id = f.custom_field_id ?? f.custom_field?._id ?? f._id ?? "";
    const label = clean(f.custom_field?.label ?? f.label ?? ROTULO_POR_ID.get(id) ?? "");
    let v: unknown = f.value;
    if (v == null) v = "";
    else if (Array.isArray(v))
      v = v
        .map((x) => (typeof x === "object" && x ? ((x as Json).name ?? "") : String(x)))
        .join(", ");
    else if (typeof v === "object") v = String((v as Json).name ?? "");
    const s = clean(v);
    const slug = clean(f.custom_field?.name ?? f.name ?? "");
    if (label && s) out[label] = s;
    // O slug grou-valor é o mesmo campo que o rótulo [backup] Valor.
    if (s && (slug === "grou-valor" || label === "[backup] Valor")) {
      out["[backup] Valor"] ??= s;
      out["grou-valor"] ??= s;
    }
  }
  return out;
}

/**
 * Aplica o mapeamento a um registro: devolve {tabela: {coluna: valor}} com o
 * primeiro valor não vazio por destino (coluna antes de fusão, maior
 * preenchimento antes).
 */
function project(
  entries: MapEntry[],
  cf: Record<string, string>,
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  const order = [...entries]
    .filter((e) => e.target && ["column", "merge", "history", "derived"].includes(e.action))
    .sort(
      (a, b) =>
        (a.action === "column" ? 0 : 1) - (b.action === "column" ? 0 : 1) || b.fill - a.fill,
    );
  for (const e of order) {
    const rawVal = cf[e.rd];
    if (!rawVal) continue;
    const [table, col] = (e.target as string).split(".");
    if (!table || !col) continue;
    out[table] ??= {};
    if (out[table][col] != null && out[table][col] !== "") continue;
    let v: unknown = clean(rawVal);
    if (e.values) {
      const hit = Object.entries(e.values).find(([k]) => norm(k) === norm(rawVal));
      if (hit) v = hit[1];
      else if (e.action === "column" && Object.keys(e.values).length > 0) continue; // opção desconhecida
    }
    if (e.type === "date") v = toDate(v);
    else if (e.type === "number") v = col === "cnpj" ? digits(v) : toNumber(v);
    else if (col === "cnpj") v = digits(v).length >= 11 ? digits(v) : null;
    if (v == null || v === "") continue;
    out[table][col] = v;
  }
  return out;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUNAS_UUID = new Set([
  "company_id",
  "contact_id",
  "pipeline_id",
  "stage_id",
  "product_id",
  "parent_company_id",
]);
/**
 * O mapa de campos copia texto do RD para colunas de usuário (ex.: "[Grou] SDR"
 * → sdr_user_id). Quando a pessoa não tem usuário, sobrava o nome numa coluna
 * uuid e o lote inteiro era recusado. Tira o que não é uuid (o nome original
 * fica nos campos *_original).
 */
function semUuidInvalido(row: Row): Row {
  for (const [k, v] of Object.entries(row))
    if (
      (k.endsWith("_user_id") || k.endsWith("_responsavel_id") || COLUNAS_UUID.has(k)) &&
      v != null &&
      !UUID_RE.test(String(v))
    )
      delete row[k];
  return row;
}

/**
 * Insere em lotes. Colunas ausentes numa linha usam o DEFAULT da tabela (e não
 * NULL, que quebrava tipo_lead). Se o lote falhar, tenta linha a linha, para um
 * registro ruim não derrubar os outros; devolve as linhas gravadas e os erros.
 */
async function inserirEmLotes(
  tabela: "companies" | "contacts" | "deals",
  linhas: Row[],
  colunas: string,
  tamanho: number,
  rotulo: (r: Row) => string,
): Promise<{ gravadas: Row[]; erros: string[] }> {
  const gravadas: Row[] = [];
  const erros: string[] = [];
  for (const parte of chunk(linhas, tamanho)) {
    const { data, error } = await supabaseAdmin
      .from(tabela)
      .insert(parte as never, { defaultToNull: false })
      .select(colunas);
    if (!error) {
      gravadas.push(...((data ?? []) as unknown as Row[]));
      continue;
    }
    for (const linha of parte) {
      const r = await supabaseAdmin
        .from(tabela)
        .insert([linha] as never, { defaultToNull: false })
        .select(colunas);
      if (r.error) erros.push(`${tabela} ${rotulo(linha)}: ${r.error.message}`);
      else gravadas.push(...((r.data ?? []) as unknown as Row[]));
    }
  }
  return { gravadas, erros };
}

/**
 * Mesmo valor para fins de sincronização: datas comparadas pelo instante
 * ("2026-11-08T06:25:54+00:00" = "2026-11-08T06:25:54.000Z"), números pelo
 * número, e vazio = nulo.
 */
export function mesmoValor(a: unknown, b: unknown): boolean {
  const vazio = (x: unknown) => x === null || x === undefined || x === "";
  if (vazio(a) && vazio(b)) return true;
  if (vazio(a) || vazio(b)) return false;
  if (typeof a === "number" || typeof b === "number") return Number(a) === Number(b);
  if (typeof a === "string" && typeof b === "string") {
    if (a === b) return true;
    if (/^\d{4}-\d{2}-\d{2}/.test(a) && /^\d{4}-\d{2}-\d{2}/.test(b)) {
      const [ta, tb] = [Date.parse(a), Date.parse(b)];
      if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta === tb;
    }
    return false;
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Mescla valores projetados num registro existente respeitando provenance 'manual'. */
function applyWithProvenance(
  existing: Row | null,
  incoming: Record<string, unknown>,
  source = "rd",
) {
  const prov = {
    ...(((existing?.provenance as Record<string, string>) ?? {}) as Record<string, string>),
  };
  const patch: Row = {};
  for (const [k, v] of Object.entries(incoming)) {
    if (prov[k] === "manual") continue;
    // Origem deduzida pelo Compass (deals_fonte_derivada): o RD sem fonte não a apaga.
    if (prov[k] === "derivada" && (v == null || v === "" || /^desconhecido$/i.test(String(v))))
      continue;
    if (existing && mesmoValor(existing[k], v)) continue;
    patch[k] = v;
    prov[k] = source;
  }
  if (Object.keys(patch).length > 0) patch.provenance = prov;
  return patch;
}

/** Chave das regras de dono: o nome do RD normalizado. */
export const chaveDoDono = (nome: unknown) => norm(nome);

/**
 * Regras da gestão (rd_regras_de_dono): nome do RD → usuário que herda os
 * cards, ou null para "sem dono". Têm prioridade sobre o casamento automático.
 */
export async function carregarRegrasDeDono(): Promise<Map<string, string | null>> {
  const { data } = await supabaseAdmin
    .from("rd_regras_de_dono" as never)
    .select("nome_rd, user_id, sem_dono");
  const out = new Map<string, string | null>();
  for (const r of (data ?? []) as Array<{
    nome_rd: string;
    user_id: string | null;
    sem_dono: boolean;
  }>)
    out.set(chaveDoDono(r.nome_rd), r.sem_dono ? null : r.user_id);
  return out;
}

export function userMatcher(
  profiles: { id: string; full_name: string | null; email: string | null }[],
  regras?: Map<string, string | null>,
) {
  const byNorm = new Map<string, string>();
  for (const p of profiles) {
    if (p.full_name) byNorm.set(norm(p.full_name), p.id);
    if (p.email) byNorm.set(p.email.toLowerCase(), p.id);
  }
  return (name: unknown): string | null => {
    const n = norm(name);
    if (regras?.has(n)) return regras.get(n) ?? null;
    if (!n || /desativad/.test(n)) return null;
    if (byNorm.has(n)) return byNorm.get(n)!;
    // o RD às vezes mostra o e-mail no lugar do nome
    const email = clean(name).toLowerCase();
    if (byNorm.has(email)) return byNorm.get(email)!;
    // primeiro + último nome
    const parts = n.split(" ");
    if (parts.length >= 2) {
      const key = `${parts[0]} ${parts[parts.length - 1]}`;
      for (const [k, id] of byNorm) {
        const kp = k.split(" ");
        if (kp.length >= 2 && `${kp[0]} ${kp[kp.length - 1]}` === key) return id;
      }
    }
    for (const [k, id] of byNorm) if (k.startsWith(parts[0] + " ") && parts.length === 1) return id;
    return null;
  };
}

/**
 * Lê a tabela inteira em páginas, SEMPRE ordenada pela primeira coluna do
 * select (id / rd_id). Sem ordem, o Postgres não garante a mesma sequência
 * entre páginas: registros vinham repetidos e outros nunca vinham.
 */
async function fetchAll<T = Row>(table: string, select: string): Promise<T[]> {
  return fetchIntervalo<T>(table, select, 0, 200000);
}

/** Registros do staging com estes rd_id. */
async function fetchPorIds<T = Row>(table: string, select: string, ids: string[]): Promise<T[]> {
  const out: T[] = [];
  for (const part of chunk([...new Set(ids)], 150)) {
    const { data, error } = await supabaseAdmin
      .from(table as never)
      .select(select)
      .in("rd_id", part);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

/** Registros [de, de + quantos) da tabela, na ordem da primeira coluna do select. */
async function fetchIntervalo<T = Row>(
  table: string,
  select: string,
  de: number,
  quantos: number,
): Promise<T[]> {
  const ordem = select.split(",")[0].trim();
  const out: T[] = [];
  const size = 1000;
  for (let from = de; from < de + quantos; from += size) {
    const ate = Math.min(from + size, de + quantos) - 1;
    const { data, error } = await supabaseAdmin
      .from(table as never)
      .select(select)
      .order(ordem)
      .range(from, ate);
    if (error) throw new Error(`${table}: ${error.message}`);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < ate - from + 1) break;
  }
  return out;
}

type AliasesMescla = {
  empresa: Map<string, string>;
  contato: Map<string, string>;
  negocio: Map<string, string>;
};

/** Apelidos gravados na mescla: o id do RD do registro arquivado aponta para o principal. */
async function carregarAliasesDeMescla(erros: string[]): Promise<AliasesMescla> {
  const out: AliasesMescla = { empresa: new Map(), contato: new Map(), negocio: new Map() };
  try {
    const rows = await fetchAll<{ entidade: string; sai_rd_id: string | null; fica_id: string }>(
      "registros_mesclados",
      "entidade, sai_rd_id, fica_id",
    );
    for (const r of rows) {
      if (!r.sai_rd_id || !r.fica_id) continue;
      const mapa =
        r.entidade === "empresa"
          ? out.empresa
          : r.entidade === "contato"
            ? out.contato
            : r.entidade === "negocio"
              ? out.negocio
              : null;
      mapa?.set(String(r.sai_rd_id), String(r.fica_id));
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/registros_mesclados|does not exist|42P01|schema cache/i.test(msg)) {
      erros.push(`mescla: apelidos do RD indisponíveis até a migration (${msg})`);
    } else throw e;
  }
  return out;
}

async function fetchComAbsorvido(table: string, cols: string, erros: string[]) {
  try {
    return await fetchAll(table, `${cols}, absorvido_por`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!/absorvido_por/i.test(msg)) throw e;
    erros.push(`${table}: sem coluna absorvido_por; a mescla não segura o RD até a migration`);
    return await fetchAll(table, cols);
  }
}

function mapaRd(linhas: ReadonlyMap<string, Row>): Map<string, RegistroRd> {
  const out = new Map<string, RegistroRd>();
  for (const [k, row] of linhas) {
    out.set(k, {
      id: String(row.id),
      absorvidoPor: (row.absorvido_por as string | null) ?? null,
    });
  }
  return out;
}

const RD_PIPELINE_TO_SLUG: Array<[RegExp, string]> = [
  [/cross/i, "cross-sell-cliente"],
  [/up ?sell|recompra/i, "up-sell-recompra"],
  [/indica/i, "indicacao"],
];

export async function transformRdToObjects(opts?: {
  dryRun?: boolean;
  only?: Array<"companies" | "contacts" | "deals" | "parents">;
  /** Fatia do staging (por recurso): pula offset linhas e processa até limit. */
  offset?: number;
  limit?: number;
  /** Só estes registros do staging (rd_id), em vez do espelho inteiro. */
  filtro?: { orgs?: string[]; deals?: string[]; contatos?: string[] };
  /**
   * Só cria o que falta: empresas, contatos e negócios que já existem no
   * Compass não são tocados (o que o time mudou aqui vale mais que o RD).
   */
  soCriar?: boolean;
  /**
   * Releitura diária: só negócios (sem carteira/CS). Regrava os itens a partir
   * do RD quando não há proposta feita no Compass e o valor não é manual;
   * não reabre negócio fechado no Compass.
   */
  releitura?: boolean;
  /**
   * Marcação inicial: compara o Compass com o espelho atual e marca como
   * 'manual' os campos que divergem (foram mudados aqui); não altera valores.
   */
  marcarEdicoes?: boolean;
}): Promise<RdTransformResult> {
  const dryRun = !!opts?.dryRun;
  const only = new Set(opts?.only ?? ["companies", "contacts", "deals", "parents"]);
  const offset = Math.max(opts?.offset ?? 0, 0);
  const limit = opts?.limit && opts.limit > 0 ? opts.limit : null;
  // A fatia é buscada no banco (ordenada por rd_id), em vez de baixar o
  // espelho inteiro — com o JSON cru de 24 mil negócios — a cada fatia.
  const filtro = opts?.filtro;
  const soCriar = !!opts?.soCriar;
  const releitura = !!opts?.releitura || !!opts?.marcarEdicoes;
  const marcarEdicoes = !!opts?.marcarEdicoes;
  const idsDoFiltro = (table: string) =>
    table === "rd_organizations"
      ? filtro?.orgs
      : table === "rd_deals"
        ? filtro?.deals
        : table === "rd_contacts"
          ? filtro?.contatos
          : undefined;
  const fatiaDo = <T = Row>(table: string, select: string) => {
    const ids = filtro ? (idsDoFiltro(table) ?? []) : null;
    if (ids) return fetchPorIds<T>(table, select, ids);
    return limit ? fetchIntervalo<T>(table, select, offset, limit) : fetchAll<T>(table, select);
  };
  const errors: string[] = [];
  const aliasesMescla = await carregarAliasesDeMescla(errors);
  const result: RdTransformResult = {
    companies: { total: 0, created: 0, updated: 0, linkedByKey: 0, csClientsUpdated: 0 },
    contacts: { total: 0, created: 0, updated: 0, semEmpresa: 0 },
    deals: {
      total: 0,
      created: 0,
      updated: 0,
      wonFromStage: 0,
      leadsDoSdr: 0,
      ignorados: 0,
      carteira: 0,
      carteiraCs: 0,
      fichasCsCriadas: 0,
      semEmpresa: 0,
      etapasCriadas: 0,
    },
    products: 0,
    dedupe: { company: 0, parent: 0 },
    errors,
    dryRun,
  };

  const profiles = await fetchAll<{ id: string; full_name: string | null; email: string | null }>(
    "profiles",
    "id, full_name, email",
  );
  const userOf = userMatcher(profiles, await carregarRegrasDeDono());

  // ------------------------------------------------------------ empresas
  const existingCompanies = await fetchComAbsorvido(
    "companies",
    "id, uid, rd_org_id, cnpj, dominio, nome, nome_normalizado, parent_company_id, provenance",
    errors,
  );
  const byRd = new Map<string, Row>();
  const byCnpj = new Map<string, Row>();
  const byDomain = new Map<string, Row>();
  const byName = new Map<string, Row>();
  const indexCompany = (c: Row) => {
    if (c.rd_org_id) byRd.set(String(c.rd_org_id), c);
    if (c.cnpj) byCnpj.set(String(c.cnpj), c);
    if (c.dominio) byDomain.set(String(c.dominio).toLowerCase(), c);
    if (c.nome_normalizado) byName.set(String(c.nome_normalizado), c);
  };
  existingCompanies.forEach(indexCompany);

  const rdOrgs = only.has("companies")
    ? await fatiaDo("rd_organizations", "rd_id, name, cnpj, site_url, segment, owner_name, raw")
    : [];
  const orgToCompany = new Map<string, string>(); // rd_org_id -> companies.id
  // Empresas mescladas: a organização do RD da que saiu vai para a que ficou
  // (sem isso, a próxima transformação recriaria a duplicata).
  const mescladas = await fetchAll<{ sai_rd_org_id: string | null; fica_id: string }>(
    "empresas_mescladas",
    "sai_rd_org_id, fica_id",
  );
  const aliasRd = new Map(
    mescladas
      .filter((m) => m.sai_rd_org_id)
      .map((m) => [String(m.sai_rd_org_id), String(m.fica_id)] as const),
  );
  for (const [org, empresa] of aliasesMescla.empresa) {
    if (!aliasRd.has(org)) aliasRd.set(org, empresa);
  }
  for (const [org, empresa] of aliasRd) orgToCompany.set(org, empresa);
  // Com filtro, as organizações fora dele continuam valendo para os negócios.
  if (filtro)
    for (const c of existingCompanies)
      if (c.rd_org_id) orgToCompany.set(String(c.rd_org_id), String(c.id));

  if (only.has("companies")) {
    result.companies.total = rdOrgs.length;
    const inserts: Row[] = [];
    const updates: Array<{ id: string; patch: Row }> = [];
    // campos do mapa com destino cs_clients.* (tag_uso, produtos_ativos…), por organização do RD
    const csPatches = new Map<string, Row>();
    const porRdEmpresa = mapaRd(byRd);
    for (const o of rdOrgs) {
      const raw = (o.raw ?? {}) as Json;
      const cf = customFields(raw);
      const proj = project(MAP.organization, cf);
      {
        const csFields: Row = { ...(proj.cs_clients ?? {}) };
        // "[CS] Atendimento Sucesso do Cliente" traz o nome da analista: vira o
        // usuário dela (regras de dono valem); sem usuário, o campo não vai.
        if (
          csFields.cs_responsavel_id != null &&
          !UUID_RE.test(String(csFields.cs_responsavel_id))
        ) {
          const u = userOf(csFields.cs_responsavel_id);
          if (u) csFields.cs_responsavel_id = u;
          else delete csFields.cs_responsavel_id;
        }
        semUuidInvalido(csFields);
        // produtos_ativos é lista (text[]): "[Grou] Categoria" vem como texto,
        // às vezes com vários itens ("Licença PDA, Certificação PDA").
        if (typeof csFields.produtos_ativos === "string") {
          const itens = csFields.produtos_ativos
            .split(/[;,|]/)
            .map((x) => x.trim())
            .filter(Boolean);
          if (itens.length) csFields.produtos_ativos = itens;
          else delete csFields.produtos_ativos;
        }
        // porte e funcionários decidem o roteamento do CS: espelha da empresa
        if (proj.companies?.porte != null) csFields.porte = proj.companies.porte;
        if (proj.companies?.num_funcionarios != null)
          csFields.num_funcionarios = proj.companies.num_funcionarios;
        if (!soCriar && Object.keys(csFields).length > 0) csPatches.set(String(o.rd_id), csFields);
      }
      const fields: Row = {
        nome: clean(o.name),
        ...(proj.companies ?? {}),
      };
      const site = clean(o.site_url) || null;
      if (site && !fields.site_url) fields.site_url = site;
      const dom = domainOf(fields.dominio ?? site);
      if (dom) fields.dominio = dom;
      if (!fields.segmento && o.segment) fields.segmento = clean(o.segment);
      // "[Grou] Tipo do Lead" vazio no RD: segmento de consultoria de RH é consultoria.
      const tipoDerivado =
        fields.tipo_lead == null ? tipoPeloSegmento(fields.segmento ?? o.segment) : null;
      if (tipoDerivado) fields.tipo_lead = tipoDerivado;
      if (!fields.cnpj && o.cnpj) fields.cnpj = digits(o.cnpj);
      if (fields.cnpj && String(fields.cnpj).length < 11) delete fields.cnpj;
      // derivados do playbook
      const analista = cf["[Grou] Possui Analista PDA"] ?? cf["Possui Analista PDA?"];
      if (analista && /^sim$/i.test(analista)) fields.analista_pda_declarado = true;
      if (cf["RFM"]) fields.rfm_seed = clean(cf["RFM"]);
      if (cf["[Grou] SDR"]) {
        fields.sdr_original = clean(cf["[Grou] SDR"]);
        const u = userOf(cf["[Grou] SDR"]);
        if (u) fields.sdr_user_id = u;
      }
      if (o.owner_name) {
        fields.owner_original = clean(o.owner_name);
        const u = userOf(o.owner_name);
        if (u) fields.owner_user_id = u;
      }
      fields.rd_org_id = String(o.rd_id);
      semUuidInvalido(fields);

      const key = String(o.rd_id);
      const destinoEmpresa = destinoDoRd({
        rdId: key,
        porRd: porRdEmpresa,
        alias: aliasRd,
      });
      // Arquivada na mescla: não recria e não reabre. O id segue valendo a que ficou.
      if (destinoEmpresa.acao === "ignorar") {
        orgToCompany.set(key, destinoEmpresa.ficaId);
        continue;
      }
      let existing = destinoEmpresa.acao === "atualizar" ? (byRd.get(key) ?? null) : null;
      if (!existing) {
        existing =
          (fields.cnpj ? byCnpj.get(String(fields.cnpj)) : undefined) ??
          (fields.dominio ? byDomain.get(String(fields.dominio)) : undefined) ??
          byName.get(norm(o.name)) ??
          null;
        if (existing) result.companies.linkedByKey++;
      }
      if (existing) {
        if (existing.absorvido_por) {
          orgToCompany.set(key, String(existing.absorvido_por));
          continue;
        }
        if (existing.rd_org_id && existing.rd_org_id !== key) {
          // já ligada a outra organização do RD: candidata a duplicata, não sobrescrever
          continue;
        }
        const patch = soCriar ? {} : applyWithProvenance(existing, fields);
        if (tipoDerivado && "tipo_lead" in patch)
          (patch.provenance as Record<string, string>).tipo_lead = "segmento";
        if (Object.keys(patch).length > 0) updates.push({ id: String(existing.id), patch });
        orgToCompany.set(key, String(existing.id));
        if (!existing.rd_org_id) {
          existing.rd_org_id = key;
          byRd.set(key, existing);
          porRdEmpresa.set(key, { id: String(existing.id), absorvidoPor: null });
        }
      } else {
        const prov: Record<string, string> = {};
        for (const k of Object.keys(fields)) prov[k] = "rd";
        if (tipoDerivado) prov.tipo_lead = "segmento";
        inserts.push({ ...fields, provenance: prov });
      }
    }
    if (!dryRun) {
      {
        const { gravadas, erros } = await inserirEmLotes(
          "companies",
          inserts,
          "id, rd_org_id, cnpj, dominio, nome_normalizado",
          400,
          (r) => `"${r.nome}" (RD ${r.rd_org_id})`,
        );
        errors.push(...erros);
        result.companies.created += gravadas.length;
        for (const c of gravadas) {
          indexCompany(c);
          if (c.rd_org_id) orgToCompany.set(String(c.rd_org_id), String(c.id));
        }
      }
      for (const part of chunk(updates, 200)) {
        await Promise.all(
          part.map(async ({ id, patch }) => {
            const { error } = await supabaseAdmin
              .from("companies")
              .update(patch as never)
              .eq("id", id);
            if (error) errors.push(`companies update ${id}: ${error.message}`);
            else result.companies.updated++;
          }),
        );
      }
    } else {
      result.companies.created = inserts.length;
      result.companies.updated = updates.length;
    }

    // Projeta em cs_clients (ligado por rd_org_id) respeitando provenance 'manual':
    // o que foi editado na ficha não é sobrescrito pelo RD.
    if (csPatches.size > 0) {
      const cols = new Set<string>();
      for (const p of csPatches.values()) for (const k of Object.keys(p)) cols.add(k);
      const csRows = await fetchAll(
        "cs_clients",
        ["client_uid", "rd_org_id", "provenance", ...cols].join(", "),
      );
      for (const c of csRows) {
        const p = c.rd_org_id ? csPatches.get(String(c.rd_org_id)) : undefined;
        if (!p) continue;
        const patch = applyWithProvenance(c, p);
        if (Object.keys(patch).length === 0) continue;
        result.companies.csClientsUpdated++;
        if (!dryRun) {
          const { error } = await supabaseAdmin
            .from("cs_clients")
            .update(patch as never)
            .eq("client_uid", String(c.client_uid));
          if (error) errors.push(`cs_clients ${c.client_uid}: ${error.message}`);
        }
      }
    }
  } else {
    for (const c of existingCompanies)
      if (c.rd_org_id) orgToCompany.set(String(c.rd_org_id), String(c.id));
  }

  // Candidatas a mãe → filha: "Sicredi Sul SC - 2604" tem mãe "Sicredi" quando ela existe.
  if (only.has("parents") && !dryRun) {
    const all = await fetchAll("companies", "id, nome, nome_normalizado, parent_company_id");
    const exact = new Map(all.map((c) => [String(c.nome_normalizado), c]));
    const groups = new Map<string, Row[]>();
    for (const c of all) {
      const first = String(c.nome_normalizado).split(" ")[0];
      if (!first || first.length < 4) continue;
      groups.set(first, [...(groups.get(first) ?? []), c]);
    }
    const candidates: Row[] = [];
    for (const [first, members] of groups) {
      const mae = exact.get(first);
      if (!mae || members.length < 3) continue;
      for (const m of members) {
        if (m.id === mae.id || m.parent_company_id) continue;
        candidates.push({
          kind: "parent",
          left_id: mae.id,
          right_id: m.id,
          motivo: `"${m.nome}" parece unidade de "${mae.nome}"`,
          score: 0.7,
        });
      }
    }
    for (const part of chunk(candidates, 400)) {
      const { error } = await supabaseAdmin
        .from("dedupe_candidates")
        .upsert(part as never, { onConflict: "kind,left_id,right_id", ignoreDuplicates: true });
      if (error) errors.push(`dedupe parent: ${error.message}`);
      else result.dedupe.parent += part.length;
    }
  }

  // ------------------------------------------------------------ contatos
  const contactByRd = new Map<string, string>();
  if (only.has("contacts")) {
    const existingContacts = await fetchComAbsorvido(
      "contacts",
      "id, rd_contact_id, email, company_id, provenance",
      errors,
    );
    const byRdC = new Map(
      existingContacts.filter((c) => c.rd_contact_id).map((c) => [String(c.rd_contact_id), c]),
    );
    const porRdContato = mapaRd(byRdC);
    // contato que nasceu no Compass (lead, formulário) e que o RD também tem: adota pelo e-mail
    const semRdPorEmail = indicePorEmail(existingContacts);
    const rdContacts = await fatiaDo(
      "rd_contacts",
      "rd_id, name, email, phone, position, linkedin_url, rd_org_id, owner_name, raw",
    );
    result.contacts.total = rdContacts.length;
    const inserts: Row[] = [];
    const updates: Array<{ id: string; patch: Row }> = [];
    for (const c of rdContacts) {
      const raw = (c.raw ?? {}) as Json;
      const cf = customFields(raw);
      const proj = project(MAP.contact, cf);
      const emails = ((raw.emails as Array<{ email?: string }> | undefined) ?? [])
        .map((e) => clean(e.email).toLowerCase())
        .filter(Boolean);
      const phones = ((raw.phones as Array<{ phone?: string }> | undefined) ?? [])
        .map((p) => clean(p.phone))
        .filter(Boolean);
      const fields: Row = {
        nome: clean(c.name),
        email: emails[0] ?? (clean(c.email).toLowerCase() || null),
        emails,
        telefone: phones[0] ?? (clean(c.phone) || null),
        phones,
        linkedin_url: clean(c.linkedin_url) || null,
        rd_contact_id: String(c.rd_id),
        ...(proj.contacts ?? {}),
      };
      if (!fields.cargo && c.position) fields.cargo = clean(c.position);
      const analista =
        cf["É analista PDA?"] ?? cf["Analista PDA?"] ?? cf["Analista PDA GROU Academy"];
      if (analista && /^sim$/i.test(analista)) fields.analista_pda = true;
      if (cf["[Grou] SDR"]) {
        fields.sdr_original = clean(cf["[Grou] SDR"]);
        const u = userOf(cf["[Grou] SDR"]);
        if (u) fields.sdr_user_id = u;
      }
      if (c.owner_name) fields.owner_original = clean(c.owner_name);
      const companyId = c.rd_org_id ? orgToCompany.get(String(c.rd_org_id)) : undefined;
      if (companyId) fields.company_id = companyId;
      else result.contacts.semEmpresa++;
      // empresa por domínio do e-mail quando o RD não vincula
      if (!companyId) {
        const d = emailDomain(fields.email as string | null);
        const hit = d ? byDomain.get(d) : undefined;
        if (hit) fields.company_id = hit.id;
      }

      semUuidInvalido(fields);
      const destinoContato = destinoDoRd({
        rdId: String(c.rd_id),
        porRd: porRdContato,
        alias: aliasesMescla.contato,
      });
      if (destinoContato.acao === "ignorar") {
        contactByRd.set(String(c.rd_id), destinoContato.ficaId);
        continue;
      }
      let existing =
        destinoContato.acao === "atualizar" ? (byRdC.get(String(c.rd_id)) ?? null) : null;
      let adotado = false;
      if (!existing && destinoContato.acao === "criar") {
        const porEmail = adotarPorEmail(semRdPorEmail, [fields.email, ...emails]);
        if (porEmail) {
          existing = porEmail;
          adotado = true;
          result.contacts.adotados = (result.contacts.adotados ?? 0) + 1;
        }
      }
      if (existing?.absorvido_por) {
        contactByRd.set(String(c.rd_id), String(existing.absorvido_por));
        continue;
      }
      if (existing) {
        const patch: Row = soCriar ? {} : applyWithProvenance(existing, fields);
        if (adotado) patch.rd_contact_id = String(c.rd_id);
        if (Object.keys(patch).length > 0) updates.push({ id: String(existing.id), patch });
        contactByRd.set(String(c.rd_id), String(existing.id));
      } else {
        const prov: Record<string, string> = {};
        for (const k of Object.keys(fields)) prov[k] = "rd";
        inserts.push({ ...fields, provenance: prov });
      }
    }
    if (!dryRun) {
      {
        const { gravadas, erros } = await inserirEmLotes(
          "contacts",
          inserts,
          "id, rd_contact_id, company_id",
          400,
          (r) => `"${r.nome}" (RD ${r.rd_contact_id})`,
        );
        errors.push(...erros);
        result.contacts.created += gravadas.length;
        for (const r of gravadas)
          if (r.rd_contact_id) contactByRd.set(String(r.rd_contact_id), String(r.id));
      }
      for (const part of chunk(updates, 200)) {
        await Promise.all(
          part.map(async ({ id, patch }) => {
            const { error } = await supabaseAdmin
              .from("contacts")
              .update(patch as never)
              .eq("id", id);
            if (error) errors.push(`contacts update ${id}: ${error.message}`);
            else result.contacts.updated++;
          }),
        );
      }
      // associação contato ↔ empresa principal
      const links = await fetchAll("contacts", "id, company_id");
      const rows = links
        .filter((l) => l.company_id)
        .map((l) => ({ company_id: l.company_id, contact_id: l.id, principal: true }));
      for (const part of chunk(rows, 500)) {
        const { error } = await supabaseAdmin
          .from("company_contacts")
          .upsert(part as never, { onConflict: "company_id,contact_id", ignoreDuplicates: true });
        if (error) errors.push(`company_contacts: ${error.message}`);
      }
    } else {
      result.contacts.created = inserts.length;
      result.contacts.updated = updates.length;
    }
  } else {
    const ex = await fetchAll("contacts", "id, rd_contact_id");
    for (const c of ex) if (c.rd_contact_id) contactByRd.set(String(c.rd_contact_id), String(c.id));
  }

  // ------------------------------------------------------------ negócios
  if (only.has("deals")) {
    const empresaDoContato = new Map<string, string>();
    const conhecidos = await fetchAll(
      "contacts",
      "id, nome, company_id, rd_contact_id, email, emails, telefone, phones",
    );
    for (const c of conhecidos)
      if (c.company_id) empresaDoContato.set(String(c.id), String(c.company_id));
    // O card do RD traz os contatos sem id: casa por id, e-mail ou telefone.
    const indice = indexarContatos(conhecidos as unknown as ContatoConhecido[]);
    for (const [rd, id] of contactByRd) indice.porRd.set(rd, id);
    const contatosDoCard = (d: Row) =>
      ((d.raw as Json | undefined)?.contacts as ContatoDoCard[] | undefined) ?? [];
    const empresaDoCard = (d: Row): string | undefined => {
      const daOrg = d.rd_org_id ? orgToCompany.get(String(d.rd_org_id)) : undefined;
      for (const c of contatosDoCard(d)) {
        const id = acharContato(indice, c, daOrg);
        const empresa = id ? empresaDoContato.get(id) : undefined;
        if (empresa) return empresa;
      }
      return undefined;
    };
    const pipelines = await fetchAll("pipelines", "id, slug");
    const stages = await fetchAll("pipeline_stages", "id, pipeline_id, slug, nome, kind, ordem");
    const pipeBySlug = new Map(pipelines.map((p) => [String(p.slug), String(p.id)]));
    const stagesOf = (pipelineId: string) =>
      stages
        .filter((s) => s.pipeline_id === pipelineId)
        .sort((a, b) => Number(a.ordem) - Number(b.ordem));
    const etapaAberta = (pipelineId: string, rdStage: string | null) => {
      const n = norm(rdStage);
      if (!n) return undefined;
      const list = stagesOf(pipelineId).filter((s) => s.kind === "open");
      return (
        list.find((s) => norm(s.nome) === n) ??
        list.find((s) => n.includes(norm(s.nome)) || norm(s.nome).includes(n))
      );
    };
    const pickStage = (pipelineId: string, status: string, rdStage: string | null) => {
      const list = stagesOf(pipelineId);
      if (status === "won") return list.find((s) => s.kind === "won")?.id ?? null;
      if (status === "lost") return list.find((s) => s.kind === "lost")?.id ?? null;
      return (etapaAberta(pipelineId, rdStage) ?? list.find((s) => s.kind === "open"))?.id ?? null;
    };
    /** Etapa do RD que não existe aqui vira etapa nova, antes das de fechamento. */
    const garantirEtapas = async (pares: Array<[string, string]>) => {
      const faltam = new Map<string, { pipeline_id: string; nome: string }>();
      for (const [pipelineId, nome] of pares) {
        if (!nome || etapaAberta(pipelineId, nome)) continue;
        faltam.set(`${pipelineId}|${slugDaEtapa(nome)}`, { pipeline_id: pipelineId, nome });
      }
      if (dryRun) {
        result.deals.etapasCriadas += faltam.size;
        return;
      }
      for (const { pipeline_id, nome } of faltam.values()) {
        const abertas = stagesOf(pipeline_id).filter((s) => s.kind === "open");
        const ordem = Math.max(0, ...abertas.map((s) => Number(s.ordem))) + 1;
        const { data, error } = await supabaseAdmin
          .from("pipeline_stages")
          .upsert({ pipeline_id, nome, slug: slugDaEtapa(nome), ordem, kind: "open" } as never, {
            onConflict: "pipeline_id,slug",
            ignoreDuplicates: true,
          })
          .select("id, pipeline_id, slug, nome, kind, ordem");
        if (error) errors.push(`etapa ${nome}: ${error.message}`);
        else if (data?.length) {
          stages.push(...(data as Row[]));
          result.deals.etapasCriadas++;
        }
      }
    };

    const existingDeals = await fetchComAbsorvido(
      "deals",
      "id, rd_deal_id, provenance, nome, status, amount, closed_at, rd_pipeline, rd_stage, fonte, campanha, pipeline_id, stage_id, owner_user_id, owner_original, sdr_user_id, executivo_user_id, devolutiva_user_id, company_id, contact_id, agendado_em, closed_at_original, created_at_original, devolutiva_em, fonte_original, lost_note, lost_reason, motivo_venda, observacao_adm, reuniao_em, status_reuniao, temperatura, tipo_venda, trilha, cnpj_faturamento, ordem_compra_numero, emissao_prevista_em, forma_pagamento, parcelas, valor_liquido",
      errors,
    );
    const byRdD = new Map(
      existingDeals.filter((d) => d.rd_deal_id).map((d) => [String(d.rd_deal_id), d]),
    );
    const porRdNegocio = mapaRd(byRdD);
    let catalogo: ProdutoConhecido[] = (
      await fetchAll("products", "id, nome, ativo, rd_product_id")
    ).map((p) => ({
      id: String(p.id),
      nome: clean(p.nome),
      ativo: p.ativo !== false,
      rd_product_id: p.rd_product_id ? String(p.rd_product_id) : null,
    }));
    const rdDeals = await fatiaDo(
      "rd_deals",
      "rd_id, name, pipeline, stage, amount, status, rd_org_id, rd_contact_id, owner_name, source_name, campaign_name, rd_created_at, raw",
    );
    result.deals.total = rdDeals.length;

    // Cada funil do RD tem um destino (funis.ts). Lead do SDR fica com o
    // rd-sync; carteira e CS não viram negócio.
    const destinoDe = new Map<string, DestinoRd>(
      rdDeals.map((d) => [String(d.rd_id), destinoDoFunilRd(clean(d.pipeline) || null)]),
    );
    const carteiraId = pipeBySlug.get("gestao-carteira-comercial") ?? null;
    const slugDoNegocio = (d: Row) => {
      if (ehFunilDeAliancas(clean(d.pipeline) || null)) return SLUG_FUNIL_ALIANCAS;
      const tipoVenda = String(
        project(MAP.deal, customFields((d.raw ?? {}) as Json)).deals?.tipo_venda ?? "",
      );
      for (const [re, s] of RD_PIPELINE_TO_SLUG)
        if (re.test(tipoVenda) || re.test(String(d.pipeline ?? ""))) return s;
      return "novos-negocios";
    };
    const pares: Array<[string, string]> = [];
    for (const d of rdDeals) {
      const destino = destinoDe.get(String(d.rd_id));
      const etapa = clean(d.stage);
      if (destino?.tipo === "conta" && carteiraId) pares.push([carteiraId, etapa]);
      if (
        viraNegocioNoCompass(clean(d.pipeline) || null) &&
        String(d.status ?? "open") === "open" &&
        !/^venda$/i.test(etapa)
      ) {
        const pid = pipeBySlug.get(slugDoNegocio(d));
        if (pid) pares.push([pid, etapa]);
      }
    }
    if (!marcarEdicoes) await garantirEtapas(pares);

    // Carteira comercial e jornada do CS: a empresa é o card.
    const contaPorEmpresa = new Map<string, Row>();
    // [CS] Gestão da Carteira = todos os clientes com atendimento de CS, cada um
    // com seu CS responsável. Novos / Em atendimento também dizem a etapa.
    const csPorEmpresa = new Map<
      string,
      { stage: string | null; stageEm: string; owner: string | null; ownerEm: string }
    >();
    for (const d of releitura ? [] : rdDeals) {
      const destino = destinoDe.get(String(d.rd_id));
      if (!destino || destino.tipo === "negocio") continue;
      if (destino.tipo === "ignorar") {
        result.deals.ignorados++;
        continue;
      }
      if (destino.tipo === "lead") {
        result.deals.leadsDoSdr++;
        continue;
      }
      // Card de carteira/CS sem organização no RD: a empresa do contato do card.
      const companyId =
        (d.rd_org_id ? orgToCompany.get(String(d.rd_org_id)) : undefined) ?? empresaDoCard(d);
      if (!companyId) {
        result.deals.semEmpresa++;
        continue;
      }
      const em = String(d.rd_created_at ?? "");
      if (destino.tipo === "conta" && carteiraId) {
        const atual = contaPorEmpresa.get(companyId);
        if (atual && String(atual.__em) > em) continue;
        contaPorEmpresa.set(companyId, {
          company_id: companyId,
          pipeline_id: carteiraId,
          stage_id: etapaAberta(carteiraId, clean(d.stage) || null)?.id ?? null,
          owner_user_id: d.owner_name ? userOf(d.owner_name) : null,
          rd_deal_id: String(d.rd_id),
          __em: em,
        });
      } else if (destino.tipo === "cs" && String(d.status ?? "open") === "open") {
        const atual = csPorEmpresa.get(companyId) ?? {
          stage: null,
          stageEm: "",
          owner: null,
          ownerEm: "",
        };
        if (destino.journeyStage && atual.stageEm <= em) {
          atual.stage = destino.journeyStage;
          atual.stageEm = em;
        }
        const owner = d.owner_name ? userOf(d.owner_name) : null;
        if (owner && atual.ownerEm <= em) {
          atual.owner = owner;
          atual.ownerEm = em;
        }
        csPorEmpresa.set(companyId, atual);
      }
    }
    result.deals.carteira = contaPorEmpresa.size;
    result.deals.carteiraCs = csPorEmpresa.size;
    if (!dryRun && !releitura) {
      const linhas = [...contaPorEmpresa.values()].map(({ __em: _, ...r }) => r);
      for (const part of chunk(linhas, 300)) {
        const { error } = await supabaseAdmin
          .from("company_funis" as never)
          .upsert(part as never, { onConflict: "company_id,pipeline_id" });
        if (error) errors.push(`carteira comercial: ${error.message}`);
      }
      await levarParaCarteiraCs(csPorEmpresa, result, errors);
    }

    // catálogo de produtos: casa pelo id do RD e, na falta, pelo nome
    // (ativo vence duplicata). Grava rd_product_id no produto ligado.
    const itensRd = rdDeals.flatMap((d) =>
      itensDeProdutosRd((d.raw ?? {}) as { deal_products?: unknown }),
    );
    if (!dryRun && !marcarEdicoes) {
      const plano = planejarCatalogo(itensRd, catalogo);
      for (const part of chunk(plano.criar, 400)) {
        const { error } = await supabaseAdmin.from("products").insert(part as never);
        if (error && error.code !== "23505") errors.push(`products: ${error.message}`);
        else if (error) {
          for (const row of part) {
            const { error: um } = await supabaseAdmin.from("products").insert(row as never);
            if (um && um.code !== "23505") errors.push(`products: ${um.message}`);
          }
        }
      }
      for (const p of plano.preencher) {
        const { error } = await supabaseAdmin
          .from("products")
          .update({ rd_product_id: p.rd_product_id } as never)
          .eq("id", p.id)
          .is("rd_product_id", null);
        if (error) errors.push(`products rd_product_id: ${error.message}`);
      }
      if (plano.criar.length || plano.preencher.length) {
        catalogo = (await fetchAll("products", "id, nome, ativo, rd_product_id")).map((p) => ({
          id: String(p.id),
          nome: clean(p.nome),
          ativo: p.ativo !== false,
          rd_product_id: p.rd_product_id ? String(p.rd_product_id) : null,
        }));
      }
    }
    result.products = catalogo.length;

    // Contato do card que ainda não existe no Compass (sem cadastro próprio no
    // RD, ou fora do espelho): cria a partir do card, na empresa do negócio.
    {
      const novos: Array<{ row: Row; card: ContatoDoCard }> = [];
      const vistos = new Set<string>();
      for (const d of rdDeals) {
        if (!viraNegocioNoCompass(clean(d.pipeline) || null)) continue;
        const empresa = d.rd_org_id ? orgToCompany.get(String(d.rd_org_id)) : undefined;
        for (const c of contatosDoCard(d)) {
          if (acharContato(indice, c, empresa)) continue;
          const k = chavesDoCard(c);
          const chave = chaveDoNovo(c, empresa);
          const nome = clean(c.name);
          if (!chave || !nome || vistos.has(chave)) continue;
          vistos.add(chave);
          novos.push({
            card: c,
            row: {
              nome,
              email: k.emails[0] ?? null,
              emails: k.emails,
              telefone: k.fones[0] ?? null,
              phones: k.fones,
              cargo: clean(c.title) || null,
              company_id: empresa ?? null,
              fonte_original: "RD Station CRM (contato do negócio)",
              provenance: { origem: "rd_card", rd_deal_id: String(d.rd_id) },
            },
          });
        }
      }
      result.contacts.created += novos.length;
      if (!dryRun && !marcarEdicoes) {
        for (const part of chunk(novos, 500)) {
          const { data: criados, error } = await supabaseAdmin
            .from("contacts")
            .insert(part.map((n) => n.row) as never)
            .select("id");
          if (error) {
            errors.push(`contatos do card: ${error.message}`);
            continue;
          }
          ((criados ?? []) as Array<{ id: string }>).forEach((r, i) => {
            lembrarContato(indice, r.id, part[i].card, part[i].row.company_id as string | null);
            const emp = part[i].row.company_id;
            if (emp) empresaDoContato.set(r.id, String(emp));
          });
        }
      }
    }

    const inserts: Row[] = [];
    const updates: Array<{ id: string; patch: Row }> = [];
    const productLines = new Map<string, Row[]>(); // rd_deal_id -> linhas
    /** Valor que a releitura de fato vai trocar (antes → depois), por deal id. */
    const valorNaReleitura = new Map<string, { antes: number; depois: number }>();
    const contactLinks = new Map<string, string[]>(); // rd_deal_id -> contact ids
    const companyOfDeal = new Map<string, string>(); // rd_deal_id -> companies.id
    for (const d of rdDeals) {
      if (!viraNegocioNoCompass(clean(d.pipeline) || null)) continue;
      const destinoNegocio = destinoDoRd({
        rdId: String(d.rd_id),
        porRd: porRdNegocio,
        alias: aliasesMescla.negocio,
      });
      // Negócio arquivado na mescla: não recria, não reabre e não regrava os itens no principal.
      if (destinoNegocio.acao === "ignorar") continue;
      if (soCriar && byRdD.has(String(d.rd_id))) continue;
      const raw = (d.raw ?? {}) as Json;
      const cf = customFields(raw);
      const proj = project(MAP.deal, cf);
      const dealProj = { ...(proj.deals ?? {}) };
      // "[SDR] Data da Reunião" e "Data do Agendamento" vêm só com o dia
      // (08/12/2026). Gravado como está, o banco lia meia-noite UTC, que em
      // Brasília vira 21h do dia anterior (agenda da Lupeon "07/12 às 21h").
      for (const k of ["reuniao_em", "agendado_em"] as const)
        if (typeof dealProj[k] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dealProj[k] as string))
          dealProj[k] = `${dealProj[k]}T00:00:00-03:00`;
      // O mapa manda [backup] Valor para deals.amount. O Compass usa só o
      // valor único do RD; o backup não pode voltar pelo spread.
      delete dealProj.amount;
      let status = String(d.status ?? "open");
      // 10.558 negócios "abertos" na etapa Venda são vendas ganhas que a migração não marcou.
      if (status === "open" && /^venda$/i.test(clean(d.stage))) {
        status = "won";
        result.deals.wonFromStage++;
      }
      const pipelineId = pipeBySlug.get(slugDoNegocio(d)) ?? null;
      const unico = valorUnicoRd(raw.amount_unique);
      const fields: Row = {
        nome: clean(d.name) || "Sem nome",
        status,
        closed_at: status !== "open" ? ((raw.closed_at as string | null) ?? null) : null,
        rd_deal_id: String(d.rd_id),
        rd_pipeline: clean(d.pipeline) || null,
        rd_stage: clean(d.stage) || null,
        fonte: clean(d.source_name) || null,
        campanha: clean(d.campaign_name) || null,
        pipeline_id: pipelineId,
        stage_id: pipelineId ? pickStage(pipelineId, status, clean(d.stage) || null) : null,
        ...dealProj,
        // [ADM] do RD (CNPJ da nota, OC, emissão, pagamento): vão para o negócio.
        ...(status === "won" ? faturamentoDoRd(cf) : {}),
      };
      if (d.owner_name) {
        fields.owner_original = clean(d.owner_name);
        const u = userOf(d.owner_name);
        if (u) fields.owner_user_id = u;
      }
      for (const [col, label] of [
        ["sdr_user_id", "SDR responsável"],
        ["executivo_user_id", "Executivo Responsável"],
        ["devolutiva_user_id", "[CS] Devolutiva PDA Prospect"],
      ] as const) {
        const u = cf[label] ? userOf(cf[label]) : null;
        if (u) fields[col] = u;
        else delete fields[col];
      }
      const companyId = d.rd_org_id ? orgToCompany.get(String(d.rd_org_id)) : undefined;
      if (companyId) {
        fields.company_id = companyId;
        companyOfDeal.set(String(d.rd_id), companyId);
      }
      const contactIds = [
        ...new Set(
          contatosDoCard(d)
            .map((c) => acharContato(indice, c, companyId))
            .filter((x): x is string => !!x),
        ),
      ];
      if (contactIds[0]) fields.contact_id = contactIds[0];
      if (contactIds.length) contactLinks.set(String(d.rd_id), contactIds);

      // fusões que vão para a empresa (CNPJ, porte, segmento, tipo) quando ela está vazia
      const compProj = proj.companies ?? {};
      if (companyId && Object.keys(compProj).length > 0) {
        const existing = existingCompanies.find((c) => c.id === companyId) ?? null;
        const patch = applyWithProvenance(
          existing,
          Object.fromEntries(
            Object.entries(compProj).filter(([k, v]) => v && (!existing || !existing[k])),
          ),
        );
        if (!dryRun && !marcarEdicoes && Object.keys(patch).length > 0) {
          const { error } = await supabaseAdmin
            .from("companies")
            .update(patch as never)
            .eq("id", companyId);
          if (error) errors.push(`companies (via deal) ${companyId}: ${error.message}`);
        }
      }

      const lines: Row[] = [];
      for (const p of itensDeProdutosRd(raw)) {
        const linha = resolverItem(p, catalogo);
        if (!linha) continue;
        lines.push({
          nome: linha.nome,
          product_id: linha.product_id,
          quantidade: linha.quantidade,
          valor_unitario: linha.valor_unitario,
          desconto_tipo: linha.desconto_tipo,
          desconto: linha.desconto,
          recorrencia: linha.recorrencia,
          total: linha.total,
          ordem: lines.length,
        });
      }
      if (lines.length) productLines.set(String(d.rd_id), lines);
      fields.amount = unico;

      semUuidInvalido(fields);
      const existing = byRdD.get(String(d.rd_id)) ?? null;
      if (existing) {
        // Dados de faturamento do RD só completam: o que já está no negócio
        // (registrado no Compass ou corrigido pelo ADM) não é trocado.
        for (const k of Object.keys(faturamentoDoRd(cf))) {
          const atual = existing[k];
          if (atual != null && atual !== "") delete fields[k];
        }
        // Negócio fechado no Compass não volta a ficar aberto pelo RD.
        if (releitura && existing.status !== "open" && fields.status === "open") {
          delete fields.status;
          delete fields.stage_id;
          delete fields.closed_at;
          delete fields.pipeline_id;
        }
        // O valor único vale mesmo quando o Compass marcou o amount como
        // manual (reserva do backup ou do ADM). Os outros campos manuais ficam.
        const base =
          (existing.provenance as Record<string, string> | null)?.amount === "manual"
            ? {
                ...existing,
                provenance: {
                  ...((existing.provenance as Record<string, string>) ?? {}),
                  amount: "rd",
                },
              }
            : existing;
        const patch = applyWithProvenance(base, fields);
        if (marcarEdicoes) {
          // Só marca: o que diverge do espelho foi mudado aqui.
          const prov = { ...((existing.provenance as Record<string, string>) ?? {}) };
          let mudou = false;
          for (const k of Object.keys(patch)) {
            if (k === "provenance" || k.startsWith("rd_") || k.endsWith("_original")) continue;
            prov[k] = "manual";
            mudou = true;
          }
          if (mudou) updates.push({ id: String(existing.id), patch: { provenance: prov } });
        } else if (Object.keys(patch).length > 0) {
          const id = String(existing.id);
          updates.push({ id, patch });
          if (releitura && patch.amount !== undefined) {
            valorNaReleitura.set(id, {
              antes: Number(existing.amount ?? 0),
              depois: Number(patch.amount ?? 0),
            });
          }
        }
      } else if (marcarEdicoes) {
        continue;
      } else {
        const prov: Record<string, string> = {};
        for (const k of Object.keys(fields)) prov[k] = "rd";
        inserts.push({ ...fields, provenance: prov });
      }
    }

    if (!dryRun) {
      const idByRd = new Map<string, string>(
        existingDeals.filter((d) => d.rd_deal_id).map((d) => [String(d.rd_deal_id), String(d.id)]),
      );
      {
        const { gravadas, erros } = await inserirEmLotes(
          "deals",
          inserts,
          "id, rd_deal_id",
          100,
          (r) => `"${r.nome}" (RD ${r.rd_deal_id})`,
        );
        errors.push(...erros);
        result.deals.created += gravadas.length;
        for (const r of gravadas) idByRd.set(String(r.rd_deal_id), String(r.id));
      }
      for (const part of chunk(updates, 200)) {
        await Promise.all(
          part.map(async ({ id, patch }) => {
            const { error } = await supabaseAdmin
              .from("deals")
              .update(patch as never)
              .eq("id", id);
            if (error) {
              errors.push(`deals update ${id}: ${error.message}`);
              valorNaReleitura.delete(id);
            } else result.deals.updated++;
          }),
        );
      }
      // Releitura reescreve item quando não há proposta do Compass e o valor
      // não é manual. Linha igual à que já está gravada não é regravada (a
      // releitura roda a cada poucos minutos). A marcação inicial não grava.
      const itensAlterados = new Set<string>();
      if (marcarEdicoes) productLines.clear();
      else if (releitura) {
        const idsExistentes: string[] = [];
        for (const rd of productLines.keys()) {
          const ex = byRdD.get(rd);
          if (ex) idsExistentes.push(String(ex.id));
        }
        let propostasCompass = new Set<string>();
        let atuais = new Map<string, LinhaGravada[]>();
        let comparou = true;
        try {
          propostasCompass = await dealsComPropostaCompass(idsExistentes);
        } catch (e) {
          errors.push(`propostas na releitura: ${e instanceof Error ? e.message : String(e)}`);
          propostasCompass = new Set(idsExistentes);
        }
        try {
          atuais = await linhasDeItens(idsExistentes);
        } catch (e) {
          errors.push(`itens na releitura: ${e instanceof Error ? e.message : String(e)}`);
          comparou = false;
        }
        for (const rd of [...productLines.keys()]) {
          const ex = byRdD.get(rd);
          if (!ex) continue;
          const id = String(ex.id);
          const prov = (ex.provenance ?? {}) as Record<string, string>;
          if (
            !comparou ||
            !deveImportarItens({
              releitura: true,
              marcarEdicoes: false,
              negocioExiste: true,
              temItensNoRd: true,
              temPropostaCompass: propostasCompass.has(id),
              amountManual: prov.amount === "manual",
            })
          ) {
            productLines.delete(rd);
            continue;
          }
          const novas = (productLines.get(rd) ?? []) as LinhaDeItemRd[];
          if (itensIguais(atuais.get(id) ?? [], novas)) {
            productLines.delete(rd);
            continue;
          }
          itensAlterados.add(id);
        }
      }
      // produtos por negócio (substitui as linhas do negócio)
      const prodRows: Row[] = [];
      for (const [rd, lines] of productLines) {
        const dealId = idByRd.get(rd);
        if (!dealId) continue;
        for (const l of lines) prodRows.push({ ...l, deal_id: dealId });
      }
      const dealIdsWithProducts = [...new Set(prodRows.map((r) => String(r.deal_id)))];
      const errosAntesDosItens = errors.length;
      for (const part of chunk(dealIdsWithProducts, 500)) {
        const { error } = await supabaseAdmin.from("deal_products").delete().in("deal_id", part);
        if (error) errors.push(`deal_products delete: ${error.message}`);
      }
      for (const part of chunk(prodRows, 500)) {
        const { error } = await supabaseAdmin.from("deal_products").insert(part as never);
        if (error) errors.push(`deal_products insert: ${error.message}`);
      }
      const gravouItens = errors.length === errosAntesDosItens;
      if (releitura) {
        const amountPorId = new Map<string, number>();
        for (const ex of byRdD.values()) amountPorId.set(String(ex.id), Number(ex.amount ?? 0));
        const notas: Row[] = [];
        const ids = new Set<string>([
          ...valorNaReleitura.keys(),
          ...(gravouItens ? itensAlterados : []),
        ]);
        for (const id of ids) {
          const valor = valorNaReleitura.get(id);
          const antes = valor?.antes ?? amountPorId.get(id) ?? 0;
          const depois = valor?.depois ?? antes;
          const texto = notaDaReleitura({
            antes,
            depois,
            itensMudaram: gravouItens && itensAlterados.has(id),
          });
          if (!texto) continue;
          notas.push({
            deal_id: id,
            tipo: "nota",
            descricao: texto,
            author_id: null,
            occurred_at: new Date().toISOString(),
          });
        }
        for (const part of chunk(notas, 200)) {
          const { error } = await supabaseAdmin.from("deal_activities").insert(part as never);
          if (error) errors.push(`histórico do RD: ${error.message}`);
        }
      }
      if (!marcarEdicoes && inserts.length) {
        const novos = inserts
          .slice(0, 30)
          .map((r) => ({
            id: idByRd.get(String(r.rd_deal_id)) ?? "",
            rdDealId: String(r.rd_deal_id ?? ""),
            companyId: (r.company_id as string | null) ?? null,
          }))
          .filter((n) => n.id && /^[0-9a-f]{24}$/i.test(n.rdDealId));
        if (novos.length) {
          try {
            const { importarPropostasDestesNegocios } = await import("./propostas-rd.server");
            await importarPropostasDestesNegocios(novos);
          } catch (e) {
            errors.push(`propostas do RD: ${e instanceof Error ? e.message : String(e)}`);
          }
        }
      }
      // contatos por negócio
      if (marcarEdicoes) contactLinks.clear();
      const linkRows: Row[] = [];
      for (const [rd, ids] of contactLinks) {
        const dealId = idByRd.get(rd);
        if (!dealId) continue;
        ids.forEach((cid, i) =>
          linkRows.push({ deal_id: dealId, contact_id: cid, principal: i === 0 }),
        );
      }
      for (const part of chunk(linkRows, 500)) {
        const { error } = await supabaseAdmin
          .from("deal_contacts")
          .upsert(part as never, { onConflict: "deal_id,contact_id", ignoreDuplicates: true });
        if (error) errors.push(`deal_contacts: ${error.message}`);
      }
      // Contato que participa do negócio de uma empresa faz parte dela, mesmo
      // que no RD o cadastro do contato não aponte a empresa: entra em
      // company_contacts e, se estava sem empresa, ela vira a principal.
      const porEmpresa = new Map<string, Set<string>>();
      for (const [rd, ids] of contactLinks) {
        const companyId = companyOfDeal.get(rd);
        if (!companyId) continue;
        const set = porEmpresa.get(companyId) ?? new Set<string>();
        ids.forEach((cid) => set.add(cid));
        porEmpresa.set(companyId, set);
      }
      const ccRows: Row[] = [];
      for (const [companyId, ids] of porEmpresa)
        for (const cid of ids)
          ccRows.push({ company_id: companyId, contact_id: cid, principal: false });
      for (const part of chunk(ccRows, 500)) {
        const { error } = await supabaseAdmin
          .from("company_contacts")
          .upsert(part as never, { onConflict: "company_id,contact_id", ignoreDuplicates: true });
        if (error) errors.push(`company_contacts (via negócio): ${error.message}`);
      }
      for (const [companyId, ids] of porEmpresa)
        for (const part of chunk([...ids], 150)) {
          const { error } = await supabaseAdmin
            .from("contacts")
            .update({ company_id: companyId } as never)
            .in("id", part)
            .is("company_id", null);
          if (error) errors.push(`contato sem empresa → ${companyId}: ${error.message}`);
        }
    } else {
      result.deals.created = inserts.length;
      result.deals.updated = updates.length;
    }
  }

  if (!dryRun) {
    await supabaseAdmin.from("integration_logs").insert({
      provider: "rd_station",
      action: "transform_rd_objects",
      status: errors.length > 0 ? "partial" : "ok",
      detail: { ...result, errors: errors.slice(0, 20) } as never,
    });
  }
  result.errors = errors.slice(0, 50);
  return result;
}

/**
 * Põe as empresas dos funis [CS] na carteira do CS (tela Empresas, filtrável
 * por CS responsável): cria a ficha que faltar, marca como ativa, preenche o
 * CS responsável quando ainda está vazio (a distribuição feita aqui vale mais
 * que a do RD) e acerta a etapa vinda de [CS] Novos / Em atendimento.
 */
async function levarParaCarteiraCs(
  csPorEmpresa: Map<string, { stage: string | null; owner: string | null }>,
  result: RdTransformResult,
  errors: string[],
) {
  const ids = [...csPorEmpresa.keys()];
  const existentes: Row[] = [];
  for (const part of chunk(ids, 150)) {
    const { data, error } = await supabaseAdmin
      .from("cs_clients")
      .select(
        "id, company_id, cs_responsavel_id, comercial_responsavel_id, journey_stage, ativo, provenance",
      )
      .in("company_id", part);
    if (error) errors.push(`carteira CS: ${error.message}`);
    else existentes.push(...((data ?? []) as Row[]));
  }
  const comFicha = new Set(existentes.map((c) => String(c.company_id)));

  const faltam = ids.filter((id) => !comFicha.has(id));
  for (const part of chunk(faltam, 150)) {
    const { data: empresas, error } = await supabaseAdmin
      .from("companies")
      .select("id, uid, nome, tipo_lead, cnpj, site_url, owner_user_id")
      .in("id", part);
    if (error) {
      errors.push(`carteira CS: ${error.message}`);
      continue;
    }
    const linhas = ((empresas ?? []) as Row[]).map((e) => {
      const cs = csPorEmpresa.get(String(e.id));
      return {
        client_uid: String(e.uid),
        nome_empresa: String(e.nome),
        company_id: String(e.id),
        tipo_lead: e.tipo_lead ?? "empresa",
        cnpj: e.cnpj ?? null,
        site_url: e.site_url ?? null,
        comercial_responsavel_id: e.owner_user_id ?? null,
        cs_responsavel_id: cs?.owner ?? null,
        journey_stage: cs?.stage ?? "ativacao",
        ativo: true,
      };
    });
    if (!linhas.length) continue;
    const { data: criadas, error: errIns } = await supabaseAdmin
      .from("cs_clients")
      .upsert(linhas as never, { onConflict: "client_uid", ignoreDuplicates: true })
      .select("id");
    if (errIns) errors.push(`carteira CS (fichas): ${errIns.message}`);
    else result.deals.fichasCsCriadas += (criadas ?? []).length;
  }

  // Ficha que já existia sem responsável comercial herda o dono da empresa no RD.
  const donoDaEmpresa = new Map<string, string>();
  const semComercial = existentes
    .filter((c) => !c.comercial_responsavel_id)
    .map((c) => String(c.company_id));
  for (const part of chunk(semComercial, 150)) {
    const { data } = await supabaseAdmin
      .from("companies")
      .select("id, owner_user_id")
      .in("id", part)
      .not("owner_user_id", "is", null);
    for (const e of (data ?? []) as Row[]) donoDaEmpresa.set(String(e.id), String(e.owner_user_id));
  }

  for (const part of chunk(existentes, 100)) {
    await Promise.all(
      part.map(async (c) => {
        const cs = csPorEmpresa.get(String(c.company_id));
        if (!cs) return;
        const patch: Row = {};
        if (!c.ativo) patch.ativo = true;
        // CS escolhido pelo roteamento automático do Compass cede ao dono do card [CS] no RD.
        const roteado =
          (c.provenance as { cs_responsavel_id?: string } | null)?.cs_responsavel_id ===
          "roteamento";
        if (cs.owner && (!c.cs_responsavel_id || (roteado && c.cs_responsavel_id !== cs.owner)))
          patch.cs_responsavel_id = cs.owner;
        const dono = donoDaEmpresa.get(String(c.company_id));
        if (!c.comercial_responsavel_id && dono) patch.comercial_responsavel_id = dono;
        if (cs.stage && c.journey_stage !== cs.stage) patch.journey_stage = cs.stage;
        if (!Object.keys(patch).length) return;
        const { error } = await supabaseAdmin
          .from("cs_clients")
          .update(patch as never)
          .eq("id", String(c.id));
        if (error) errors.push(`carteira CS ${c.id}: ${error.message}`);
      }),
    );
  }
}
