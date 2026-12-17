/*
 * Proposta comercial — parte pura, sem banco.
 *
 * Um modelo é texto (introdução, condições, seções e rodapé) em markdown
 * simples com variáveis {{...}}. A proposta junta o modelo de cada item do
 * negócio (licença + capacitação = as seções dos dois, sem repetir cláusula),
 * troca as variáveis e congela tudo em `conteudo`: o que o cliente vê nunca
 * muda depois de enviado, mesmo que o modelo seja editado.
 */
import { brutoItem, descontoItem, totalItem, type ItemNegocio } from "@/lib/catalogo/itens";

export type Secao = { titulo: string; corpo: string };

export type ModeloTexto = {
  id: string;
  nome: string;
  versao: number;
  cor: string;
  titulo: string;
  introducao: string;
  condicoes: string;
  secoes: Secao[];
  rodape: string;
  codigo_nfse: string | null;
};

export type ItemProposta = {
  nome: string;
  quantidade: number;
  valor_unitario: number;
  desconto: number;
  desconto_rotulo: string;
  subtotal: number;
  recorrencia: string;
  /** Créditos PDA do item (licença, pacote, recarga): do nome do produto ou editado. */
  creditos?: number | null;
  /** Valor por crédito escrito à mão (vazio = subtotal ÷ créditos). */
  valor_credito?: number | null;
  /** Nome que o cliente vê no lugar do nome do catálogo ("Coaching Executivo" para "FF PREMIUM"). */
  rotulo?: string;
  /** Linha de descrição embaixo do nome, escrita na proposta. */
  descricao?: string;
  /**
   * Bruto do item com os impostos dele, pela classificação fiscal (licença e
   * treinamento retêm diferente). Vem da calculadora do negócio; sem ela, o
   * imposto é repartido pelo peso de cada item.
   */
  bruto?: number;
};

/** Créditos e valor por crédito de um item, escritos à mão na proposta. */
export type CreditoEditado = {
  nome: string;
  creditos: number | null;
  valorCredito: number | null;
};

/** Nome e descrição de um item escritos à mão na proposta (`nome` = o do catálogo). */
export type NomeEditado = {
  nome: string;
  rotulo: string | null;
  descricao: string | null;
};

/** O nome do item que vai para o cliente: o escrito na proposta ou o do catálogo. */
export function nomeParaCliente(i: { nome: string; rotulo?: string | null }): string {
  return i.rotulo?.trim() || i.nome;
}

/** Apresentação em slides (imagens 16:9, na ordem) que aparece no topo da página do cliente. */
/**
 * Um valor editável em cima de um slide (preço da apresentação comercial).
 * Posição e tamanho em % do slide; `fonte` em % da largura do slide.
 */
export type CampoDeValor = {
  x: number;
  y: number;
  w: number;
  h: number;
  texto: string;
  fonte: number;
  peso: number;
  cor: string;
  alinhar: "left" | "center" | "right";
  familia?: string | null;
};

export type Apresentacao = {
  titulo: string;
  slides: string[];
  fonte?: string;
  /** Valores por slide (índice na lista, em texto): o que o comercial edita na proposta. */
  valores?: Record<string, CampoDeValor[]>;
  /** Linhas e colunas da tabela escondidas em cada slide de preço (ver recorte-slide.ts). */
  recortes?: Record<string, { linhas: number[]; colunas: number[] }>;
};

