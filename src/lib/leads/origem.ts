/*
 * De onde o lead veio, em português.
 *
 * O campo source guarda o valor técnico que quem gravou escolheu
 * ("whatsapp_inbound"), e ele aparecia cru no filtro do kanban e na exportação.
 */

/*
 * Origens que significam "entrou direto pelo WhatsApp".
 *
 * whatsapp_inbound é o lead de clique em anúncio, que chega só com telefone.
 * whatsapp_espelho é o contato do número pessoal de um SDR que virou lead.
 */
export const VINDO_DO_WHATSAPP = new Set(["whatsapp_inbound", "whatsapp_espelho"]);

const ROTULO_DA_ORIGEM: Record<string, string> = {
  whatsapp_inbound: "WhatsApp (clique no anúncio)",
  whatsapp_espelho: "WhatsApp (número do time)",
  whatsapp_ai_test: "WhatsApp (teste da IA)",
};

export function rotuloDaOrigem(src: string): string {
  return ROTULO_DA_ORIGEM[src] ?? src;
}

/** Veio do WhatsApp e a IA ainda não preencheu o tipo. */
export function aguardandoQualificacaoDaIa(lead: {
  source?: string | null;
  lead_type?: string | null;
}): boolean {
  return VINDO_DO_WHATSAPP.has((lead.source ?? "").trim()) && !lead.lead_type;
}

/*
 * Origens do "Novo lead manual" (21/12/2026, pedido do Douglas/Lisi): lista no
 * lugar do texto livre, com os mesmos nomes que os leads de marketing já usam,
 * para o filtro e os relatórios de origem não ganharem variações novas.
 * "Evento" e "Outra" pedem o complemento (nome do evento / qual).
 */
export const ORIGENS_DO_LEAD_MANUAL: { grupo: string; origens: string[] }[] = [
  {
    grupo: "Marketing",
    origens: [
      "Busca Paga | Facebook Ads",
      "Busca Paga | Google Ads",
      "Busca Orgânica | Google",
      "Social pago",
      "Social orgânico",
      "E-mail marketing",
      "Inbound - Site PDA International",
      "Tráfego Direto",
      "Evento",
    ],
  },
  {
    grupo: "Comercial",
    origens: [
      "Inbound - Indicação",
      "Relacionamento",
      "Carteira ativa",
      "Carteira receptiva",
      "Outbound – Via linkedin",
      "WhatsApp (contato direto)",
    ],
  },
];

/** Origens que pedem um complemento escrito. */
export const ORIGEM_COM_COMPLEMENTO: Record<string, string> = {
  Evento: "Nome do evento",
  Outra: "Qual origem?",
};

/** Valor gravado em leads.source: "Evento | Nome", ou o texto da "Outra". */
export function origemDoLeadManual(origem: string, complemento: string): string {
  const extra = complemento.trim();
  if (origem === "Outra") return extra || "manual";
  if (origem === "Evento") return extra ? `Evento | ${extra}`.slice(0, 100) : "Evento";
  return origem || "manual";
}
