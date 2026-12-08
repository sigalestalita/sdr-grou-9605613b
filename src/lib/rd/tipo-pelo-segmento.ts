/**
 * Tipo da empresa pelo segmento, quando o "[Grou] Tipo do Lead" vem vazio
 * do RD (regra da Talita, 08/12/2026).
 *
 * Segmento de consultoria de RH ("Consultoria RH", "Consultoria de RH e
 * Treinamento", "Consultoria em Recursos Humanos…") é consultoria.
 * Consultoria Empresarial e as outras consultorias não: ficam como vierem.
 * Só vale para segmento que começa por "Consultoria", para não pegar empresa
 * com segmento de RH escrito de outro jeito (ex.: "Recursos Humanos /
 * Consultoria de Gestão de Pessoas" numa distribuidora de energia).
 */
export function tipoPeloSegmento(segmento: unknown): "consultoria" | null {
  const s = String(segmento ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
  if (!s.startsWith("consultoria")) return null;
  if (s.includes("empresarial")) return null;
  return /\brh\b|recursos humanos/.test(s) ? "consultoria" : null;
}
