import { z } from "zod";

/*
 * Avisos internos por WhatsApp (novidades do Compass, resumos para o time),
 * enviados por um número dedicado conectado na Evolution API (VPS da Grou).
 * Só para o time: nunca para lead ou cliente. Configuração em app_settings
 * (chave "avisos_whatsapp"); URL e chave da Evolution nos Secrets
 * EVOLUTION_API_URL / EVOLUTION_API_KEY.
 */

export const CHAVE_AVISOS = "avisos_whatsapp";
export const INSTANCIA_PADRAO = "compass-avisos";

export const DestinatarioSchema = z.object({
  user_id: z.string().uuid(),
  telefone: z.string().trim().min(10).max(20),
  ativo: z.boolean().default(true),
});
export type Destinatario = z.infer<typeof DestinatarioSchema>;

export const ConfigAvisosSchema = z.object({
  instancia: z.string().min(1).max(60).default(INSTANCIA_PADRAO),
  destinatarios: z.array(DestinatarioSchema).max(100).default([]),
});
export type ConfigAvisos = z.infer<typeof ConfigAvisosSchema>;

export function lerConfigAvisos(v: unknown): ConfigAvisos {
  const p = ConfigAvisosSchema.safeParse(v ?? {});
  return p.success ? p.data : { instancia: INSTANCIA_PADRAO, destinatarios: [] };
}

/** Telefone só com dígitos e com o 55 do Brasil (51 99999-9999 → 5551999999999). */
export function normalizarTelefone(t: string): string | null {
  let d = t.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  // Com código de país explícito (+ ou 00), só vale o do Brasil.
  if (/^\s*(\+|00)/.test(t) && !d.startsWith("55")) return null;
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (!/^55\d{10,11}$/.test(d)) return null;
  return d;
}

/** Markdown simples do Compass → formatação do WhatsApp (*negrito*, _itálico_). */
export function paraWhatsapp(texto: string): string {
  return texto
    .replace(/\r\n/g, "\n")
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    .replace(/^#{1,6}\s+(.+)$/gm, "*$1*")
    .replace(/^\s*[-•]\s+/gm, "• ")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1: $2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Quebra textos longos em partes (o WhatsApp corta perto de 4.096 caracteres), por parágrafo. */
export function emPartes(texto: string, limite = 3500): string[] {
  if (texto.length <= limite) return [texto];
  const partes: string[] = [];
  let atual = "";
  for (const bloco of texto.split(/\n\n/)) {
    const junto = atual ? `${atual}\n\n${bloco}` : bloco;
    if (junto.length <= limite) {
      atual = junto;
      continue;
    }
    if (atual) partes.push(atual);
    if (bloco.length <= limite) {
      atual = bloco;
    } else {
      for (let i = 0; i < bloco.length; i += limite) partes.push(bloco.slice(i, i + limite));
      atual = "";
    }
  }
  if (atual) partes.push(atual);
  return partes;
}

/** Quem recebe: os destinatários ativos, filtrados por pessoa e/ou time. */
export function escolherDestinatarios(
  config: ConfigAvisos,
  timesDe: (userId: string) => string[],
  filtro: { userIds?: string[] | null; equipes?: string[] | null },
): Destinatario[] {
  return config.destinatarios.filter(
    (d) =>
      d.ativo &&
      (!filtro.userIds?.length || filtro.userIds.includes(d.user_id)) &&
      (!filtro.equipes?.length || timesDe(d.user_id).some((t) => filtro.equipes!.includes(t))),
  );
}
