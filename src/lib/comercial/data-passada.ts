/**
 * Próximo passo com data no passado. O campo de data do navegador mantém o
 * ano atual quando a pessoa digita só dia e mês: em dezembro/2026, "05/01"
 * vira 05/01/2026 e o passo já nasce atrasado há um ano (três negócios da
 * Taís, 14/12/2026). Sugere a mesma data no ano seguinte quando ela cai no
 * futuro.
 *
 * Aceita "AAAA-MM-DD" (input date) e "AAAA-MM-DDTHH:mm" (datetime-local).
 */
export function dataPassada(
  valor: string | null | undefined,
  hoje: string,
): { passou: false } | { passou: true; sugestao: string | null } {
  const v = (valor ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(.*)$/.exec(v);
  if (!m) return { passou: false };
  const dia = `${m[1]}-${m[2]}-${m[3]}`;
  if (dia >= hoje) return { passou: false };
  const seguinte = `${Number(m[1]) + 1}-${m[2]}-${m[3]}`;
  // 29/02 não existe no ano seguinte: sem sugestão.
  const valida =
    !Number.isNaN(Date.parse(`${seguinte}T12:00:00Z`)) &&
    new Date(`${seguinte}T12:00:00Z`).toISOString().slice(0, 10) === seguinte;
  return { passou: true, sugestao: valida && seguinte >= hoje ? `${seguinte}${m[4]}` : null };
}

/** Hoje no fuso de quem está usando, em AAAA-MM-DD. */
export function hojeLocal(agora: Date = new Date()): string {
  return agora.toLocaleDateString("en-CA");
}

export function dataBr(valor: string): string {
  const [a, m, d] = valor.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}
