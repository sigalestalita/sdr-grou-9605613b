import { z } from "zod";

/*
 * Automações do Compass: "quando X acontecer, se Y, faça Z".
 *
 * Substitui o que hoje roda no Make, na Pluga e nos fluxos do RD. Só a gestão
 * cria e liga. Este arquivo é a parte pura (sem banco): o formato de uma
 * automação, o catálogo de gatilhos, campos e ações (que a tela e a IA usam),
 * as condições, as variáveis dos textos e os cenários prontos. O motor que
 * roda fica em motor.server.ts.
 */

export const ENTIDADES = ["lead", "negocio", "cliente", "ticket"] as const;
export type Entidade = (typeof ENTIDADES)[number];
export const NOME_ENTIDADE: Record<Entidade, string> = {
  lead: "Lead (SDR)",
  negocio: "Negócio",
  cliente: "Cliente (CS)",
  ticket: "Ticket do CS",
};

/* ------------------------------ Gatilhos ------------------------------ */

export const TIPOS_GATILHO = [
  "criado",
  "etapa",
  "ganho",
  "perdido",
  "data",
  "sem_atividade",
  "email_aberto",
  "email_clicado",
  "publico",
] as const;
export type TipoGatilho = (typeof TIPOS_GATILHO)[number];

export const GATILHOS: Record<TipoGatilho, { nome: string; ajuda: string; entidades: Entidade[] }> =
  {
    criado: {
      nome: "Quando é criado",
      ajuda: "Lead que entra, negócio aberto, cliente novo no CS, ticket aberto.",
      entidades: ["lead", "negocio", "cliente", "ticket"],
    },
    etapa: {
      nome: "Quando entra numa etapa",
      ajuda: "Lead ou negócio chega numa das etapas escolhidas.",
      entidades: ["lead", "negocio"],
    },
    ganho: { nome: "Quando o negócio é ganho", ajuda: "Venda registrada.", entidades: ["negocio"] },
    perdido: {
      nome: "Quando o negócio é perdido",
      ajuda: "Perda registrada.",
      entidades: ["negocio"],
    },
    data: {
      nome: "X dias antes de uma data",
      ajuda: "Renovação do cliente ou reunião do negócio chegando.",
      entidades: ["cliente", "negocio"],
    },
    sem_atividade: {
      nome: "Sem atividade há X dias",
      ajuda: "Cliente sem contato, negócio aberto parado, lead sem toque.",
      entidades: ["cliente", "negocio", "lead"],
    },
    email_aberto: {
      nome: "Quando abre um e-mail",
      ajuda:
        "E-mail de campanha (lead) ou de outra automação (lead, negócio, cliente). Escolha qual ou deixe “qualquer”.",
      entidades: ["lead", "negocio", "cliente"],
    },
    email_clicado: {
      nome: "Quando clica num link do e-mail",
      ajuda: "Clique em e-mail de campanha (lead) ou de outra automação (lead, negócio, cliente).",
      entidades: ["lead", "negocio", "cliente"],
    },
    publico: {
      nome: "Quem se encaixa no filtro (público)",
      ajuda:
        "Entra todo registro que passa no filtro, inclusive os antigos (ex.: negócios ganhos de 01/10 a 31/10, leads que abriram o e-mail X). Cada um entra uma vez; quem passar a se encaixar depois também entra.",
      entidades: ["lead", "negocio", "cliente", "ticket"],
    },
  };

/** Campo de data que o gatilho "data" olha, por entidade. */
export const CAMPO_DATA: Partial<Record<Entidade, { campo: string; nome: string }>> = {
  cliente: { campo: "data_renovacao", nome: "Renovação do contrato" },
  negocio: { campo: "reuniao_em", nome: "Reunião marcada" },
};

export const GatilhoSchema = z.object({
  tipo: z.enum(TIPOS_GATILHO),
  entidade: z.enum(ENTIDADES),
  /** etapa: ids das etapas (pipeline_stages para negócio, stages para lead). */
  etapas: z.array(z.string()).max(30).optional(),
  /** data: quantos dias antes; sem_atividade: há quantos dias. */
  dias: z.number().int().min(0).max(730).optional(),
  /** email_aberto/email_clicado: de qual campanha ou automação (vazio = qualquer). */
  campanha_id: z.string().uuid().optional(),
  automacao_id: z.string().uuid().optional(),
  min_aberturas: z.number().int().min(2).max(2).optional(),
});
export type Gatilho = z.infer<typeof GatilhoSchema>;

/* ------------------------------ Condições ----------------------------- */

export const OPERADORES = [
  "igual",
  "diferente",
  "contem",
  "em",
  "maior",
  "menor",
  "entre",
  "ultimos_dias",
  "proximos_dias",
  "antes",
  "depois",
  "vazio",
  "preenchido",
  "aconteceu",
  "nao_aconteceu",
] as const;
export type Operador = (typeof OPERADORES)[number];
export const NOME_OPERADOR: Record<Operador, string> = {
  igual: "é igual a",
  diferente: "é diferente de",
  contem: "contém",
  em: "é um destes",
  maior: "é maior que",
  menor: "é menor que",
  entre: "está entre",
  ultimos_dias: "nos últimos (dias)",
  proximos_dias: "nos próximos (dias)",
  antes: "antes de",
  depois: "depois de",
  vazio: "está vazio",
  preenchido: "está preenchido",
  aconteceu: "sim",
  nao_aconteceu: "não",
};

export type TipoCampo =
  | "texto"
  | "numero"
  | "pessoa"
  | "etapa"
  | "lista"
  | "data"
  | "funil"
  /** Aconteceu ou não (e-mail recebido, WhatsApp respondido…), com período e referência opcionais. */
  | "sinal";
export type Campo = {
  campo: string;
  nome: string;
  tipo: TipoCampo;
  opcoes?: string[];
  /** Grupo no seletor: "Lead", "Empresa", "E-mail", "WhatsApp"… */
  grupo?: string;
  /** Sinal com referência: qual campanha de e-mail ou qual formulário/página. */
  ref?: "campanha" | "formulario";
};

