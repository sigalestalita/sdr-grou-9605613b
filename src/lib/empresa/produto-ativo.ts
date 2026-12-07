/*
 * Produto ativo do contrato.
 *
 * O cadastro (`cs_clients.produtos_ativos`, vindo do RD como categoria) às
 * vezes guarda só "Certificação PDA". A licença que a empresa usa está nos
 * itens dos negócios ganhos — por exemplo "Pacote Adicional 10 PDA - Licença
 * PDA 15" ou "Licença PDA 15, CERTIFICAÇÃO PDA". A ficha mostra a licença
 * (Licença PDA X) e, sem nenhuma, volta para o cadastro.
 */

export type ItemGanho = {
  nome: string;
  /** Data para desempatar: a licença do ganho mais recente fica. */
  quando: string | null;
};

const LICENCA = /licen[cç]a\s+pda(?:\s+(\d+))?/i;

/** "Licença PDA 15" normalizado, ou null se o texto não cita licença. */
export function licencaNoTexto(texto: string | null | undefined): string | null {
  if (!texto) return null;
  const m = texto.match(LICENCA);
  if (!m) return null;
  return m[1] ? `Licença PDA ${m[1]}` : "Licença PDA";
}

export type ProdutoAtivo = {
  nome: string;
  /** De onde saiu o nome, para a ficha explicar. */
  origem: "licenca" | "cadastro";
};

/**
 * Licença principal dos negócios ganhos. Vence o ganho mais recente; no mesmo
 * ganho, a licença com número de lugares (Licença PDA 15) vence a menção sem
 * número. Sem licença, usa `produtos_ativos` e, por último, o rótulo do serviço.
 */
export function produtoAtivo(opts: {
  itens: readonly ItemGanho[];
  produtosAtivos?: readonly string[] | null;
  rotuloServico?: string | null;
}): ProdutoAtivo | null {
  let melhor: { nome: string; quando: number; lugares: number } | null = null;
  for (const item of opts.itens) {
    const nome = licencaNoTexto(item.nome);
    if (!nome) continue;
    const quando = item.quando ? Date.parse(item.quando) : 0;
    const lugares = Number(nome.match(/(\d+)$/)?.[1] ?? 0);
    const t = Number.isNaN(quando) ? 0 : quando;
    if (
      !melhor ||
      t > melhor.quando ||
      (t === melhor.quando && lugares > melhor.lugares)
    ) {
      melhor = { nome, quando: t, lugares };
    }
  }
  if (melhor) return { nome: melhor.nome, origem: "licenca" };

  const cadastro = (opts.produtosAtivos ?? []).map((s) => s.trim()).filter(Boolean);
  if (cadastro.length) return { nome: cadastro.join(", "), origem: "cadastro" };
  const servico = opts.rotuloServico?.trim();
  if (servico) return { nome: servico, origem: "cadastro" };
  return null;
}
