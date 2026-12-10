/**
 * Junta páginas de uma lista ordenada. O id desempata: a carga do RD deixou
 * vários negócios com o mesmo created_at, e paginar só por essa coluna
 * repetia a linha da virada e pulava outra. Quem já entrou não soma de novo.
 */
export function acrescentarPorId<T extends { id?: unknown }>(
  out: T[],
  vistos: Set<string>,
  rows: T[],
) {
  for (const r of rows) {
    const id = r.id == null ? "" : String(r.id);
    if (!id || vistos.has(id)) continue;
    vistos.add(id);
    out.push(r);
  }
}