/** Operadores que fazem sentido para cada tipo de campo. */
export const OPERADORES_POR_TIPO: Record<TipoCampo, Operador[]> = {
  texto: ["igual", "diferente", "contem", "em", "vazio", "preenchido"],
  lista: ["igual", "diferente", "em", "vazio", "preenchido"],
  pessoa: ["igual", "diferente", "em", "vazio", "preenchido"],
  etapa: ["igual", "diferente", "em"],
  funil: ["igual", "diferente", "em"],
  numero: ["igual", "diferente", "maior", "menor", "entre", "vazio", "preenchido"],
  data: [
    "entre",
    "ultimos_dias",
    "proximos_dias",
    "antes",
    "depois",
    "igual",
    "vazio",
    "preenchido",
  ],
  sinal: ["aconteceu", "nao_aconteceu"],
};

/* Campos de outras partes, que valem para várias entidades (o banco resolve). */
const CAMPOS_EMPRESA: Campo[] = [
  { campo: "empresa.nome", nome: "Nome da empresa", tipo: "texto", grupo: "Empresa" },
  { campo: "empresa.segmento", nome: "Segmento", tipo: "texto", grupo: "Empresa" },
  { campo: "empresa.porte", nome: "Porte", tipo: "texto", grupo: "Empresa" },
  {
    campo: "empresa.tipo_lead",
    nome: "Tipo de cliente",
    tipo: "lista",
    opcoes: ["empresa", "consultoria", "pessoa_fisica"],
    grupo: "Empresa",
  },
  {
    campo: "empresa.num_funcionarios",
    nome: "Nº de funcionários",
    tipo: "numero",
    grupo: "Empresa",
  },
  { campo: "empresa.cidade", nome: "Cidade", tipo: "texto", grupo: "Empresa" },
  { campo: "empresa.estado", nome: "Estado (UF)", tipo: "texto", grupo: "Empresa" },
  { campo: "empresa.fonte_original", nome: "Fonte original", tipo: "texto", grupo: "Empresa" },
  { campo: "empresa.cliente", nome: "É cliente ativo do CS", tipo: "sinal", grupo: "Empresa" },
  { campo: "empresa.comprou", nome: "Já comprou (negócio ganho)", tipo: "sinal", grupo: "Empresa" },
];
const CAMPOS_EMAIL: Campo[] = [
  {
    campo: "email.recebeu",
    nome: "Recebeu e-mail",
    tipo: "sinal",
    grupo: "E-mail",
    ref: "campanha",
  },
  { campo: "email.abriu", nome: "Abriu e-mail", tipo: "sinal", grupo: "E-mail", ref: "campanha" },
  {
    campo: "email.clicou",
    nome: "Clicou em e-mail",
    tipo: "sinal",
    grupo: "E-mail",
    ref: "campanha",
  },
  { campo: "email.descadastrou", nome: "Pediu descadastro", tipo: "sinal", grupo: "E-mail" },
];
const CAMPOS_WHATSAPP: Campo[] = [
  { campo: "whatsapp.respondeu", nome: "Respondeu no WhatsApp", tipo: "sinal", grupo: "WhatsApp" },
  {
    campo: "whatsapp.recebeu",
    nome: "Recebeu mensagem no WhatsApp",
    tipo: "sinal",
    grupo: "WhatsApp",
  },
];
const CAMPO_FORMULARIO: Campo = {
  campo: "formulario.converteu",
  nome: "Converteu em formulário/página",
  tipo: "sinal",
  grupo: "Formulários",
  ref: "formulario",
};

/**
 * Campos que dá para usar em filtros e condições (e que a IA conhece), por
 * entidade. O banco tem a mesma lista em automacao_expr — mudou aqui, mude lá.
 */
