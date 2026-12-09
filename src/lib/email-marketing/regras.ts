import { z } from "zod";
import { IDS_CAMPOS, IDS_OPERADORES } from "./campos";

const CondicoesSchema = z
  .array(
    z.object({
      campo: z.enum(IDS_CAMPOS),
      operador: z.enum(IDS_OPERADORES),
      valor: z.string().max(2000).default(""),
    }),
  )
  .max(20);

const EmpresasSchema = z
  .array(z.object({ id: z.string().uuid(), nome: z.string().max(200) }))
  .max(500);

/**
 * Um grupo (OU): as mesmas regras das caixas mais as condições por campo.
 * No banco, cada grupo é somado às regras de fora (ver email_segmento_base).
 */
const GrupoSchema = z.object({
  origens: z.array(z.string()).optional(),
  tipos: z.array(z.string()).optional(),
  etapas: z.array(z.string()).optional(),
  prioridades: z.array(z.string()).optional(),
  responsaveis: z.array(z.string().uuid()).optional(),
  carteiras: z.array(z.string().uuid()).optional(),
  sinaleiras: z.array(z.string()).optional(),
  cliente: z.enum(["", "sim", "nao"]).optional(),
  campanha_contem: z.string().max(120).optional(),
  conversao_contem: z.string().max(120).optional(),
  email_contem: z.string().max(120).optional(),
  converteu_desde: z.string().max(10).optional(),
  criado_desde: z.string().max(10).optional(),
  criado_ate: z.string().max(10).optional(),
  empresas: EmpresasSchema.optional(),
  condicoes: CondicoesSchema.default([]),
});
export type Grupo = z.infer<typeof GrupoSchema>;

export const RegrasSchema = z.object({
  base: z.enum(["todos", "kanban", "marketing"]).default("todos"),
  origens: z.array(z.string()).default([]),
  tipos: z.array(z.string()).default([]),
  etapas: z.array(z.string()).default([]),
  prioridades: z.array(z.string()).default([]),
  responsaveis: z.array(z.string().uuid()).default([]),
  /** Carteira do executivo: empresas dele (carteira de CS ou dono no RD). */
  carteiras: z.array(z.string().uuid()).default([]),
  /** Segmentação por lista subida: o id da própria segmentação (ignora as outras regras). */
  lista: z.string().uuid().nullable().default(null),
  sinaleiras: z.array(z.string()).default([]),
  cliente: z.enum(["", "sim", "nao"]).default(""),
  campanha_contem: z.string().max(120).default(""),
  conversao_contem: z.string().max(120).default(""),
  email_contem: z.string().max(120).default(""),
  converteu_desde: z.string().max(10).default(""),
  criado_desde: z.string().max(10).default(""),
  criado_ate: z.string().max(10).default(""),
  /** Empresas escolhidas: só leads dessas empresas. */
  empresas: EmpresasSchema.default([]),
  /** Tirar da lista (valem por cima de todas as outras regras; ver email_segmento_leads). */
  excluir_empresas: z
    .array(z.object({ id: z.string().uuid(), nome: z.string().max(200) }))
    .max(500)
    .default([]),
  /** Empresa cujo nome contém o texto (ex.: "sicredi" pega todas as cooperativas). */
  excluir_nomes: z.array(z.string().trim().min(2).max(80)).max(30).default([]),
  /** E-mail exato ou domínio ("@sicredi.com.br" / "sicredi.com.br"). */
  excluir_emails: z.array(z.string().trim().min(3).max(160)).max(2000).default([]),
  /** Quem está nestas segmentações salvas. */
  excluir_segmentos: z.array(z.string().uuid()).max(20).default([]),
  /** Condições sobre campos do lead, do contato e da empresa (todas valem). */
  condicoes: CondicoesSchema.default([]),
  /**
   * Grupos ligados por OU (como no RD): entra quem cumpre todas as condições
   * de pelo menos um grupo. Com grupos, `condicoes` é ignorado (ver
   * public.email_segmento_base). Vazio = vale `condicoes`.
   */
  grupos: z.array(GrupoSchema).max(10).default([]),
});
export type Regras = z.infer<typeof RegrasSchema>;

/** Regras das caixas que também podem ir dentro de um grupo. */
export const CHAVES_DO_GRUPO = [
  "cliente",
  "etapas",
  "origens",
  "tipos",
  "prioridades",
  "carteiras",
  "responsaveis",
  "sinaleiras",
  "empresas",
  "campanha_contem",
  "conversao_contem",
  "converteu_desde",
  "email_contem",
  "criado_desde",
  "criado_ate",
] as const;
export type ChaveDoGrupo = (typeof CHAVES_DO_GRUPO)[number];

const temValor = (v: unknown) => (Array.isArray(v) ? v.length > 0 : v != null && v !== "");

/** Só o que o grupo usa: caixas preenchidas e condições. */
export function limparGrupo(g: Grupo): Grupo {
  const out: Grupo = { condicoes: g.condicoes ?? [] };
  for (const k of CHAVES_DO_GRUPO) if (temValor(g[k])) (out as Record<string, unknown>)[k] = g[k];
  return out;
}
export const grupoVazio = (g: Grupo) =>
  (g.condicoes ?? []).length === 0 && CHAVES_DO_GRUPO.every((k) => !temValor(g[k]));

/**
 * Os grupos como a tela mostra. Sem grupos salvos, as regras de fora são o
 * grupo 1. Com grupos, uma caixa marcada fora deles vale para todos (E), então
 * entra em cada grupo que não a tenha.
 */
export function gruposDasRegras(r: Regras): Grupo[] {
  const fora = limparGrupo({ ...r, condicoes: r.condicoes ?? [] });
  const salvos = (r.grupos ?? []).map(limparGrupo);
  if (salvos.length === 0) return [fora];
  const comuns = Object.fromEntries(
    CHAVES_DO_GRUPO.filter((k) => temValor(fora[k])).map((k) => [k, fora[k]]),
  );
  return salvos.map((g) => ({
    ...comuns,
    ...g,
    condicoes: [...(fora.condicoes ?? []), ...(g.condicoes ?? [])],
  }));
}

/** Regras sem nenhuma caixa nem condição (base e "tirar da lista" ficam). */
function semFiltros(r: Regras): Regras {
  return {
    ...r,
    origens: [],
    tipos: [],
    etapas: [],
    prioridades: [],
    responsaveis: [],
    carteiras: [],
    sinaleiras: [],
    cliente: "",
    campanha_contem: "",
    conversao_contem: "",
    email_contem: "",
    converteu_desde: "",
    criado_desde: "",
    criado_ate: "",
    empresas: [],
    condicoes: [],
    grupos: [],
  };
}

/**
 * Grava os grupos da tela nas regras. Um grupo só fica nas regras de fora,
 * como sempre foi (quem lê as regras sem conhecer grupos segue igual); dois
 * ou mais vão para `grupos`. Grupo vazio é descartado: deixaria todo mundo entrar.
 */
export function regrasComGrupos(r: Regras, grupos: Grupo[]): Regras {
  const cheios = grupos.map(limparGrupo).filter((g) => !grupoVazio(g));
  const base = semFiltros(r);
  if (cheios.length === 0) return base;
  if (cheios.length === 1) return { ...base, ...cheios[0] } as Regras;
  return { ...base, grupos: cheios };
}
