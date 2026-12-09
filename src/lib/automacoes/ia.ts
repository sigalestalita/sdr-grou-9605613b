import { z } from "zod";
import {
  AutomacaoSchema,
  CENARIOS,
  CondicaoDoRamoSchema,
  CondicaoSchema,
  DESTINOS,
  ENTIDADES,
  GATILHOS,
  GatilhoSchema,
  OPERADORES,
  PassoSchema,
  TIPOS_GATILHO,
  TIPOS_PASSO,
  type Automacao,
} from "./modelo";

/*
 * A IA que monta automações (parte pura, sem rede):
 *  - formatoParaIa(): o formato EXATO do JSON, gerado a partir dos schemas do
 *    modelo (nomes de chave e valores permitidos nunca ficam escritos à mão);
 *  - lerRespostaDaIa()/lerAutomacaoDaIa(): tiram a automação da resposta
 *    (argumentos da ferramenta, texto com ```json, {automacao: …}), trocam
 *    apelidos comuns pelas chaves do schema (trigger → gatilho, field → campo,
 *    operator → op, steps → passos…), retiram passos de tipo que o Compass não
 *    tem (com aviso para a tela) e validam com o mesmo AutomacaoSchema.
 * Condições e gatilho nunca são descartados: um filtro a menos mudaria quem
 * entra na automação. Se não der para entender, a validação falha e a IA
 * recebe os erros para corrigir.
 */

/* ------------------------- Formato para o prompt ------------------------- */

type Zod = z.ZodTypeAny;

const NOMES = new Map<unknown, string>([
  [GatilhoSchema, "GATILHO"],
  [CondicaoSchema, "CONDICAO"],
  [PassoSchema, "PASSO"],
  [CondicaoDoRamoSchema, "CONDICAO_DO_RAMO"],
]);

/** Tira optional/default/nullable/effects; diz se é opcional e o padrão. */
function desembrulharTipo(t: Zod): { t: Zod; opcional: boolean; padrao?: unknown } {
  let opcional = false;
  let padrao: unknown;
  for (;;) {
    if (t instanceof z.ZodOptional || t instanceof z.ZodNullable) {
      opcional = opcional || t instanceof z.ZodOptional;
      t = t.unwrap();
    } else if (t instanceof z.ZodDefault) {
      opcional = true;
      padrao = t._def.defaultValue();
      t = t._def.innerType;
    } else if (t instanceof z.ZodEffects) {
      t = t._def.schema;
    } else return { t, opcional, padrao };
  }
}

function descreverTipo(t0: Zod): string {
  const nome = NOMES.get(t0);
  if (nome) return nome;
  const { t } = desembrulharTipo(t0);
  const nome2 = NOMES.get(t);
  if (nome2) return nome2;
  if (t instanceof z.ZodEnum) return (t.options as string[]).join("|");
  if (t instanceof z.ZodLiteral) return String(t.value);
  if (t instanceof z.ZodUnion) return (t.options as Zod[]).map(descreverTipo).join("|");
  if (t instanceof z.ZodArray) return `[${descreverTipo(t.element)}]`;
  if (t instanceof z.ZodBoolean) return "true|false";
  if (t instanceof z.ZodNumber) {
    const base = t.isInt ? "inteiro" : "número";
    return t.minValue != null && t.maxValue != null && t.maxValue < 1e6
      ? `${base} ${t.minValue}..${t.maxValue}`
      : base;
  }
  if (t instanceof z.ZodString) {
    if (t.isUUID) return "uuid";
    if (t.isDatetime) return "data-hora ISO";
    if (t.isEmail) return "e-mail";
    const comeca = t._def.checks.find((c) => c.kind === "startsWith");
    if (t.isURL) return comeca && "value" in comeca ? `url ${comeca.value}…` : "url";
    return "texto";
  }
  return "valor";
}

