/**
 * O que a sinaleira pode gravar em tipo_lead e data_renovacao.
 *
 * A edição na ficha (sessão de usuário) marca provenance[campo] = 'manual'
 * no gatilho cs_clients_mark_manual. A sinaleira roda com a chave de serviço
 * (auth.uid() nulo), então o gatilho não a segura: sem este filtro ela
 * regrava os dois campos sempre que a planilha tem valor.
 *
 * O tipo quase nunca tem marca. Ele entra no INSERT (importação, RD ou a
 * própria planilha) e o gatilho só observa UPDATE. Consultoria e pessoa
 * física já classificadas no Compass não podem voltar a 'empresa' só porque
 * a coluna "Tipo de conta" da planilha diz CreditsPlan.
 *
 * A data de renovação segue a planilha quando o campo está vazio ou quando
 * a própria planilha já é a origem (provenance 'planilha'). Uma data que o
 * Compass já tem e que a planilha ainda não assumiu — marca 'manual', 'rd'
 * ou nenhuma, e valor diferente — fica como está. Foi o caso de fichas
 * mescladas cuja data do contrato não é a "Data de expiração dos créditos".
 */

export type FichaNaSinaleira = {
  tipo_lead?: string | null;
  data_renovacao?: string | null;
  provenance?: unknown;
};

export type PropostaDaPlanilha = {
  tipo_lead?: string | null;
  data_renovacao?: string | null;
};

export type PatchDaSinaleira = {
  tipo_lead?: string;
  data_renovacao?: string;
  provenance?: Record<string, unknown>;
};

/** "CreditsPlan" → empresa; qualquer texto com "consultoria" → consultoria. */
export function tipoLeadDaPlanilha(raw: unknown): "consultoria" | "empresa" | null {
  const v = String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (!v) return null;
  return /consultoria/.test(v) ? "consultoria" : "empresa";
}

function marca(provenance: Record<string, unknown>, campo: string): string | null {
  const v = provenance[campo];
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t || null;
}

function objetoProvenance(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return { ...(v as Record<string, unknown>) };
}

function dataIso(v: unknown): string | null {
  if (v == null || v === "") return null;
  const m = String(v).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

/** Tipos que o Compass classificou e a planilha de créditos não redefine. */
const TIPO_PROTEGIDO = new Set(["consultoria", "pessoa_fisica"]);

/**
 * Devolve só o que a planilha pode gravar. provenance volta inteira (as outras
 * marcas preservadas) quando a origem de um destes campos passa a ser 'planilha'.
 */
export function camposDaSinaleira(
  atual: FichaNaSinaleira | null | undefined,
  proposta: PropostaDaPlanilha,
  hoje: string = new Date().toISOString().slice(0, 10),
): PatchDaSinaleira {
  const prov = objetoProvenance(atual?.provenance);
  let mudouProv = false;
  const out: PatchDaSinaleira = {};

  const tipo = tipoLeadDaPlanilha(proposta.tipo_lead);
  if (tipo) {
    const origem = marca(prov, "tipo_lead");
    const atualTipo = atual?.tipo_lead ?? null;
    const manual = origem === "manual";
    const classificado = !!atualTipo && TIPO_PROTEGIDO.has(atualTipo) && tipo !== atualTipo;
    if (!manual && !classificado && atualTipo !== tipo) {
      out.tipo_lead = tipo;
      prov.tipo_lead = "planilha";
      mudouProv = true;
    }
  }

  const novaData = dataIso(proposta.data_renovacao);
  if (novaData) {
    const origem = marca(prov, "data_renovacao");
    const atualData = dataIso(atual?.data_renovacao);
    if (origem === "manual") {
      // edição da ficha: a planilha não reverte
    } else if (!atualData) {
      out.data_renovacao = novaData;
      prov.data_renovacao = "planilha";
      mudouProv = true;
    } else if (atualData === novaData) {
      // a planilha confirma a data que já está na ficha e passa a ser a origem
      if (origem !== "planilha" && origem !== "manual") {
        prov.data_renovacao = "planilha";
        mudouProv = true;
      }
    } else if (origem === "planilha") {
      out.data_renovacao = novaData;
    } else if (atualData < hoje && novaData > atualData) {
      // A data do Compass (rd/sem marca) já venceu e a planilha mostra uma
      // renovação mais nova: vale a planilha. Ex.: 136 consultorias com
      // 15/12/2025 vindo do RD enquanto a sinaleira já mostrava 2026/2027.
      out.data_renovacao = novaData;
      prov.data_renovacao = "planilha";
      mudouProv = true;
    }
    // data diferente e ainda vigente, origem rd/vazia/outra: mantém a do Compass
  }

  if (mudouProv) out.provenance = prov;
  return out;
}
