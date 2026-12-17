/*
 * Troca de responsável na ficha. A lista de campos é fechada: `owner_original`,
 * `sdr_original`, `cs_owner_original` e `rd_owner` não entram — são o nome que
 * veio do RD e a releitura continua dona deles.
 *
 * Quem tem coluna `provenance` recebe `provenance.<campo> = 'manual'` para a
 * releitura (`applyWithProvenance`) não desfazer a troca.
 */

export const ENTIDADES_RESPONSAVEL = ["negocio", "empresa", "contato", "lead", "cliente"] as const;
export type EntidadeResponsavel = (typeof ENTIDADES_RESPONSAVEL)[number];

export const CAMPOS_RESPONSAVEL: Record<EntidadeResponsavel, readonly string[]> = {
  negocio: ["owner_user_id", "executivo_user_id", "sdr_user_id"],
  empresa: ["owner_user_id", "sdr_user_id"],
  contato: ["owner_user_id", "sdr_user_id"],
  lead: ["assigned_to", "executivo_id"],
  cliente: ["cs_responsavel_id", "comercial_responsavel_id"],
};

/** Essas entidades guardam provenance e a releitura respeita 'manual'. Lead não tem a coluna. */
export const ENTIDADE_TEM_PROVENANCE: Record<EntidadeResponsavel, boolean> = {
  negocio: true,
  empresa: true,
  contato: true,
  lead: false,
  cliente: true,
};

export const ROTULO_CAMPO: Record<string, string> = {
  owner_user_id: "Dono",
  executivo_user_id: "Executivo",
  sdr_user_id: "SDR",
  assigned_to: "Responsável",
  executivo_id: "Executivo",
  cs_responsavel_id: "CS",
  comercial_responsavel_id: "Executivo",
};

const PROIBIDOS = ["owner_original", "sdr_original", "cs_owner_original", "rd_owner"];

export function campoPermitido(entidade: EntidadeResponsavel, campo: string): boolean {
  if (PROIBIDOS.includes(campo)) return false;
  return CAMPOS_RESPONSAVEL[entidade].includes(campo);
}

/**
 * Rótulo do select. Sem usuário no Compass e com nome no RD: "Sem usuário no
 * Compass". Sem os dois: o vazio do campo ("Sem responsável", "Sem SDR"…).
 */
export function rotuloResponsavel(opts: {
  userId: string | null | undefined;
  nome?: string | null;
  rd?: string | null;
  vazio?: string;
}): { principal: string; rd: string } {
  const rd = opts.rd?.trim() ?? "";
  const temRd = rd.length > 0 && !/^sem dono$/i.test(rd);
  let principal: string;
  if (opts.userId) principal = opts.nome?.trim() || "—";
  else if (temRd) principal = "Sem usuário no Compass";
  else principal = opts.vazio ?? "Sem responsável";
  return { principal, rd: `No RD: ${rd || "sem dono"}` };
}

/**
 * Executivo e SDR no card do negócio. O RD só tem um dono por negócio, então
 * "No RD: fulano" embaixo de Executivo e SDR repetia o dono e fazia parecer
 * que a pessoa não tinha usuário. Sem executivo próprio, o Compass conta o
 * dono (`responsavelDoNegocio`); a tela agora mostra isso.
 */
export function rotuloDoNegocio(
  campo: "owner_user_id" | "executivo_user_id" | "sdr_user_id",
  opts: {
    userId: string | null | undefined;
    ownerUserId: string | null | undefined;
    ownerNome?: string | null;
    rd?: string | null;
  },
): { vazio: string; rd: string | null; nota?: string } {
  if (campo === "owner_user_id") return { vazio: "Sem dono", rd: opts.rd ?? null };
  if (campo === "sdr_user_id") return { vazio: "Sem SDR", rd: null, nota: "" };
  if (!opts.userId && opts.ownerUserId) {
    const nome = opts.ownerNome?.trim() || "Dono";
    return { vazio: `${nome} (dono)`, rd: null, nota: "Sem executivo próprio: vale o dono" };
  }
  return { vazio: "Sem executivo", rd: null, nota: "" };
}
