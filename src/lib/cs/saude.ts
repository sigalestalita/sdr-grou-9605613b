/*
 * Entradas do health score a partir dos dados da ficha — parte pura, usada
 * pelo recálculo de uma empresa (recomputeHealth) e pelo da carteira inteira
 * (recomputeHealthAll), para os dois darem sempre o mesmo número.
 */
import type { CsSignal, HealthInput } from "@/lib/cs-types";

export type EventoParaSaude = {
  event_type: string;
  channel: string | null;
  metadata: unknown;
};

const CORES: CsSignal[] = ["azul", "verde", "amarelo", "vermelho"];

/**
 * A sinaleira de créditos vale para licença PDA (ou sem tipo de serviço) quando
 * há login PDA cadastrado ou quando a planilha já trouxe uma cor para a empresa.
 * Consultoria (`tipo_lead` ou `tipo_servico`) fica de fora: a cor azul da conta
 * ilimitada continua valendo para empresa.
 */
export function temSinaleira(
  c: { tipo_servico?: string | null; tipo_lead?: string | null; login_pda?: string | null },
  signal: CsSignal,
): boolean {
  if (c.tipo_lead === "consultoria" || c.tipo_servico === "consultoria") return false;
  const licenca = c.tipo_servico == null || c.tipo_servico === "licenca_pda";
  return licenca && (!!c.login_pda?.trim() || CORES.includes(signal));
}

/**
 * Cor usada no recálculo da carteira. Consultoria não herda o snapshot de
 * créditos; empresa usa a semana mais recente da planilha quando existe.
 */
export function sinalUsadoNaSaude(
  tipoLead: string | null | undefined,
  atual: CsSignal,
  snapshot?: CsSignal | null,
): CsSignal {
  if (tipoLead === "consultoria") return atual;
  return snapshot ?? atual;
}

/** Agenda realizada: registro manual de agenda + reunião liquidada pela agenda vinculada. */
export function agendasNoPeriodo(eventos: EventoParaSaude[]): number {
  return eventos.filter((e) => e.event_type === "agenda" || e.event_type === "reuniao_realizada")
    .length;
}

/**
 * Cliente respondeu (WhatsApp ou e-mail): mensagem dele que chegou
 * (whatsapp_recebido / email_recebido, gravadas pelos gatilhos das caixas) ou
 * contato registrado à mão como respondido. Resposta automática e newsletter
 * não chegam a virar email_recebido (ficam fora do cliente na entrada).
 */
export function clienteRespondeu(eventos: EventoParaSaude[]): boolean {
  return eventos.some((e) => {
    if (e.event_type === "whatsapp_recebido" || e.event_type === "email_recebido") return true;
    const meta = (e.metadata ?? {}) as Record<string, unknown>;
    return (
      (e.channel === "whatsapp" || e.channel === "email") &&
      (meta["answered"] === true || meta["engajamento"] === true)
    );
  });
}

/** Nome antigo (o critério era só WhatsApp). */
export const respondeuNoWhatsapp = clienteRespondeu;

export function montarEntradaDeSaude(d: {
  cliente: { tipo_servico?: string | null; tipo_lead?: string | null; login_pda?: string | null };
  signal: CsSignal;
  eventos90d: EventoParaSaude[];
  propostaAberta: boolean;
  temParticipacaoMasterclass: boolean;
  tags: string[];
  analistaPda: boolean;
  usaPlataforma?: boolean;
}): HealthInput {
  return {
    signal: d.signal,
    hasSinaleira: temSinaleira(d.cliente, d.signal),
    agendaLast90d: agendasNoPeriodo(d.eventos90d),
    whatsappAnswered: clienteRespondeu(d.eventos90d),
    propostaAberta: d.propostaAberta,
    // participação registrada (a tag antiga de masterclass ainda vale)
    masterclass: d.temParticipacaoMasterclass || d.tags.some((t) => /masterclass/i.test(t)),
    analistaPda: d.analistaPda,
    usaPlataforma: d.usaPlataforma ?? false,
  };
}