export const CAMPOS: Record<Entidade, Campo[]> = {
  lead: [
    ...(
      [
        { campo: "name", nome: "Nome", tipo: "texto" },
        { campo: "email", nome: "E-mail", tipo: "texto" },
        { campo: "phone", nome: "Telefone", tipo: "texto" },
        { campo: "company_name", nome: "Empresa (como veio no lead)", tipo: "texto" },
        {
          campo: "lead_type",
          nome: "Tipo",
          tipo: "lista",
          opcoes: ["empresa", "pessoa_fisica", "consultoria"],
        },
        { campo: "company_size", nome: "Porte", tipo: "texto" },
        { campo: "company_segment", nome: "Segmento", tipo: "texto" },
        { campo: "position", nome: "Cargo", tipo: "texto" },
        {
          campo: "priority",
          nome: "Prioridade",
          tipo: "lista",
          opcoes: ["alta", "media", "baixa"],
        },
        { campo: "source", nome: "Origem", tipo: "texto" },
        { campo: "channel", nome: "Canal", tipo: "texto" },
        { campo: "campaign", nome: "Campanha", tipo: "texto" },
        { campo: "ad_name", nome: "Anúncio", tipo: "texto" },
        { campo: "form_name", nome: "Formulário (Meta/RD)", tipo: "texto" },
        { campo: "assigned_to", nome: "SDR", tipo: "pessoa" },
        { campo: "executivo_id", nome: "Executivo", tipo: "pessoa" },
        { campo: "stage_id", nome: "Etapa", tipo: "etapa" },
        { campo: "lost_reason", nome: "Motivo de perda", tipo: "texto" },
        { campo: "score", nome: "Pontuação", tipo: "numero" },
        { campo: "cadence_status", nome: "Status da cadência", tipo: "texto" },
        { campo: "created_at", nome: "Entrou em", tipo: "data" },
        { campo: "converted_at", nome: "Converteu em", tipo: "data" },
        { campo: "first_approach_at", nome: "1º contato em", tipo: "data" },
        { campo: "meeting_booked_at", nome: "Reunião marcada em", tipo: "data" },
        { campo: "meeting_at", nome: "Data da reunião", tipo: "data" },
        { campo: "last_touch_at", nome: "Último toque em", tipo: "data" },
      ] as Campo[]
    ).map((c) => ({ ...c, grupo: "Lead" })),
    ...CAMPOS_EMPRESA,
    ...CAMPOS_EMAIL,
    ...CAMPOS_WHATSAPP,
    CAMPO_FORMULARIO,
  ],
  negocio: [
    ...(
      [
        { campo: "nome", nome: "Nome do negócio", tipo: "texto" },
        { campo: "status", nome: "Situação", tipo: "lista", opcoes: ["open", "won", "lost"] },
        { campo: "amount", nome: "Valor", tipo: "numero" },
        { campo: "pipeline_id", nome: "Funil", tipo: "funil" },
        { campo: "stage_id", nome: "Etapa", tipo: "etapa" },
        {
          campo: "temperatura",
          nome: "Temperatura",
          tipo: "lista",
          opcoes: ["fria", "morna", "quente"],
        },
        { campo: "fonte", nome: "Origem (fonte)", tipo: "texto" },
        { campo: "campanha", nome: "Campanha", tipo: "texto" },
        {
          campo: "tipo_venda",
          nome: "Tipo de venda",
          tipo: "lista",
          opcoes: [
            "novos",
            "novos_consultoria",
            "upsell",
            "cross_sell",
            "indicacao",
            "self_guru",
            "Cliente novo",
            "Recompra",
            "Cross sell",
          ],
        },
        { campo: "categoria_venda", nome: "Categoria da venda", tipo: "texto" },
        { campo: "produtos_texto", nome: "Produtos", tipo: "texto" },
        {
          campo: "venda_para_cs",
          nome: "Cliente novo com licença PDA, crédito DG ou QR",
          tipo: "lista",
          opcoes: ["sim", "nao"],
        },
        { campo: "lost_reason", nome: "Motivo de perda", tipo: "texto" },
        { campo: "executivo_user_id", nome: "Executivo", tipo: "pessoa" },
        { campo: "owner_user_id", nome: "Dono", tipo: "pessoa" },
        {
          campo: "vendido_por",
          nome: "Vendido por (executivo, senão dono)",
          tipo: "pessoa",
        },
        { campo: "sdr_user_id", nome: "SDR", tipo: "pessoa" },
        { campo: "created_at", nome: "Criado em", tipo: "data" },
        { campo: "closed_at", nome: "Fechado em (ganho/perdido)", tipo: "data" },
        { campo: "reuniao_em", nome: "Reunião em", tipo: "data" },
        { campo: "proposta_aceita_em", nome: "Proposta aceita em", tipo: "data" },
        { campo: "faturado_em", nome: "Faturado em", tipo: "data" },
      ] as Campo[]
    ).map((c) => ({ ...c, grupo: "Negócio" })),
    ...CAMPOS_EMPRESA,
    ...CAMPOS_EMAIL,
    ...CAMPOS_WHATSAPP,
    CAMPO_FORMULARIO,
  ],
  cliente: [
    ...(
      [
        { campo: "nome_empresa", nome: "Empresa", tipo: "texto" },
        { campo: "tipo_servico", nome: "Serviço", tipo: "texto" },
        { campo: "journey_stage", nome: "Etapa da jornada", tipo: "texto" },
        {
          campo: "current_signal",
          nome: "Sinaleira",
          tipo: "lista",
          opcoes: ["azul", "verde", "amarelo", "vermelho", "preto", "sem_dado"],
        },
        { campo: "health_score", nome: "Saúde (0-100)", tipo: "numero" },
        { campo: "aporte_valor", nome: "Valor do contrato", tipo: "numero" },
        { campo: "porte", nome: "Porte", tipo: "texto" },
        { campo: "setor", nome: "Setor", tipo: "texto" },
        { campo: "cs_responsavel_id", nome: "CS responsável", tipo: "pessoa" },
        { campo: "comercial_responsavel_id", nome: "Executivo da conta", tipo: "pessoa" },
        { campo: "ativo", nome: "Ativo", tipo: "lista", opcoes: ["sim", "nao"] },
        { campo: "data_renovacao", nome: "Renovação do contrato", tipo: "data" },
        { campo: "data_inicio_contrato", nome: "Início do contrato", tipo: "data" },
        { campo: "last_contact_at", nome: "Último contato em", tipo: "data" },
        { campo: "created_at", nome: "Cliente desde", tipo: "data" },
      ] as Campo[]
    ).map((c) => ({ ...c, grupo: "Cliente" })),
    ...CAMPOS_EMPRESA,
    ...CAMPOS_WHATSAPP,
    CAMPO_FORMULARIO,
  ],
  ticket: [
    ...(
      [
        { campo: "titulo", nome: "Título", tipo: "texto" },
        {
          campo: "prioridade",
          nome: "Prioridade",
          tipo: "lista",
          opcoes: ["baixa", "normal", "alta", "urgente"],
        },
        { campo: "categoria", nome: "Categoria", tipo: "texto" },
        { campo: "status", nome: "Status", tipo: "texto" },
        { campo: "canal", nome: "Canal", tipo: "texto" },
        { campo: "responsavel_id", nome: "Responsável", tipo: "pessoa" },
        { campo: "created_at", nome: "Aberto em", tipo: "data" },
        { campo: "resolvido_em", nome: "Resolvido em", tipo: "data" },
      ] as Campo[]
    ).map((c) => ({ ...c, grupo: "Ticket" })),
    ...CAMPOS_EMPRESA,
  ],
};

