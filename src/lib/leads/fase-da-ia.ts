/*
 * Em que ponto do atendimento da IA o lead está.
 *
 * Até 21/12/2026 a IA mudava a etapa do lead sozinha (Novo → Em qualificação
 * na primeira mensagem, → Em contato na passada de bastão). A pedido da Lisi,
 * a etapa passou a ser só dela: o lead fica em "Novo" até ela mover. O que a
 * IA fez aparece como selo no card, calculado da conversa, sem mexer na etapa.
 */
import { decidirAtendimento } from "@/lib/whatsapp/ai-elegibilidade";

export type FaseDaIa =
  | "abordou"
  | "conversando"
  | "sem_resposta"
  | "bastao"
  | "com_sdr"
  | "fora_da_ia";

/** Dias sem resposta depois da última mensagem da IA para virar "sem resposta". */
export const DIAS_SEM_RESPOSTA = 3;

export type ConversaParaFase = {
  status: string | null;
  assumed_at: string | null;
  /** Última mensagem da IA (sender_type bot). */
  ultima_ia?: string | null;
  /** Última mensagem do lead. */
  ultima_resposta?: string | null;
};

export type LeadParaFase = {
  lead_type: string | null;
  company_size: string | null;
  linkedin_company_size: string | null;
  sem_ia_automatica?: boolean | null;
};

export function faseDaIa(
  conversa: ConversaParaFase | null,
  lead: LeadParaFase,
  agora: number = Date.now(),
): FaseDaIa | null {
  if (conversa?.status === "closed") return null;
  if (conversa?.assumed_at) return "com_sdr";
  if (conversa?.status === "pending") return "bastao";

  const ia = conversa?.ultima_ia ? Date.parse(conversa.ultima_ia) : NaN;
  if (Number.isFinite(ia)) {
    const resp = conversa?.ultima_resposta ? Date.parse(conversa.ultima_resposta) : NaN;
    const respondeu = Number.isFinite(resp);
    // A última palavra é do lead: a IA está no meio da conversa.
    if (respondeu && resp >= ia) return "conversando";
    if (agora - ia >= DIAS_SEM_RESPOSTA * 86_400_000) return "sem_resposta";
    return respondeu ? "conversando" : "abordou";
  }

  return motivoForaDaIa(lead) ? "fora_da_ia" : null;
}

/** Por que a IA não atende este lead (null: atende). */
export function motivoForaDaIa(lead: LeadParaFase): string | null {
  if (lead.sem_ia_automatica) {
    return "A IA automática está desligada para a origem deste lead. O atendimento é da SDR.";
  }
  const d = decidirAtendimento({
    lead_type: lead.lead_type,
    company_size: lead.company_size,
    linkedin_company_size: lead.linkedin_company_size,
    assigned_to: null,
  });
  return d.atende ? null : d.motivo;
}

export const ROTULO_DA_FASE: Record<FaseDaIa, string> = {
  abordou: "IA abordou",
  conversando: "IA conversando",
  sem_resposta: "Sem resposta à IA",
  bastao: "Bastão para a SDR",
  com_sdr: "Com a SDR",
  fora_da_ia: "Fora da IA",
};

export const EXPLICACAO_DA_FASE: Record<FaseDaIa, string> = {
  abordou: "A IA mandou a primeira mensagem e o lead ainda não respondeu.",
  conversando: "O lead respondeu e a IA está conversando e qualificando.",
  sem_resposta: `A IA escreveu por último há ${DIAS_SEM_RESPOSTA} dias ou mais e o lead não respondeu.`,
  bastao:
    "A IA passou o atendimento para a SDR (pediu agenda, pediu uma pessoa ou saiu do perfil da IA) e ninguém assumiu ainda.",
  com_sdr: "Uma pessoa assumiu ou escreveu na conversa. A IA não responde mais.",
  fora_da_ia: "A IA não atende este lead. O atendimento é da SDR desde o começo.",
};

export const COR_DA_FASE: Record<FaseDaIa, string> = {
  abordou: "border-sky-500/50 bg-sky-500/10 text-sky-600 dark:text-sky-400",
  conversando: "border-indigo-500/50 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
  sem_resposta: "border-slate-500/50 bg-slate-500/10 text-slate-600 dark:text-slate-300",
  bastao: "border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  com_sdr: "border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  fora_da_ia: "border-violet-500/50 bg-violet-500/10 text-violet-600 dark:text-violet-400",
};

/** Ordem do filtro: o caminho natural do atendimento. */
export const FASES_EM_ORDEM: FaseDaIa[] = [
  "abordou",
  "conversando",
  "sem_resposta",
  "bastao",
  "com_sdr",
  "fora_da_ia",
];
