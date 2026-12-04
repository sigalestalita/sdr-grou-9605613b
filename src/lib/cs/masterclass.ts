/*
 * Masterclasses — principal entrega proativa do CS (45 min, gratuitas,
 * conduzidas pelos analistas). Catálogo, regra de oferta por cor/tempo e
 * marcos de sucesso vêm de cs_settings.masterclass; aqui ficam os padrões
 * do Playbook CS v4 e a lógica pura (sugestão + marcos), testável.
 */
import type { CsSignal } from "@/lib/cs-types";

export type MasterclassModule = {
  id: number;
  nome: string;
  descricao: string;
  /** Módulo indicado quando o cliente tem esta tag_uso. */
  tag_uso?: "recrutamento" | "desenvolvimento";
};

export const DIAG_CAUSES = ["analista_novo", "falta_projeto", "nao_ve_valor", "outro"] as const;
export type DiagCause = (typeof DIAG_CAUSES)[number];
export const DIAG_CAUSE_LABEL: Record<DiagCause, string> = {
  analista_novo: "Analista novo / recém-certificado",
  falta_projeto: "Falta de projeto concreto",
  nao_ve_valor: "Não vê valor",
  outro: "Outra causa",
};

export type MasterclassRule = {
  id: string;
  cor: "verde" | "amarelo" | "vermelho" | "qualquer";
  /** Semanas seguidas na cor (inclusive). */
  semanas_min?: number;
  semanas_max?: number;
  /** Vermelho: causa apurada no diagnóstico. */
  causa?: DiagCause;
  /** Marco de contrato: mês N desde o início. */
  mes_contrato?: number;
  /** Analista PDA novo registrado há até N dias (tag_analista mudou). */
  analista_novo_dias?: number;
  /** Módulos sugeridos; vazio + usar_tag_uso = módulo da tag_uso. */
  modulos: number[];
  usar_tag_uso?: boolean;
  motivo: string;
};

export type SuccessRule = { modulos: number[]; participacoes: number; usos: number };

export type MasterclassConfig = {
  modulos: MasterclassModule[];
  regras: MasterclassRule[];
  sucesso: { primeiro: SuccessRule; segundo: SuccessRule };
};

/*
 * Portfólio do Playbook CS v4 (Bloco 8) e matriz de oferta (Blocos 2 e 4).
 * Trocou os 6 módulos numerados em 04/12/2026; não havia participação
 * registrada com os ids antigos.
 */
export const DEFAULT_MASTERCLASS_CONFIG: MasterclassConfig = {
  modulos: [
    {
      id: 1,
      nome: "Construção de Cargos",
      descricao:
        "Clientes em recrutamento, amarelo ou vermelho: recrutar mais rápido e com mais assertividade.",
      tag_uso: "recrutamento",
    },
    {
      id: 2,
      nome: "Refresh PDA",
      descricao: "Certificação antiga ou retomada depois de pausa, sem projeto ativo.",
    },
    {
      id: 3,
      nome: "PDI com PDA",
      descricao:
        "Clientes em desenvolvimento, verde ou amarelo: PDI baseado em dados comportamentais.",
      tag_uso: "desenvolvimento",
    },
    {
      id: 4,
      nome: "Feedback 360",
      descricao: "Clientes verdes com projeto de liderança.",
    },
    {
      id: 5,
      nome: "Relatórios PDA",
      descricao: "Vermelho (não está usando) ou amarelo (não explorou os relatórios).",
    },
    {
      id: 6,
      nome: "Tendências Grupais",
      descricao: "Verde consolidado, com o time mapeado.",
    },
    {
      id: 7,
      nome: "TOV (Orientação Vocacional)",
      descricao: "Jovens aprendizes ou transição de carreira.",
    },
    {
      id: 8,
      nome: "Devolutiva em Grupo",
      descricao: "Muitos colaboradores mapeados: devolutiva para várias pessoas ao mesmo tempo.",
    },
    {
      id: 9,
      nome: "Refresh DG",
      descricao: "Quem já fez a Devolutiva em Grupo e precisa revisar a metodologia.",
    },
  ],
  regras: [
    {
      id: "vermelho",
      cor: "vermelho",
      semanas_min: 1,
      modulos: [5],
      motivo: "Vermelho: mostrar o que a plataforma realmente resolve",
    },
    {
      id: "vermelho-analista",
      cor: "vermelho",
      causa: "analista_novo",
      modulos: [2],
      motivo: "Responsável novo: retomar os conceitos",
    },
    {
      id: "vermelho-projeto",
      cor: "vermelho",
      causa: "falta_projeto",
      modulos: [],
      usar_tag_uso: true,
      motivo: "Criar caso de uso concreto",
    },
    {
      id: "amarelo",
      cor: "amarelo",
      semanas_min: 1,
      modulos: [],
      usar_tag_uso: true,
      motivo: "Amarelo: masterclass do foco do cliente depois do diagnóstico",
    },
    {
      id: "amarelo-relatorios",
      cor: "amarelo",
      semanas_min: 5,
      modulos: [5],
      motivo: "Amarelo: relatórios que o cliente ainda não explorou",
    },
    {
      id: "verde",
      cor: "verde",
      semanas_min: 1,
      modulos: [6, 4],
      motivo: "Verde: aprofundamento (relatórios avançados, liderança)",
    },
    {
      id: "analista-novo",
      cor: "qualquer",
      analista_novo_dias: 60,
      modulos: [2],
      motivo: "Analista PDA novo — Refresh PDA",
    },
    {
      id: "mes-3",
      cor: "qualquer",
      mes_contrato: 3,
      modulos: [],
      usar_tag_uso: true,
      motivo: "Marco da jornada (mês 3 do contrato)",
    },
    {
      id: "mes-6",
      cor: "qualquer",
      mes_contrato: 6,
      modulos: [6, 4],
      motivo: "Marco de maturidade (mês 6 do contrato)",
    },
  ],
  sucesso: {
    // 1º sucesso: 2 masterclasses de base (Cargos, PDI, Relatórios) + uso em projeto real.
    primeiro: { modulos: [1, 3, 5], participacoes: 2, usos: 1 },
    // 2º sucesso: liderança (Feedback 360) com uso comprovado.
    segundo: { modulos: [4], participacoes: 1, usos: 1 },
  },
};

