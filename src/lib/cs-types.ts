import type { Database } from "@/integrations/supabase/types";

export type CsClient = Database["public"]["Tables"]["cs_clients"]["Row"];
export type CsContact = Database["public"]["Tables"]["cs_contacts"]["Row"];
export type CsTag = Database["public"]["Tables"]["cs_client_tags"]["Row"];
export type CsSnapshot = Database["public"]["Tables"]["cs_signal_snapshots"]["Row"];
export type CsRecord = Database["public"]["Tables"]["cs_records"]["Row"];
export type CsTimelineEvent = Database["public"]["Tables"]["cs_timeline_events"]["Row"];
export type CsAlert = Database["public"]["Tables"]["cs_alerts"]["Row"];

export const CS_STAGES = ["onboarding", "ativacao", "renovacao"] as const;
export type CsStage = (typeof CS_STAGES)[number];

export const CS_STAGE_LABEL: Record<CsStage, string> = {
  onboarding: "Onboarding (0–2 meses)",
  ativacao: "Ativação/Adoção (2–10 meses)",
  renovacao: "Renovação (10–12 meses)",
};

/**
 * Rótulo da etapa, incluindo "sem_data": ficha sem nenhuma data de início da
 * licença (sinaleira, venda ou ficha). Não é uma etapa que se escolhe à mão.
 */
export function rotuloDaEtapa(etapa: string | null | undefined): string {
  if (etapa === "sem_data") return "Sem data de início";
  return CS_STAGE_LABEL[etapa as CsStage] ?? String(etapa ?? "");
}

export const CS_SIGNALS = ["azul", "verde", "amarelo", "vermelho", "preto", "sem_dado"] as const;
export type CsSignal = (typeof CS_SIGNALS)[number];

export const CS_SIGNAL_LABEL: Record<string, string> = {
  azul: "Azul — Ilimitado",
  verde: "Verde",
  amarelo: "Amarelo",
  vermelho: "Vermelho",
  preto: "Preto (vencido)",
  sem_dado: "Sem dado",
};

/** Cores da barrinha semanal (tokens semânticos evitados aqui de propósito: sinaleira é literal). */
export const CS_SIGNAL_CLASS: Record<string, string> = {
  azul: "bg-blue-600",
  verde: "bg-emerald-500",
  amarelo: "bg-amber-400",
  vermelho: "bg-red-500",
  preto: "bg-zinc-700",
  sem_dado: "bg-muted",
};

export const CS_SIGNAL_POINTS: Record<string, number> = {
  azul: 1,
  verde: 1,
  amarelo: 0.5,
  vermelho: 0,
  preto: 0,
  sem_dado: 0,
};

export const CS_ORIGINS = ["marketing", "indicacao", "outbound", "renovacao"] as const;
export const CS_ORIGIN_LABEL: Record<string, string> = {
  marketing: "Marketing",
  indicacao: "Indicação",
  outbound: "Outbound",
  renovacao: "Renovação",
};

export const CS_CLIENT_TYPES = ["empresa", "consultoria", "pessoa_fisica"] as const;
export const CS_CLIENT_TYPE_LABEL: Record<string, string> = {
  empresa: "Empresa",
  consultoria: "Consultoria",
  pessoa_fisica: "Pessoa física",
};

/** Serviço principal contratado. Sem licença PDA não há sinaleira. */
export const CS_SERVICE_TYPES = [
  "licenca_pda",
  "certificacao",
  "dg",
  "avulso",
  "consultoria",
] as const;
export type CsServiceType = (typeof CS_SERVICE_TYPES)[number];
export const CS_SERVICE_TYPE_LABEL: Record<string, string> = {
  licenca_pda: "Licença PDA",
  certificacao: "Certificação",
  dg: "Diagnóstico de gestão (DG)",
  avulso: "Compra avulsa",
  consultoria: "Consultoria",
};

/** Playbook v2: para que o cliente usa o PDA. */
export const CS_TAG_USO = ["recrutamento", "desenvolvimento", "ambos"] as const;
export const CS_TAG_USO_LABEL: Record<string, string> = {
  recrutamento: "Recrutamento",
  desenvolvimento: "Desenvolvimento",
  ambos: "Recrutamento e desenvolvimento",
};

