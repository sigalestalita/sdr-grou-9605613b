/*
 * Trocar o funil de um negócio (15/12/2026, revisão com o CS: "entrou em
 * Novos e não é negócio novo; onde eu edito o funil?"). Regras puras.
 */

export type EtapaDoFunil = {
  id: string;
  nome: string;
  slug: string | null;
  ordem: number;
  kind: string;
};

const limpo = (s: string | null | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Etapa no funil de destino: ganho/perdido vão para a etapa de mesmo tipo;
 * aberto vai para a etapa de mesmo nome (ou slug) e, se não existir, para a
 * primeira etapa aberta.
 */
export function etapaNoNovoFunil(
  status: string,
  etapaAtual: { nome: string | null; slug: string | null } | null,
  destino: EtapaDoFunil[],
): EtapaDoFunil | null {
  const ordenadas = [...destino].sort((a, b) => a.ordem - b.ordem);
  if (status === "won") return ordenadas.find((e) => e.kind === "won") ?? null;
  if (status === "lost") return ordenadas.find((e) => e.kind === "lost") ?? null;
  const abertas = ordenadas.filter((e) => e.kind === "open");
  const nome = limpo(etapaAtual?.nome);
  const slug = limpo(etapaAtual?.slug);
  return (
    abertas.find((e) => nome && limpo(e.nome) === nome) ??
    abertas.find((e) => slug && limpo(e.slug) === slug) ??
    abertas[0] ??
    null
  );
}

/** Tipo de venda que acompanha o funil (o mesmo que a migração do RD gravou). */
export function tipoDeVendaDoFunil(nomeDoFunil: string, tipoAtual: string | null): string | null {
  const n = limpo(nomeDoFunil);
  if (n.includes("up sell") || n.includes("upsell") || n.includes("recompra")) return "upsell";
  if (n.includes("cross sell") || n.includes("cross")) return "cross_sell";
  if (n.includes("indicacao")) return "indicacao";
  if (n.includes("novos")) return tipoAtual === "novos_consultoria" ? tipoAtual : "novos";
  return tipoAtual;
}