export type Participation = {
  module_id: number;
  held_at: string;
  used_in_project: boolean;
  used_at?: string | null;
};

export type MasterclassSuggestion = {
  moduleId: number;
  moduleName: string;
  motivo: string;
  ruleId: string;
};

/** Semanas seguidas na cor atual (histórico do mais antigo ao mais recente; ignora sem_dado). */
export function weeksInColor(history: string[]): { signal: CsSignal | "sem_dado"; weeks: number } {
  const h = history.filter((s) => s && s !== "sem_dado");
  if (!h.length) return { signal: "sem_dado", weeks: 0 };
  const last = h[h.length - 1];
  let n = 1;
  for (let i = h.length - 2; i >= 0 && h[i] === last; i--) n++;
  return { signal: last as CsSignal, weeks: n };
}

/** Mês do contrato (1 = primeiro mês). */
export function contractMonth(
  contractStart: string | null | undefined,
  now = new Date(),
): number | null {
  if (!contractStart) return null;
  const start = new Date(contractStart);
  if (Number.isNaN(start.getTime()) || start > now) return null;
  return Math.floor((now.getTime() - start.getTime()) / (30.44 * 86400000)) + 1;
}

function modulesForTag(tag: string | null | undefined, cfg: MasterclassConfig): number[] {
  const byTag = (t: string) => cfg.modulos.filter((m) => m.tag_uso === t).map((m) => m.id);
  if (tag === "ambos") return [...byTag("recrutamento"), ...byTag("desenvolvimento")];
  if (tag === "recrutamento" || tag === "desenvolvimento") return byTag(tag);
  return [];
}

/** Módulos a oferecer agora, pela regra de cor/tempo, tirando os já realizados. */
export function suggestMasterclasses(
  input: {
    history: string[];
    tagUso: string | null | undefined;
    diagCause: string | null | undefined;
    contractStart: string | null | undefined;
    /** Dias desde o registro do analista PDA mais recente (null = nenhum). */
    newAnalystDays?: number | null;
    now?: Date;
  },
  participations: Participation[],
  cfg: MasterclassConfig = DEFAULT_MASTERCLASS_CONFIG,
): MasterclassSuggestion[] {
  // Azul substitui o verde da conta ilimitada: as regras de oferta do verde continuam valendo.
  const { signal, weeks } = weeksInColor(input.history.map((s) => (s === "azul" ? "verde" : s)));
  const month = contractMonth(input.contractStart, input.now);
  const done = new Set(participations.map((p) => p.module_id));
  const out: MasterclassSuggestion[] = [];
  const seen = new Set<number>();
  for (const r of cfg.regras) {
    let ok = false;
    if (r.analista_novo_dias != null)
      ok =
        input.newAnalystDays != null &&
        input.newAnalystDays <= r.analista_novo_dias &&
        (r.cor === "qualquer" || r.cor === signal);
    else if (r.mes_contrato != null)
      ok = month === r.mes_contrato && (r.cor === "qualquer" || r.cor === signal);
    else if (r.causa) ok = signal === r.cor && input.diagCause === r.causa;
    else if (r.cor !== "qualquer") {
      ok =
        signal === r.cor &&
        (r.semanas_min == null || weeks >= r.semanas_min) &&
        (r.semanas_max == null || weeks <= r.semanas_max);
    }
    if (!ok) continue;
    const mods = [...r.modulos, ...(r.usar_tag_uso ? modulesForTag(input.tagUso, cfg) : [])];
    for (const id of mods) {
      if (done.has(id) || seen.has(id)) continue;
      const m = cfg.modulos.find((x) => x.id === id);
      if (!m) continue;
      seen.add(id);
      out.push({ moduleId: id, moduleName: m.nome, motivo: r.motivo, ruleId: r.id });
    }
  }
  return out;
}

export type Milestones = { primeiro: string | null; segundo: string | null };

/** Data em que cada marco foi atingido (null = ainda não). */
export function computeMilestones(
  participations: Participation[],
  cfg: MasterclassConfig = DEFAULT_MASTERCLASS_CONFIG,
): Milestones {
  const reach = (rule: SuccessRule): string | null => {
    const rel = participations
      .filter((p) => rule.modulos.includes(p.module_id))
      .sort((a, b) => a.held_at.localeCompare(b.held_at));
    // participações distintas por módulo
    const firstByModule = new Map<number, string>();
    for (const p of rel)
      if (!firstByModule.has(p.module_id)) firstByModule.set(p.module_id, p.held_at);
    const dates = [...firstByModule.values()].sort();
    if (dates.length < rule.participacoes) return null;
    const uses = rel
      .filter((p) => p.used_in_project)
      .map((p) => p.used_at || p.held_at)
      .sort();
    if (uses.length < rule.usos) return null;
    const when = [dates[rule.participacoes - 1], rule.usos ? uses[rule.usos - 1] : ""]
      .filter(Boolean)
      .sort();
    return when[when.length - 1] ?? null;
  };
  return { primeiro: reach(cfg.sucesso.primeiro), segundo: reach(cfg.sucesso.segundo) };
}