export const CS_CONTACT_MODULES = [
  "marketing",
  "cs",
  "comercial",
  "adm_financeiro",
  "nao_marketing",
] as const;
export const CS_CONTACT_MODULE_LABEL: Record<string, string> = {
  marketing: "Marketing",
  cs: "CS",
  comercial: "Comercial",
  adm_financeiro: "ADM/Financeiro",
  nao_marketing: "Não marketing",
};

export const CS_CONTACT_ORIGINS = [
  "manual",
  "email_bcc",
  "pda_api",
  "linkedin",
  "empresa",
] as const;
export const CS_CONTACT_ORIGIN_LABEL: Record<string, string> = {
  manual: "Manual",
  email_bcc: "E-mail (BCC)",
  pda_api: "API PDA",
  linkedin: "LinkedIn",
  // Pessoa da base geral (RD, leads, formulários) ligada à empresa do cliente.
  empresa: "Base da empresa",
};

export const CS_AGENDA_TYPES = [
  "construcao_cargo",
  "pdi",
  "ppa",
  "ninebox",
  "cross_sell",
  "renovacao",
  "alinhamento_estrategico",
  "masterclass",
] as const;
export type CsAgendaType = (typeof CS_AGENDA_TYPES)[number];

export const CS_AGENDA_TYPE_LABEL: Record<string, string> = {
  construcao_cargo: "Construção de Cargo",
  pdi: "PDI",
  ppa: "PPA",
  ninebox: "Ninebox",
  cross_sell: "Cross-sell",
  renovacao: "Renovação",
  alinhamento_estrategico: "Alinhamento Estratégico",
  masterclass: "Masterclass",
};

/** Toda agenda gera uma tag acumulativa na EMPRESA. */
export const CS_AGENDA_TAG: Record<string, string> = {
  construcao_cargo: "construcao_cargo",
  pdi: "pdi",
  ppa: "ppa",
  ninebox: "ninebox",
  cross_sell: "cross_sell",
  renovacao: "renovacao",
  alinhamento_estrategico: "alinhamento_estrategico",
  masterclass: "masterclass_realizada",
};

export const CS_CONTACT_TYPES = ["whatsapp", "email", "agenda", "ligacao"] as const;
export const CS_CONTACT_TYPE_LABEL: Record<string, string> = {
  whatsapp: "WhatsApp",
  email: "E-mail",
  agenda: "Agenda",
  ligacao: "Ligação",
};

export const CS_ALERT_TYPES = [
  "sinaleira_critica",
  "queda_sinaleira",
  "sla_estourado",
  "sem_contato",
  "oportunidade_upsell",
  "licenca_vencida",
  "sem_analista",
] as const;
export const CS_ALERT_TYPE_LABEL: Record<string, string> = {
  sinaleira_critica: "Sinaleira crítica",
  queda_sinaleira: "Queda de sinaleira",
  sla_estourado: "SLA estourado",
  sem_contato: "Cliente sem contato",
  oportunidade_upsell: "Oportunidade de upsell",
  licenca_vencida: "Licença vencida — reativação",
  sem_analista: "Sem analista PDA cadastrado",
};

export type HealthWeights = {
  sinaleira: number;
  agenda: number;
  whatsapp: number;
  proposta_aberta: number;
  masterclass: number;
  analista_pda: number;
  /** Algum usuário da empresa usou a Plataforma de CS nos últimos 90 dias. */
  plataforma_cs: number;
};

/**
 * Fórmula da Marcela: 40 sinaleira · 20 agenda realizada · 10 WhatsApp · 10
 * masterclass · 10 analista · 10 plataforma de CS = 100. "Proposta em aberto"
 * saiu no treinamento de 25/11 (dependia do comercial e quase nunca pontuava)
 * e ficou com peso 0, ajustável pela gestão.
 */
export const DEFAULT_HEALTH_WEIGHTS: HealthWeights = {
  sinaleira: 40,
  agenda: 20,
  whatsapp: 10,
  proposta_aberta: 0,
  masterclass: 10,
  analista_pda: 10,
  plataforma_cs: 10,
};

/** Pontos absolutos por cor dentro do peso da sinaleira (verde 40 · amarelo 20 · vermelho 0). */
export type HealthSignalPoints = { verde: number; amarelo: number; vermelho: number };
export const DEFAULT_HEALTH_SIGNAL_POINTS: HealthSignalPoints = {
  verde: 40,
  amarelo: 20,
  vermelho: 0,
};

