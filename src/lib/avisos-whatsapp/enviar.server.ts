import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { enviarTexto } from "./evolution.server";
import {
  CHAVE_AVISOS,
  emPartes,
  escolherDestinatarios,
  lerConfigAvisos,
  normalizarTelefone,
  paraWhatsapp,
  type ConfigAvisos,
} from "./modelo";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabaseAdmin as any;

export async function lerConfigDoBanco(): Promise<ConfigAvisos> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", CHAVE_AVISOS)
    .maybeSingle();
  return lerConfigAvisos(data?.value);
}

export async function gravarConfig(config: ConfigAvisos) {
  const { error } = await db
    .from("app_settings")
    .upsert(
      { key: CHAVE_AVISOS, value: config, updated_at: new Date().toISOString() },
      { onConflict: "key" },
    );
  if (error) throw new Error(error.message);
}

export type ResultadoDoAviso = {
  enviados: number;
  falhas: Array<{ user_id: string; erro: string }>;
  destinatarios: number;
};

/**
 * Manda um aviso aos destinatários configurados (todos, ou por time/pessoa).
 * Espaça os envios (o número é comum, não da API oficial) e loga em integration_logs.
 */
export async function enviarAviso(opts: {
  texto: string;
  equipes?: string[] | null;
  userIds?: string[] | null;
  origem: string;
  por?: string | null;
}): Promise<ResultadoDoAviso> {
  const config = await lerConfigDoBanco();
  const { data: links } = await db.from("user_teams").select("user_id, team");
  const times = new Map<string, string[]>();
  for (const l of (links ?? []) as Array<{ user_id: string; team: string }>)
    times.set(l.user_id, [...(times.get(l.user_id) ?? []), l.team]);
  const alvo = escolherDestinatarios(config, (id) => times.get(id) ?? [], opts);
  const partes = emPartes(paraWhatsapp(opts.texto));
  const falhas: ResultadoDoAviso["falhas"] = [];
  let enviados = 0;
  for (const [i, d] of alvo.entries()) {
    const numero = normalizarTelefone(d.telefone);
    if (!numero) {
      falhas.push({ user_id: d.user_id, erro: "telefone inválido" });
      continue;
    }
    try {
      for (const p of partes) await enviarTexto(config.instancia, numero, p);
      enviados++;
    } catch (e) {
      falhas.push({ user_id: d.user_id, erro: e instanceof Error ? e.message : String(e) });
    }
    if (i < alvo.length - 1) await new Promise((r) => setTimeout(r, 1500 + Math.random() * 1500));
  }
  await db.from("integration_logs").insert({
    provider: "whatsapp_avisos",
    action: "aviso",
    status: falhas.length === 0 ? "ok" : enviados > 0 ? "partial" : "error",
    detail: {
      origem: opts.origem,
      por: opts.por ?? null,
      equipes: opts.equipes ?? null,
      user_ids: opts.userIds ?? null,
      destinatarios: alvo.length,
      enviados,
      falhas,
      inicio: opts.texto.slice(0, 300),
    },
  });
  return { enviados, falhas, destinatarios: alvo.length };
}