function descreverObjeto(o: z.AnyZodObject): string {
  const chaves = Object.keys(o.shape).sort((a, b) => (a === "tipo" ? -1 : b === "tipo" ? 1 : 0));
  const partes = chaves.map((k) => {
    const campo = o.shape[k] as Zod;
    const { opcional, padrao } = desembrulharTipo(campo);
    const pad =
      padrao !== undefined && !(Array.isArray(padrao) && !padrao.length)
        ? ` (padrão ${JSON.stringify(padrao)})`
        : "";
    return `"${k}"${opcional ? "?" : ""}: ${descreverTipo(campo)}${pad}`;
  });
  return `{${partes.join(", ")}}`;
}

/** Os objetos de uma união (discriminada ou não, inclusive a preguiçosa dos passos). */
function variantes(t: Zod): z.AnyZodObject[] {
  if (t instanceof z.ZodLazy) return variantes(t.schema);
  if (t instanceof z.ZodObject) return [t];
  if (t instanceof z.ZodUnion || t instanceof z.ZodDiscriminatedUnion)
    return (t.options as Zod[]).flatMap(variantes);
  return [];
}

/** Dicas que o schema não diz (formato do texto, domínio do remetente). */
const DICAS_DOS_PASSOS: Partial<Record<(typeof TIPOS_PASSO)[number], string>> = {
  enviar_email:
    "remetente_email só @grougp.com.br; corpo no formato 'texto' usa as marcações do e-mail marketing: # título, **negrito**, [texto](url), [[Botão|https://url]], linha em branco separa parágrafos",
  esperar: "horas de 0 a 23; para mais tempo use dias",
  se: "depois do ramo o fluxo segue no passo seguinte ao 'se'",
};

/** Exemplos reais (cenários prontos do Compass), já no formato do schema. */
const EXEMPLOS = ["sinaleira-vermelha", "lead-novo-email"];

export function formatoParaIa(): string {
  const l: string[] = [];
  l.push(
    "FORMATO EXATO do JSON da automação. Use SÓ estas chaves, em português e com estes nomes " +
      '(nunca "trigger", "type", "entity", "field", "operator", "steps", "conditions"). ' +
      "'?' = opcional. Valores separados por | são os ÚNICOS aceitos.",
  );
  l.push("AUTOMACAO = " + descreverObjeto(AutomacaoSchema));
  l.push("GATILHO = " + descreverObjeto(GatilhoSchema));
  l.push("CONDICAO = " + descreverObjeto(CondicaoSchema));
  l.push(
    "CONDICAO_DO_RAMO = um destes: " +
      variantes(CondicaoDoRamoSchema).map(descreverObjeto).join(" | "),
  );
  l.push(
    `PASSO = um destes (o "tipo" define as outras chaves; não existem outros tipos: ${TIPOS_PASSO.join(", ")}):`,
  );
  for (const v of variantes(PassoSchema)) {
    const tipo = (v.shape.tipo as z.ZodLiteral<string>).value as (typeof TIPOS_PASSO)[number];
    const dica = DICAS_DOS_PASSOS[tipo];
    l.push(`- ${descreverObjeto(v)}${dica ? ` — ${dica}` : ""}`);
  }
  const exemplos = EXEMPLOS.map((id) => CENARIOS.find((c) => c.id === id)?.automacao).filter(
    Boolean,
  );
  if (exemplos.length)
    l.push(
      "EXEMPLOS VÁLIDOS (só para mostrar o formato; os ids de etapa, pessoa etc. vêm do manual):\n" +
        exemplos.map((a) => JSON.stringify(a)).join("\n"),
    );
  return l.join("\n");
}

/* ---------------------------- Ler a resposta ---------------------------- */

type Rec = Record<string, unknown>;
const ehObjeto = (v: unknown): v is Rec => !!v && typeof v === "object" && !Array.isArray(v);

/** "Condições " → "condicoes"; "Etapa-Id" → "etapa_id". */
const normChave = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