export type HealthOptions = {
  /** Cliente sem sinaleira (certificação, DG, avulso, preto) é pontuado sobre os critérios aplicáveis. */
  renormalizar_sem_sinaleira: boolean;
};
export const DEFAULT_HEALTH_OPTIONS: HealthOptions = { renormalizar_sem_sinaleira: true };

export type DailyTarget = { contatos_por_dia: number };
export const DEFAULT_DAILY_TARGET: DailyTarget = { contatos_por_dia: 8 };

export type StageSla = {
  onboarding: number;
  ativacao: number;
  renovacao: number;
  sem_contato_dias: number;
};

export const DEFAULT_STAGE_SLA: StageSla = {
  onboarding: 60,
  ativacao: 240,
  renovacao: 60,
  sem_contato_dias: 45,
};

/** Faixas de porte do RD ("[Grou] Porte" = nº de funcionários). */
export const CS_PORTES = [
  "01",
  "02 - 10",
  "11 - 20",
  "21 - 50",
  "51 - 100",
  "101 - 200",
  "201 - 500",
  "501 - 2.000",
  "2.001 - 5.000",
  "5.001 - 10.000",
  "10.001 - 20.000",
  "Acima de 20.001",
] as const;

/** Faixa de porte para um número de funcionários (null sem número). */
export function porteDaQuantidade(n: number | null | undefined): (typeof CS_PORTES)[number] | null {
  if (n == null || !Number.isFinite(n) || n < 1) return null;
  const limites: Array<[number, (typeof CS_PORTES)[number]]> = [
    [1, "01"],
    [10, "02 - 10"],
    [20, "11 - 20"],
    [50, "21 - 50"],
    [100, "51 - 100"],
    [200, "101 - 200"],
    [500, "201 - 500"],
    [2000, "501 - 2.000"],
    [5000, "2.001 - 5.000"],
    [10000, "5.001 - 10.000"],
    [20000, "10.001 - 20.000"],
  ];
  for (const [max, faixa] of limites) if (n <= max) return faixa;
  return "Acima de 20.001";
}

/** Limite inferior da faixa em funcionários (null = não é faixa numérica, ex.: Consultoria). */
export function porteMinEmployees(porte: string | null | undefined): number | null {
  if (!porte) return null;
  const m = porte.replace(/./g, "").match(/d+/);
  return m ? Number(m[0]) : null;
}

/** Funcionários conhecidos: número informado, senão o início da faixa de porte. */
export function employeesOf(
  numFuncionarios: number | null | undefined,
  porte: string | null | undefined,
): number | null {
  if (numFuncionarios != null && numFuncionarios > 0) return numFuncionarios;
  return porteMinEmployees(porte);
}

export type RoutingConfig = {
  /** Corte de porte: a partir deste nº de funcionários o comercial vai para o pool de executivos. */
  porte_min_funcionarios: number;
  /** @deprecated substituído por porte_min_funcionarios; mantido para configs antigas. */
  aporte_threshold?: number;
  consultoria_cs: string | null;
  cs_round_robin: string[];
  comercial_high: string[];
  renovacao_cs: string | null;
  rr_cursor: number;
  /** Venda ganha → ficha do CS (gatilho deals_envia_para_cs → cs_enviar_cliente_ganho). */
  novo_cliente?: NovoClienteCs;
  /** Venda ganha → dono da carteira comercial. */
  carteira?: CarteiraComercial;
};

export type NovoClienteCs = {
  ativo: boolean;
  /** rodizio = um de cada vez na ordem da roleta; menor_carteira = quem tem menos clientes ativos; fixo = sempre a mesma pessoa. */
  regra: "rodizio" | "menor_carteira" | "fixo";
  cs_fixo: string | null;
  /** Tipos de venda que criam cliente novo no CS. */
  tipos_venda: string[];
  /** Tipos de venda que mantêm o CS atual do cliente (se já tem ficha com CS). */
  manter_cs_em: string[];
  etapa_inicial: "onboarding" | "ativacao" | "renovacao";
  /** Só vendas acima deste valor. */
  valor_minimo: number;
  /** Ignora vendas fechadas há mais que isto (evita importação antiga virar cliente novo). */
  janela_dias: number;
  /** Quem está ausente hoje (férias/folga na agenda de tarefas) sai da roleta. */
  pular_ausentes: boolean;
  avisar_gestao: boolean;
  /**
   * Regras próprias da Grou, na ordem: a primeira cujas condições (campos do
   * negócio e da empresa: porte, nº de funcionários, segmento, UF, valor,
   * produto, tipo de venda, executivo…) baterem escolhe o CS. Nenhuma bateu:
   * consultoria → CS de consultorias; senão a regra padrão.
   */
  regras?: RegraDeCs[];
};

