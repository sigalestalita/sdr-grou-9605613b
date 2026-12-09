/*
 * Nome e resultado de uma proposta, para as listas (negócio, empresa, Propostas).
 *
 * "Nº 1014" não dizia nada: o número é o sequencial do Compass. O nome passa
 * a ser o que foi proposto (os itens), e a proposta mostra se aquele negócio
 * foi ganho ou perdido — com o motivo da perda que o executivo preencheu.
 * Uma empresa pode ter vários negócios ao longo do tempo, cada um com várias
 * versões: o resultado vale só para a versão que estava valendo no negócio.
 */

/** Siglas que ficam em maiúsculas quando o nome do item vem todo em caixa alta. */
const SIGLAS = new Set(["PDA", "QR", "DG", "NR", "NR-1", "RH", "TOV", "CS", "PDI", "R&S", "GA"]);

function nomeLegivel(nome: string): string {
  const t = nome.trim().replace(/\s+/g, " ");
  if (t !== t.toUpperCase() || !/[A-ZÀ-Ú]/.test(t)) return t;
  return t
    .toLowerCase()
    .split(" ")
    .map((p, i) => {
      const up = p.toUpperCase();
      if (SIGLAS.has(up)) return up;
      if (i > 0 && ["de", "da", "do", "das", "dos", "e", "com", "para"].includes(p)) return p;
      return p.charAt(0).toUpperCase() + p.slice(1);
    })
    .join(" ");
}

/** "Licença 15 + Certificação PDA" (até 3 itens; depois "+ N"). */
export function tituloDaProposta(
  itens: Array<{ nome: string; quantidade?: number | null }> | null | undefined,
  reserva = "Proposta",
): string {
  const nomes = (itens ?? [])
    .map((i) => {
      const n = nomeLegivel(i.nome ?? "");
      return n && (i.quantidade ?? 1) > 1 ? `${i.quantidade}× ${n}` : n;
    })
    .filter(Boolean);
  if (nomes.length === 0) return reserva;
  if (nomes.length <= 3) return nomes.join(" + ");
  return `${nomes.slice(0, 3).join(" + ")} + ${nomes.length - 3}`;
}

export type Desfecho = { tipo: "ganha" | "perdida"; motivo: string | null } | null;

/**
 * Ganha/perdida: só a versão que valia quando o negócio fechou (substituída
 * ou cancelada não leva o resultado do negócio).
 */
export function desfechoDaProposta(
  statusDaProposta: string,
  negocio: { status: string | null; lost_reason?: string | null } | null,
): Desfecho {
  if (!negocio || ["substituida", "cancelada"].includes(statusDaProposta)) return null;
  if (negocio.status === "won") return { tipo: "ganha", motivo: null };
  if (negocio.status === "lost")
    return { tipo: "perdida", motivo: negocio.lost_reason?.trim() || null };
  return null;
}

/** Nome dado à mão (conteudo.nome_exibicao); sem ele, o nome sai dos itens. */
export function nomeDeExibicao(conteudo: unknown): string | null {
  const n = (conteudo as { nome_exibicao?: unknown } | null)?.nome_exibicao;
  return typeof n === "string" && n.trim() ? n.trim() : null;
}