/** Texto que deveria ser JSON: tira ```json … ```, texto em volta e tenta de novo. */
export function extrairJson(texto: string): unknown {
  const t = texto.trim();
  const tentativas = [t];
  const cerca = t.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (cerca) tentativas.push(cerca[1].trim());
  const ini = t.indexOf("{");
  const fim = t.lastIndexOf("}");
  if (ini >= 0 && fim > ini) tentativas.push(t.slice(ini, fim + 1));
  for (const x of tentativas) {
    try {
      return JSON.parse(x);
    } catch {
      /* próxima */
    }
  }
  return undefined;
}

const CHAVES_DE_AUTOMACAO = ["gatilho", "trigger", "passos", "steps", "acoes", "actions"];
const parecemAutomacao = (o: Rec) =>
  Object.keys(o).some((k) => CHAVES_DE_AUTOMACAO.includes(normChave(k)));

/** Onde a IA costuma embrulhar a automação. */
const EMBRULHOS = [
  "automacao",
  "automacao_json",
  "automation",
  "automation_json",
  "json",
  "resultado",
  "result",
  "data",
  "arguments",
  "parameters",
  "propor_automacao",
];

/** Acha o objeto da automação dentro do que veio (string, cercas, {automacao: …}). */
export function desembrulharAutomacao(v: unknown, nivel = 0): unknown {
  if (nivel > 4) return v;
  if (typeof v === "string") {
    const j = extrairJson(v);
    return j === undefined ? v : desembrulharAutomacao(j, nivel + 1);
  }
  if (Array.isArray(v)) return v.length === 1 ? desembrulharAutomacao(v[0], nivel + 1) : v;
  if (!ehObjeto(v) || parecemAutomacao(v)) return v;
  const candidatos = Object.entries(v)
    .filter(([k]) => EMBRULHOS.includes(normChave(k)))
    .map(([, x]) => desembrulharAutomacao(x, nivel + 1));
  return (
    candidatos.find((c) => ehObjeto(c) && parecemAutomacao(c)) ??
    candidatos.find((c) => ehObjeto(c) && Object.keys(c).length) ??
    v
  );
}

/**
 * Tira explicação e automação da resposta: argumentos da ferramenta (texto
 * JSON) ou, se a IA respondeu em texto, o JSON que estiver nele.
 */
export function lerRespostaDaIa(
  argumentos: string | undefined | null,
  conteudo?: string | null,
): { explicacao: string; automacao: unknown } | null {
  for (const fonte of [argumentos, conteudo]) {
    if (!fonte?.trim()) continue;
    const j = extrairJson(fonte);
    if (j === undefined) continue;
    const explicacao = ehObjeto(j)
      ? Object.entries(j).find(([k]) =>
          ["explicacao", "explanation", "resumo"].includes(normChave(k)),
        )?.[1]
      : undefined;
    return {
      explicacao: typeof explicacao === "string" ? explicacao : "",
      automacao: desembrulharAutomacao(j),
    };
  }
  return null;
}

/* --------------------------- Apelidos de chave --------------------------- */

function mapaDeApelidos(apelidos: Record<string, string[]>) {
  const m = new Map<string, string>();
  for (const [canon, lista] of Object.entries(apelidos)) {
    m.set(normChave(canon), canon);
    for (const a of lista) m.set(normChave(a), canon);
  }
  return m;
}

/** Troca chaves-apelido pela do schema; a chave certa, se vier, vence. null some. */
function comChaves(o: Rec, mapa: Map<string, string>): Rec {
  const out: Rec = {};
  const entradas = Object.entries(o).filter(([, v]) => v !== null && v !== undefined);
  for (const [k, v] of entradas)
    if (mapa.get(normChave(k)) === k || !mapa.has(normChave(k))) out[k] = v;
  for (const [k, v] of entradas) {
    const c = mapa.get(normChave(k));
    if (c && c !== k && out[c] === undefined) out[c] = v;
  }
  return out;
}

