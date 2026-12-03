/**
 * Propostas do RD Station CRM (API v2) → linhas de `propostas`.
 *
 * A API vive em https://api.rd.services/crm/v2 e pede Bearer. O Compass
 * autentica o CRM pela API v1 (token em rd_oauth_tokens). Se a conta não
 * alcança a v2 (401/403, ou 404 repetido), a importação para e o sync dos
 * negócios segue. Gravar de novo a mesma proposta atualiza a linha
 * (rd_proposal_id), sem criar outra.
 */

export type StatusPropostaRd =
  | "rascunho"
  | "enviada"
  | "visualizada"
  | "aceita"
  | "recusada"
  | "substituida"
  | "cancelada";

export type PropostaRdBruta = {
  id?: string | null;
  status?: string | null;
  approval_status?: string | null;
  approved_at?: string | null;
  total?: number | string | null;
  created_at?: string | null;
  updated_at?: string | null;
  sent_at?: string | null;
  token?: string | null;
  public_url?: string | null;
  url?: string | null;
  proposal_url?: string | null;
};

export type PropostaMapeada = {
  rd_proposal_id: string;
  deal_id: string;
  company_id: string | null;
  status: StatusPropostaRd;
  valor_total: number;
  valor_final: number;
  enviada_em: string | null;
  aceita_em: string | null;
  rd_public_url: string | null;
  conteudo: Record<string, unknown>;
};

export type PropostaExistente = {
  id: string;
  rd_proposal_id: string | null;
  deal_id: string;
  versao: number;
};

const BASE = "https://api.rd.services/crm/v2";

export function urlPublicaPropostaRd(
  id: string,
  token: string | null | undefined,
  explicita?: unknown,
): string | null {
  if (typeof explicita === "string" && /^https:\/\//.test(explicita) && explicita.length <= 1000) {
    return explicita;
  }
  const t = (token ?? "").trim();
  if (!id || !t) return null;
  return `https://crm.rdstation.com/public/proposals/${encodeURIComponent(id)}?token=${encodeURIComponent(t)}`;
}