export const CondicaoSchema = z.object({
  campo: z.string().min(1).max(60),
  op: z.enum(OPERADORES),
  valor: z.union([z.string(), z.number(), z.array(z.string())]).optional(),
  /** "entre": de/até (datas aaaa-mm-dd ou números); sinais: período opcional. */
  de: z.string().max(40).optional(),
  ate: z.string().max(40).optional(),
  /** "ultimos_dias"/"proximos_dias" e sinais "nos últimos N dias". */
  dias: z.number().int().min(0).max(3650).optional(),
  /** Sinal com referência: id da campanha de e-mail ou do formulário. */
  ref: z.string().uuid().optional(),
});
export type Condicao = z.infer<typeof CondicaoSchema>;

const norm = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Todas as condições valem (E). Campo desconhecido não passa. */
export function passaNasCondicoes(
  registro: Record<string, unknown>,
  condicoes: Condicao[],
): boolean {
  return condicoes.every((c) => {
    const v = registro[c.campo];
    const vazio = v === null || v === undefined || (typeof v === "string" && !v.trim());
    switch (c.op) {
      case "vazio":
        return vazio;
      case "preenchido":
        return !vazio;
      case "igual":
        return norm(v) === norm(c.valor);
      case "diferente":
        return norm(v) !== norm(c.valor);
      case "contem":
        return norm(v).includes(norm(c.valor));
      case "em": {
        const lista = Array.isArray(c.valor) ? c.valor : String(c.valor ?? "").split(",");
        return lista.map(norm).includes(norm(v));
      }
      case "maior":
        return !vazio && Number(v) > Number(c.valor);
      case "menor":
        return !vazio && Number(v) < Number(c.valor);
    }
  });
}

/* -------------------------------- Ações ------------------------------- */

export const TIPOS_PASSO = [
  "esperar",
  "notificar",
  "criar_tarefa",
  "enviar_email",
  "enviar_whatsapp",
  "mudar_campo",
  "adicionar_tag",
  "criar_negocio",
  "abrir_ticket",
  "webhook",
  "se",
] as const;
export type TipoPasso = (typeof TIPOS_PASSO)[number];

/** Quem recebe: um papel do registro ou uma pessoa (id). */
export const DESTINOS = [
  "responsavel",
  "cs",
  "executivo",
  "sdr",
  "gestao",
  "cs_empresa",
  "comercial_empresa",
] as const;
export const NOME_DESTINO: Record<(typeof DESTINOS)[number], string> = {
  responsavel: "Responsável do registro",
  cs: "CS da conta",
  executivo: "Executivo",
  sdr: "SDR",
  gestao: "Gestão",
  cs_empresa: "CS responsável pela empresa",
  comercial_empresa: "Comercial responsável pela empresa",
};

export const PASSOS: Record<TipoPasso, { nome: string; ajuda: string; entidades: Entidade[] }> = {
  esperar: {
    nome: "Esperar",
    ajuda: "Dias e/ou horas antes do próximo passo.",
    entidades: [...ENTIDADES],
  },
  notificar: {
    nome: "Avisar no sino",
    ajuda: "Notificação no Compass para alguém do time.",
    entidades: [...ENTIDADES],
  },
  criar_tarefa: {
    nome: "Criar tarefa",
    ajuda: "Cliente: tarefa do CS. Negócio: próximo passo. Lead: próximo follow-up.",
    entidades: ["cliente", "negocio", "lead"],
  },
  enviar_email: {
    nome: "Enviar e-mail",
    ajuda: "Para o contato do registro (respeita descadastro) ou para alguém do time.",
    entidades: ["lead", "negocio", "cliente"],
  },
  enviar_whatsapp: {
    nome: "Enviar template de WhatsApp",
    ajuda: "Template aprovado na Meta, pelo número do responsável.",
    entidades: ["lead"],
  },
  mudar_campo: {
    nome: "Mudar um campo",
    ajuda: "Etapa, dono, temperatura, prioridade…",
    entidades: [...ENTIDADES],
  },
  adicionar_tag: {
    nome: "Adicionar tag",
    ajuda: "Tag na ficha do cliente.",
    entidades: ["cliente"],
  },
  criar_negocio: {
    nome: "Criar negócio",
    ajuda: "Ex.: renovação ou upsell, na empresa do registro.",
    entidades: ["cliente", "lead", "negocio"],
  },
  abrir_ticket: {
    nome: "Abrir ticket",
    ajuda: "Ticket do CS para o cliente.",
    entidades: ["cliente"],
  },
  webhook: {
    nome: "Chamar outro sistema",
    ajuda: "POST com os dados do registro numa URL (https).",
    entidades: [...ENTIDADES],
  },
  se: {
    nome: "Se… (dividir em sim/não)",
    ajuda: "Abriu ou clicou num e-mail do fluxo, ou condição nos campos do registro agora.",
    entidades: [...ENTIDADES],
  },
};

/** Campos que a ação "mudar campo" pode mexer, por entidade. */
export const CAMPOS_EDITAVEIS: Record<Entidade, string[]> = {
  lead: ["stage_id", "assigned_to", "priority"],
  negocio: ["stage_id", "temperatura", "executivo_user_id", "owner_user_id"],
  cliente: ["journey_stage", "cs_responsavel_id", "comercial_responsavel_id"],
  ticket: ["status", "prioridade", "responsavel_id"],
};

const Destino = z.union([z.enum(DESTINOS), z.string().uuid()]);
/** Id curto do passo: é por ele que um "se abriu o e-mail" aponta para o e-mail certo. */
const Id = z.string().min(1).max(40).optional();