const APELIDOS_AUTOMACAO = mapaDeApelidos({
  nome: ["name", "titulo", "title"],
  descricao: ["description", "descrição"],
  gatilho: ["trigger", "quando", "when", "evento", "event"],
  condicoes: ["conditions", "condições", "condicao", "condição", "filtros", "filters", "filtro"],
  passos: ["steps", "acoes", "ações", "actions", "fluxo", "flow"],
  limite_diario: ["daily_limit", "limite", "limitediario", "limite_por_dia", "limit"],
  entidade: ["entity", "objeto", "object"],
});

const APELIDOS_GATILHO = mapaDeApelidos({
  tipo: ["type", "kind", "evento", "event", "trigger", "gatilho"],
  entidade: ["entity", "entity_type", "objeto", "object", "alvo", "registro"],
  etapas: [
    "stages",
    "etapa",
    "stage",
    "stage_ids",
    "etapa_ids",
    "etapas_ids",
    "stage_id",
    "etapa_id",
  ],
  dias: ["days", "dia", "day"],
  campanha_id: ["campaign_id", "campanha", "campaign"],
  automacao_id: ["automation_id"],
  min_aberturas: ["min_opens"],
});

const APELIDOS_CONDICAO = mapaDeApelidos({
  campo: [
    "field",
    "nome_campo",
    "coluna",
    "column",
    "key",
    "atributo",
    "attribute",
    "property",
    "propriedade",
  ],
  op: [
    "operator",
    "operador",
    "operacao",
    "operação",
    "operation",
    "comparador",
    "comparator",
    "comparison",
  ],
  valor: ["value", "valores", "values"],
  de: ["from", "inicio", "início", "start", "desde"],
  ate: ["até", "to", "fim", "end"],
  dias: ["days"],
  ref: ["referencia", "referência", "reference", "ref_id"],
});

const APELIDOS_PASSO = mapaDeApelidos({
  tipo: ["type", "acao", "ação", "action", "kind"],
  dias: ["days"],
  horas: ["hours"],
  para: ["to", "destino", "destinatario", "destinatário", "recipient", "target", "assignee"],
  titulo: ["title", "título"],
  mensagem: ["message"],
  prazo_dias: ["due_days", "prazo", "prazo_em_dias"],
  instrucao: ["instrução", "instructions", "instruction"],
  assunto: ["subject"],
  corpo: ["body", "conteudo", "conteúdo", "content"],
  remetente: ["from", "sender"],
  template_id: ["template", "template_whatsapp"],
  campo: ["field"],
  valor: ["value"],
  nome: ["name"],
  pipeline_id: ["funil_id", "funil", "pipeline"],
  prioridade: ["priority"],
  url: ["endpoint", "webhook_url"],
  condicao: ["condição", "condition", "if", "se"],
  entao: ["então", "then", "sim", "yes", "if_true"],
  senao: ["senão", "else", "nao", "não", "no", "if_false"],
});

const APELIDOS_RAMO = mapaDeApelidos({
  tipo: ["type", "kind"],
  passo: ["step", "step_id", "passo_id", "email", "email_id"],
  condicoes: ["conditions", "condições", "filtros", "filters"],
});

/* -------------------------- Apelidos de valores -------------------------- */

function mapaDeValores<T extends string>(validos: readonly T[], apelidos: Record<string, T>) {
  const m = new Map<string, T>();
  for (const v of validos) m.set(normChave(v), v);
  for (const [a, v] of Object.entries(apelidos)) m.set(normChave(a), v);
  return (x: unknown): unknown => (typeof x === "string" ? (m.get(normChave(x)) ?? x) : x);
}

