/*
 * Etapa da jornada do cliente pela data de início da licença (regra da
 * Talita, 16/12/2026).
 *
 * A etapa era um rótulo fixo na ficha: nascia "Onboarding" e só mudava à mão.
 * De 358 fichas em "Onboarding", só 72 estavam de fato nos primeiros 60 dias.
 * Agora a etapa sai da data, na ordem de confiança:
 *   1. Sinaleira: vencimento dos créditos da última leitura, menos 12 meses;
 *   2. última venda ganha com valor;
 *   3. data da ficha (renovação menos 12 meses, senão início do contrato).
 * Sem nenhuma das três, a etapa é "sem_data" — nunca "onboarding" por falta
 * de informação.
 *
 * As faixas são as mesmas da função do banco `cs_stage_from_contract`:
 * até 60 dias onboarding, até 304 dias ativação, depois renovação.
 */

export type EtapaPelaData = "onboarding" | "ativacao" | "renovacao" | "sem_data";
export type FonteDoInicio = "sinaleira" | "venda" | "ficha";

const DIA = 86400000;
const iso = (v: string | null | undefined): string | null =>
  v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;

function menosUmAno(data: string): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - 1);
  return d.toISOString().slice(0, 10);
}

export function inicioDaLicenca(d: {
  /** Vencimento dos créditos na última leitura da Sinaleira (aaaa-mm-dd). */
  expCreditos?: string | null;
  /** Data da última venda ganha com valor. */
  ultimaVenda?: string | null;
  inicioContrato?: string | null;
  renovacao?: string | null;
}): { inicio: string; fonte: FonteDoInicio } | null {
  const exp = iso(d.expCreditos);
  // 2100 na planilha quer dizer "sem prazo": não serve de data.
  if (exp && Number(exp.slice(0, 4)) < 2100) return { inicio: menosUmAno(exp), fonte: "sinaleira" };
  const venda = iso(d.ultimaVenda);
  if (venda) return { inicio: venda, fonte: "venda" };
  const renovacao = iso(d.renovacao);
  if (renovacao) return { inicio: menosUmAno(renovacao), fonte: "ficha" };
  const contrato = iso(d.inicioContrato);
  if (contrato) return { inicio: contrato, fonte: "ficha" };
  return null;
}

export function etapaPelaData(inicio: string | null | undefined, hoje: string): EtapaPelaData {
  const ini = iso(inicio);
  if (!ini) return "sem_data";
  const dias = Math.floor(
    (new Date(`${hoje}T12:00:00Z`).getTime() - new Date(`${ini}T12:00:00Z`).getTime()) / DIA,
  );
  if (dias < 61) return "onboarding";
  if (dias < 305) return "ativacao";
  return "renovacao";
}

/**
 * Dia em que a etapa começou, pela mesma régua: onboarding no início da
 * licença, ativação no dia 61, renovação no dia 305. É o que vai para
 * `stage_entered_at`, para o SLA contar do dia certo e não do dia do ajuste.
 */
export function inicioDaEtapa(
  inicio: string | null | undefined,
  etapa: EtapaPelaData,
): string | null {
  const ini = iso(inicio);
  if (!ini || etapa === "sem_data") return null;
  const dias = etapa === "onboarding" ? 0 : etapa === "ativacao" ? 61 : 305;
  return new Date(new Date(`${ini}T12:00:00Z`).getTime() + dias * DIA).toISOString().slice(0, 10);
}

/*
 * Quem só comprou DG, QR ou certificação/capacitação não entra no Kanban do
 * CS (regra da Talita, 16/12/2026): não tem licença PDA para acompanhar pela
 * sinaleira e virava card "sem dado · urgente" toda semana.
 */
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O item é DG, QR, certificação ou capacitação (de qualquer produto). */
export function itemForaDoCs(nome: string): boolean {
  const n = semAcento(nome);
  return /(^|[^a-z0-9])(dg|qr)([^a-z0-9]|$)/.test(n) || /certificac|capacitac/.test(n);
}

/**
 * `vendas` = os itens de cada venda ganha com valor da empresa. Verdadeiro só
 * quando há venda, toda venda tem item e todo item é DG, QR ou
 * certificação/capacitação. Venda sem item registrado conta como "não sei":
 * a empresa fica no quadro.
 */
export function soComprouForaDoCs(vendas: string[][]): boolean {
  if (vendas.length === 0) return false;
  return vendas.every((itens) => itens.length > 0 && itens.every(itemForaDoCs));
}
