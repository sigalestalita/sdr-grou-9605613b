/**
 * Dinheiro em pt-BR, sem depender do locale da máquina.
 *
 * Enquanto a pessoa digita, o texto não é reformatado (o cursor fica onde
 * ela editou). No blur, `aoSairDoCampo` grava com 2 casas. O número enviado
 * ao banco sai dos centavos inteiros, não de conta com ponto flutuante.
 */

export type VazioMoeda = "nulo" | "zero";

const semSeparador = (s: string) => s.replaceAll(".", "").replaceAll(",", "");

/** Centavos inteiros, ou null se não houver dígito. */
export function centavosDeTexto(entrada: string): number | null {
  const s = entrada.replace(/r\$/gi, "").replace(/[\s\u00a0]/g, "");
  if (!s) return null;
  const neg = s.startsWith("-");
  const corpo = (neg ? s.slice(1) : s).replace(/[^\d.,]/g, "");
  if (!/\d/.test(corpo)) return null;

  const lastComma = corpo.lastIndexOf(",");
  const lastDot = corpo.lastIndexOf(".");
  let inteiro: string;
  let frac: string;

  if (lastComma !== -1 && lastDot !== -1) {
    const dec = Math.max(lastComma, lastDot);
    inteiro = semSeparador(corpo.slice(0, dec)) || "0";
    frac = semSeparador(corpo.slice(dec + 1));
  } else if (lastComma === -1 && lastDot === -1) {
    inteiro = corpo;
    frac = "";
  } else {
    const partes = corpo.split(lastComma === -1 ? "." : ",");
    const gruposDeMilhar = partes.slice(1).every((p) => p.length === 3);
    const antes = partes[0] ?? "";
    if (
      gruposDeMilhar &&
      (partes.length > 2 ||
        (partes.length === 2 && antes !== "0" && antes.length > 0 && antes.length <= 3))
    ) {
      inteiro = partes.join("");
      frac = "";
    } else {
      frac = partes[partes.length - 1] ?? "";
      inteiro = partes.slice(0, -1).join("") || "0";
    }
  }

  if (!/^\d+$/.test(inteiro) || (frac !== "" && !/^\d+$/.test(frac))) return null;
  const digitos = (frac + "000").slice(0, 3);
  let cents = BigInt(inteiro) * 100n + BigInt(digitos.slice(0, 2));
  if (digitos[2]! >= "5") cents += 1n;
  if (neg) cents = -cents;
  if (cents > BigInt(Number.MAX_SAFE_INTEGER) || cents < BigInt(Number.MIN_SAFE_INTEGER))
    return null;
  return Number(cents);
}

export function numeroDeCentavos(centavos: number): number {
  const neg = centavos < 0;
  const abs = Math.abs(Math.trunc(centavos));
  return Number(`${neg ? "-" : ""}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`);
}

export function formatarCentavos(centavos: number): string {
  const neg = centavos < 0;
  const abs = Math.abs(Math.trunc(centavos));
  const reais = Math.trunc(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-" : ""}${reais},${String(abs % 100).padStart(2, "0")}`;
}

/** Número já gravado (ex.: 2066.7) → centavos, pelo texto de 2 casas. */
export function centavosDeNumero(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  const neg = valor < 0;
  const [inteiro, frac = "00"] = Math.abs(valor).toFixed(2).split(".");
  const cents = Number(inteiro) * 100 + Number(frac);
  return neg ? -cents : cents;
}

/** "14.466,90", "2066.70", "R$ 2.066,70", "14466,9". Vazio ou lixo → null. */
export function parseMoedaBr(entrada: string): number | null {
  const cents = centavosDeTexto(entrada);
  if (cents == null) return null;
  return numeroDeCentavos(cents);
}

/** "14.466,90". Null, vazio ou não finito → "". */
export function formatarMoedaBr(valor: number | null | undefined): string {
  if (valor == null || !Number.isFinite(valor)) return "";
  return formatarCentavos(centavosDeNumero(valor));
}

/** "R$ 2.066,70", sempre com centavos. */
export function moedaComCentavos(valor: number | null | undefined): string {
  return `R$ ${formatarMoedaBr(valor ?? 0) || "0,00"}`;
}

/**
 * O que o campo mostra no meio da digitação ou da colagem.
 * Só tira o que não é número (R$, letras, espaços). Não rearruma milhar
 * nem casas decimais — por isso o cursor não pula.
 */
export function aplicarDigitacao(bruto: string, cursor: number): { texto: string; cursor: number } {
  const limite = Number.isFinite(cursor)
    ? Math.max(0, Math.min(Math.trunc(cursor), bruto.length))
    : bruto.length;
  let texto = "";
  let novo = 0;
  for (let i = 0; i < bruto.length; i++) {
    const ch = bruto[i]!;
    if (!/[\d.,]/.test(ch)) continue;
    texto += ch;
    if (i < limite) novo = texto.length;
  }
  return { texto, cursor: novo };
}

/** No blur: formata em pt-BR com 2 casas, ou zera / esvazia. */
export function aoSairDoCampo(
  texto: string,
  vazio: VazioMoeda = "nulo",
): { texto: string; valor: number | null } {
  const valor = parseMoedaBr(texto);
  if (valor == null) {
    return vazio === "zero" ? { texto: "0,00", valor: 0 } : { texto: "", valor: null };
  }
  return { texto: formatarMoedaBr(valor), valor };
}