export type ConteudoProposta = {
  cor: string;
  titulo: string;
  emitidaEm: string;
  validadeAte: string | null;
  pagamento: string;
  cliente: { empresa: string; contato: string; cargo: string | null; cnpj: string | null };
  executivo: { nome: string; email: string | null };
  introducao: string;
  condicoes: string;
  itens: ItemProposta[];
  /**
   * bruto/desconto: soma antes e depois dos descontos dos itens. total: valor
   * dos serviços. final: o líquido da proposta.
   * Propostas a partir de 08/12/2026 (impostosSomados): o líquido é o valor
   * dos serviços e comImpostos = serviços + impostos é o bruto (nota fiscal).
   * As anteriores descontavam os impostos: final = total − impostos.
   */
  totais: {
    bruto: number;
    desconto: number;
    total: number;
    impostos: number;
    final: number;
    comImpostos?: number;
    impostosSomados?: boolean;
  };
  secoes: Secao[];
  rodape: string;
  observacoes: string;
  modelos: Array<{ id: string; nome: string; versao: number }>;
  codigosNfse: string[];
  /** Opcional: propostas antigas não têm. */
  /** O cliente vê só os slides; o documento fica recolhido ("ver detalhes"). */
  soApresentacao?: boolean;
  apresentacao?: Apresentacao;
  /** Texto escrito à mão nesta proposta (no lugar do texto do modelo), com as variáveis. */
  textoEditado?: { introducao?: string; condicoes?: string };
  /** Créditos editados à mão, por item (para reabrir a edição preenchida). */
  creditosEditados?: CreditoEditado[];
  /** Nome/descrição editados à mão, por item (para reabrir a edição preenchida). */
  nomesEditados?: NomeEditado[];
  /**
   * Proposta de opções: o cliente escolhe um dos itens depois. A proposta não
   * mostra a soma (valor bruto/líquido total), só o valor de cada opção.
   */
  semTotal?: boolean;
  /**
   * O que aparece nos valores (15/12/2026): o comercial escolhe na geração.
   * Ausente = tudo, como sempre foi. Ex.: proposta sem o bruto de cara.
   */
  mostrar?: Partial<MostrarNaProposta>;
  /** Preenchido na importação do RD Station CRM. */
  origem?: "rd" | "compass";
  rd_proposal_id?: string | null;
  rd_public_url?: string | null;
};

export type MostrarNaProposta = {
  desconto: boolean;
  unitLiquido: boolean;
  unitBruto: boolean;
  totalItem: boolean;
  /** Impostos e valor bruto no resumo (sem eles, o total é o líquido). */
  impostos: boolean;
  total: boolean;
};

export const MOSTRAR_TUDO: MostrarNaProposta = {
  desconto: true,
  unitLiquido: true,
  unitBruto: true,
  totalItem: true,
  impostos: true,
  total: true,
};

export const ROTULOS_MOSTRAR: Array<{ chave: keyof MostrarNaProposta; rotulo: string }> = [
  { chave: "desconto", rotulo: "Desconto" },
  { chave: "unitLiquido", rotulo: "Valor unitário líquido" },
  { chave: "unitBruto", rotulo: "Valor unitário bruto" },
  { chave: "totalItem", rotulo: "Total de cada item" },
  { chave: "impostos", rotulo: "Impostos e valor bruto no total" },
  { chave: "total", rotulo: "Valor total" },
];

export function mostrarDaProposta(c: { mostrar?: Partial<MostrarNaProposta> }): MostrarNaProposta {
  return { ...MOSTRAR_TUDO, ...(c.mostrar ?? {}) };
}

/** Só guarda o que foi desligado (proposta com tudo visível não muda). */
export function mostrarParaGuardar(
  m: Partial<MostrarNaProposta> | null | undefined,
): Partial<MostrarNaProposta> | undefined {
  if (!m) return undefined;
  const fora = Object.fromEntries(
    Object.entries(m).filter(([k, v]) => k in MOSTRAR_TUDO && v === false),
  ) as Partial<MostrarNaProposta>;
  return Object.keys(fora).length ? fora : undefined;
}

