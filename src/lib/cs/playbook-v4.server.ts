import type { SupabaseClient } from "@supabase/supabase-js";

/*
 * Leva o Playbook CS v4 (Sales Coach) para o Playbook do CRM, uma vez só:
 * acrescenta os blocos do v4 e desliga os blocos antigos que o contradizem
 * (cadência de amarelo e verde, condução de amarelo e verde, masterclasses e
 * funcionalidades). Decisão da Talita em 04/12/2026: onde os dois divergem,
 * vale o v4. Os blocos desligados continuam no banco (ativo = false).
 */
const CHAVE = "cs_playbook_v4_importado";

const SUBSTITUIDOS = [
  "Cadência AMARELO — intervalos, tendências e o que fazer",
  "Cadência VERDE — intervalos, tendências e o que fazer",
  "Como conduzir o contato com cliente VERDE",
  "Como conduzir o contato com cliente AMARELO",
  "Masterclasses — quando oferecer por cor e momento",
  "Funcionalidades da plataforma — quando e para quem oferecer",
];

const DISTRIBUICAO_ANTIGA =
  /## Distribuição nos dias úteis\nContatos vermelhos têm prioridade \*\*segunda e terça\*\*[^\n]*/;
const DISTRIBUICAO_V4 =
  "## Distribuição nos dias úteis\nOs gatilhos da semana são distribuídos ao longo dos 5 dias úteis para evitar pico de volume em um único dia (Playbook v4).";

export async function importarPlaybookV4SeFaltar(db: SupabaseClient): Promise<boolean> {
  const { data: feito } = await db
    .from("app_settings")
    .select("key")
    .eq("key", CHAVE)
    .maybeSingle();
  if (feito) return false;
  const { BLOCOS_PLAYBOOK_V4 } = await import("./playbook-v4.gerado");
  const { data: existentes } = await db.from("cs_playbook_blocks").select("titulo");
  const ja = new Set(((existentes ?? []) as Array<{ titulo: string }>).map((b) => b.titulo));
  const novos = BLOCOS_PLAYBOOK_V4.filter((b) => !ja.has(b.titulo)).map((b) => ({
    tipo: b.tipo,
    titulo: b.titulo,
    corpo: b.corpo,
    cor: "geral",
    ordem: b.ordem,
    ativo: true,
  }));
  if (novos.length) {
    const { error } = await db.from("cs_playbook_blocks").insert(novos);
    if (error) throw new Error(error.message);
  }
  await db.from("cs_playbook_blocks").update({ ativo: false }).in("titulo", SUBSTITUIDOS);
  const { data: vermelho } = await db
    .from("cs_playbook_blocks")
    .select("id, corpo")
    .eq("titulo", "Cadência VERMELHO — intervalos, tendências e o que fazer")
    .maybeSingle();
  if (vermelho && DISTRIBUICAO_ANTIGA.test(String(vermelho.corpo))) {
    await db
      .from("cs_playbook_blocks")
      .update({ corpo: String(vermelho.corpo).replace(DISTRIBUICAO_ANTIGA, DISTRIBUICAO_V4) })
      .eq("id", vermelho.id);
  }
  await db
    .from("app_settings")
    .upsert(
      { key: CHAVE, value: { em: new Date().toISOString(), blocos: novos.length } },
      { onConflict: "key" },
    );
  return true;
}
