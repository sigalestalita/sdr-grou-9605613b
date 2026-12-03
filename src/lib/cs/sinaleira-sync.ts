/*
 * O que a sinaleira grava a partir das linhas já lidas da planilha.
 * Consultoria fica só na aba Consultorias (data de renovação na ficha):
 * não recebe snapshot, current_signal, pda_consumo_pct nem ficha nova.
 */
import type { CsSignal } from "@/lib/cs-types";
import { resolverEmpresaPorNome } from "./empresa-por-nome";
import { tipoLeadDaPlanilha } from "./sinaleira-campos";

export type ClienteDeSinaleira = {
  client_uid: string;
  nome_empresa: string;
  login_pda: string | null;
  mesclado_em: string | null;
  tipo_lead: string | null;
  company_id: string | null;
};

export type EmpresaDeSinaleira = {
  id: string;
  uid: string;
  nome: string;
  tipo_lead: string | null;
};

/** Linha já interpretada da aba (cor, consumo e cadastro). A decisão de gravar é daqui. */
export type LinhaDeSinaleira = {
  nome: string;
  uid: string;
  login: string;
  tipoRaw: string | null;
  signal: CsSignal;
  consumo_pct: number | null;
  metadata: Record<string, unknown>;
  cadastro: Record<string, unknown>;
};

export type NovaFichaDeSinaleira = {
  nome_empresa: string;
  login_pda: string | null;
  tipo_lead: "consultoria" | "empresa";
  origem: "marketing";
  client_uid?: string;
  company_id?: string;
};

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function indices(clientes: ClienteDeSinaleira[]) {
  /*
   * Ficha mesclada segue para a que ficou (mesclado_em, em cadeia). A planilha
   * guarda o código da ficha antiga. Nome e login apontam para a ficha ativa
   * (a mesclada não disputa a chave).
   */
  const destino = new Map(clientes.map((c) => [c.client_uid, c.mesclado_em]));
  const finalDe = (uid: string) => {
    let atual = uid;
    for (let i = 0; i < 10; i++) {
      const prox = destino.get(atual);
      if (!prox || prox === atual) break;
      atual = prox;
    }
    return atual;
  };
  const byName = new Map<string, string>();
  const byUid = new Map<string, string>();
  const byLogin = new Map<string, string>();
  const fichas = new Map<string, ClienteDeSinaleira>();
  for (const c of clientes) byUid.set(norm(c.client_uid), finalDe(c.client_uid));
  for (const c of [...clientes].sort((a, b) => Number(!a.mesclado_em) - Number(!b.mesclado_em))) {
    byName.set(norm(c.nome_empresa), finalDe(c.client_uid));
    if (c.login_pda) byLogin.set(norm(c.login_pda), finalDe(c.client_uid));
  }
  for (const c of clientes) {
    if (c.mesclado_em) continue;
    fichas.set(c.client_uid, c);
  }
  const fichaPorEmpresa = new Map<string, string>();
  for (const c of [...clientes]
    .filter((c) => !c.mesclado_em && c.company_id)
    .sort((a, b) => a.client_uid.localeCompare(b.client_uid))) {
    fichaPorEmpresa.set(c.company_id!, c.client_uid);
  }
  return { byName, byUid, byLogin, fichas, fichaPorEmpresa };
}

function resolver(
  k: { nome: string; uid: string; login: string },
  idx: ReturnType<typeof indices>,
): string | null {
  return (
    (k.uid && idx.byUid.get(norm(k.uid))) ||
    (k.login && idx.byLogin.get(norm(k.login))) ||
    (k.nome && idx.byName.get(norm(k.nome))) ||
    null
  );
}

/**
 * Consultoria não entra na sinaleira de créditos. Vale a ficha, a empresa
 * ligada (mesmo com a ficha ainda em "empresa") ou a própria linha da planilha.
 * Prefixo curto único de consultoria ("Renata") também conta: não cria outra ficha.
 */
export function linhaEhConsultoria(
  linha: { nome: string; tipoRaw: string | null },
  ficha: ClienteDeSinaleira | null | undefined,
  empresas: EmpresaDeSinaleira[],
): boolean {
  if (tipoLeadDaPlanilha(linha.tipoRaw) === "consultoria") return true;
  if (ficha?.tipo_lead === "consultoria") return true;
  if (ficha?.company_id) {
    const ligada = empresas.find((e) => e.id === ficha.company_id);
    if (ligada?.tipo_lead === "consultoria") return true;
    if (ligada && ligada.tipo_lead !== "consultoria") return false;
  }
  if (!linha.nome) return false;
  const { empresa, prefixoCurtoDeConsultoria } = resolverEmpresaPorNome(linha.nome, empresas);
  if (empresa?.tipo_lead === "consultoria") return true;
  return prefixoCurtoDeConsultoria;
}

