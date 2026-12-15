import type { CsSignal } from "@/lib/cs-types";

function norm(s: unknown): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Cor da sinaleira a partir do texto da planilha (ou do rótulo que o robô manda).
 * Azul é ilimitado — hoje só a Sicredi — e substitui o verde dessa conta.
 * O consumo só decide a cor quando a célula não traz uma cor explícita.
 */
export function normalizarCorSinaleira(raw: unknown, consumo: number | null = null): CsSignal {
  const v = norm(raw);
  if (/\bazul\b|\bblue\b|ilimitad|unlimited/.test(v)) return "azul";
  if (!v || /^n\/?d$|^nd$|sem dado|indispon/.test(v)) {
    if (consumo == null) return "sem_dado";
  }
  if (/verde|green|\bok\b|bom/.test(v)) return "verde";
  if (/amarel|yellow|atencao|medio/.test(v)) return "amarelo";
  if (/preto|black|inativ|vencid|desabilit|cancelad/.test(v)) return "preto";
  // "red" só como palavra: "Sicredi" não pode cair em vermelho.
  if (/vermelh|\bred\b|critic|ruim/.test(v)) return "vermelho";
  if (consumo != null) {
    if (consumo >= 0.7) return "verde";
    if (consumo >= 0.3) return "amarelo";
    return "vermelho";
  }
  return "sem_dado";
}

/*
 * Cor final da sinaleira (regra da Talita, 15/12/2026):
 * - Preto é só o que já expirou: conta desabilitada, conta vencida ou créditos
 *   vencidos.
 * - Conta válida com saldo zerado consumiu tudo dentro do prazo: é verde (a
 *   planilha marcava preto por "Saldo zerado/negativo").
 * - O resto segue a cor da planilha.
 * Datas em AAAA-MM-DD.
 */
export function corFinalDaSinaleira(d: {
  daPlanilha: CsSignal;
  desabilitada: boolean;
  expConta: string | null;
  expCreditos: string | null;
  hoje: string;
}): CsSignal {
  const expirou =
    d.desabilitada ||
    (!!d.expConta && d.expConta < d.hoje) ||
    (!!d.expCreditos && d.expCreditos < d.hoje);
  if (expirou) return "preto";
  if (d.daPlanilha === "preto") return "verde";
  return d.daPlanilha;
}