export type RegraDeCs = {
  nome: string;
  ativa: boolean;
  /** Mesmo formato das condições das Automações (entidade "negocio"). */
  condicoes: Array<{
    campo: string;
    op: string;
    valor?: string | number | boolean | string[] | null;
    de?: string;
    ate?: string;
    dias?: number;
    ref?: string;
  }>;
  /**
   * "cs" = um CS fixo; "rodizio" = alterna entre os da lista; "nenhum" = a venda
   * que bate não vai para o CS (ou, na carteira, fica sem dono para a gestão definir);
   * "carteira" (só no CS) = a mesma pessoa que ficou com a carteira comercial. Com
   * lista em `rodizio`, só vale quando o dono da carteira está nela.
   */
  modo?: "cs" | "rodizio" | "nenhum" | "carteira";
  /** Um CS fixo para a regra… */
  cs: string | null;
  /** …ou rodízio entre estes CS (dois ou mais), com a vez guardada na própria regra. */
  rodizio?: string[];
  cursor?: number;
};

/**
 * Dono da carteira comercial quando um negócio vira ganho (gatilho
 * deals_envia_para_cs → carteira_definir_dono). Só define dono de conta que
 * ainda não tem dono; regras próprias na ordem; nenhuma bateu → quem vendeu.
 */
export type CarteiraComercial = {
  ativo: boolean;
  regras: RegraDeCs[];
  /** Nenhuma regra bateu: "vendedor" = executivo do negócio (senão o dono); "sem_dono" = gestão decide. */
  padrao: "vendedor" | "sem_dono";
  avisar_gestao: boolean;
};

export const DEFAULT_CARTEIRA: CarteiraComercial = {
  ativo: false,
  regras: [],
  padrao: "vendedor",
  avisar_gestao: true,
};

export const TIPOS_DE_VENDA: Array<{ valor: string; rotulo: string }> = [
  { valor: "cliente novo", rotulo: "Cliente novo" },
  { valor: "novos", rotulo: "Novos (RD)" },
  { valor: "indicacao", rotulo: "Indicação" },
  { valor: "novos_consultoria", rotulo: "Novos (consultoria)" },
  { valor: "self_guru", rotulo: "Self Guru" },
  { valor: "upsell", rotulo: "Upsell" },
  { valor: "cross_sell", rotulo: "Cross-sell" },
  { valor: "recompra", rotulo: "Recompra" },
];

export const DEFAULT_NOVO_CLIENTE: NovoClienteCs = {
  ativo: false,
  regra: "rodizio",
  cs_fixo: null,
  tipos_venda: ["novos", "indicacao", "novos_consultoria", "self_guru"],
  manter_cs_em: ["upsell", "cross_sell", "recompra"],
  etapa_inicial: "onboarding",
  valor_minimo: 0,
  janela_dias: 30,
  pular_ausentes: true,
  avisar_gestao: true,
  regras: [],
};

export const DEFAULT_ROUTING: RoutingConfig = {
  porte_min_funcionarios: 101,
  consultoria_cs: null,
  cs_round_robin: [],
  comercial_high: [],
  renovacao_cs: null,
  rr_cursor: 0,
  novo_cliente: DEFAULT_NOVO_CLIENTE,
};

export type HealthInput = {
  signal: CsSignal;
  /** false = cliente sem licença PDA ou sinaleira preta/sem dado: critério não se aplica. */
  hasSinaleira: boolean;
  agendaLast90d: number;
  whatsappAnswered: boolean;
  propostaAberta: boolean;
  masterclass: boolean;
  analistaPda: boolean;
  /** Alguém da empresa usou a Plataforma de CS nos últimos 90 dias. */
  usaPlataforma?: boolean;
};

export type HealthBreakdown = {
  key: keyof HealthWeights;
  label: string;
  points: number;
  max: number;
  applies: boolean;
};