function iso(s: unknown): string | null {
  if (typeof s !== "string" || !s.trim()) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function dinheiro(v: unknown): number {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

export function statusDaPropostaRd(p: PropostaRdBruta): StatusPropostaRd {
  const ap = (p.approval_status ?? "").trim().toLowerCase();
  const st = (p.status ?? "").trim().toLowerCase();
  if (
    ap === "approved" ||
    !!p.approved_at ||
    st === "approved" ||
    st === "aceita" ||
    st === "accepted"
  ) {
    return "aceita";
  }
  if (st === "rejected" || st === "recusada" || st === "declined" || ap === "rejected") {
    return "recusada";
  }
  if (st === "viewed" || st === "visualizada") return "visualizada";
  if (st === "draft" || st === "rascunho") return "rascunho";
  if (st === "canceled" || st === "cancelled" || st === "cancelada" || st === "inactive") {
    return "cancelada";
  }
  if (
    st === "active" ||
    st === "sent" ||
    st === "enviada" ||
    st === "open" ||
    st === "pending" ||
    ap === "pending"
  ) {
    return "enviada";
  }
  return st ? "enviada" : "rascunho";
}

export function mapearPropostaRd(
  bruta: PropostaRdBruta,
  ctx: { dealId: string; companyId: string | null },
): PropostaMapeada | null {
  const id = (bruta.id ?? "").trim();
  if (!id || !ctx.dealId) return null;
  const status = statusDaPropostaRd(bruta);
  const criada = iso(bruta.created_at);
  const enviada = status === "rascunho" ? null : (iso(bruta.sent_at) ?? criada);
  const aceita =
    status === "aceita" ? (iso(bruta.approved_at) ?? iso(bruta.updated_at) ?? criada) : null;
  const valor = dinheiro(bruta.total);
  const url = urlPublicaPropostaRd(
    id,
    bruta.token,
    bruta.public_url ?? bruta.proposal_url ?? bruta.url,
  );
  return {
    rd_proposal_id: id,
    deal_id: ctx.dealId,
    company_id: ctx.companyId,
    status,
    valor_total: valor,
    valor_final: valor,
    enviada_em: enviada,
    aceita_em: aceita,
    rd_public_url: url,
    conteudo: {
      origem: "rd",
      cor: "#21b5a8",
      titulo: "Proposta comercial (RD Station)",
      emitidaEm: enviada ?? criada ?? new Date(0).toISOString(),
      validadeAte: null,
      pagamento: "",
      cliente: { empresa: "", contato: "", cargo: null, cnpj: null },
      executivo: { nome: "RD Station", email: null },
      introducao: "Esta proposta foi importada do RD Station CRM.",
      condicoes: "",
      itens: [],
      totais: { bruto: valor, desconto: 0, total: valor, impostos: 0, final: valor },
      secoes: [],
      rodape: "",
      observacoes: "",
      modelos: [{ id: "rd", nome: "RD Station", versao: 1 }],
      codigosNfse: [],
      rd_proposal_id: id,
      rd_public_url: url,
      status_rd: bruta.status ?? null,
      approval_status: bruta.approval_status ?? null,
    },
  };
}

export type PlanoPropostas = {
  inserir: Array<PropostaMapeada & { versao: number }>;
  atualizar: Array<{ id: string; patch: Omit<PropostaMapeada, "rd_proposal_id" | "deal_id"> }>;
};

/** Segunda passagem com as mesmas propostas só atualiza; não cria outra linha. */
export function planejarUpsertPropostas(
  existentes: PropostaExistente[],
  desejadas: PropostaMapeada[],
): PlanoPropostas {
  const porRd = new Map<string, PropostaExistente>();
  const versaoMax = new Map<string, number>();
  for (const e of existentes) {
    versaoMax.set(e.deal_id, Math.max(versaoMax.get(e.deal_id) ?? 0, Number(e.versao) || 0));
    if (e.rd_proposal_id) porRd.set(e.rd_proposal_id, e);
  }
  const inserir: PlanoPropostas["inserir"] = [];
  const atualizar: PlanoPropostas["atualizar"] = [];
  const vistos = new Set<string>();
  for (const d of desejadas) {
    if (!d.rd_proposal_id || vistos.has(d.rd_proposal_id)) continue;
    vistos.add(d.rd_proposal_id);
    const ja = porRd.get(d.rd_proposal_id);
    if (ja) {
      atualizar.push({
        id: ja.id,
        patch: {
          company_id: d.company_id,
          status: d.status,
          valor_total: d.valor_total,
          valor_final: d.valor_final,
          enviada_em: d.enviada_em,
          aceita_em: d.aceita_em,
          rd_public_url: d.rd_public_url,
          conteudo: d.conteudo,
        },
      });
      continue;
    }
    const versao = (versaoMax.get(d.deal_id) ?? 0) + 1;
    versaoMax.set(d.deal_id, versao);
    inserir.push({ ...d, versao });
    porRd.set(d.rd_proposal_id, {
      id: "",
      rd_proposal_id: d.rd_proposal_id,
      deal_id: d.deal_id,
      versao,
    });
  }
  return { inserir, atualizar };
}

export function lerPaginaPropostas(json: unknown): {
  itens: PropostaRdBruta[];
  proxima: string | null;
} {
  if (Array.isArray(json)) return { itens: json as PropostaRdBruta[], proxima: null };
  if (!json || typeof json !== "object") return { itens: [], proxima: null };
  const o = json as Record<string, unknown>;
  const data = o.data ?? o.proposals;
  const itens = Array.isArray(data) ? (data as PropostaRdBruta[]) : [];
  const links = o.links as { next?: unknown } | null | undefined;
  const next = typeof links?.next === "string" && links.next ? links.next : null;
  return { itens, proxima: next };
}

export function classificarHttpPropostas(
  status: number,
): "ok" | "indisponivel" | "ausente" | "limite" | "erro" {
  if (status === 401 || status === 403) return "indisponivel";
  if (status === 404) return "ausente";
  if (status === 429) return "limite";
  if (status >= 200 && status < 300) return "ok";
  return "erro";
}

function urlPermitida(u: string): boolean {
  try {
    const url = new URL(u);
    return (
      url.protocol === "https:" &&
      url.hostname === "api.rd.services" &&
      url.pathname.startsWith("/crm/v2/")
    );
  } catch {
    return false;
  }
}

export type ResultadoLista =
  | { ok: true; propostas: PropostaRdBruta[] }
  | {
      ok: false;
      motivo: "indisponivel" | "ausente" | "limite" | "erro";
      status?: number;
      detalhe: string;
    };

export async function listarPropostasDoDeal(
  rdDealId: string,
  token: string,
  deps?: {
    fetch?: typeof fetch;
    esperar?: (ms: number) => Promise<void>;
  },
): Promise<ResultadoLista> {
  const fetchImpl = deps?.fetch ?? fetch;
  const esperar = deps?.esperar ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  if (!token.trim()) return { ok: false, motivo: "indisponivel", detalhe: "RD sem token" };
  if (!/^[0-9a-f]{24}$/i.test(rdDealId)) {
    return { ok: false, motivo: "erro", detalhe: "id de negócio do RD inválido" };
  }
  const todas: PropostaRdBruta[] = [];
  let url: string | null = `${BASE}/deals/${rdDealId}/proposals?page[number]=1`;
  for (let pagina = 0; pagina < 20 && url; pagina++) {
    if (!urlPermitida(url)) {
      return { ok: false, motivo: "erro", detalhe: "paginação fora da API do RD" };
    }
    let res: Response | null = null;
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      try {
        res = await fetchImpl(url, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        });
      } catch {
        return { ok: false, motivo: "erro", detalhe: "falha de rede ao buscar propostas do RD" };
      }
      if (res.status !== 429) break;
      const retry = Number(res.headers.get("retry-after"));
      const ms =
        Number.isFinite(retry) && retry > 0 ? Math.min(retry * 1000, 5000) : 1000 * (tentativa + 1);
      await esperar(ms);
      res = null;
    }
    if (!res) {
      return {
        ok: false,
        motivo: "limite",
        status: 429,
        detalhe: "RD 429: limite de requisições nas propostas",
      };
    }
    const classe = classificarHttpPropostas(res.status);
    if (classe === "indisponivel" || classe === "ausente") {
      return {
        ok: false,
        motivo: classe,
        status: res.status,
        detalhe: `RD propostas ${res.status}`,
      };
    }
    if (classe !== "ok") {
      return {
        ok: false,
        motivo: "erro",
        status: res.status,
        detalhe: `RD propostas ${res.status}`,
      };
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      return { ok: false, motivo: "erro", detalhe: "resposta de propostas do RD não é JSON" };
    }
    const lida = lerPaginaPropostas(json);
    todas.push(...lida.itens);
    if (!lida.proxima || lida.itens.length === 0) break;
    url = lida.proxima;
  }
  return { ok: true, propostas: todas };
}