const tipoDeGatilho = mapaDeValores(TIPOS_GATILHO, {
  created: "criado",
  create: "criado",
  criacao: "criado",
  novo: "criado",
  new: "criado",
  stage: "etapa",
  stage_change: "etapa",
  stage_changed: "etapa",
  mudou_etapa: "etapa",
  entrou_na_etapa: "etapa",
  mudanca_de_etapa: "etapa",
  won: "ganho",
  deal_won: "ganho",
  negocio_ganho: "ganho",
  lost: "perdido",
  deal_lost: "perdido",
  negocio_perdido: "perdido",
  date: "data",
  no_activity: "sem_atividade",
  inactivity: "sem_atividade",
  inativo: "sem_atividade",
  email_opened: "email_aberto",
  abriu_email: "email_aberto",
  email_clicked: "email_clicado",
  clicou_email: "email_clicado",
  audience: "publico",
  segmento: "publico",
});

const entidade = mapaDeValores(ENTIDADES, {
  leads: "lead",
  deal: "negocio",
  deals: "negocio",
  negocios: "negocio",
  oportunidade: "negocio",
  opportunity: "negocio",
  client: "cliente",
  customer: "cliente",
  clientes: "cliente",
  tickets: "ticket",
  chamado: "ticket",
});

const operador = mapaDeValores(OPERADORES, {
  "=": "igual",
  "==": "igual",
  "===": "igual",
  eq: "igual",
  equals: "igual",
  equal: "igual",
  igual_a: "igual",
  is: "igual",
  "!=": "diferente",
  "<>": "diferente",
  neq: "diferente",
  not_equals: "diferente",
  diferente_de: "diferente",
  contains: "contem",
  includes: "contem",
  like: "contem",
  in: "em",
  one_of: "em",
  um_destes: "em",
  ">": "maior",
  gt: "maior",
  greater_than: "maior",
  maior_que: "maior",
  "<": "menor",
  lt: "menor",
  less_than: "menor",
  menor_que: "menor",
  between: "entre",
  last_days: "ultimos_dias",
  nos_ultimos_dias: "ultimos_dias",
  next_days: "proximos_dias",
  nos_proximos_dias: "proximos_dias",
  before: "antes",
  after: "depois",
  empty: "vazio",
  is_empty: "vazio",
  is_null: "vazio",
  vazia: "vazio",
  not_empty: "preenchido",
  is_not_empty: "preenchido",
  not_null: "preenchido",
  filled: "preenchido",
  preenchida: "preenchido",
  happened: "aconteceu",
  occurred: "aconteceu",
  not_happened: "nao_aconteceu",
  did_not_happen: "nao_aconteceu",
});

const tipoDePasso = mapaDeValores(TIPOS_PASSO, {
  wait: "esperar",
  delay: "esperar",
  aguardar: "esperar",
  espera: "esperar",
  notify: "notificar",
  notification: "notificar",
  notificacao: "notificar",
  avisar: "notificar",
  aviso: "notificar",
  task: "criar_tarefa",
  create_task: "criar_tarefa",
  tarefa: "criar_tarefa",
  email: "enviar_email",
  send_email: "enviar_email",
  "e-mail": "enviar_email",
  enviar_e_mail: "enviar_email",
  whatsapp: "enviar_whatsapp",
  send_whatsapp: "enviar_whatsapp",
  update_field: "mudar_campo",
  set_field: "mudar_campo",
  alterar_campo: "mudar_campo",
  atualizar_campo: "mudar_campo",
  add_tag: "adicionar_tag",
  tag: "adicionar_tag",
  create_deal: "criar_negocio",
  criar_oportunidade: "criar_negocio",
  open_ticket: "abrir_ticket",
  create_ticket: "abrir_ticket",
  criar_ticket: "abrir_ticket",
  http: "webhook",
  http_request: "webhook",
  chamar_webhook: "webhook",
  if: "se",
  condicao: "se",
  branch: "se",
  ramo: "se",
});

