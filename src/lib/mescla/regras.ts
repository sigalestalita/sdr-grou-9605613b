/*
 * Mescla de registros duplicados (empresa, contato, negócio).
 *
 * O que está preenchido no principal fica. O que está vazio no principal
 * recebe o valor do secundário, na ordem em que os secundários foram
 * escolhidos. Relacionamentos mudam de dono; se a chave única já existe no
 * principal, a linha do secundário é descartada (não se cria duplicata).
 *
 * O id do RD do secundário não pode voltar a criar o registro arquivado:
 * se o principal não tem id, ele herda; se os dois têm ids diferentes, o
 * do secundário vira um apelido que a sincronização resolve no principal.
 */

export type Entidade = "empresa" | "contato" | "negocio";

export type TipoCampo =
  | "texto"
  | "numero"
  | "dinheiro"
  | "zero_vazio"
  | "id"
  | "booleano"
  | "ou"
  | "lista"
  | "data"
  | "json";

export type Campo = {
  nome: string;
  rotulo: string;
  tipo: TipoCampo;
  /** Campos do mesmo grupo só entram juntos, e só se o líder estiver vazio. */
  grupo?: string;
  lider?: boolean;
};

export const CAMPOS_EMPRESA: Campo[] = [
  { nome: "cnpj", rotulo: "CNPJ", tipo: "texto" },
  { nome: "dominio", rotulo: "Domínio", tipo: "texto" },
  { nome: "site_url", rotulo: "Site", tipo: "texto" },
  { nome: "linkedin_url", rotulo: "LinkedIn", tipo: "texto" },
  { nome: "telefone", rotulo: "Telefone", tipo: "texto" },
  { nome: "cidade", rotulo: "Cidade", tipo: "texto" },
  { nome: "estado", rotulo: "Estado", tipo: "texto" },
  { nome: "cep", rotulo: "CEP", tipo: "texto" },
  { nome: "pais", rotulo: "País", tipo: "texto" },
  { nome: "segmento", rotulo: "Segmento", tipo: "texto" },
  { nome: "porte", rotulo: "Porte", tipo: "texto" },
  { nome: "num_funcionarios", rotulo: "Nº de funcionários", tipo: "numero" },
  { nome: "fonte_original", rotulo: "Fonte", tipo: "texto" },
  { nome: "regime_tributario", rotulo: "Regime tributário", tipo: "texto" },
  { nome: "rfm_seed", rotulo: "RFM", tipo: "texto" },
  { nome: "sdr_original", rotulo: "SDR (nome original)", tipo: "texto" },
  { nome: "owner_original", rotulo: "Dono (nome original)", tipo: "texto" },
  { nome: "indicado_por", rotulo: "Indicado por", tipo: "texto" },
  { nome: "pendencia_financeira", rotulo: "Pendência financeira", tipo: "texto" },
  { nome: "unidade_codigo", rotulo: "Código da unidade", tipo: "texto" },
  { nome: "hubspot_id", rotulo: "HubSpot", tipo: "texto" },
  { nome: "lifecycle", rotulo: "Ciclo de vida", tipo: "texto" },
  { nome: "sdr_user_id", rotulo: "SDR", tipo: "id" },
  { nome: "owner_user_id", rotulo: "Dono", tipo: "id" },
  { nome: "parent_company_id", rotulo: "Empresa-mãe", tipo: "id" },
  { nome: "analista_pda_declarado", rotulo: "Analista PDA declarado", tipo: "ou" },
  { nome: "iss_categoria_especial", rotulo: "ISS categoria especial", tipo: "booleano" },
  { nome: "lifecycle_manual", rotulo: "Ciclo manual", tipo: "texto", grupo: "ciclo", lider: true },
  { nome: "lifecycle_manual_em", rotulo: "Ciclo manual em", tipo: "data", grupo: "ciclo" },
  {
    nome: "lifecycle_manual_motivo",
    rotulo: "Motivo do ciclo manual",
    tipo: "texto",
    grupo: "ciclo",
  },
  { nome: "lifecycle_manual_por", rotulo: "Ciclo manual por", tipo: "id", grupo: "ciclo" },
];

