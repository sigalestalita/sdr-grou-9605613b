/*
 * Acha a empresa do Compass que corresponde a um nome vindo de planilha
 * (sinaleira). Compara sem acento, caixa e sufixos societários; aceita
 * também quando um nome é o começo do outro ("PGT CONSULTORIA" e
 * "PGT Consultoria e Treinamento"), mas só se houver um candidato.
 *
 * Prefixo de uma palavra só não cola em consultoria: "Renata" não é
 * "RENATA MENEGHELO". Sem isso a sinaleira criava ficha em cima da
 * consultoria que já existe. Empresa continua podendo casar por prefixo
 * curto ("Bocchi" → "Bocchi Agrobios") quando há um único candidato.
 */
const SUFIXOS = /\b(ltda|s\/?a|me|epp|eireli|mei|cia|e cia)\b\.?/g;

export function chaveDeNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(SUFIXOS, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export type EmpresaPorNome = { nome: string; tipo_lead?: string | null };

export type ResolucaoDeEmpresa<T> = {
  empresa: T | null;
  /** O único candidato era consultoria alcançada por uma palavra só. */
  prefixoCurtoDeConsultoria: boolean;
};

function prefixoUnico<T extends EmpresaPorNome>(nomeChave: string, empresas: T[]): T | null {
  const prefixo = empresas.filter((e) => {
    const c = chaveDeNome(e.nome);
    return c.length >= 5 && (c.startsWith(`${nomeChave} `) || nomeChave.startsWith(`${c} `));
  });
  return prefixo.length === 1 ? prefixo[0] : null;
}

/** Resolve o nome e avisa quando o casamento curto foi recusado por ser consultoria. */
export function resolverEmpresaPorNome<T extends EmpresaPorNome>(
  nome: string,
  empresas: T[],
): ResolucaoDeEmpresa<T> {
  const nenhum: ResolucaoDeEmpresa<T> = { empresa: null, prefixoCurtoDeConsultoria: false };
  const k = chaveDeNome(nome);
  if (k.length < 3) return nenhum;
  const exatas = empresas.filter((e) => chaveDeNome(e.nome) === k);
  if (exatas.length === 1) return { empresa: exatas[0], prefixoCurtoDeConsultoria: false };
  if (exatas.length > 1) return nenhum;
  if (k.length < 5) return nenhum;
  const unica = prefixoUnico(k, empresas);
  if (!unica) return nenhum;
  const c = chaveDeNome(unica.nome);
  const menor = k.length <= c.length ? k : c;
  if (!menor.includes(" ") && unica.tipo_lead === "consultoria") {
    return { empresa: null, prefixoCurtoDeConsultoria: true };
  }
  return { empresa: unica, prefixoCurtoDeConsultoria: false };
}

export function acharEmpresaPorNome<T extends EmpresaPorNome>(
  nome: string,
  empresas: T[],
): T | null {
  return resolverEmpresaPorNome(nome, empresas).empresa;
}