export const VARIAVEIS: Array<{ chave: string; descricao: string }> = [
  { chave: "contato.nome", descricao: "Nome do contato" },
  { chave: "contato.cargo", descricao: "Cargo do contato" },
  { chave: "empresa.nome", descricao: "Nome da empresa" },
  { chave: "empresa.cnpj", descricao: "CNPJ da empresa" },
  { chave: "negocio.nome", descricao: "Nome do negócio" },
  { chave: "executivo.nome", descricao: "Quem envia a proposta" },
  { chave: "executivo.email", descricao: "E-mail de quem envia" },
  { chave: "pagamento", descricao: "Forma de pagamento escolhida" },
  { chave: "validade", descricao: "Validade da proposta (data)" },
  { chave: "data", descricao: "Data de emissão" },
  { chave: "valor_total", descricao: "Valor total do pedido" },
  { chave: "valor_final", descricao: "Valor final líquido (valor dos serviços)" },
  { chave: "valor_bruto", descricao: "Valor bruto total (serviços + impostos, valor da nota)" },
  { chave: "valor_liquido", descricao: "Valor total líquido (valor dos serviços)" },
];

const centavos = (v: number) => Math.round(v * 100) / 100;

const CONFORME_OPCAO = "conforme a opção escolhida";

/** Valor da proposta para cabeçalhos e avisos: o líquido, ou "opções" quando não há total. */
export function valorDaProposta(
  c: Pick<ConteudoProposta, "semTotal" | "totais"> & {
    soApresentacao?: boolean;
    itens?: unknown[];
  },
): string {
  if (c.soApresentacao && !(c.itens ?? []).length) return "valores na apresentação";
  return c.semTotal ? "opções para escolha" : moedaBr(c.totais.final);
}

/**
 * Valor que o cliente vê como principal: o bruto (a nota) nas propostas com os
 * impostos somados por cima; nas antigas, o líquido de antes.
 */
export function valorParaCliente(
  c: Pick<ConteudoProposta, "semTotal" | "totais"> & {
    soApresentacao?: boolean;
    itens?: unknown[];
  },
): string {
  if (c.soApresentacao && !(c.itens ?? []).length) return "valores na apresentação";
  if (c.semTotal) return "opções para escolha";
  const semBruto = (c as { mostrar?: Partial<MostrarNaProposta> }).mostrar?.impostos === false;
  return moedaBr(c.totais.impostosSomados && !semBruto ? brutoDaProposta(c) : c.totais.final);
}