export const HEALTH_CRITERIA_LABEL: Record<keyof HealthWeights, string> = {
  sinaleira: "Sinaleira PDA",
  agenda: "Agenda realizada (90 d)",
  whatsapp: "Cliente respondeu (WhatsApp ou e-mail)",
  proposta_aberta: "Proposta em aberto",
  masterclass: "Masterclass realizada",
  analista_pda: "Analista PDA certificado",
  plataforma_cs: "Uso da plataforma de CS (90 d)",
};

/**
 * Health score 0–100. Engajamento, não resultado. A sinaleira contribui com
 * pontos absolutos por cor; os demais critérios são binários (agenda: até 2
 * em 90 dias). Quando a sinaleira não se aplica e a renormalização está
 * ligada, o score é calculado sobre os critérios restantes.
 */
export function computeHealthBreakdown(
  input: HealthInput,
  weights: HealthWeights,
  points: HealthSignalPoints = DEFAULT_HEALTH_SIGNAL_POINTS,
  options: HealthOptions = DEFAULT_HEALTH_OPTIONS,
): { score: number; breakdown: HealthBreakdown[] } {
  const sinaleiraApplies =
    input.hasSinaleira && input.signal !== "preto" && input.signal !== "sem_dado";
  // Azul (Sicredi, ilimitado) vale o mesmo que verde: a conta está em uso, sem teto.
  const pontosDaCor =
    input.signal === "azul"
      ? points.verde
      : (points[input.signal as keyof HealthSignalPoints] ?? 0);
  const signalPts = sinaleiraApplies ? Math.min(weights.sinaleira, pontosDaCor) : 0;
  const breakdown: HealthBreakdown[] = [
    {
      key: "sinaleira",
      label: HEALTH_CRITERIA_LABEL.sinaleira,
      points: signalPts,
      max: weights.sinaleira,
      applies: sinaleiraApplies || !options.renormalizar_sem_sinaleira,
    },
    {
      key: "agenda",
      label: HEALTH_CRITERIA_LABEL.agenda,
      points: Math.min(1, input.agendaLast90d / 2) * weights.agenda,
      max: weights.agenda,
      applies: true,
    },
    {
      key: "whatsapp",
      label: HEALTH_CRITERIA_LABEL.whatsapp,
      points: (input.whatsappAnswered ? 1 : 0) * weights.whatsapp,
      max: weights.whatsapp,
      applies: true,
    },
    {
      key: "proposta_aberta",
      label: HEALTH_CRITERIA_LABEL.proposta_aberta,
      points: (input.propostaAberta ? 1 : 0) * weights.proposta_aberta,
      max: weights.proposta_aberta,
      applies: true,
    },
    {
      key: "masterclass",
      label: HEALTH_CRITERIA_LABEL.masterclass,
      points: (input.masterclass ? 1 : 0) * weights.masterclass,
      max: weights.masterclass,
      applies: true,
    },
    {
      key: "analista_pda",
      label: HEALTH_CRITERIA_LABEL.analista_pda,
      points: (input.analistaPda ? 1 : 0) * weights.analista_pda,
      max: weights.analista_pda,
      applies: true,
    },
    {
      key: "plataforma_cs",
      label: HEALTH_CRITERIA_LABEL.plataforma_cs,
      points: (input.usaPlataforma ? 1 : 0) * (weights.plataforma_cs ?? 0),
      max: weights.plataforma_cs ?? 0,
      applies: true,
    },
  ];
  const total = breakdown.filter((b) => b.applies).reduce((a, b) => a + b.max, 0);
  const raw = breakdown.filter((b) => b.applies).reduce((a, b) => a + b.points, 0);
  return { score: total > 0 ? Math.round((raw / total) * 100) : 0, breakdown };
}

export function computeHealthScore(
  input: HealthInput,
  weights: HealthWeights,
  points?: HealthSignalPoints,
  options?: HealthOptions,
): number {
  return computeHealthBreakdown(input, weights, points, options).score;
}

export type SignalTrend =
  | { kind: "critico"; weeks: number }
  | { kind: "queda" }
  | { kind: "oportunidade"; weeks: number }
  | { kind: "estavel" };

