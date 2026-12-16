import type { Peca, Plano } from "./modelo";

/*
 * Regras puras do link de aprovação (/revisao/$token): validade do link,
 * versão das peças, avisos agrupados e estimativa dos reenvios.
 */
export type SituacaoRevisor = "pendente" | "aprovou" | "pediu_ajuste";
export type RevisorLink = { revogado_em: string | null; expira_em: string };

export function validadeDoLink(
  r: RevisorLink | null,
  agora = new Date(),
): "ok" | "inexistente" | "revogado" | "expirado" {
  if (!r) return "inexistente";
  if (r.revogado_em) return "revogado";
  if (new Date(r.expira_em).getTime() < agora.getTime()) return "expirado";
  return "ok";
}

/** Formato do token: 43 caracteres base64url (32 bytes aleatórios). */
export const tokenBemFormado = (t: string) => /^[A-Za-z0-9_-]{43}$/.test(t);

/** Validade padrão: fim do dia (Brasília) da primeira peça da régua. */
export function expiraPadrao(plano: Pick<Plano, "regua">, agora = new Date()): string {
  const datas = plano.regua.map((p) => p.data).sort();
  if (!datas.length) return new Date(agora.getTime() + 7 * 86400000).toISOString();
  return new Date(`${datas[0]}T23:59:59-03:00`).toISOString();
}

/** O que o revisor vê de uma peça; muda a versão quando qualquer item muda. */
export function conteudoDaPeca(p: Peca): Record<string, unknown> {
  const base = {
    canal: p.canal,
    data: p.data,
    hora: p.hora,
    publico: p.publico,
    reengajar: p.reengajar,
  };
  if (p.canal === "email")
    return {
      ...base,
      assunto: p.assunto,
      preheader: p.preheader,
      corpo: p.corpo,
      formato: p.formato,
      imagem_topo: p.imagem_topo,
    };
  if (p.canal === "whatsapp")
    return {
      ...base,
      modelo: p.modelo,
      cabecalho: p.cabecalho,
      rodape: p.rodape,
      botoes: p.botoes.map((b) => b.text),
    };
  return {
    ...base,
    para: p.para,
    gatilho: p.gatilho,
    referencia: p.referencia,
    titulo: p.titulo,
    instrucao: p.instrucao,
  };
}

/** JSON com as chaves em ordem, para o hash não depender da ordem dos campos. */
export function canonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonico).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v ?? null);
}

/*
 * Trocar só a hora do envio não pede nova revisão (regra da Talita,
 * 16/12/2026): a aprovação é do texto, do público e do dia. A campanha de
 * Natal do Sicredi voltou para rascunho ao mudar o horário de 15:43 para 16:00
 * cinco minutos depois de aprovada, e não chegou a ser agendada. A guarda do
 * banco (`mkt_guarda_edicao`) segue a mesma regra, com `mkt_plano_sem_hora`.
 */
export const CAMPOS_SEM_REVISAO: readonly string[] = ["hora"];

const semCamposLivres = (v: unknown): unknown => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  return Object.fromEntries(
    Object.entries(v as Record<string, unknown>).filter(([k]) => !CAMPOS_SEM_REVISAO.includes(k)),
  );
};

/** A peça mudou, mas só em campo que não pede nova revisão (a hora). */
export function mudouSoAHora(antes: unknown, depois: unknown): boolean {
  if (!antes || typeof antes !== "object" || !depois || typeof depois !== "object") return false;
  return (
    canonico(antes) !== canonico(depois) &&
    canonico(semCamposLivres(antes)) === canonico(semCamposLivres(depois))
  );
}

export type PecaSalva = {
  peca_chave: string;
  hash: string;
  status: SituacaoRevisor;
  anterior: unknown;
};
export type PecaAtual = { chave: string; hash: string; conteudo: Record<string, unknown> };
export type Reconciliacao = {
  novas: Array<{ peca_chave: string; hash: string }>;
  mudaram: Array<{
    peca_chave: string;
    hash: string;
    status_antes: SituacaoRevisor;
    anterior: unknown;
  }>;
  removidas: string[];
  /** Só a hora mudou: atualiza a versão guardada, sem mexer na decisão. */
  soHora: Array<{ peca_chave: string; hash: string }>;
};

/**
 * Compara a versão que o revisor viu com a atual. Peça que mudou volta para
 * pendente (mesmo aprovada) e guarda o conteúdo anterior para o antes × depois.
 * Se só a hora mudou, a decisão do revisor fica como está (`soHora`).
 * `conteudoAnterior` devolve o conteúdo que valia na versão salva.
 */
