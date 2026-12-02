/*
 * Executivo da conta nos e-mails de campanha: {{executivo}}, {{executivo_primeiro_nome}},
 * {{executivo_whatsapp}} e {{executivo_email}}. Quem é o executivo: o comercial responsável
 * no CS (cliente ativo); senão o dono da empresa; senão o dono no RD. Só vale quem tem
 * WhatsApp cadastrado em app_settings.executivos_contato; os outros contatos ficam com o
 * padrão escrito no e-mail ({{executivo_whatsapp|5551...}}) e com o "responder para" da campanha.
 */
export const VARIAVEIS_EXECUTIVO = [
  "executivo",
  "executivo_primeiro_nome",
  "executivo_whatsapp",
  "executivo_email",
] as const;

export const usaExecutivo = (...textos: (string | null | undefined)[]) =>
  textos.some((t) => /\{\{\s*executivo/i.test(t ?? ""));

export type ContatoExecutivo = { whatsapp: string };
export type Executivo = { id: string; nome: string; email: string | null; whatsapp: string };

/** Só dígitos, com 55 na frente. */
export function whatsappNormalizado(n: string): string | null {
  const d = n.replace(/\D/g, "");
  if (d.length < 10) return null;
  return d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
}

/** Primeiro executivo da ordem (CS, dono da empresa, dono no RD) que tem WhatsApp cadastrado. */
export function escolherExecutivo(
  candidatos: (string | null | undefined)[],
  cadastrados: Map<string, Executivo>,
): Executivo | null {
  for (const id of candidatos) if (id && cadastrados.has(id)) return cadastrados.get(id)!;
  return null;
}

export function variaveisDoExecutivo(e: Executivo | null): Record<string, string> {
  if (!e) return {};
  return {
    executivo: e.nome,
    executivo_primeiro_nome: e.nome.trim().split(/\s+/)[0] ?? "",
    executivo_whatsapp: e.whatsapp,
    executivo_email: e.email ?? "",
  };
}
