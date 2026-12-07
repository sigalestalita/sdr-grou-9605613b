/*
 * Data que a ficha mostra para um negócio vindo do RD.
 *
 * `deals.created_at` é o dia em que o Compass importou o card. A data em que
 * o negócio nasceu no RD está em `created_at_original` e, se essa coluna
 * estiver vazia, em `rd_deals.rd_created_at` (rd_deals.rd_id = deals.rd_deal_id).
 * O fechamento segue a mesma ideia com `closed_at_original`.
 */

export type DatasDoNegocio = {
  created_at?: string | null;
  created_at_original?: string | null;
  rd_created_at?: string | null;
  closed_at?: string | null;
  closed_at_original?: string | null;
};

const preenchida = (v: string | null | undefined): v is string =>
  typeof v === "string" && v.trim().length > 0;

/** Primeiro valor de data que existe, na ordem dada. */
export function primeiraData(...valores: Array<string | null | undefined>): string | null {
  for (const v of valores) if (preenchida(v)) return v;
  return null;
}

/** COALESCE(created_at_original, rd_created_at, created_at). */
export function dataCriacaoDoNegocio(n: DatasDoNegocio): string | null {
  return primeiraData(n.created_at_original, n.rd_created_at, n.created_at);
}

/** COALESCE(closed_at_original, closed_at). */
export function dataFechamentoDoNegocio(n: DatasDoNegocio): string | null {
  return primeiraData(n.closed_at_original, n.closed_at);
}

function instante(iso: string): Date {
  return new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso);
}

/** Dia de calendário em America/Sao_Paulo (YYYY-MM-DD). */
export function diaEmSaoPaulo(iso: string | null | undefined): string | null {
  if (!preenchida(iso)) return null;
  const d = instante(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

export function dataBr(iso: string | null | undefined): string {
  const dia = diaEmSaoPaulo(iso);
  if (!dia) return "—";
  const [a, m, d] = dia.split("-");
  return `${d}/${m}/${a}`;
}

export function dataHoraBr(iso: string | null | undefined): string {
  if (!preenchida(iso)) return "—";
  const d = instante(iso);
  if (Number.isNaN(d.getTime())) return "—";
  if (iso.length <= 10) return dataBr(iso);
  return d.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Quando a data original e a data de importação caem em dias diferentes,
 * a ficha explica a troca. Mesmo dia: não há o que avisar.
 */
export function avisoDataImportada(
  original: string | null | undefined,
  importada: string | null | undefined,
): string | null {
  const a = diaEmSaoPaulo(original);
  const b = diaEmSaoPaulo(importada);
  if (!a || !b || a === b) return null;
  return `data original do RD · antes aparecia ${dataBr(importada)} (importação)`;
}

export type MarcoDeNegocio = {
  id: string;
  quando: string;
  titulo: string;
  detalhe: string | null;
};

/** Eventos "criado" e "ganho/perdido" na data original, para a linha do tempo. */
export function marcosDoNegocio(n: {
  id: string;
  nome: string | null;
  status: string;
  valor?: number | null;
  etapa?: string | null;
  ownerOriginal?: string | null;
  created_at?: string | null;
  created_at_original?: string | null;
  rd_created_at?: string | null;
  closed_at?: string | null;
  closed_at_original?: string | null;
}): MarcoDeNegocio[] {
  const nome = n.nome?.trim() || "Negócio";
  const criacao = dataCriacaoDoNegocio(n);
  const out: MarcoDeNegocio[] = [];
  if (criacao) {
    const partes = [
      n.ownerOriginal ? `Dono no RD: ${n.ownerOriginal}` : null,
      avisoDataImportada(criacao, n.created_at),
    ].filter(Boolean);
    out.push({
      id: `${n.id}:criado`,
      quando: criacao,
      titulo: `Negócio criado · ${nome}`,
      detalhe: partes.length ? partes.join(" · ") : null,
    });
  }
  if (n.status !== "open") {
    const fechamento = dataFechamentoDoNegocio(n);
    if (fechamento) {
      const partes = [
        n.valor != null
          ? n.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
          : null,
        n.etapa ? `etapa ${n.etapa}` : null,
        avisoDataImportada(fechamento, n.closed_at),
      ].filter(Boolean);
      out.push({
        id: `${n.id}:${n.status}`,
        quando: fechamento,
        titulo: `Negócio ${n.status === "won" ? "ganho" : n.status === "lost" ? "perdido" : n.status} · ${nome}`,
        detalhe: partes.length ? partes.join(" · ") : null,
      });
    }
  }
  return out;
}
