/**
 * Remetente do e-mail da proposta: o próprio executivo, com o endereço
 * @grougp.com.br dele (domínio verificado no envio). Sem e-mail da Grou no
 * perfil, cai no noreply com o nome dele.
 */
export function remetenteDaProposta(
  perfil: { full_name: string | null; email: string | null } | null,
): string {
  const nome = (perfil?.full_name ?? "").replace(/[<>"]/g, "").trim() || "Grou";
  const email = (perfil?.email ?? "").trim().toLowerCase();
  return /^[^@\s<>]+@grougp\.com\.br$/.test(email)
    ? `${nome} · Grou <${email}>`
    : `${nome} · Grou <noreply@grougp.com.br>`;
}
