import type { SupabaseClient } from "@supabase/supabase-js";
import { dataDaPlanilha } from "./sinaleira-painel";

/** Ciclo de vida da empresa que tira a ficha do CS da carteira de atendimento. */
export const CICLOS_FORA_DA_CARTEIRA = ["inativo", "lead", "oportunidade"] as const;

export function cicloForaDaCarteira(ciclo: string | null | undefined): boolean {
  return (CICLOS_FORA_DA_CARTEIRA as readonly string[]).includes(String(ciclo ?? ""));
}

/**
 * Renovação vencida e não renovada: a expiração dos créditos na leitura mais
 * recente da Sinaleira daquele cliente já passou. Se a base foi renovada, a
 * data da leitura nova muda para frente e o cliente volta. Sem data (Sicredi,
 * ilimitado, sem Sinaleira): não conta como vencida.
 */
export function renovacaoVencida(
  leituras: Array<{ week_start: string; exp: string | null }>,
  hoje: string,
): boolean {
  const ultima = [...leituras]
    .filter((l) => dataDaPlanilha(l.exp))
    .sort((a, b) => b.week_start.localeCompare(a.week_start))[0];
  const exp = ultima ? dataDaPlanilha(ultima.exp) : null;
  return Boolean(exp && exp < hoje);
}

function hojeEmSaoPaulo(): string {
  return new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
}

/**
 * Códigos de cliente (uid) que não são carteira ativa do CS (regra da Talita,
 * 07/12/2026): empresa "inativo" no RD e/ou renovação vencida e não renovada
 * pela data da Sinaleira; lead/oportunidade também ficam de fora. A ficha do
 * CS pode seguir ativa por engano; o Kanban e a agenda da semana ignoram essas.
 */
export async function empresasForaDaCarteira(
  supabase: SupabaseClient,
  uids: string[],
  hoje: string = hojeEmSaoPaulo(),
): Promise<Set<string>> {
  const fora = new Set<string>();
  const cliente = new Set<string>();
  // Marcada à mão como cliente (selo do ciclo de vida): fica, mesmo com a
  // Sinaleira ainda sem a data da renovação nova.
  const manual = new Set<string>();
  const leituras = new Map<string, Array<{ week_start: string; exp: string | null }>>();
  const unicos = [...new Set(uids.filter(Boolean))];
  for (let i = 0; i < unicos.length; i += 200) {
    const lote = unicos.slice(i, i + 200);
    // Leituras da Sinaleira em lotes de 40 clientes: a API devolve até 1000 linhas.
    const [emp, ...sins] = await Promise.all([
      supabase
        .from("companies")
        .select("uid, lifecycle, lifecycle_manual")
        .in("uid", lote)
        .is("absorvido_por", null),
      ...[0, 40, 80, 120, 160].map((j) =>
        lote.length > j
          ? supabase
              .from("cs_signal_snapshots")
              .select("client_uid, week_start, exp:metadata->>data_expiracao_creditos")
              .in("client_uid", lote.slice(j, j + 40))
              .order("week_start", { ascending: false })
              .range(0, 999)
          : Promise.resolve({ data: [], error: null }),
      ),
    ]);
    if (emp.error) throw new Error(emp.error.message);
    const sin = { data: sins.flatMap((r) => (r.data ?? []) as unknown[]) };
    for (const r of sins) if (r.error) throw new Error(r.error.message);
    for (const r of (emp.data ?? []) as Array<{
      uid: string | null;
      lifecycle: string | null;
      lifecycle_manual: string | null;
    }>) {
      if (!r.uid) continue;
      if (r.lifecycle_manual === "cliente") manual.add(r.uid);
      if (cicloForaDaCarteira(r.lifecycle)) fora.add(r.uid);
      else cliente.add(r.uid);
    }
    for (const s of (sin.data ?? []) as unknown as Array<{
      client_uid: string;
      week_start: string;
      exp: string | null;
    }>) {
      const lista = leituras.get(s.client_uid) ?? [];
      lista.push({ week_start: s.week_start, exp: s.exp });
      leituras.set(s.client_uid, lista);
    }
  }
  // Mesmo código em mais de uma empresa: basta uma ser cliente.
  for (const uid of cliente) fora.delete(uid);
  for (const [uid, lista] of leituras) if (renovacaoVencida(lista, hoje)) fora.add(uid);
  for (const uid of manual) fora.delete(uid);
  return fora;
}
