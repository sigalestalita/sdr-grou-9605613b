import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DIAS_FASE_RENOVACAO } from "@/lib/cs/cadence";

/*
 * Fase de renovação → comercial (regra da Marcela, 02/12/2026). Faltando 60 dias
 * para renovar, o cliente sai do Kanban do CS (computeCadence) e passa para o
 * executivo da conta. Uma vez por cliente e data de renovação:
 *  - avisa o executivo no sino (sem executivo, a gestão);
 *  - se `criar_negocio` estiver ligado, abre o negócio de renovação no funil
 *    configurado (pula se a empresa já tem negócio aberto com "renova" no nome).
 * `criar_negocio` nasce desligado: enquanto o RD existir, o executivo abre a
 * renovação lá e a sincronização traz para o Compass (evita negócio em dobro).
 * Roda no gancho diário recalcular-saude. Na primeira vez só marca quem já está
 * na fase, sem avisar (evita uma enxurrada de avisos de uma vez).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabaseAdmin as any;
const CHAVE_CONFIG = "renovacao_comercial";
const CHAVE_ESTADO = "renovacao_comercial_estado";

export type ConfigRenovacao = { avisar: boolean; criar_negocio: boolean; funil: string };
const PADRAO: ConfigRenovacao = { avisar: true, criar_negocio: false, funil: "up-sell-recompra" };

const hojeIso = () => new Date().toISOString().slice(0, 10);
const somaDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const dataBr = (iso: string) => iso.split("-").reverse().join("/");

export async function lerConfigRenovacao(): Promise<ConfigRenovacao> {
  const { data } = await db
    .from("cs_settings")
    .select("value")
    .eq("key", CHAVE_CONFIG)
    .maybeSingle();
  return { ...PADRAO, ...((data?.value as Partial<ConfigRenovacao>) ?? {}) };
}

export async function passarRenovacoesAoComercial() {
  const cfg = await lerConfigRenovacao();
  const { data: est } = await db
    .from("app_settings")
    .select("value")
    .eq("key", CHAVE_ESTADO)
    .maybeSingle();
  const primeiraVez = !est;
  const feitos: Record<string, string> = {
    ...((est?.value?.feitos as Record<string, string>) ?? {}),
  };

  const hoje = hojeIso();
  const { data: clientes, error } = await db
    .from("cs_clients")
    .select(
      "client_uid, nome_empresa, company_id, data_renovacao, comercial_responsavel_id, aporte_valor",
    )
    .eq("ativo", true)
    .is("mesclado_em", null)
    .gte("data_renovacao", hoje)
    .lte("data_renovacao", somaDias(hoje, DIAS_FASE_RENOVACAO));
  if (error) throw new Error(error.message);

  let avisados = 0;
  let criados = 0;
  let marcados = 0;
  const gestao: string[] = ((await db.rpc("ids_da_gestao")).data ?? []) as string[];
  let funil: { id: string; etapa: string | null } | null = null;
  if (cfg.criar_negocio) {
    const { data: p } = await db.from("pipelines").select("id").eq("slug", cfg.funil).maybeSingle();
    if (p?.id) {
      const { data: st } = await db
        .from("pipeline_stages")
        .select("id")
        .eq("pipeline_id", p.id)
        .eq("kind", "open")
        .order("ordem")
        .limit(1)
        .maybeSingle();
      funil = { id: p.id, etapa: st?.id ?? null };
    }
  }

  for (const c of (clientes ?? []) as Array<{
    client_uid: string;
    nome_empresa: string;
    company_id: string | null;
    data_renovacao: string;
    comercial_responsavel_id: string | null;
    aporte_valor: number | null;
  }>) {
    const chave = `${c.client_uid}:${c.data_renovacao}`;
    if (feitos[chave]) continue;
    feitos[chave] = new Date().toISOString();
    if (primeiraVez) {
      marcados++;
      continue;
    }
    let exec = c.comercial_responsavel_id;
    if (!exec && c.company_id) {
      const { data: emp } = await db
        .from("companies")
        .select("owner_user_id")
        .eq("id", c.company_id)
        .maybeSingle();
      exec = emp?.owner_user_id ?? null;
    }

    let negocio: string | null = null;
    if (cfg.criar_negocio && funil && c.company_id) {
      const { data: aberto } = await db
        .from("deals")
        .select("id")
        .eq("company_id", c.company_id)
        .eq("status", "open")
        .ilike("nome", "%renova%")
        .limit(1)
        .maybeSingle();
      if (!aberto) {
        const { data: novo, error: e2 } = await db
          .from("deals")
          .insert({
            nome: `Renovação ${c.nome_empresa} (${dataBr(c.data_renovacao)})`,
            company_id: c.company_id,
            pipeline_id: funil.id,
            stage_id: funil.etapa,
            status: "open",
            amount: c.aporte_valor ?? 0,
            tipo_venda: "upsell",
            owner_user_id: exec,
            executivo_user_id: exec,
            provenance: { origem: "renovacao_comercial" },
          })
          .select("id")
          .maybeSingle();
        if (!e2 && novo?.id) {
          negocio = novo.id;
          criados++;
        }
      }
    }

    if (cfg.avisar) {
      const para = exec ? [exec] : gestao;
      const linhas = para.map((u) => ({
        user_id: u,
        tipo: "carteira",
        titulo: `Renovação chegando: ${c.nome_empresa}`.slice(0, 200),
        corpo: (
          `Renova em ${dataBr(c.data_renovacao)}. A partir de agora a renovação é do comercial ` +
          (negocio
            ? "(negócio de renovação aberto no Compass)."
            : "(abra o negócio de renovação).") +
          (exec ? "" : " A conta está sem executivo: defina quem conduz.")
        ).slice(0, 2000),
        link: negocio ? `/negocio/${negocio}` : `/empresas/${c.client_uid}`,
        ...(negocio ? { deal_id: negocio } : {}),
      }));
      if (linhas.length) {
        await db.from("notificacoes").insert(linhas);
        avisados++;
      }
    }
  }

  // Guarda só as chaves de renovações ainda futuras ou recentes.
  const limite = somaDias(hoje, -120);
  for (const k of Object.keys(feitos)) if ((k.split(":")[1] ?? "") < limite) delete feitos[k];
  await db
    .from("app_settings")
    .upsert(
      { key: CHAVE_ESTADO, value: { feitos }, updated_at: new Date().toISOString() },
      { onConflict: "key" },
    );

  const r = { primeiraVez, avisados, criados, marcados, naFase: (clientes ?? []).length };
  await db.from("integration_logs").insert({
    provider: "compass",
    action: "renovacao_comercial",
    status: "ok",
    detail: { ...r, config: cfg },
  });
  return r;
}