export const PassoSimplesSchema = z.discriminatedUnion("tipo", [
  z.object({
    id: Id,
    tipo: z.literal("esperar"),
    dias: z.number().int().min(0).max(365).default(0),
    horas: z.number().int().min(0).max(23).default(0),
  }),
  z.object({
    id: Id,
    tipo: z.literal("notificar"),
    para: Destino,
    titulo: z.string().min(1).max(180),
    mensagem: z.string().max(1500).optional(),
  }),
  z.object({
    id: Id,
    tipo: z.literal("criar_tarefa"),
    para: Destino.default("responsavel"),
    titulo: z.string().min(1).max(180),
    prazo_dias: z.number().int().min(0).max(180).default(1),
    instrucao: z.string().max(1500).optional(),
    vencimento_em: z.string().datetime().optional(),
  }),
  z.object({
    id: Id,
    tipo: z.literal("enviar_email"),
    para: z.union([z.literal("contato"), Destino]).default("contato"),
    /** responsavel: e-mail de quem cuida; grou: marketing@; personalizado: nome/e-mail abaixo. */
    remetente: z.enum(["responsavel", "grou", "personalizado"]).default("responsavel"),
    remetente_nome: z.string().max(120).optional(),
    remetente_email: z
      .string()
      .regex(/^[^@\s]+@grougp\.com\.br$/i, "O remetente precisa ser @grougp.com.br")
      .optional(),
    responder_para: z.string().email().optional(),
    assunto: z.string().min(1).max(200),
    preheader: z.string().max(200).nullable().optional(),
    /** Mesmo formato do e-mail marketing: "texto" (marcações) ou "html". */
    formato: z.enum(["texto", "html"]).optional(),
    corpo: z.string().min(1).max(60000),
    imagem_topo: z.string().url().nullable().optional(),
  }),
  z.object({ id: Id, tipo: z.literal("enviar_whatsapp"), template_id: z.string().uuid() }),
  z.object({
    id: Id,
    tipo: z.literal("mudar_campo"),
    campo: z.string().min(1).max(60),
    valor: z.string().max(200),
  }),
  z.object({ id: Id, tipo: z.literal("adicionar_tag"), tag: z.string().min(1).max(60) }),
  z.object({
    id: Id,
    tipo: z.literal("criar_negocio"),
    nome: z.string().min(1).max(180),
    pipeline_id: z.string().uuid().optional(),
    valor: z.number().min(0).max(100_000_000).optional(),
    para: Destino.default("executivo"),
  }),
  z.object({
    id: Id,
    tipo: z.literal("abrir_ticket"),
    titulo: z.string().min(1).max(180),
    prioridade: z.enum(["baixa", "normal", "alta", "urgente"]).default("normal"),
  }),
  z.object({ id: Id, tipo: z.literal("webhook"), url: z.string().url().startsWith("https://") }),
]);
type PassoSimples = z.infer<typeof PassoSimplesSchema>;

/** Condição de um ramo: o registro agora, ou o que a pessoa fez com um e-mail do fluxo. */
export const CondicaoDoRamoSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("campanha_sem_retorno") }),
  z.object({ tipo: z.literal("abriu_email"), passo: z.string().min(1).max(40) }),
  z.object({ tipo: z.literal("clicou_email"), passo: z.string().min(1).max(40) }),
  z.object({ tipo: z.literal("campos"), condicoes: z.array(CondicaoSchema).min(1).max(10) }),
]);
export type CondicaoDoRamo = z.infer<typeof CondicaoDoRamoSchema>;

export type PassoSe = {
  id?: string;
  tipo: "se";
  condicao: CondicaoDoRamo;
  entao: Passo[];
  senao: Passo[];
};
export type Passo = PassoSimples | PassoSe;

export const PassoSchema: z.ZodType<Passo, z.ZodTypeDef, unknown> = z.lazy(() =>
  z.union([
    PassoSimplesSchema,
    z.object({
      id: Id,
      tipo: z.literal("se"),
      condicao: CondicaoDoRamoSchema,
      entao: z.array(PassoSchema).max(20).default([]),
      senao: z.array(PassoSchema).max(20).default([]),
    }),
  ]),
) as z.ZodType<Passo, z.ZodTypeDef, unknown>;

/** Todos os passos, entrando nos ramos (para validar, contar e achar e-mails). */
export function todosOsPassos(passos: Passo[]): Passo[] {
  return passos.flatMap((p) =>
    p.tipo === "se" ? [p, ...todosOsPassos(p.entao), ...todosOsPassos(p.senao)] : [p],
  );
}

/** Dá um id curto a cada passo que não tem (os "se abriu o e-mail" apontam por id). */
/* ------------------------------ Caminho ------------------------------ */

/*
 * Onde a entrada está no fluxo: índices e ramos, ex. [2] ou [2, "entao", 0].
 * Ao acabar um ramo, volta para o passo seguinte ao "se".
 */
export type Cursor = Array<number | "entao" | "senao">;

export function passoNoCursor(passos: Passo[], c: Cursor): Passo | null {
  let lista = passos;
  let atual: Passo | null = null;
  for (let k = 0; k < c.length; k++) {
    const x = c[k];
    if (typeof x === "number") {
      atual = lista[x] ?? null;
      if (!atual) return null;
    } else {
      if (!atual || atual.tipo !== "se") return null;
      lista = atual[x];
    }
  }
  return atual;
}

export function proximoCursor(passos: Passo[], c: Cursor): Cursor | null {
  const cur = [...c];
  while (cur.length) {
    const ultimo = cur.pop() as number;
    const seguinte = [...cur, ultimo + 1];
    if (passoNoCursor(passos, seguinte)) return seguinte;
    // Fim desta lista: sobe para depois do "se" que a contém.
    if (!cur.length) return null;
    cur.pop(); // "entao" | "senao"
  }
  return null;
}

/** Entra num ramo do "se" (ou pula o "se", se o ramo estiver vazio). */
export function entrarNoRamo(passos: Passo[], c: Cursor, ramo: "entao" | "senao"): Cursor | null {
  const dentro: Cursor = [...c, ramo, 0];
  return passoNoCursor(passos, dentro) ? dentro : proximoCursor(passos, c);
}

/** Lista (raiz ou ramo) em que se está: [] = raiz, [2, "entao"] = ramo "sim" do 3º passo. */
export type CaminhoDaLista = Array<number | "entao" | "senao">;

