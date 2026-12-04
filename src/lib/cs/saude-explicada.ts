/*
 * "Como a nota de saúde é calculada", para a ficha do cliente: cada critério
 * com os pontos que o cliente fez, o máximo e o que falta para pontuar
 * (reunião CS 04/12/2026 — o time quer entender o que compõe o Health Score).
 * A conta é a mesma de computeHealthBreakdown (src/lib/cs-types.ts).
 */
import type { HealthBreakdown, HealthInput } from "@/lib/cs-types";

export type CriterioExplicado = {
  chave: HealthBreakdown["key"];
  rotulo: string;
  pontos: number;
  maximo: number;
  /** Peso do critério na nota final (0–100), entre os que se aplicam. */
  peso: number;
  seAplica: boolean;
  completo: boolean;
  /** O que o cliente tem hoje. */
  situacao: string;
  /** O que fazer para pontuar (vazio quando já está completo). */
  comoPontuar: string;
};

const COR: Record<string, string> = {
  azul: "azul (ilimitado, vale como verde)",
  verde: "verde",
  amarelo: "amarelo",
  vermelho: "vermelho",
  preto: "preto",
  sem_dado: "sem dado",
};

export function explicarSaude(
  input: HealthInput,
  breakdown: HealthBreakdown[],
): { criterios: CriterioExplicado[]; totalAplicavel: number } {
  const totalAplicavel = breakdown.filter((b) => b.applies).reduce((a, b) => a + b.max, 0);
  const criterios = breakdown
    .filter((b) => b.max > 0)
    .map((b): CriterioExplicado => {
      const completo = b.applies && b.points >= b.max;
      const base = {
        chave: b.key,
        rotulo: b.label,
        pontos: Math.round(b.points * 10) / 10,
        maximo: b.max,
        peso: totalAplicavel > 0 && b.applies ? Math.round((b.max / totalAplicavel) * 100) : 0,
        seAplica: b.applies,
        completo,
      };
      switch (b.key) {
        case "sinaleira":
          return {
            ...base,
            situacao: !b.applies
              ? "Não se aplica (sem licença PDA ou sinaleira preta/sem dado); a nota é calculada sobre os outros critérios."
              : `Sinaleira ${COR[input.signal] ?? input.signal}.`,
            comoPontuar: completo
              ? ""
              : "Subir o consumo de créditos: verde vale a nota cheia, amarelo menos, vermelho quase nada.",
          };
        case "agenda":
          return {
            ...base,
            situacao: `${input.agendaLast90d} agenda(s)/reunião(ões) realizada(s) nos últimos 90 dias.`,
            comoPontuar: completo
              ? ""
              : `Realizar ${Math.max(0, 2 - input.agendaLast90d)} agenda(s) a mais (2 em 90 dias = nota cheia).`,
          };
        case "whatsapp":
          return {
            ...base,
            situacao: input.whatsappAnswered
              ? "Cliente respondeu no WhatsApp nos últimos 90 dias."
              : "Sem resposta do cliente no WhatsApp nos últimos 90 dias.",
            comoPontuar: completo ? "" : "Conseguir uma resposta do cliente pelo WhatsApp.",
          };
        case "proposta_aberta":
          return {
            ...base,
            situacao: input.propostaAberta
              ? "Há oportunidade em negociação com o cliente."
              : "Nenhuma oportunidade em negociação.",
            comoPontuar: completo
              ? ""
              : "Abrir uma oportunidade (upsell, cross-sell) em Oportunidade comercial.",
          };
        case "masterclass":
          return {
            ...base,
            situacao: input.masterclass
              ? "Participou de masterclass."
              : "Ainda não participou de masterclass.",
            comoPontuar: completo
              ? ""
              : "Levar o cliente a uma masterclass e registrar a participação.",
          };
        case "analista_pda":
          return {
            ...base,
            situacao: input.analistaPda
              ? "Tem analista PDA certificado ativo nos contatos."
              : "Nenhum analista PDA certificado ativo nos contatos.",
            comoPontuar: completo
              ? ""
              : "Marcar o analista certificado em Contatos/Analistas PDA (ativo no cliente).",
          };
        case "plataforma_cs":
          return {
            ...base,
            situacao: input.usaPlataforma
              ? "Alguém da empresa usou a Plataforma de CS nos últimos 90 dias."
              : "Ninguém da empresa usou a Plataforma de CS nos últimos 90 dias.",
            comoPontuar: completo ? "" : "Incentivar o uso da Plataforma de CS pelo cliente.",
          };
        default:
          return { ...base, situacao: "", comoPontuar: "" };
      }
    });
  return { criterios, totalAplicavel };
}