export function planejarCriacaoDaSinaleira(input: {
  linhas: LinhaDeSinaleira[];
  clientes: ClienteDeSinaleira[];
  empresas: EmpresaDeSinaleira[];
  createMissing: boolean;
}): {
  criar: NovaFichaDeSinaleira[];
  apelidos: Map<string, string>;
  ligadasAEmpresa: number;
} {
  const apelidos = new Map<string, string>();
  if (!input.createMissing) return { criar: [], apelidos, ligadasAEmpresa: 0 };

  const idx = indices(input.clientes);
  const seen = new Set<string>();
  const criar: NovaFichaDeSinaleira[] = [];
  let ligadasAEmpresa = 0;

  for (const linha of input.linhas) {
    if (!linha.nome || resolver(linha, idx)) continue;
    const dedupe = norm(linha.nome);
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    if (linhaEhConsultoria(linha, null, input.empresas)) continue;

    const { empresa } = resolverEmpresaPorNome(linha.nome, input.empresas);
    if (!empresa) {
      criar.push({
        nome_empresa: linha.nome,
        login_pda: linha.login || null,
        tipo_lead: tipoLeadDaPlanilha(linha.tipoRaw) ?? "empresa",
        origem: "marketing",
      });
      continue;
    }
    const ficha = idx.fichaPorEmpresa.get(empresa.id);
    if (ficha) {
      apelidos.set(norm(linha.nome), ficha);
      continue;
    }
    criar.push({
      nome_empresa: empresa.nome,
      login_pda: linha.login || null,
      tipo_lead: tipoLeadDaPlanilha(linha.tipoRaw) ?? "empresa",
      origem: "marketing",
      client_uid: empresa.uid,
      company_id: empresa.id,
    });
    idx.fichaPorEmpresa.set(empresa.id, empresa.uid);
    ligadasAEmpresa++;
  }

  return { criar, apelidos, ligadasAEmpresa };
}

export function planejarSnapshotsDaSinaleira(input: {
  linhas: LinhaDeSinaleira[];
  clientes: ClienteDeSinaleira[];
  empresas: EmpresaDeSinaleira[];
  apelidos: Map<string, string>;
  weekStart: string;
  source: string;
}): {
  snapshots: Array<{
    client_uid: string;
    week_start: string;
    signal: CsSignal;
    consumo_pct: number | null;
    source: string;
    metadata: Record<string, unknown>;
  }>;
  atualizacoes: Map<string, Record<string, unknown>>;
  ignoradosConsultoria: number;
  unmatched: string[];
} {
  const idx = indices(input.clientes);
  for (const [nome, uid] of input.apelidos) idx.byName.set(nome, uid);

  const snapshots: Array<{
    client_uid: string;
    week_start: string;
    signal: CsSignal;
    consumo_pct: number | null;
    source: string;
    metadata: Record<string, unknown>;
  }> = [];
  const atualizacoes = new Map<string, Record<string, unknown>>();
  const unmatched: string[] = [];
  const seen = new Set<string>();
  let ignoradosConsultoria = 0;

  for (const linha of input.linhas) {
    if (!linha.nome && !linha.uid && !linha.login) continue;
    const clientUid = resolver(linha, idx);
    const ficha = clientUid ? (idx.fichas.get(clientUid) ?? null) : null;
    if (linhaEhConsultoria(linha, ficha, input.empresas)) {
      ignoradosConsultoria++;
      continue;
    }
    if (!clientUid) {
      unmatched.push(linha.nome || linha.uid || linha.login);
      continue;
    }
    if (seen.has(clientUid)) continue;
    seen.add(clientUid);
    snapshots.push({
      client_uid: clientUid,
      week_start: input.weekStart,
      signal: linha.signal,
      consumo_pct: linha.consumo_pct,
      source: input.source,
      metadata: linha.metadata,
    });
    atualizacoes.set(clientUid, linha.cadastro);
  }

  return { snapshots, atualizacoes, ignoradosConsultoria, unmatched };
}
