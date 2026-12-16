import type { SupabaseClient } from "@supabase/supabase-js";
import { carteiraDoCs } from "./carteira-ativa.server";
import { etapaPelaData, inicioDaEtapa, inicioDaLicenca } from "./etapa-pela-data";

type Ficha = {
  client_uid: string;
  journey_stage: string | null;
  data_inicio_contrato: string | null;
  data_renovacao: string | null;
};

/**
 * Grava em cada ficha ativa a etapa que a data manda (ver etapa-pela-data.ts).
 * Roda todo dia no gancho recalcular-saude: a etapa anda sozinha com o tempo e
 * a lista de clientes, o painel e o SLA leem o mesmo valor que o Kanban mostra.
 * Só toca a ficha cuja etapa mudou, e grava o dia em que a etapa começou pela
 * régua (não o dia do ajuste), para o SLA da etapa contar do dia certo.
 */
export async function atualizarEtapasPelaData(
  supabase: SupabaseClient,
  hoje: string = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10),
) {
  const fichas: Ficha[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("cs_clients")
      .select("client_uid, journey_stage, data_inicio_contrato, data_renovacao")
      .eq("ativo", true)
      .is("mesclado_em", null)
      .order("client_uid")
      .range(de, de + 999);
    if (error) throw new Error(error.message);
    fichas.push(...((data ?? []) as Ficha[]));
    if ((data ?? []).length < 1000) break;
  }
  const { licenca } = await carteiraDoCs(
    supabase,
    fichas.map((f) => f.client_uid),
    hoje,
  );
  // Agrupa por etapa + dia de entrada: no dia a dia são poucas fichas.
  const mudar = new Map<string, { etapa: string; desde: string | null; uids: string[] }>();
  for (const f of fichas) {
    const l = licenca.get(f.client_uid);
    const inicio = inicioDaLicenca({
      expCreditos: l?.expCreditos,
      ultimaVenda: l?.ultimaVenda,
      inicioContrato: f.data_inicio_contrato,
      renovacao: f.data_renovacao,
    })?.inicio;
    const etapa = etapaPelaData(inicio, hoje);
    if (etapa === f.journey_stage) continue;
    const desde = inicioDaEtapa(inicio, etapa);
    const chave = `${etapa}|${desde ?? ""}`;
    const grupo = mudar.get(chave) ?? { etapa, desde, uids: [] };
    grupo.uids.push(f.client_uid);
    mudar.set(chave, grupo);
  }
  let mudaram = 0;
  const porEtapa: Record<string, number> = {};
  const grupos = [...mudar.values()];
  // De 10 em 10 gravações por vez.
  for (let g = 0; g < grupos.length; g += 10) {
    await Promise.all(
      grupos.slice(g, g + 10).map(async ({ etapa, desde, uids }) => {
        for (let i = 0; i < uids.length; i += 200) {
          const lote = uids.slice(i, i + 200);
          // Sem data: a etapa muda, mas a data de entrada fica como estava.
          const patch = desde
            ? { journey_stage: etapa, stage_entered_at: `${desde}T12:00:00Z` }
            : { journey_stage: etapa };
          const { error } = await supabase
            .from("cs_clients")
            .update(patch as never)
            .in("client_uid", lote);
          if (error) throw new Error(error.message);
          mudaram += lote.length;
          porEtapa[etapa] = (porEtapa[etapa] ?? 0) + lote.length;
        }
      }),
    );
  }
  return { fichas: fichas.length, mudaram, porEtapa };
}