export const CAMPOS_CONTATO: Campo[] = [
  { nome: "email", rotulo: "E-mail", tipo: "texto" },
  { nome: "telefone", rotulo: "Telefone", tipo: "texto" },
  { nome: "cargo", rotulo: "Cargo", tipo: "texto" },
  { nome: "departamento", rotulo: "Departamento", tipo: "texto" },
  { nome: "cidade", rotulo: "Cidade", tipo: "texto" },
  { nome: "estado", rotulo: "Estado", tipo: "texto" },
  { nome: "linkedin_url", rotulo: "LinkedIn", tipo: "texto" },
  { nome: "interesse", rotulo: "Interesse", tipo: "texto" },
  { nome: "dor_interesse", rotulo: "Dor / interesse", tipo: "texto" },
  { nome: "fonte_original", rotulo: "Fonte", tipo: "texto" },
  { nome: "fonte_recente_original", rotulo: "Fonte recente", tipo: "texto" },
  { nome: "lifecycle", rotulo: "Ciclo de vida", tipo: "texto" },
  { nome: "owner_original", rotulo: "Dono (nome original)", tipo: "texto" },
  { nome: "sdr_original", rotulo: "SDR (nome original)", tipo: "texto" },
  { nome: "cs_owner_original", rotulo: "CS (nome original)", tipo: "texto" },
  { nome: "hubspot_id", rotulo: "HubSpot", tipo: "texto" },
  { nome: "company_id", rotulo: "Empresa", tipo: "id" },
  { nome: "sdr_user_id", rotulo: "SDR", tipo: "id" },
  { nome: "emails", rotulo: "E-mails", tipo: "lista" },
  { nome: "phones", rotulo: "Telefones", tipo: "lista" },
  { nome: "modulos", rotulo: "Módulos", tipo: "lista" },
  { nome: "analista_pda", rotulo: "Analista PDA", tipo: "ou" },
  { nome: "analista_certificado_em", rotulo: "Certificado em", tipo: "data" },
];

export const CAMPOS_NEGOCIO: Campo[] = [
  { nome: "amount", rotulo: "Valor", tipo: "dinheiro" },
  { nome: "valor_liquido", rotulo: "Valor líquido", tipo: "dinheiro" },
  { nome: "valor_impostos", rotulo: "Impostos", tipo: "dinheiro" },
  { nome: "fonte", rotulo: "Fonte", tipo: "texto" },
  { nome: "fonte_original", rotulo: "Fonte original", tipo: "texto" },
  { nome: "campanha", rotulo: "Campanha", tipo: "texto" },
  { nome: "tipo_venda", rotulo: "Tipo de venda", tipo: "texto" },
  { nome: "categoria_venda", rotulo: "Categoria da venda", tipo: "texto" },
  { nome: "temperatura", rotulo: "Temperatura", tipo: "texto" },
  { nome: "produtos_texto", rotulo: "Produtos", tipo: "texto" },
  { nome: "proximo_passo", rotulo: "Próximo passo", tipo: "texto" },
  { nome: "observacao_adm", rotulo: "Observação ADM", tipo: "texto" },
  { nome: "motivo_venda", rotulo: "Motivo da venda", tipo: "texto" },
  { nome: "lost_reason", rotulo: "Motivo da perda", tipo: "texto" },
  { nome: "lost_note", rotulo: "Nota da perda", tipo: "texto" },
  { nome: "forma_pagamento", rotulo: "Forma de pagamento", tipo: "texto" },
  { nome: "prazo_pagamento", rotulo: "Prazo de pagamento", tipo: "texto" },
  { nome: "cnpj_faturamento", rotulo: "CNPJ de faturamento", tipo: "texto" },
  { nome: "ordem_compra_numero", rotulo: "Nº da ordem de compra", tipo: "texto" },
  { nome: "oc_situacao", rotulo: "Situação da OC", tipo: "texto" },
  { nome: "trilha", rotulo: "Trilha", tipo: "texto" },
  { nome: "esteira", rotulo: "Esteira", tipo: "texto" },
  { nome: "status_reuniao", rotulo: "Status da reunião", tipo: "texto" },
  { nome: "owner_original", rotulo: "Dono (nome original)", tipo: "texto" },
  { nome: "contact_id", rotulo: "Contato principal", tipo: "id" },
  { nome: "executivo_user_id", rotulo: "Executivo", tipo: "id" },
  { nome: "owner_user_id", rotulo: "Dono", tipo: "id" },
  { nome: "sdr_user_id", rotulo: "SDR", tipo: "id" },
  { nome: "devolutiva_user_id", rotulo: "Devolutiva", tipo: "id" },
  { nome: "contato_faturamento_id", rotulo: "Contato de faturamento", tipo: "id" },
  { nome: "pipeline_id", rotulo: "Funil", tipo: "id" },
  { nome: "stage_id", rotulo: "Etapa", tipo: "id" },
  { nome: "parcelas", rotulo: "Parcelas", tipo: "numero" },
  { nome: "vezes_congelado", rotulo: "Vezes congelado", tipo: "zero_vazio" },
  { nome: "ca_valor_faturado", rotulo: "Valor faturado (Conta Azul)", tipo: "dinheiro" },
  { nome: "ca_nf_numeros", rotulo: "Notas fiscais", tipo: "texto" },
  { nome: "ca_nf_status", rotulo: "Status da NF", tipo: "texto" },
  { nome: "ca_situacao", rotulo: "Situação Conta Azul", tipo: "texto" },
  { nome: "ca_venda_id", rotulo: "Venda Conta Azul", tipo: "texto" },
  { nome: "ca_venda_numero", rotulo: "Nº venda Conta Azul", tipo: "numero" },
  { nome: "reuniao_em", rotulo: "Reunião", tipo: "data" },
  { nome: "proximo_passo_em", rotulo: "Próximo passo em", tipo: "data" },
  { nome: "agendado_em", rotulo: "Agendado em", tipo: "data" },
  { nome: "closed_at", rotulo: "Fechado em", tipo: "data" },
  { nome: "proposta_aceita_em", rotulo: "Proposta aceita em", tipo: "data" },
  { nome: "ordem_compra_em", rotulo: "Ordem de compra em", tipo: "data" },
  { nome: "contrato_assinado_em", rotulo: "Contrato assinado em", tipo: "data" },
  { nome: "faturado_em", rotulo: "Faturado em", tipo: "data" },
  { nome: "devolutiva_em", rotulo: "Devolutiva em", tipo: "data" },
  { nome: "emissao_prevista_em", rotulo: "Emissão prevista", tipo: "data" },
  { nome: "cs_entregue_em", rotulo: "Entregue ao CS", tipo: "data" },
  { nome: "adm_checked_at", rotulo: "Conferido pelo ADM", tipo: "data" },
  { nome: "impostos_calculo", rotulo: "Cálculo de impostos", tipo: "json" },
  { nome: "congelado_ate", rotulo: "Congelado até", tipo: "data", grupo: "congelado", lider: true },
  { nome: "congelado_em", rotulo: "Congelado em", tipo: "data", grupo: "congelado" },
  { nome: "congelado_motivo", rotulo: "Motivo do congelamento", tipo: "texto", grupo: "congelado" },
  { nome: "congelado_por", rotulo: "Congelado por", tipo: "id", grupo: "congelado" },
];

