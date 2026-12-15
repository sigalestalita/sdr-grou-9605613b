import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { cacheAindaVale, marcaDoCache } from "@/lib/cs/cadencia-cache";

/*
 * Lê o resultado guardado ou calcula e guarda. Só com o cliente de serviço:
 * a tabela `cache_calculos` não tem política de leitura (ninguém lê direto).
 * Qualquer falha do cache cai no cálculo normal — nunca derruba a tela.
 */
export async function comCacheDaCadencia<T>(chave: string, calcular: () => Promise<T>): Promise<T> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabaseAdmin as any;
  let marca: string | null = null;
  try {
    const agora = new Date();
    const [imp, guardado] = await Promise.all([
      db.rpc("cs_cadencia_impressao"),
      db.from("cache_calculos").select("impressao, atualizado_em").eq("chave", chave).maybeSingle(),
    ]);
    if (!imp.error && typeof imp.data === "string") {
      marca = marcaDoCache(imp.data, agora);
      if (cacheAindaVale(guardado.data, marca, agora)) {
        const { data: linha, error } = await db
          .from("cache_calculos")
          .select("impressao, valor")
          .eq("chave", chave)
          .maybeSingle();
        // Confere de novo: outra abertura pode ter regravado entre as duas leituras.
        if (!error && linha?.impressao === marca && linha.valor) return linha.valor as T;
      }
    }
  } catch {
    marca = null;
  }

  const valor = await calcular();
  if (marca) {
    try {
      await db
        .from("cache_calculos")
        .upsert(
          { chave, impressao: marca, valor, atualizado_em: new Date().toISOString() },
          { onConflict: "chave" },
        );
    } catch {
      /* guardar é best-effort */
    }
  }
  return valor;
}