export function moedaBr(v: number): string {
  return (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function dataBr(iso: string | null): string {
  if (!iso) return "";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

/** Troca {{chave}} pelo valor; chave desconhecida fica como está, para aparecer na revisão. */
export function trocarVariaveis(texto: string, valores: Record<string, string>): string {
  return texto.replace(/\{\{\s*([a-z_.]+)\s*\}\}/gi, (inteiro, chave: string) =>
    chave in valores ? valores[chave] : inteiro,
  );
}

/** Variáveis usadas no texto que o sistema não conhece (erro de digitação no modelo). */
export function variaveisDesconhecidas(texto: string): string[] {
  const conhecidas = new Set(VARIAVEIS.map((v) => v.chave));
  const achadas = new Set<string>();
  for (const m of texto.matchAll(/\{\{\s*([a-z_.]+)\s*\}\}/gi)) {
    if (!conhecidas.has(m[1])) achadas.add(m[1]);
  }
  return [...achadas];
}

/** Junta textos linha a linha, sem repetir uma linha que já está lá. */
function juntarSemRepetir(base: string, extra: string): string {
  const ja = new Set(
    base
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean),
  );
  const novas = extra.split("\n").filter((l) => !l.trim() || !ja.has(l.trim()));
  const resto = novas.join("\n").trim();
  return resto ? `${base.trimEnd()}\n\n${resto}` : base;
}

/**
 * Seções de vários modelos: mesma seção (mesmo título) vira uma só, com as
 * cláusulas que faltam; seções novas entram na ordem em que aparecem.
 */
export function juntarSecoes(listas: Secao[][]): Secao[] {
  const out: Secao[] = [];
  for (const lista of listas) {
    for (const s of lista) {
      const igual = out.find(
        (o) => o.titulo.trim().toLowerCase() === s.titulo.trim().toLowerCase(),
      );
      if (igual) igual.corpo = juntarSemRepetir(igual.corpo, s.corpo);
      else out.push({ titulo: s.titulo, corpo: s.corpo });
    }
  }
  return out;
}

export function addDias(isoData: string, dias: number): string {
  const d = new Date(`${isoData.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export type DadosProposta = {
  hoje: string; // yyyy-mm-dd
  validadeDias: number;
  pagamento: string;
  observacoes: string;
  /** Texto próprio desta proposta; vazio = o do modelo principal. */
  introducao?: string | null;
  condicoes?: string | null;
  /** Créditos/valor por crédito escritos à mão, na ordem dos itens. */
  creditosItens?: Array<CreditoEditado | null> | null;
  /** Nome e descrição que o cliente vê, na ordem dos itens. */
  nomesItens?: Array<NomeEditado | null> | null;
  /** Proposta de opções: não mostra o total. */
  semTotal?: boolean | null;
  /** O que aparece nos valores; ausente = tudo. */
  mostrar?: Partial<MostrarNaProposta> | null;
  impostos: number;
  negocio: string;
  cliente: ConteudoProposta["cliente"];
  executivo: ConteudoProposta["executivo"];
  itens: Array<
    Pick<
      ItemNegocio,
      "nome" | "quantidade" | "valor_unitario" | "desconto_tipo" | "desconto" | "recorrencia"
    >
  >;
};

const REC: Record<string, string> = { unico: "Único", mensal: "Mensal", anual: "Anual" };

/**
 * Monta o conteúdo congelado. `modelos[0]` é o principal (cabeçalho,
 * introdução, condições, cor); os outros só acrescentam seções e rodapé.
 */
export function montarConteudo(modelos: ModeloTexto[], d: DadosProposta): ConteudoProposta {
  if (modelos.length === 0) throw new Error("Escolha um modelo de proposta");
  const [principal] = modelos;

  const editados = alinharCreditos(
    d.itens.map((i) => i.nome),
    d.creditosItens ?? [],
  );
  const nomes = alinharNomes(
    d.itens.map((i) => i.nome),
    d.nomesItens ?? [],
  );
  const itens: ItemProposta[] = d.itens.map((i, idx) => {
    const ed = editados[idx];
    const nm = nomes[idx];
    const desc = descontoItem(i);
    const rotulo =
      desc === 0
        ? "0%"
        : i.desconto_tipo === "valor"
          ? moedaBr(desc)
          : `${(Number(i.desconto) || 0).toLocaleString("pt-BR")}%`;
    return {
      nome: i.nome,
      quantidade: Number(i.quantidade) || 0,
      valor_unitario: Number(i.valor_unitario) || 0,
      desconto: desc,
      desconto_rotulo: rotulo,
      subtotal: totalItem(i),
      recorrencia: REC[i.recorrencia ?? "unico"] ?? "Único",
      creditos: ed?.creditos ?? creditosDoItem(i.nome, Number(i.quantidade) || 0),
      valor_credito: ed?.valorCredito ?? null,
      ...(nm?.rotulo ? { rotulo: nm.rotulo } : {}),
      ...(nm?.descricao ? { descricao: nm.descricao } : {}),
    };
  });
  const bruto = centavos(d.itens.reduce((s, i) => s + brutoItem(i), 0));
  const total = centavos(itens.reduce((s, i) => s + i.subtotal, 0));
  // Os impostos são somados aos serviços: líquido = serviços, bruto = serviços + impostos.
  const impostos = centavos(Math.max(d.impostos || 0, 0));
  const comImpostos = centavos(total + impostos);
  const validadeAte = addDias(d.hoje, d.validadeDias);

  const valores: Record<string, string> = {
    "contato.nome": d.cliente.contato || "",
    "contato.cargo": d.cliente.cargo ?? "",
    "empresa.nome": d.cliente.empresa || "",
    "empresa.cnpj": d.cliente.cnpj ?? "",
    "negocio.nome": d.negocio,
    "executivo.nome": d.executivo.nome,
    "executivo.email": d.executivo.email ?? "",
    pagamento: d.pagamento || "a combinar",
    validade: `${dataBr(validadeAte)} (${d.validadeDias} dias)`,
    data: dataBr(d.hoje),
    valor_total: d.semTotal ? CONFORME_OPCAO : moedaBr(total),
    valor_final: d.semTotal ? CONFORME_OPCAO : moedaBr(total),
    valor_bruto: d.semTotal ? CONFORME_OPCAO : moedaBr(comImpostos),
    valor_liquido: d.semTotal ? CONFORME_OPCAO : moedaBr(total),
  };
  const t = (s: string) => trocarVariaveis(s, valores);

  const introProposta = d.introducao?.trim() ? d.introducao : principal.introducao;
  const condProposta = d.condicoes?.trim() ? d.condicoes : principal.condicoes;
  const textoEditado = {
    ...(d.introducao?.trim() ? { introducao: d.introducao } : {}),
    ...(d.condicoes?.trim() ? { condicoes: d.condicoes } : {}),
  };

  let rodape = principal.rodape;
  for (const m of modelos.slice(1)) rodape = m.rodape ? juntarSemRepetir(rodape, m.rodape) : rodape;

  return {
    cor: principal.cor,
    titulo: t(principal.titulo),
    emitidaEm: d.hoje,
    validadeAte,
    pagamento: d.pagamento,
    cliente: d.cliente,
    executivo: d.executivo,
    introducao: t(introProposta),
    condicoes: t(condProposta),
    itens,
    totais: {
      bruto,
      desconto: centavos(bruto - total),
      total,
      impostos,
      final: total,
      comImpostos,
      impostosSomados: true,
    },
    secoes: juntarSecoes(modelos.map((m) => m.secoes)).map((s) => ({
      titulo: t(s.titulo),
      corpo: t(s.corpo),
    })),
    rodape: t(rodape),
    observacoes: d.observacoes.trim(),
    modelos: modelos.map((m) => ({ id: m.id, nome: m.nome, versao: m.versao })),
    codigosNfse: [...new Set(modelos.map((m) => m.codigo_nfse).filter((c): c is string => !!c))],
    ...(Object.keys(textoEditado).length ? { textoEditado } : {}),
    ...(d.semTotal ? { semTotal: true } : {}),
    ...(mostrarParaGuardar(d.mostrar) ? { mostrar: mostrarParaGuardar(d.mostrar) } : {}),
    ...(editados.some(Boolean)
      ? { creditosEditados: editados.filter((e): e is CreditoEditado => !!e) }
      : {}),
    ...(nomes.some(Boolean) ? { nomesEditados: nomes.filter((e): e is NomeEditado => !!e) } : {}),
  };
}

/**
 * Casa os nomes editados com os itens, como `alinharCreditos`: pela posição
 * quando o nome do catálogo bate, senão pelo primeiro livre com o mesmo nome.
 * Texto só com espaços, ou igual ao nome do catálogo, não conta.
 */
export function alinharNomes(
  nomes: string[],
  editados: Array<NomeEditado | null>,
): Array<NomeEditado | null> {
  const chave = (s: string) => s.trim().toLowerCase();
  const limpos = editados.map((e) => {
    if (!e) return null;
    const rotulo = e.rotulo?.trim() || null;
    const descricao = e.descricao?.trim() || null;
    const r = rotulo && chave(rotulo) !== chave(e.nome) ? rotulo : null;
    return r || descricao ? { nome: e.nome, rotulo: r, descricao } : null;
  });
  const usados = new Set<number>();
  return nomes.map((nome, i) => {
    const naPosicao = limpos[i];
    if (naPosicao && !usados.has(i) && chave(naPosicao.nome) === chave(nome)) {
      usados.add(i);
      return naPosicao;
    }
    const j = limpos.findIndex((e, k) => !usados.has(k) && !!e && chave(e.nome) === chave(nome));
    if (j < 0) return null;
    usados.add(j);
    return limpos[j];
  });
}

/**
 * Casa os créditos editados com os itens: pela posição quando o nome bate,
 * senão pelo primeiro editado ainda livre com o mesmo nome. Item sem nada
 * editado fica null.
 */
export function alinharCreditos(
  nomes: string[],
  editados: Array<CreditoEditado | null>,
): Array<CreditoEditado | null> {
  const chave = (s: string) => s.trim().toLowerCase();
  const usados = new Set<number>();
  const valido = (e: CreditoEditado | null | undefined): e is CreditoEditado =>
    !!e && (e.creditos != null || e.valorCredito != null);
  return nomes.map((nome, i) => {
    const naPosicao = editados[i];
    if (valido(naPosicao) && !usados.has(i) && chave(naPosicao.nome) === chave(nome)) {
      usados.add(i);
      return naPosicao;
    }
    const j = editados.findIndex(
      (e, k) => !usados.has(k) && valido(e) && chave(e.nome) === chave(nome),
    );
    if (j < 0) return null;
    usados.add(j);
    return editados[j];
  });
}

/**
 * Leva para cada item o bruto que a calculadora de impostos do negócio
 * calculou para ele (cada um pela própria classificação: licença e
 * treinamento retêm diferente). Só quando o cálculo bate com a proposta:
 * mesmos itens, mesmos valores e mesmo total de impostos. Senão a proposta
 * fica com a divisão proporcional.
 */
export function aplicarBrutosDoCalculo(c: ConteudoProposta, calculo: unknown): ConteudoProposta {
  const k = calculo as {
    base?: string;
    resultado?: { itens?: Array<{ bruto?: number; liquido?: number }> };
  } | null;
  const itensCalc = k?.base === "liquido" ? (k.resultado?.itens ?? []) : [];
  if (!c.totais.impostosSomados || c.totais.impostos <= 0) return c;
  if (itensCalc.length !== c.itens.length) return c;
  const ok = itensCalc.every(
    (r, i) =>
      typeof r.bruto === "number" &&
      typeof r.liquido === "number" &&
      Math.abs(r.liquido - c.itens[i].subtotal) <= 0.02,
  );
  if (!ok) return c;
  const brutos = itensCalc.map((r) => centavos(Number(r.bruto)));
  const alvo = brutoDaProposta(c);
  const sobra = centavos(alvo - brutos.reduce((a, b) => a + b, 0));
  if (Math.abs(sobra) > 0.05) return c;
  if (sobra !== 0) {
    const maior = brutos.reduce((m, b, i) => (b > brutos[m] ? i : m), 0);
    brutos[maior] = centavos(brutos[maior] + sobra);
  }
  return { ...c, itens: c.itens.map((i, idx) => ({ ...i, bruto: brutos[idx] })) };
}

/** Bruto total da proposta (o valor da nota fiscal). */
export function brutoDaProposta(c: { totais: ConteudoProposta["totais"] }): number {
  return c.totais.impostosSomados
    ? (c.totais.comImpostos ?? centavos(c.totais.total + c.totais.impostos))
    : c.totais.total;
}

/**
 * Valores bruto e líquido de cada item. Os impostos são repartidos entre os
 * itens na proporção do total de cada um; os centavos que a divisão deixa vão
 * para o maior item, para a soma bater com o total.
 *
 * Proposta nova (impostosSomados): o líquido do item é o próprio total dele
 * (o serviço) e o bruto soma a parte dos impostos. Proposta antiga: o bruto
 * é o total do item e o líquido desconta a parte dos impostos. Calculado na
 * hora a partir do conteúdo congelado, então vale para as duas.
 */
export function valoresDosItens(c: {
  itens: Array<Pick<ItemProposta, "quantidade" | "subtotal" | "bruto">>;
  totais: ConteudoProposta["totais"];
}): Array<{ liquidoUnit: number; liquido: number; brutoUnit: number; bruto: number }> {
  const { total, impostos } = c.totais;
  const somados = !!c.totais.impostosSomados;
  const alvo = somados ? brutoDaProposta(c) : c.totais.final;
  const fator = total > 0 ? alvo / total : 1;
  const ajustados = c.itens.map((i) => centavos(i.subtotal * fator));
  const sobra = centavos(alvo - ajustados.reduce((a, b) => a + b, 0));
  if (sobra !== 0 && ajustados.length && (somados ? impostos > 0 : true)) {
    const maior = c.itens.reduce((m, i, k) => (i.subtotal > c.itens[m].subtotal ? k : m), 0);
    ajustados[maior] = centavos(ajustados[maior] + sobra);
  }
  const unit = (v: number, q: number) => (q > 0 ? centavos(v / q) : v);
  // Bruto de cada item pela regra fiscal dele, quando a calculadora deixou.
  if (somados && c.itens.length && c.itens.every((i) => typeof i.bruto === "number")) {
    return c.itens.map((i) => ({
      liquidoUnit: unit(i.subtotal, i.quantidade),
      liquido: i.subtotal,
      brutoUnit: unit(i.bruto as number, i.quantidade),
      bruto: i.bruto as number,
    }));
  }
  return c.itens.map((i, k) => {
    const liquido = somados ? i.subtotal : ajustados[k];
    const bruto = somados ? ajustados[k] : i.subtotal;
    return {
      liquidoUnit: unit(liquido, i.quantidade),
      liquido,
      brutoUnit: unit(bruto, i.quantidade),
      bruto,
    };
  });
}

/** Valor por crédito mostrado: o escrito à mão, ou subtotal ÷ créditos. */
export function valorPorCredito(i: {
  subtotal: number;
  creditos?: number | null;
  valor_credito?: number | null;
}): number | null {
  if (i.valor_credito != null && i.valor_credito >= 0) return i.valor_credito;
  if (!i.creditos || i.subtotal <= 0) return null;
  return i.subtotal / i.creditos;
}

/**
 * Quantos créditos PDA o item dá, pelo nome do produto: "LICENÇA 50",
 * "Licença PDA 90.000", "LICENÇA OURO (50 créditos)", "Pacote Adicional 10 PDA
 * - Licença PDA 15" (10), "Recarga 20". Vezes a quantidade. Faixa ("05 A 09")
 * e item que não diz o número devolvem null.
 */
const CREDITOS_PARTNER: Record<string, number> = {
  prata: 15,
  ouro: 50,
  esmeralda: 100,
  safira: 250,
};

export function creditosDoItem(nome: string, quantidade = 1): number | null {
  const n = (nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const num = (s: string) => Number(s.replace(/\./g, ""));
  let c: number | null = null;
  const m1 = /(\d[\d.]*)\s*creditos?\b/.exec(n);
  // "Pacote Adicional 10 PDA ..." (RD) e "PACOTE 10 - LIC. 50" (tabela 2026).
  const m2 = /\bpacote(?:\s+adic(?:ional|\.)?)?\s+(\d[\d.]*)/.exec(n);
  const m3 = /\brecarga\s*(?:de\s*)?(\d[\d.]*)/.exec(n);
  // "LICENÇA 50", "Licença PDA 90.000", "LICENÇA DIAMANTE 350".
  const m4 = /^\s*licenca(?:\s+(?:pda|diamante))?\s+(\d[\d.]*)\s*$/.exec(n);
  // Partner da tabela 2026 sem número no nome.
  const m5 = /^\s*licenca\s+(prata|ouro|esmeralda|safira)\s*$/.exec(n);
  if (m2) c = num(m2[1]);
  else if (m1) c = num(m1[1]);
  else if (m3) c = num(m3[1]);
  else if (m4) c = num(m4[1]);
  else if (m5) c = CREDITOS_PARTNER[m5[1]] ?? null;
  if (!c || !Number.isFinite(c) || c <= 0) return null;
  const q = Number(quantidade) || 1;
  return c * Math.max(q, 1);
}

/**
 * Qual modelo usar: os dos itens (na ordem dos itens), ou o padrão quando
 * nenhum item aponta um modelo.
 */
export function modelosDosItens(
  idsDosItens: Array<string | null | undefined>,
  padraoId: string | null,
): string[] {
  const ids = [...new Set(idsDosItens.filter((x): x is string => !!x))];
  if (ids.length > 0) return ids;
  return padraoId ? [padraoId] : [];
}

// ---------------------------------------------------------------------------
// Markdown simples → blocos (para a página e para o PDF)
// ---------------------------------------------------------------------------
export type Bloco =
  | { t: "h"; texto: string }
  | { t: "p"; linhas: string[] }
  | { t: "ul"; itens: string[] };

export function blocos(texto: string): Bloco[] {
  const out: Bloco[] = [];
  let p: string[] = [];
  let ul: string[] | null = null;
  const fecharP = () => {
    if (p.length) out.push({ t: "p", linhas: p });
    p = [];
  };
  const fecharUl = () => {
    if (ul) out.push({ t: "ul", itens: ul });
    ul = null;
  };
  for (const bruta of texto.replace(/\r/g, "").split("\n")) {
    const l = bruta.trimEnd();
    if (!l.trim()) {
      fecharP();
      fecharUl();
      continue;
    }
    const item = /^\s*[-•*]\s+(.*)$/.exec(l);
    if (item) {
      fecharP();
      ul ??= [];
      ul.push(item[1]);
      continue;
    }
    // Linha recuada logo depois de um item continua o item.
    if (ul && /^\s{2,}\S/.test(bruta)) {
      ul[ul.length - 1] += `\n${l.trim()}`;
      continue;
    }
    fecharUl();
    const h = /^#{1,3}\s+(.*)$/.exec(l);
    if (h) {
      fecharP();
      out.push({ t: "h", texto: h[1] });
      continue;
    }
    p.push(l);
  }
  fecharP();
  fecharUl();
  return out;
}

export type Trecho = { t: "txt" | "b" | "link"; v: string };

/** **negrito** e links soltos (http...). */
export function trechos(linha: string): Trecho[] {
  const out: Trecho[] = [];
  const re = /\*\*(.+?)\*\*|(https?:\/\/[^\s)]+)/g;
  let i = 0;
  for (const m of linha.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > i) out.push({ t: "txt", v: linha.slice(i, at) });
    if (m[1] != null) out.push({ t: "b", v: m[1] });
    else out.push({ t: "link", v: m[2] });
    i = at + m[0].length;
  }
  if (i < linha.length) out.push({ t: "txt", v: linha.slice(i) });
  return out;
}

export const STATUS_PROPOSTA: Record<string, { rotulo: string; tom: string }> = {
  rascunho: { rotulo: "Rascunho", tom: "bg-muted text-muted-foreground" },
  enviada: { rotulo: "Enviada", tom: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  visualizada: { rotulo: "Visualizada", tom: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  aceita: { rotulo: "Aceita", tom: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  recusada: { rotulo: "Recusada", tom: "bg-destructive/10 text-destructive" },
  substituida: { rotulo: "Substituída", tom: "bg-muted text-muted-foreground line-through" },
  cancelada: { rotulo: "Cancelada", tom: "bg-muted text-muted-foreground" },
};
