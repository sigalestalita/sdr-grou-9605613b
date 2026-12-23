/*
 * Cópia bruta do RD antes do cancelamento (23/12/2026): regras puras.
 * Só leitura (GET) e só nos caminhos abaixo, para o gancho nunca virar um
 * proxy aberto para a conta do RD.
 */
export type FonteRd = "crm" | "mkt";

const CRM = /^\/[a-z_]+(\/[A-Za-z0-9]{6,40}(\/[a-z_]+)?)?$/;
const MKT = /^\/(platform|marketing)(\/[A-Za-z0-9_-]+){1,5}$/;

export function caminhoPermitido(fonte: FonteRd, caminho: string): boolean {
  return (fonte === "crm" ? CRM : MKT).test(caminho);
}

/** A lista que veio na resposta: a chave pedida ou o maior array do objeto. */
export function itensDaResposta(json: unknown): { chave: string | null; itens: unknown[] } {
  if (Array.isArray(json)) return { chave: null, itens: json };
  if (!json || typeof json !== "object") return { chave: null, itens: [] };
  let chave: string | null = null;
  let itens: unknown[] = [];
  for (const [k, v] of Object.entries(json)) {
    if (Array.isArray(v) && (chave === null || v.length > itens.length)) {
      chave = k;
      itens = v;
    }
  }
  return { chave, itens };
}

/** Nome do arquivo: fonte/caminho/parametros-pNNNN.json. */
export function arquivoDaPagina(
  fonte: FonteRd,
  caminho: string,
  params: Record<string, string>,
  pagina: number,
): string {
  const limpo = (s: string) => s.replace(/[^A-Za-z0-9_=-]+/g, "_");
  const q = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("_");
  const pasta = caminho.split("/").filter(Boolean).map(limpo).join("/");
  return `${fonte}/${pasta}/${q ? `${limpo(q)}-` : ""}p${String(pagina).padStart(4, "0")}.json`;
}

/**
 * Só negócios têm cursor de verdade ("i-...,s-..."). Em anotações e tarefas o
 * RD devolve `next_page` como número, e usá-lo repete a mesma página.
 */
export function cursorDaResposta(nextPage: unknown): string | null {
  return typeof nextPage === "string" && /^[a-z]-/.test(nextPage) ? nextPage : null;
}

/** O lead já lido converteu de novo no RD Marketing depois da leitura? */
export function converteuDepoisDaLeitura(
  ultimaConversao: string | null | undefined,
  lidoEm: string | null | undefined,
): boolean {
  if (!ultimaConversao || !lidoEm) return false;
  const conversao = Date.parse(ultimaConversao);
  return Number.isFinite(conversao) && conversao > Date.parse(lidoEm);
}

export type ContatoDaBase = { uuid: string; last_conversion_date?: string | null };

/**
 * O que pedir de cada contato da base: conversões de quem converteu a partir de
 * `desde`; conversões e oportunidades de quem não tem lead no Compass.
 */
export function eventosAPedir(
  base: ContatoDaBase[],
  comLead: Array<string | null>,
  desde: string,
): Array<{ uuid: string; tipo: "CONVERSION" | "OPPORTUNITY" }> {
  const tem = new Set(comLead);
  const corte = Date.parse(desde);
  return base.flatMap(({ uuid, last_conversion_date: ultima }) => {
    if (!uuid) return [];
    if (!tem.has(uuid))
      return [
        { uuid, tipo: "CONVERSION" as const },
        { uuid, tipo: "OPPORTUNITY" as const },
      ];
    return ultima && Date.parse(ultima) >= corte ? [{ uuid, tipo: "CONVERSION" as const }] : [];
  });
}
