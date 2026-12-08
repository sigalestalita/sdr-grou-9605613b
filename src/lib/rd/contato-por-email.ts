/**
 * Contato do Compass sem id do RD (nasceu de um lead, de um formulário, do
 * WhatsApp) que o RD também tem: a importação do RD adota esse contato pelo
 * e-mail em vez de criar outro igual. Sem isso a empresa fica com dois
 * contatos da mesma pessoa, um "do lead" e um "do RD".
 */
type Contato = { id?: unknown; email?: unknown; rd_contact_id?: unknown; absorvido_por?: unknown };

const chave = (e: unknown) =>
  String(e ?? "")
    .trim()
    .toLowerCase();

/** Índice e-mail → contato, só dos que ainda não têm id do RD nem foram mesclados. O primeiro da lista vence. */
export function indicePorEmail<T extends Contato>(contatos: readonly T[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const c of contatos) {
    if (c.rd_contact_id || c.absorvido_por) continue;
    const k = chave(c.email);
    if (k && k.includes("@") && !out.has(k)) out.set(k, c);
  }
  return out;
}

/** Acha o contato de um dos e-mails e tira do índice, para dois contatos do RD não adotarem o mesmo. */
export function adotarPorEmail<T extends Contato>(
  indice: Map<string, T>,
  emails: readonly unknown[],
): T | null {
  for (const e of emails) {
    const k = chave(e);
    const achado = k ? indice.get(k) : undefined;
    if (achado) {
      for (const [kk, v] of indice) if (v === achado) indice.delete(kk);
      return achado;
    }
  }
  return null;
}