export function listaNoCaminho(passos: Passo[], c: CaminhoDaLista): Passo[] {
  let lista = passos;
  for (let k = 0; k < c.length; k += 2) {
    const p = lista[c[k] as number];
    if (!p || p.tipo !== "se") return [];
    lista = p[c[k + 1] as "entao" | "senao"];
  }
  return lista;
}

/** Troca a lista no caminho, devolvendo a árvore nova (sem mexer na antiga). */
export function mudarLista(
  passos: Passo[],
  c: CaminhoDaLista,
  fn: (l: Passo[]) => Passo[],
): Passo[] {
  if (!c.length) return fn(passos);
  const [i, ramo, ...resto] = c as [number, "entao" | "senao", ...CaminhoDaLista];
  return passos.map((p, j) =>
    j === i && p.tipo === "se" ? { ...p, [ramo]: mudarLista(p[ramo], resto, fn) } : p,
  );
}

export function comIds(passos: Passo[], prefixo = "p"): Passo[] {
  let n = 0;
  const usados = new Set(
    todosOsPassos(passos)
      .map((p) => p.id)
      .filter(Boolean) as string[],
  );
  const novo = () => {
    let id = `${prefixo}${++n}`;
    while (usados.has(id)) id = `${prefixo}${++n}`;
    usados.add(id);
    return id;
  };
  const andar = (ps: Passo[]): Passo[] =>
    ps.map((p) =>
      p.tipo === "se"
        ? { ...p, id: p.id ?? novo(), entao: andar(p.entao), senao: andar(p.senao) }
        : { ...p, id: p.id ?? novo() },
    );
  return andar(passos);
}

export const AutomacaoSchema = z.object({
  nome: z.string().trim().min(3).max(120),
  descricao: z.string().max(1000).optional().default(""),
  gatilho: GatilhoSchema,
  condicoes: z.array(CondicaoSchema).max(15).default([]),
  passos: z.array(PassoSchema).min(1).max(30),
  /** Máximo de registros que entram por dia (segurança contra disparo em massa). */
  limite_diario: z.number().int().min(1).max(5000).default(100),
});
export type Automacao = z.infer<typeof AutomacaoSchema>;

/** O que não faz sentido junto (a tela e a IA mostram antes de salvar). */
/** Campo existe na entidade, operador combina com o tipo e há valor quando precisa. */
export function problemasDasCondicoes(entidade: Entidade, condicoes: Condicao[]): string[] {
  const p: string[] = [];
  for (const c of condicoes) {
    const campo = CAMPOS[entidade].find((f) => f.campo === c.campo);
    if (!campo) {
      p.push(`Campo "${c.campo}" não existe em ${NOME_ENTIDADE[entidade]}.`);
      continue;
    }
    if (!OPERADORES_POR_TIPO[campo.tipo].includes(c.op)) {
      p.push(`"${campo.nome}" não aceita "${NOME_OPERADOR[c.op]}".`);
      continue;
    }
    const vazio = (x: unknown) => x == null || (typeof x === "string" && !x.trim());
    if (c.op === "entre" && vazio(c.de) && vazio(c.ate))
      p.push(`"${campo.nome}": informe o início e/ou o fim do período.`);
    if ((c.op === "ultimos_dias" || c.op === "proximos_dias") && c.dias == null)
      p.push(`"${campo.nome}": informe quantos dias.`);
    if (
      ["igual", "diferente", "contem", "em", "maior", "menor", "antes", "depois"].includes(c.op) &&
      (vazio(c.valor) || (Array.isArray(c.valor) && !c.valor.length))
    )
      p.push(`"${campo.nome}": informe o valor.`);
  }
  return p;
}

export function problemasDaAutomacao(a: Automacao): string[] {
  const p: string[] = [];
  const g = GATILHOS[a.gatilho.tipo];
  if (!g.entidades.includes(a.gatilho.entidade))
    p.push(`"${g.nome}" não vale para ${NOME_ENTIDADE[a.gatilho.entidade]}.`);
  if (a.gatilho.tipo === "etapa" && !a.gatilho.etapas?.length)
    p.push("Escolha ao menos uma etapa.");
  if ((a.gatilho.tipo === "data" || a.gatilho.tipo === "sem_atividade") && a.gatilho.dias == null)
    p.push("Informe o número de dias do gatilho.");
  p.push(...problemasDasCondicoes(a.gatilho.entidade, a.condicoes));
  if (a.gatilho.tipo === "publico" && a.condicoes.length === 0)
    p.push("No gatilho “público”, defina ao menos um filtro (senão entram todos os registros).");
  const todos = todosOsPassos(a.passos);
  const emails = new Set(todos.filter((s) => s.tipo === "enviar_email").map((s) => s.id));
  todos.forEach((s, i) => {
    if (!PASSOS[s.tipo].entidades.includes(a.gatilho.entidade))
      p.push(
        `Passo ${i + 1} (${PASSOS[s.tipo].nome}) não vale para ${NOME_ENTIDADE[a.gatilho.entidade]}.`,
      );
    if (s.tipo === "mudar_campo" && !CAMPOS_EDITAVEIS[a.gatilho.entidade].includes(s.campo))
      p.push(`Passo ${i + 1}: o campo "${s.campo}" não pode ser mudado por automação.`);
    if (s.tipo === "se") {
      if (
        (s.condicao.tipo === "abriu_email" || s.condicao.tipo === "clicou_email") &&
        !emails.has(s.condicao.passo)
      )
        p.push(`Passo ${i + 1}: o "se" aponta para um e-mail que não está no fluxo.`);
      if (s.condicao.tipo === "campos")
        for (const x of problemasDasCondicoes(a.gatilho.entidade, s.condicao.condicoes))
          p.push(`Passo ${i + 1}: ${x}`);
    }
  });
  if (todos.every((s) => s.tipo === "esperar" || s.tipo === "se"))
    p.push("Inclua ao menos uma ação além de esperar.");
  return p;
}

/* ------------------------------ Variáveis ----------------------------- */

