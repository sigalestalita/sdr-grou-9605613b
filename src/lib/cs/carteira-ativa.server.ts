import type { SupabaseClient } from "@supabase/supabase-js";

/** Ciclo de vida da empresa que tira a ficha do CS da carteira de atendimento. */
export const CICLOS_FORA_DA_CARTEIRA = ["inativo", "lead", "oportunidade"] as const;

export function cicloForaDaCarteira(ciclo: string | null | undefined): boolean {
  return (CICLOS_FORA_DA_CARTEIRA as readonly string[]).includes(String(ciclo ?? ""));
}

/**
 * Códigos de cliente (uid) cuja empresa não é cliente hoje: base não renovada
 * (inativo no RD) ou ainda lead/oportunidade. A ficha do CS pode seguir ativa
 * por engano; o Kanban e a agenda da semana ignoram essas empresas.
 */
export async function empresasForaDaCarteira(
  supabase: SupabaseClient,
  uids: string[],
): Promise<Set<string>> {
  const fora = new Set<string>();
  const cliente = new Set<string>();
  const unicos = [...new Set(uids.filter(Boolean))];
  for (let i = 0; i < unicos.length; i += 200) {
    const lote = unicos.slice(i, i + 200);
    const { data, error } = await supabase
      .from("companies")
      .select("uid, lifecycle")
      .in("uid", lote)
      .is("absorvido_por", null);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as Array<{ uid: string | null; lifecycle: string | null }>) {
      if (!r.uid) continue;
      if (cicloForaDaCarteira(r.lifecycle)) fora.add(r.uid);
      else cliente.add(r.uid);
    }
  }
  // Mesmo código em mais de uma empresa: basta uma ser cliente.
  for (const uid of cliente) fora.delete(uid);
  return fora;
}