const tipoDeRamo = mapaDeValores(
  ["campanha_sem_retorno", "abriu_email", "clicou_email", "campos"] as const,
  {
    email_opened: "abriu_email",
    opened: "abriu_email",
    abriu: "abriu_email",
    email_clicked: "clicou_email",
    clicked: "clicou_email",
    clicou: "clicou_email",
    fields: "campos",
    conditions: "campos",
    condicoes: "campos",
  },
);

const destino = mapaDeValores([...DESTINOS, "contato"] as const, {
  owner: "responsavel",
  dono: "responsavel",
  responsible: "responsavel",
  responsavel_do_registro: "responsavel",
  manager: "gestao",
  managers: "gestao",
  gestor: "gestao",
  gerencia: "gestao",
  executive: "executivo",
  contact: "contato",
});

const minusculo = (v: unknown) => (typeof v === "string" ? normChave(v) : v);

/** "2" → 2; o resto fica como veio (o schema reclama, se for o caso). */
function numero(v: unknown): unknown {
  if (typeof v === "string" && v.trim() && !Number.isNaN(Number(v.trim()))) return Number(v);
  return v;
}

const lista = (v: unknown): unknown => (v === undefined ? v : Array.isArray(v) ? v : [v]);

/* ------------------------------ Normalizar ------------------------------ */

function normalizarCondicao(c: unknown): unknown {
  if (!ehObjeto(c)) return c;
  const o = comChaves(c, APELIDOS_CONDICAO);
  if (o.op !== undefined) o.op = operador(o.op);
  if (o.dias !== undefined) o.dias = numero(o.dias);
  if (typeof o.valor === "boolean") o.valor = String(o.valor);
  if (Array.isArray(o.valor)) o.valor = o.valor.map((x) => (typeof x === "string" ? x : String(x)));
  return o;
}

function normalizarCondicoes(v: unknown): unknown {
  const l = lista(v);
  return Array.isArray(l) ? l.map(normalizarCondicao) : l;
}

function normalizarRamo(c: unknown): unknown {
  if (!ehObjeto(c)) return c;
  // Condição de campo solta ({campo, op, …}) vira {tipo: "campos", condicoes: [ela]}.
  const solta = comChaves(c, APELIDOS_CONDICAO);
  if (solta.campo !== undefined && solta.op !== undefined && c.tipo === undefined)
    return { tipo: "campos", condicoes: [normalizarCondicao(c)] };
  const o = comChaves(c, APELIDOS_RAMO);
  if (o.tipo === undefined && o.condicoes !== undefined) o.tipo = "campos";
  o.tipo = tipoDeRamo(o.tipo);
  if (o.condicoes !== undefined) o.condicoes = normalizarCondicoes(o.condicoes);
  return o;
}

function rotuloDoTipo(v: unknown) {
  return typeof v === "string" && v.trim() ? `“${v.trim()}”` : "sem tipo";
}

function normalizarPassos(v: unknown, avisos: string[], onde: string): unknown {
  const l = lista(v);
  if (!Array.isArray(l)) return l;
  const out: unknown[] = [];
  l.forEach((p, i) => {
    const n = `${onde}${i + 1}`;
    if (!ehObjeto(p)) {
      avisos.push(`O passo ${n} veio em branco e foi retirado.`);
      return;
    }
    const o = comChaves(p, APELIDOS_PASSO);
    const original = o.tipo;
    o.tipo = tipoDePasso(o.tipo);
    if (!(TIPOS_PASSO as readonly unknown[]).includes(o.tipo)) {
      avisos.push(
        `O passo ${n} (${rotuloDoTipo(original)}) não existe nas automações do Compass e foi retirado.`,
      );
      return;
    }
    for (const k of ["dias", "horas", "prazo_dias"]) if (o[k] !== undefined) o[k] = numero(o[k]);
    if (o.tipo === "esperar" && typeof o.horas === "number" && o.horas > 23) {
      o.dias = (typeof o.dias === "number" ? o.dias : 0) + Math.floor(o.horas / 24);
      o.horas = o.horas % 24;
    }
    if (o.tipo === "criar_negocio" && o.valor !== undefined) o.valor = numero(o.valor);
    if (o.tipo === "mudar_campo" && (typeof o.valor === "number" || typeof o.valor === "boolean"))
      o.valor = String(o.valor);
    if (o.tipo === "adicionar_tag" && Array.isArray(o.tag) && o.tag.length === 1) o.tag = o.tag[0];
    if (o.para !== undefined) o.para = destino(o.para);
    if (o.prioridade !== undefined) o.prioridade = minusculo(o.prioridade);
    if (o.remetente !== undefined) o.remetente = minusculo(o.remetente);
    if (o.formato !== undefined) o.formato = minusculo(o.formato);
    if (o.tipo === "se") {
      o.condicao = normalizarRamo(o.condicao);
      o.entao = normalizarPassos(o.entao ?? [], avisos, `${n}.sim.`);
      o.senao = normalizarPassos(o.senao ?? [], avisos, `${n}.não.`);
    }
    out.push(o);
  });
  return out;
}