export function reconciliar(
  salvas: PecaSalva[],
  atuais: PecaAtual[],
  conteudoAnterior: (chave: string) => unknown,
): Reconciliacao {
  const porChave = new Map(salvas.map((s) => [s.peca_chave, s]));
  const r: Reconciliacao = { novas: [], mudaram: [], removidas: [], soHora: [] };
  for (const a of atuais) {
    const s = porChave.get(a.chave);
    if (!s) r.novas.push({ peca_chave: a.chave, hash: a.hash });
    else if (s.hash !== a.hash && mudouSoAHora(conteudoAnterior(a.chave), a.conteudo))
      r.soHora.push({ peca_chave: a.chave, hash: a.hash });
    else if (s.hash !== a.hash)
      r.mudaram.push({
        peca_chave: a.chave,
        hash: a.hash,
        status_antes: s.status,
        anterior: conteudoAnterior(a.chave),
      });
  }
  const chaves = new Set(atuais.map((a) => a.chave));
  r.removidas = salvas.filter((s) => !chaves.has(s.peca_chave)).map((s) => s.peca_chave);
  return r;
}

/** Precisa mandar o link de novo: alguma peça já decidida mudou. */
export const precisaReenviar = (r: Reconciliacao) =>
  r.mudaram.some((m) => m.status_antes !== "pendente");

export function situacaoDoRevisor(
  pecas: Array<{ status: SituacaoRevisor }>,
  aprovouCampanha: boolean,
): SituacaoRevisor {
  if (pecas.some((p) => p.status === "pediu_ajuste")) return "pediu_ajuste";
  if (aprovouCampanha && pecas.length && pecas.every((p) => p.status === "aprovou"))
    return "aprovou";
  return "pendente";
}

export const podeAprovarCampanha = (
  chaves: string[],
  pecas: Array<{ peca_chave: string; status: SituacaoRevisor }>,
) =>
  chaves.length > 0 &&
  chaves.every((c) => pecas.find((p) => p.peca_chave === c)?.status === "aprovou");

/** Avisos de comentário saem no máximo de 10 em 10 minutos por revisor. */
export function podeAvisarAgora(ultimoAviso: string | null, agora = new Date(), janelaMin = 10) {
  if (!ultimoAviso) return true;
  return agora.getTime() - new Date(ultimoAviso).getTime() >= janelaMin * 60000;
}

/**
 * Revisores com comentário do link ainda sem aviso e fora da janela de 10 min:
 * a rotina de 5 em 5 minutos avisa esses (o último lote não fica esquecido).
 */
export function revisoresParaAvisar(
  pendentes: Array<{ revisor_id: string | null }>,
  revisores: Array<{ id: string; ultimo_aviso_em: string | null; revogado_em: string | null }>,
  agora = new Date(),
): string[] {
  const com = new Set(pendentes.map((c) => c.revisor_id).filter(Boolean) as string[]);
  return revisores
    .filter((r) => com.has(r.id) && !r.revogado_em && podeAvisarAgora(r.ultimo_aviso_em, agora))
    .map((r) => r.id);
}

export function resumoDosRevisores(
  revisores: Array<{ status: SituacaoRevisor; revogado_em: string | null }>,
): string {
  const ativos = revisores.filter((r) => !r.revogado_em);
  if (!ativos.length) return "Nenhum revisor";
  const aprovaram = ativos.filter((r) => r.status === "aprovou").length;
  const ajustes = ativos.filter((r) => r.status === "pediu_ajuste").length;
  const partes = [
    `${aprovaram} de ${ativos.length} ${ativos.length === 1 ? "revisor aprovou" : "revisores aprovaram"}`,
  ];
  if (ajustes)
    partes.push(
      `${ajustes} ${ajustes === 1 ? "pedido de ajuste aberto" : "pedidos de ajuste abertos"}`,
    );
  return partes.join(" · ");
}

export type TaxasRecentes = Array<{ enviados: number; aberturas: number; cliques: number }>;

/**
 * Faixa de quem recebe um reenvio. Base máxima = público da peça de origem;
 * a faixa usa a menor e a maior taxa das campanhas recentes com envios.
 */
export function faixaReenvio(
  base: number,
  criterio: "nao_abriu" | "nao_clicou",
  recentes: TaxasRecentes,
): { maximo: number; min: number; max: number; amostras: number } {
  const taxas = recentes
    .filter((c) => c.enviados > 0)
    .map((c) => (criterio === "nao_abriu" ? c.aberturas : c.cliques) / c.enviados)
    .map((t) => Math.min(Math.max(t, 0), 1));
  if (!taxas.length) return { maximo: base, min: 0, max: base, amostras: 0 };
  const maiorTaxa = Math.max(...taxas);
  const menorTaxa = Math.min(...taxas);
  return {
    maximo: base,
    min: Math.round(base * (1 - maiorTaxa)),
    max: Math.round(base * (1 - menorTaxa)),
    amostras: taxas.length,
  };
}

/** A base mudou mais de 10% (para mais ou para menos) desde a aprovação. */
export function baseMudou(antes: number, agora: number, limite = 0.1) {
  if (antes === 0) return agora > 0;
  return Math.abs(agora - antes) / antes > limite;
}