export const VARIAVEIS = [
  { chave: "nome", ajuda: "Nome do lead, do contato ou do negócio" },
  { chave: "primeiro_nome", ajuda: "Primeiro nome do contato" },
  { chave: "empresa", ajuda: "Nome da empresa" },
  { chave: "responsavel", ajuda: "Primeiro nome de quem cuida" },
  { chave: "valor", ajuda: "Valor do negócio ou do contrato" },
  { chave: "data", ajuda: "Data do gatilho (renovação, reunião)" },
  { chave: "link", ajuda: "Link do registro no Compass" },
];

/** {{chave}} → valor; o que não existir fica vazio. */
export function preencher(texto: string, vars: Record<string, string | null | undefined>): string {
  return texto.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, k: string) => vars[k.toLowerCase()] ?? "");
}

/* ------------------------------ Resumo -------------------------------- */

export function resumoDoGatilho(g: Gatilho, nomeEtapa?: (id: string) => string): string {
  const ent = NOME_ENTIDADE[g.entidade];
  switch (g.tipo) {
    case "criado":
      return `${ent} criado`;
    case "etapa":
      return `${ent} entra em ${(g.etapas ?? []).map((e) => nomeEtapa?.(e) ?? e).join(", ") || "—"}`;
    case "ganho":
      return "Negócio ganho";
    case "perdido":
      return "Negócio perdido";
    case "data":
      return `${g.dias ?? 0} dia(s) antes de: ${CAMPO_DATA[g.entidade]?.nome ?? "data"}`;
    case "sem_atividade":
      return `${ent} sem atividade há ${g.dias ?? 0} dia(s)`;
    case "email_aberto":
      return `${ent} abre e-mail${g.min_aberturas ? " 2 vezes" : ""}${g.campanha_id ? " da campanha" : g.automacao_id ? " de uma automação" : ""}`;
    case "email_clicado":
      return `${ent} clica em e-mail${g.campanha_id ? " da campanha" : g.automacao_id ? " de uma automação" : ""}`;
    case "publico":
      return `${ent}: quem se encaixa no filtro`;
  }
}

/* -------------------------- Cenários prontos -------------------------- */

export type Cenario = { id: string; titulo: string; para: string; automacao: Automacao };

const esperar = (dias: number, horas = 0): Passo => ({ tipo: "esperar", dias, horas });