function normalizarGatilho(g: unknown, a: Rec): unknown {
  // "gatilho": "ganho" → {tipo: "ganho"}
  const bruto = typeof g === "string" ? { tipo: g } : g;
  if (!ehObjeto(bruto)) return bruto;
  const o = comChaves(bruto, APELIDOS_GATILHO);
  // A entidade às vezes vem fora do gatilho.
  if (o.entidade === undefined && a.entidade !== undefined) o.entidade = a.entidade;
  o.tipo = tipoDeGatilho(o.tipo);
  o.entidade = entidade(o.entidade);
  // Gatilho que só vale para uma entidade (ganho/perdido → negócio): completa.
  const def = GATILHOS[o.tipo as keyof typeof GATILHOS];
  if (o.entidade === undefined && def?.entidades.length === 1) o.entidade = def.entidades[0];
  if (typeof o.etapas === "string") o.etapas = [o.etapas];
  if (o.dias !== undefined) o.dias = numero(o.dias);
  if (o.min_aberturas !== undefined) o.min_aberturas = numero(o.min_aberturas);
  return o;
}

/**
 * Leva a saída da IA para o formato do schema (sem validar). Avisos: o que
 * foi retirado (passos que o Compass não tem), para mostrar na tela.
 */
export function normalizarAutomacaoDaIa(bruto: unknown): { automacao: unknown; avisos: string[] } {
  const avisos: string[] = [];
  const v = desembrulharAutomacao(bruto);
  if (!ehObjeto(v)) return { automacao: v, avisos };
  const a = comChaves(v, APELIDOS_AUTOMACAO);
  if (a.gatilho !== undefined) a.gatilho = normalizarGatilho(a.gatilho, a);
  delete a.entidade;
  if (a.condicoes !== undefined) a.condicoes = normalizarCondicoes(a.condicoes);
  if (a.passos !== undefined) a.passos = normalizarPassos(a.passos, avisos, "");
  if (a.limite_diario !== undefined) a.limite_diario = numero(a.limite_diario);
  if (a.nome === undefined || (typeof a.nome === "string" && a.nome.trim().length < 3))
    a.nome = "Automação montada pela IA";
  return { automacao: a, avisos };
}

export type LeituraDaIa =
  | { ok: true; automacao: Automacao; avisos: string[] }
  | { ok: false; erros: string[]; avisos: string[] };

/** Normaliza e valida com o AutomacaoSchema (o mesmo da tela e do salvar). */
export function lerAutomacaoDaIa(bruto: unknown): LeituraDaIa {
  const { automacao, avisos } = normalizarAutomacaoDaIa(bruto);
  const r = AutomacaoSchema.safeParse(automacao);
  if (r.success) return { ok: true, automacao: r.data, avisos };
  return {
    ok: false,
    avisos,
    erros: r.error.issues.map((i) => `${i.path.join(".") || "automacao"}: ${i.message}`),
  };
}