export const CAMPOS: Record<Entidade, Campo[]> = {
  empresa: CAMPOS_EMPRESA,
  contato: CAMPOS_CONTATO,
  negocio: CAMPOS_NEGOCIO,
};

const ROTULO: Record<Entidade, string> = {
  empresa: "empresa",
  contato: "contato",
  negocio: "negócio",
};

export function camposDa(entidade: Entidade): Campo[] {
  return CAMPOS[entidade];
}

/** Gestão, super admin ou o time administrativo. */
export function podeMesclarRegistro(opts: {
  papeis: readonly string[];
  times: readonly string[];
}): boolean {
  if (opts.papeis.includes("super_admin") || opts.papeis.includes("gestao")) return true;
  return opts.times.includes("administrativo");
}

/** Consultoria fica de fora: o Compass mescla empresas. */
export function empresaPodeEntrarNaMescla(tipoLead: string | null | undefined): boolean {
  return tipoLead !== "consultoria";
}

export function valorVazio(valor: unknown, tipo: TipoCampo): boolean {
  if (valor == null) return true;
  if (tipo === "texto" || tipo === "id" || tipo === "data") return String(valor).trim() === "";
  if (tipo === "lista") return unirListas(valor, []).length === 0;
  if (tipo === "dinheiro" || tipo === "zero_vazio") return Number(valor) === 0;
  if (tipo === "ou") return valor !== true;
  return false;
}

function comoLista(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return valor.map((item) => String(item));
}

/** Principal primeiro. Repetido (sem diferenciar maiúsculas) fica com a grafia do principal. */
export function unirListas(principal: unknown, secundario: unknown): string[] {
  const saida: string[] = [];
  const vistos = new Set<string>();
  for (const item of [...comoLista(principal), ...comoLista(secundario)]) {
    const texto = item.trim();
    if (!texto) continue;
    const chave = texto.toLowerCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(texto);
  }
  return saida;
}

function limparId(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const texto = valor.trim();
  return texto || null;
}

/**
 * Empresa-mãe depois da mescla. O principal preenchido vence, menos quando
 * ele aponta para o próprio secundário (aí esse vínculo deixa de existir).
 */
