import { z } from "zod";
import { IDS_CAMPOS, IDS_OPERADORES } from "./campos";

const CondicoesSchema = z
  .array(
    z.object({
      campo: z.enum(IDS_CAMPOS),
      operador: z.enum(IDS_OPERADORES),
      valor: z.string().max(200).default(""),
    }),
  )
  .max(20);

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
  empresas: z
    .array(z.object({ id: z.string().uuid(), nome: z.string().max(200) }))
    .max(500)
    .default([]),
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
  grupos: z
    .array(z.object({ condicoes: CondicoesSchema.default([]) }))
    .max(10)
    .default([]),
});
export type Regras = z.infer<typeof RegrasSchema>;

type Condicoes = Regras["condicoes"];

/** Os grupos como a tela mostra: sem grupos salvos, as condições são o grupo 1. */
export function gruposDasRegras(r: Pick<Regras, "condicoes" | "grupos">): Condicoes[] {
  const g = (r.grupos ?? []).map((x) => x.condicoes ?? []);
  return g.length > 0 ? g : [r.condicoes ?? []];
}

/**
 * Grava os grupos da tela nas regras. Um grupo só continua em `condicoes`
 * (segmentações antigas e quem lê as regras sem conhecer grupos seguem iguais);
 * dois ou mais vão para `grupos`. Grupo vazio é descartado: ele deixaria
 * todo mundo entrar.
 */
export function regrasComGrupos(grupos: Condicoes[]): Pick<Regras, "condicoes" | "grupos"> {
  const cheios = grupos.filter((g) => g.length > 0);
  if (cheios.length <= 1) return { condicoes: cheios[0] ?? [], grupos: [] };
  return { condicoes: [], grupos: cheios.map((condicoes) => ({ condicoes })) };
}