export type NegocioParaProposta = { id: string; rdDealId: string; companyId: string | null };

export type ResultadoSincronia = {
  plano: PlanoPropostas;
  indisponivel: boolean;
  avisos: string[];
  vazias: number;
  /** Negócios desta leva que podem avançar o cursor (não inclui o que falhou no meio). */
  processados: number;
};

/**
 * Busca as propostas e monta o plano de gravação. 401/403 para na hora.
 * 404 seguido, sem nenhum sucesso, trata a v2 como indisponível. Lista vazia
 * não é erro. Não lança.
 */
export async function sincronizarPropostasRd(opts: {
  negocios: NegocioParaProposta[];
  buscar: (rdDealId: string) => Promise<ResultadoLista>;
  existentes: PropostaExistente[];
}): Promise<ResultadoSincronia> {
  const avisos: string[] = [];
  const desejadas: PropostaMapeada[] = [];
  let indisponivel = false;
  let vazias = 0;
  let processados = 0;
  let sucessos = 0;
  // 404 antes do primeiro sucesso não anda o cursor. Se a API responder
  // depois, esses negócios entram na conta (o negócio é que não existe).
  // Cinco 404 seguidos sem nenhum sucesso: a rota v2 não está disponível.
  let ausenciasNoInicio = 0;
  for (const n of opts.negocios) {
    let busca: ResultadoLista;
    try {
      busca = await opts.buscar(n.rdDealId);
    } catch (e) {
      avisos.push(e instanceof Error ? e.message : "falha ao buscar propostas");
      break;
    }
    if (!busca.ok) {
      if (busca.motivo === "indisponivel" || busca.motivo === "limite") {
        indisponivel = busca.motivo === "indisponivel";
        avisos.push(busca.detalhe);
        break;
      }
      if (busca.motivo === "ausente") {
        if (sucessos === 0) {
          ausenciasNoInicio++;
          if (ausenciasNoInicio >= 5) {
            indisponivel = true;
            avisos.push("RD propostas 404");
            processados = 0;
            break;
          }
          continue;
        }
        processados++;
        vazias++;
        continue;
      }
      avisos.push(busca.detalhe);
      processados++;
      continue;
    }
    if (ausenciasNoInicio) {
      processados += ausenciasNoInicio;
      ausenciasNoInicio = 0;
    }
    sucessos++;
    processados++;
    if (busca.propostas.length === 0) {
      vazias++;
      continue;
    }
    for (const p of busca.propostas) {
      const m = mapearPropostaRd(p, { dealId: n.id, companyId: n.companyId });
      if (m) desejadas.push(m);
    }
  }
  if (sucessos === 0 && ausenciasNoInicio > 0) {
    indisponivel = true;
    avisos.push("RD propostas 404");
    processados = 0;
  }
  return {
    plano: planejarUpsertPropostas(opts.existentes, desejadas),
    indisponivel,
    avisos,
    vazias,
    processados,
  };
}