export function paiDepoisDaMescla(
  paiPrincipal: string | null | undefined,
  paiSecundario: string | null | undefined,
  principalId: string,
  secundarioId: string,
): string | null {
  for (const candidato of [limparId(paiPrincipal), limparId(paiSecundario)]) {
    if (!candidato || candidato === principalId || candidato === secundarioId) continue;
    return candidato;
  }
  return null;
}

export type RegistroParaMescla = {
  id?: string;
  campos: Record<string, unknown>;
};

export type Unificacao = {
  resultado: Record<string, unknown>;
  /** Campos que mudaram em relação ao principal original. */
  preenchidos: string[];
};

function copiarGrupo(
  resultado: Record<string, unknown>,
  secundario: Record<string, unknown>,
  campos: Campo[],
  grupo: string,
) {
  for (const campo of campos) {
    if (campo.grupo !== grupo) continue;
    resultado[campo.nome] = secundario[campo.nome] ?? null;
  }
}

/**
 * Um secundário por vez. O que o principal (já atualizado pelos anteriores)
 * já tem não é trocado.
 */
export function unificarRegistros(
  principal: Record<string, unknown>,
  secundarios: readonly RegistroParaMescla[],
  campos: Campo[],
  principalId?: string,
): Unificacao {
  const resultado: Record<string, unknown> = {};
  for (const campo of campos) resultado[campo.nome] = principal[campo.nome] ?? null;
  const preenchidos = new Set<string>();
  const gruposCopiados = new Set<string>();

  for (const secundario of secundarios) {
    const origem = secundario.campos;
    for (const campo of campos) {
      if (campo.grupo) {
        const lider = campos.find((c) => c.grupo === campo.grupo && c.lider);
        if (!lider || gruposCopiados.has(campo.grupo)) continue;
        if (!valorVazio(resultado[lider.nome], lider.tipo)) continue;
        if (valorVazio(origem[lider.nome], lider.tipo)) continue;
        copiarGrupo(resultado, origem, campos, campo.grupo);
        for (const item of campos) {
          if (item.grupo === campo.grupo) preenchidos.add(item.nome);
        }
        gruposCopiados.add(campo.grupo);
        continue;
      }

      if (campo.nome === "parent_company_id") {
        const atual = limparId(resultado[campo.nome]);
        const pai = paiDepoisDaMescla(
          atual,
          origem[campo.nome] as string | null,
          principalId ?? "",
          secundario.id ?? "",
        );
        if (pai !== atual) {
          resultado[campo.nome] = pai;
          preenchidos.add(campo.nome);
        }
        continue;
      }

      if (campo.tipo === "lista") {
        const unida = unirListas(resultado[campo.nome], origem[campo.nome]);
        const antes = unirListas(resultado[campo.nome], []);
        if (unida.length !== antes.length) preenchidos.add(campo.nome);
        resultado[campo.nome] = unida;
        continue;
      }

      if (campo.tipo === "ou") {
        if (resultado[campo.nome] === true) continue;
        if (origem[campo.nome] === true) {
          resultado[campo.nome] = true;
          preenchidos.add(campo.nome);
        }
        continue;
      }

      if (!valorVazio(resultado[campo.nome], campo.tipo)) continue;
      if (valorVazio(origem[campo.nome], campo.tipo)) continue;
      resultado[campo.nome] = origem[campo.nome];
      preenchidos.add(campo.nome);
    }
  }

  return { resultado, preenchidos: [...preenchidos] };
}

export function textoDoValor(valor: unknown, tipo: TipoCampo): string {
  if (valorVazio(valor, tipo) && valor !== false && tipo !== "booleano") {
    if (tipo !== "ou") return "—";
  }
  if (tipo === "ou" || tipo === "booleano") {
    if (valor === true) return "Sim";
    if (valor === false) return "Não";
    return "—";
  }
  if (tipo === "lista") {
    const lista = unirListas(valor, []);
    return lista.length ? lista.join(", ") : "—";
  }
  if (tipo === "dinheiro") {
    const n = Number(valor);
    if (!Number.isFinite(n) || n === 0) return "—";
    return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }
  if (tipo === "json") return valor == null ? "—" : "preenchido";
  if (valor == null || String(valor).trim() === "") return "—";
  return String(valor);
}

export type LinhaPrevia = {
  campo: string;
  rotulo: string;
  principal: string;
  secundarios: string[];
  resultado: string;
  mudou: boolean;
};

