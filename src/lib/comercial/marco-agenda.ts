/**
 * Marco "Agenda marcada" no histórico do negócio: quando o negócio nasceu de
 * uma agenda da SDR, o primeiro registro é a agenda (com o contexto do lead que
 * virou reunião), e não uma anotação solta.
 */
export type MarcoAgenda = {
  /** A anotação da SDR que vira o marco (a primeira dela no negócio), se houver. */
  notaId: string | null;
  sdr: string | null;
  marcadaEm: string;
  reuniaoEm: string | null;
  contato: string | null;
  cargo: string | null;
  origem: string | null;
  entrouEm: string | null;
  toques: number | null;
  porte: string | null;
  segmento: string | null;
  leadId: string | null;
};

type Atividade = { id: string; tipo: string; occurred_at: string; author_id: string | null };

/** A primeira anotação da SDR no negócio (a que ela escreve ao marcar a agenda). */
export function notaDaAgenda(atividades: Atividade[], sdrUserId: string | null): Atividade | null {
  if (!sdrUserId) return null;
  return (
    atividades
      .filter((a) => a.tipo === "nota" && a.author_id === sdrUserId)
      .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))[0] ?? null
  );
}

/** Rótulos curtos de contexto do marco, na ordem em que aparecem. */
export function contextoDoMarco(m: MarcoAgenda, quando: (iso: string) => string): string[] {
  const c: string[] = [];
  if (m.reuniaoEm) c.push(`Reunião ${quando(m.reuniaoEm)}`);
  if (m.contato) c.push(`com ${m.contato}${m.cargo ? ` (${m.cargo})` : ""}`);
  if (m.origem) c.push(`Origem: ${m.origem}`);
  if (m.entrouEm) c.push(`Lead entrou ${quando(m.entrouEm)}`);
  if (m.toques) c.push(`${m.toques} ${m.toques === 1 ? "toque" : "toques"} na cadência`);
  if (m.porte) c.push(`Porte ${m.porte}`);
  if (m.segmento) c.push(m.segmento);
  return c;
}