export const CENARIOS: Cenario[] = [
  {
    id: "abriu-sem-resposta",
    titulo: "Abriu e-mail e não respondeu no WhatsApp",
    para: "SDR",
    automacao: {
      nome: "Leads que abriram e-mail e não responderam",
      descricao:
        "Público: leads que abriram algum e-mail nos últimos 30 dias e não responderam no WhatsApp nesse período. Cria tarefa para a SDR ligar.",
      gatilho: { tipo: "publico", entidade: "lead" },
      condicoes: [
        { campo: "email.abriu", op: "aconteceu", dias: 30 },
        { campo: "whatsapp.respondeu", op: "nao_aconteceu", dias: 30 },
      ],
      limite_diario: 50,
      passos: [
        {
          tipo: "criar_tarefa",
          para: "sdr",
          titulo: "Ligar para {{nome}}: abriu e-mail e não respondeu",
          prazo_dias: 1,
        },
      ],
    },
  },
  {
    id: "renovacao-60",
    titulo: "Renovação: 60 dias antes",
    para: "CS + Comercial",
    automacao: {
      nome: "Renovação: 60 dias antes",
      descricao:
        "Abre o negócio de renovação, avisa o executivo e cria tarefa para o CS preparar a conta.",
      gatilho: { tipo: "data", entidade: "cliente", dias: 60 },
      condicoes: [],
      limite_diario: 50,
      passos: [
        { tipo: "criar_negocio", nome: "Renovação {{empresa}}", para: "executivo" },
        {
          tipo: "notificar",
          para: "executivo",
          titulo: "Renovação de {{empresa}} em 60 dias",
          mensagem: "O negócio de renovação já foi aberto. Contrato atual: {{valor}}.",
        },
        {
          tipo: "criar_tarefa",
          para: "cs",
          titulo: "Preparar a renovação de {{empresa}} (saúde, uso, entregas)",
          prazo_dias: 7,
        },
      ],
    },
  },
  {
    id: "cliente-sem-contato",
    titulo: "Cliente sem contato há 30 dias",
    para: "CS",
    automacao: {
      nome: "Cliente sem contato há 30 dias",
      descricao: "Cria tarefa de contato para o CS da conta.",
      gatilho: { tipo: "sem_atividade", entidade: "cliente", dias: 30 },
      condicoes: [],
      limite_diario: 100,
      passos: [
        {
          tipo: "criar_tarefa",
          para: "cs",
          titulo: "Retomar contato com {{empresa}} (30 dias sem conversa)",
          prazo_dias: 2,
        },
      ],
    },
  },
  {
    id: "sinaleira-vermelha",
    titulo: "Cliente em vermelho: plano de ação",
    para: "CS + Gestão",
    automacao: {
      nome: "Cliente em vermelho: plano de ação",
      descricao:
        "Cliente novo no CS já com sinaleira vermelha ou preta: tarefa para o CS e aviso à gestão.",
      gatilho: { tipo: "sem_atividade", entidade: "cliente", dias: 14 },
      condicoes: [{ campo: "current_signal", op: "em", valor: ["vermelho", "preto"] }],
      limite_diario: 30,
      passos: [
        {
          tipo: "criar_tarefa",
          para: "cs",
          titulo: "Plano de ação para {{empresa}} (sinaleira vermelha)",
          prazo_dias: 2,
        },
        {
          tipo: "notificar",
          para: "gestao",
          titulo: "{{empresa}} em vermelho e sem contato há 14 dias",
        },
      ],
    },
  },
  {
    id: "negocio-parado",
    titulo: "Negócio aberto parado há 14 dias",
    para: "Comercial",
    automacao: {
      nome: "Negócio parado há 14 dias",
      descricao: "Avisa o executivo e sugere o próximo passo.",
      gatilho: { tipo: "sem_atividade", entidade: "negocio", dias: 14 },
      condicoes: [],
      limite_diario: 100,
      passos: [
        {
          tipo: "criar_tarefa",
          para: "executivo",
          titulo: "Retomar {{nome}}: 14 dias sem atividade",
          prazo_dias: 1,
        },
        { tipo: "notificar", para: "executivo", titulo: "{{nome}} está parado há 14 dias" },
      ],
    },
  },
  {
    id: "ganho-onboarding",
    titulo: "Venda ganha: passagem para o CS",
    para: "Comercial → CS",
    automacao: {
      nome: "Venda ganha: passagem para o CS",
      descricao: "Avisa o CS e cria a tarefa de kickoff três dias depois da venda.",
      gatilho: { tipo: "ganho", entidade: "negocio" },
      condicoes: [],
      limite_diario: 100,
      passos: [
        {
          tipo: "notificar",
          para: "cs",
          titulo: "Venda ganha: {{nome}} ({{valor}})",
          mensagem: "Hora de preparar o onboarding.",
        },
        esperar(3),
        { tipo: "criar_tarefa", para: "cs", titulo: "Kickoff de {{empresa}}", prazo_dias: 2 },
      ],
    },
  },
  {
    id: "perdido-reativacao",
    titulo: "Negócio perdido: reativar em 90 dias",
    para: "Comercial",
    automacao: {
      nome: "Negócio perdido: reativar em 90 dias",
      descricao:
        "Depois de 90 dias, manda um e-mail de reaproximação e cria tarefa para o executivo.",
      gatilho: { tipo: "perdido", entidade: "negocio" },
      condicoes: [],
      limite_diario: 50,
      passos: [
        esperar(90),
        {
          tipo: "enviar_email",
          para: "contato",
          remetente: "responsavel",
          assunto: "{{primeiro_nome}}, como estão as coisas por aí?",
          corpo:
            "Oi, {{primeiro_nome}}! Tudo bem?\n\nConversamos há alguns meses sobre o desenvolvimento do time da {{empresa}}. Queria saber como estão as prioridades agora e se faz sentido retomarmos a conversa.\n\nAbraço,\n{{responsavel}}",
        },
        {
          tipo: "criar_tarefa",
          para: "executivo",
          titulo: "Reativação: ligar para {{empresa}}",
          prazo_dias: 3,
        },
      ],
    },
  },
  {
    id: "lead-novo-email",
    titulo: "Lead novo: boas-vindas + “se abriu”",
    para: "SDR / Marketing",
    automacao: {
      nome: "Lead novo: boas-vindas",
      descricao:
        "E-mail logo que o lead entra, assinado pela SDR. Dois dias depois: se abriu, avisa a SDR que o lead está engajado; se não abriu, manda um segundo e-mail curto.",
      gatilho: { tipo: "criado", entidade: "lead" },
      condicoes: [{ campo: "email", op: "preenchido" }],
      limite_diario: 300,
      passos: [
        {
          id: "boas_vindas",
          tipo: "enviar_email",
          para: "contato",
          remetente: "responsavel",
          assunto: "{{primeiro_nome}}, recebemos seu contato",
          corpo:
            "Oi, {{primeiro_nome}}!\n\nObrigada pelo interesse na Grou. Vou te chamar em breve para entender o momento da {{empresa}}.\n\nAbraço,\n{{responsavel}}",
        },
        esperar(2),
        {
          id: "abriu",
          tipo: "se",
          condicao: { tipo: "abriu_email", passo: "boas_vindas" },
          entao: [
            {
              tipo: "notificar",
              para: "sdr",
              titulo: "{{nome}} abriu o e-mail de boas-vindas: bom momento para ligar",
            },
          ],
          senao: [
            {
              tipo: "enviar_email",
              para: "contato",
              remetente: "responsavel",
              assunto: "Uma pergunta rápida, {{primeiro_nome}}",
              corpo:
                "Oi, {{primeiro_nome}}! Qual é hoje o maior desafio de desenvolvimento do time da {{empresa}}? Me responde por aqui que eu te mostro como outras empresas resolveram.\n\n{{responsavel}}",
            },
          ],
        },
      ],
    },
  },
  {
    id: "nutricao-clique",
    titulo: "Clicou no e-mail: lead quente para a SDR",
    para: "Marketing → SDR",
    automacao: {
      nome: "Clicou em e-mail: lead quente",
      descricao:
        "Quando um lead clica num link de campanha de e-mail, sobe a prioridade e avisa a SDR na hora.",
      gatilho: { tipo: "email_clicado", entidade: "lead" },
      condicoes: [],
      limite_diario: 200,
      passos: [
        { tipo: "mudar_campo", campo: "priority", valor: "alta" },
        {
          tipo: "notificar",
          para: "sdr",
          titulo: "{{nome}} ({{empresa}}) clicou no e-mail: ligar hoje",
        },
        {
          tipo: "criar_tarefa",
          para: "sdr",
          titulo: "Ligar para {{nome}}: clicou no e-mail",
          prazo_dias: 0,
        },
      ],
    },
  },
  {
    id: "ticket-urgente",
    titulo: "Ticket urgente: avisar a gestão",
    para: "CS + Gestão",
    automacao: {
      nome: "Ticket urgente: avisar a gestão",
      descricao: "Ticket aberto com prioridade urgente chega na hora para a gestão.",
      gatilho: { tipo: "criado", entidade: "ticket" },
      condicoes: [{ campo: "prioridade", op: "igual", valor: "urgente" }],
      limite_diario: 50,
      passos: [
        {
          tipo: "notificar",
          para: "gestao",
          titulo: "Ticket urgente: {{nome}}",
          mensagem: "Cliente: {{empresa}}",
        },
      ],
    },
  },
];