export function linhasDaPrevia(
  principal: Record<string, unknown>,
  secundarios: readonly Record<string, unknown>[],
  resultado: Record<string, unknown>,
  campos: Campo[],
): LinhaPrevia[] {
  return campos.map((campo) => {
    const daPrincipal = textoDoValor(principal[campo.nome], campo.tipo);
    const dosSecundarios = secundarios.map((s) => textoDoValor(s[campo.nome], campo.tipo));
    const final = textoDoValor(resultado[campo.nome], campo.tipo);
    return {
      campo: campo.nome,
      rotulo: campo.rotulo,
      principal: daPrincipal,
      secundarios: dosSecundarios,
      resultado: final,
      mudou: final !== daPrincipal,
    };
  });
}

export type LinhaRelacao = {
  tabela: string;
  id: string;
  apontaPara: string;
  /**
   * Outras colunas da chave única, já serializadas.
   * Vazio: várias linhas podem apontar para o mesmo registro.
   */
  chave: string;
};

export type Reapontamento = {
  linhas: LinhaRelacao[];
  movidas: number;
  descartadas: number;
  porTabela: Record<string, number>;
};

/**
 * Linhas do secundário passam a apontar para o principal. Se a chave única
 * já está ocupada (no principal ou por uma linha que acabou de chegar),
 * a linha do secundário sai — o principal não ganha duplicata.
 */
export function reapontarRelacoes(
  linhas: readonly LinhaRelacao[],
  principalId: string,
  secundarioId: string,
): Reapontamento {
  const ocupadas = new Set<string>();
  for (const linha of linhas) {
    if (linha.apontaPara === principalId && linha.chave) {
      ocupadas.add(`${linha.tabela}|${linha.chave}`);
    }
  }
  const saida: LinhaRelacao[] = [];
  let movidas = 0;
  let descartadas = 0;
  const porTabela: Record<string, number> = {};
  for (const linha of linhas) {
    if (linha.apontaPara !== secundarioId) {
      saida.push(linha);
      continue;
    }
    if (linha.chave) {
      const chave = `${linha.tabela}|${linha.chave}`;
      if (ocupadas.has(chave)) {
        descartadas += 1;
        continue;
      }
      ocupadas.add(chave);
    }
    saida.push({ ...linha, apontaPara: principalId });
    movidas += 1;
    porTabela[linha.tabela] = (porTabela[linha.tabela] ?? 0) + 1;
  }
  return { linhas: saida, movidas, descartadas, porTabela };
}

/** O id do RD que continua no principal, e o que vira apelido (se for outro). */
export function planoDoRd(
  principal: string | null | undefined,
  secundario: string | null | undefined,
): { rdNoPrincipal: string | null; alias: string | null } {
  const doPrincipal = limparId(principal);
  const doSecundario = limparId(secundario);
  if (doPrincipal && doSecundario && doPrincipal !== doSecundario) {
    return { rdNoPrincipal: doPrincipal, alias: doSecundario };
  }
  if (doPrincipal) return { rdNoPrincipal: doPrincipal, alias: null };
  if (doSecundario) return { rdNoPrincipal: doSecundario, alias: null };
  return { rdNoPrincipal: null, alias: null };
}

export type RegistroRd = { id: string; absorvidoPor: string | null };

/**
 * O que a sincronização faz com um id do RD.
 * Registro vivo é atualizado. Registro arquivado ou apelido de mescla não
 * é recriado nem reaberto: o id passa a valer o principal.
 */
export function destinoDoRd(opts: {
  rdId: string;
  porRd: ReadonlyMap<string, RegistroRd>;
  alias: ReadonlyMap<string, string>;
}): { acao: "atualizar"; id: string } | { acao: "ignorar"; ficaId: string } | { acao: "criar" } {
  const vivo = opts.porRd.get(opts.rdId);
  if (vivo && !vivo.absorvidoPor) return { acao: "atualizar", id: vivo.id };
  const fica = vivo?.absorvidoPor || opts.alias.get(opts.rdId) || null;
  if (fica) return { acao: "ignorar", ficaId: fica };
  return { acao: "criar" };
}

export function textoDaMescla(p: {
  quem: string;
  quandoTexto: string;
  entidade: Entidade;
  principal: { id: string; nome: string };
  secundario: { id: string; nome: string };
  lado: "principal" | "secundario";
}): string {
  if (p.lado === "secundario") {
    return `Este registro foi arquivado porque ${p.quem} o mesclou em "${p.principal.nome}" (id ${p.principal.id}) em ${p.quandoTexto} (horário de Brasília).`;
  }
  return `${p.quem} mesclou o ${ROTULO[p.entidade]} "${p.secundario.nome}" neste registro em ${p.quandoTexto} (horário de Brasília). O registro que ficou é "${p.principal.nome}" (id ${p.principal.id}). O registro arquivado é "${p.secundario.nome}" (id ${p.secundario.id}).`;
}
