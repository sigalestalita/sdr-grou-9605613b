/**
 * Campos [ADM] do negócio no RD que o ADM preenche ao faturar a venda:
 * CNPJ da nota, ordem de compra, emissão da NF, forma de pagamento,
 * parcelamento e valor líquido. Antes o [ADM] CNPJ só completava o CNPJ da
 * empresa (e só quando ela estava sem); agora vai também para o negócio, no
 * "CNPJ de faturamento" — que pode ser o de uma filial.
 */
const limpo = (s: unknown) => String(s ?? "").trim();

function data(s: unknown): string | null {
  const v = limpo(s);
  const br = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = v.match(/^(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : null;
}

function numero(s: unknown): number | null {
  let v = limpo(s).replace(/[R$\s]/g, "");
  if (!v) return null;
  if (v.includes(",")) v = v.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, "");
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function faturamentoDoRd(cf: Record<string, string>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  const cnpj = limpo(cf["[ADM] CNPJ"]).replace(/\D/g, "");
  if (cnpj.length === 14 || cnpj.length === 11) out.cnpj_faturamento = cnpj;
  const oc = limpo(cf["[ADM] Ordem de Compra:"]);
  if (oc) out.ordem_compra_numero = oc.slice(0, 120);
  const emissao = data(cf["[ADM] Data de emissão da NF"]);
  if (emissao) out.emissao_prevista_em = emissao;
  const forma = limpo(cf["[ADM] Tipo de pagamento"]);
  if (forma) out.forma_pagamento = forma.slice(0, 120);
  const parc = limpo(cf["[ADM] Parcelamento"]);
  const n = /vista/i.test(parc) ? 1 : Number(parc.match(/\d+/)?.[0] ?? NaN);
  if (Number.isInteger(n) && n >= 1 && n <= 48) out.parcelas = n;
  const liquido = numero(cf["[ADM] Valor líquido"]);
  if (liquido) out.valor_liquido = liquido;
  return out;
}