/** history = mais antigo -> mais recente (até 8 semanas). */
export function analyzeSignalTrend(history: CsSignal[]): SignalTrend {
  const bruto = history.filter((s) => s !== "sem_dado" && s !== "preto");
  // Azul substitui o verde da Sicredi: a troca não é queda nem gancho de expansão.
  const h = bruto.map((s) => (s === "azul" ? "verde" : s));
  if (h.length === 0) return { kind: "estavel" };
  let streak = 1;
  const last = h[h.length - 1];
  for (let i = h.length - 2; i >= 0; i--) {
    if (h[i] === last) streak++;
    else break;
  }
  if (last === "vermelho" && streak >= 5) return { kind: "critico", weeks: streak };
  if (bruto[bruto.length - 1] === "azul") return { kind: "estavel" };
  if (last === "verde" && streak >= 5) return { kind: "oportunidade", weeks: streak };
  if (last === "vermelho" && h.length >= 2 && h[h.length - 2] === "verde") return { kind: "queda" };
  return { kind: "estavel" };
}

export function healthLabel(score: number): { label: string; cls: string } {
  if (score >= 70) return { label: "Saudável", cls: "text-emerald-600" };
  if (score >= 40) return { label: "Atenção", cls: "text-amber-600" };
  return { label: "Risco", cls: "text-red-600" };
}

export function daysBetween(from: string | null | undefined, to = new Date()): number | null {
  if (!from) return null;
  return Math.floor((to.getTime() - new Date(from).getTime()) / 86400000);
}

export function mondayOf(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dow = d.getUTCDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

export function lastNWeeks(n: number, from = new Date()): string[] {
  const base = mondayOf(from);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(`${base}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - i * 7);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tarefas e conclusão por evidência
// ---------------------------------------------------------------------------
export const CS_TASK_TYPES = ["email", "whatsapp", "ligacao", "reuniao", "outro"] as const;
export type CsTaskType = (typeof CS_TASK_TYPES)[number];
export const CS_TASK_TYPE_LABEL: Record<CsTaskType, string> = {
  email: "E-mail",
  whatsapp: "WhatsApp",
  ligacao: "Ligação",
  reuniao: "Reunião",
  outro: "Outro",
};

/** cs_settings.evidence — espelha os padrões de cs_evidence_config() no banco. */
export type EvidenceConfig = {
  /** Tarefas dos canais abaixo só concluem com o registro automático do canal. */
  exigir_evidencia: boolean;
  canais: CsTaskType[];
  /** Um envio conclui tarefas que vencem até N horas depois dele. */
  antecedencia_horas: number;
  /** Ao registrar resultado por e-mail/WhatsApp, procura envio nas últimas N horas. */
  retroativo_horas: number;
  gestor_pode_concluir: boolean;
  /** Mensagens de automação/IA contam como envio do time. */
  conta_bot: boolean;
  /** Reunião do Google só conta se o contato aceitou o convite. */
  reuniao_exige_aceite: boolean;
};
export const DEFAULT_EVIDENCE_CONFIG: EvidenceConfig = {
  exigir_evidencia: true,
  canais: ["email", "whatsapp", "reuniao"],
  antecedencia_horas: 72,
  retroativo_horas: 72,
  gestor_pode_concluir: true,
  conta_bot: false,
  reuniao_exige_aceite: false,
};
/** cs_settings.escalation — quando uma ação com a empresa é escalada ao gestor. */
export type EscalationConfig = {
  /** Dias de atraso a partir dos quais escala. */
  dias_atraso: number;
  /** Dias de atraso sem nenhuma ação com a empresa a partir dos quais escala. */
  dias_sem_acao: number;
  /** qualquer = atraso OU sem ação; ambos = atraso E sem ação. */
  criterio: "qualquer" | "atraso" | "sem_acao" | "ambos";
  notificar_email: boolean;
  /** E-mails extras (diretoria) que recebem a lista "vermelho 6+ meses" e as escalações. */
  diretoria_emails: string[];
};
export const DEFAULT_ESCALATION_CONFIG: EscalationConfig = {
  dias_atraso: 7,
  dias_sem_acao: 3,
  criterio: "qualquer",
  notificar_email: true,
  diretoria_emails: [],
};
export const requiresEvidence = (cfg: EvidenceConfig, channel: string | null | undefined) =>
  cfg.exigir_evidencia && !!channel && (cfg.canais as string[]).includes(channel);
