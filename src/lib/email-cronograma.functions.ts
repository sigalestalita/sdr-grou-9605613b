import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { PlanoSchema } from "@/lib/marketing/modelo";
import {
  dicasDeDisparo,
  diaSP,
  disparosPorSemana,
  frequenciaPorContato,
  LIMITES,
  metricasPorSemana,
  resumoDasBases,
  somarDias,
  taxas,
  type Disparo,
  type EnvioLeve,
} from "@/lib/email-marketing/cronograma";

/*
 * Cronograma do e-mail marketing (aba "Cronograma"): cada disparo — campanha
 * enviada/agendada, peça de e-mail planejada no gerador ainda não publicada e
 * automação que mandou e-mail no dia — com as métricas de cansaço da base.
 * Só leitura, com a sessão de quem abre (RLS).
 */

type Linha = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const de = (db: SupabaseClient, tabela: string) => (db as any).from(tabela);

const JANELA_DIAS = 56;
const LIMITE_LINHAS = 150_000;

async function enviosRecentes(db: SupabaseClient, desde: string): Promise<EnvioLeve[]> {
  const { count, error } = await de(db, "email_envios")
    .select("id", { count: "exact", head: true })
    .gte("created_at", desde);
  if (error) throw new Error(error.message);
  const total = Math.min(count ?? 0, LIMITE_LINHAS);
  const paginas = Math.ceil(total / 1000);
  const saida: EnvioLeve[] = [];
  for (let p = 0; p < paginas; p += 6) {
    const lotes = await Promise.all(
      Array.from({ length: Math.min(6, paginas - p) }, (_, i) =>
        de(db, "email_envios")
          .select(
            "email,status,enviado_em,created_at,campanha_id,automacao_id,aberto_em,clicado_em,descadastrou_em",
          )
          .gte("created_at", desde)
          .order("id")
          .range((p + i) * 1000, (p + i) * 1000 + 999),
      ),
    );
    for (const r of lotes as Array<{ data: Linha[] | null; error: { message: string } | null }>) {
      if (r.error) throw new Error(r.error.message);
      for (const e of r.data ?? [])
        saida.push({
          email: String(e.email ?? "")
            .trim()
            .toLowerCase(),
          dia: diaSP(String(e.enviado_em ?? e.created_at)),
          campanha_id: (e.campanha_id as string) ?? null,
          automacao_id: (e.automacao_id as string) ?? null,
          status: String(e.status),
          aberto: !!e.aberto_em,
          clicado: !!e.clicado_em,
          descadastrou: !!e.descadastrou_em,
        });
    }
  }
  return saida;
}

async function emailsDaRegra(db: SupabaseClient, regras: unknown): Promise<string[] | null> {
  const emails: string[] = [];
  for (let i = 0; i < 100; i++) {
    const { data, error } = await db
      .rpc("email_segmento_leads", { regras: regras as Json, limite: 100000 })
      .range(i * 1000, i * 1000 + 999);
    if (error) return null;
    emails.push(
      ...((data ?? []) as Array<{ email: string }>).map((x) => x.email.trim().toLowerCase()),
    );
    if (((data ?? []) as unknown[]).length < 1000) return [...new Set(emails)];
  }
  return null;
}

export const cronogramaDeEmails = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({}).optional().parse(d))
  .handler(async ({ context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const hoje = diaSP(new Date().toISOString());
    const desde = new Date(Date.now() - JANELA_DIAS * 86400000).toISOString();
    const [campanhasR, segmentosR, automacoesR, planosR, limiteR, envios] = await Promise.all([
      de(db, "email_campanhas")
        .select(
          "id,nome,assunto,status,segmento_id,origem_campanha_id,agendada_para,iniciada_em,concluida_em,destinatarios,plano_id",
        )
        .neq("status", "rascunho")
        .neq("status", "cancelada")
        .order("updated_at", { ascending: false })
        .limit(2000),
      de(db, "email_segmentos").select("id,nome,regras"),
      de(db, "automacoes").select("id,nome"),
      de(db, "mkt_planos")
        .select("id,nome,status,plano,criados")
        .in("status", ["rascunho", "em_revisao", "aprovado_solicitantes", "aprovado", "publicado"]),
      de(db, "app_settings").select("value").eq("key", "email_limite_diario").maybeSingle(),
      enviosRecentes(db, desde),
    ]);
    for (const r of [campanhasR, segmentosR, automacoesR, planosR])
      if (r.error) throw new Error(r.error.message);
    const campanhas = (campanhasR.data ?? []) as Linha[];
    const segmentos = new Map(((segmentosR.data ?? []) as Linha[]).map((s) => [String(s.id), s]));
    const nomesAutomacao = new Map(
      ((automacoesR.data ?? []) as Linha[]).map((a) => [String(a.id), String(a.nome)]),
    );
    const v = Number((limiteR.data as { value?: { valor?: number } } | null)?.value?.valor);
    const limiteDiario = Number.isFinite(v) && v > 0 ? v : null;

    // Base de cada campanha: a segmentação; reengajamento herda a da origem.
    const porId = new Map(campanhas.map((c) => [String(c.id), c]));
    const baseDe = (c: Linha, n = 0): Disparo["base"] => {
      if (c.segmento_id) {
        const s = segmentos.get(String(c.segmento_id));
        return { id: String(c.segmento_id), nome: s ? String(s.nome) : "Segmentação" };
      }
      const origem = c.origem_campanha_id ? porId.get(String(c.origem_campanha_id)) : null;
      return origem && n < 5 ? baseDe(origem, n + 1) : null;
    };
    const enviadosPorCampanha = new Map<string, number>();
    for (const e of envios)
      if (e.campanha_id && e.status === "enviado")
        enviadosPorCampanha.set(e.campanha_id, (enviadosPorCampanha.get(e.campanha_id) ?? 0) + 1);

    const disparos: Disparo[] = [];
    for (const c of campanhas) {
      const status = String(c.status);
      const quando =
        status === "agendada"
          ? (c.agendada_para as string | null)
          : ((c.iniciada_em ?? c.concluida_em ?? c.agendada_para) as string | null);
      if (!quando) continue;
      disparos.push({
        id: String(c.id),
        nome: String(c.nome),
        situacao: status,
        base: baseDe(c),
        dia: diaSP(quando),
        hora: new Date(quando).toLocaleTimeString("pt-BR", {
          timeZone: "America/Sao_Paulo",
          hour: "2-digit",
          minute: "2-digit",
        }),
        publico:
          status === "agendada"
            ? null
            : Number(c.destinatarios ?? 0) || enviadosPorCampanha.get(String(c.id)) || null,
        recentes: null,
        link: { tipo: "campanha", id: String(c.id) },
      });
    }
    // Peças de e-mail de planos do gerador que ainda não viraram campanha.
    const regrasPlanejadas = new Map<string, unknown>();
    for (const p of (planosR.data ?? []) as Linha[]) {
      const plano = PlanoSchema.safeParse(p.plano);
      if (!plano.success) continue;
      const criados = z
        .object({ campanhas: z.record(z.string()).default({}) })
        .safeParse(p.criados ?? {});
      const publicadas = criados.success ? criados.data.campanhas : {};
      for (const peca of plano.data.regua) {
        if (peca.canal !== "email" || publicadas[peca.chave] || peca.data < hoje) continue;
        const origem = peca.reengajar
          ? plano.data.regua.find((x) => x.chave === peca.reengajar!.de)
          : null;
        const chavePublico = peca.publico ?? origem?.publico ?? null;
        const publico = plano.data.publicos.find((x) => x.chave === chavePublico);
        const base = publico
          ? { id: `${String(p.id)}:${publico.chave}`, nome: `${String(p.nome)} · ${publico.nome}` }
          : null;
        if (base && publico && !peca.reengajar) regrasPlanejadas.set(base.id, publico.regras);
        disparos.push({
          id: `${String(p.id)}:${peca.chave}`,
          nome: `${String(p.nome)} · ${peca.chave}`,
          situacao: "planejada",
          base,
          dia: peca.data,
          hora: peca.hora,
          publico: null,
          recentes: null,
          link: { tipo: "plano", id: String(p.id) },
        });
      }
    }
    // Automações: um disparo por automação por dia.
    const automacaoDia = new Map<string, number>();
    for (const e of envios)
      if (!e.campanha_id && e.automacao_id && e.status === "enviado") {
        const k = `${e.automacao_id}|${e.dia}`;
        automacaoDia.set(k, (automacaoDia.get(k) ?? 0) + 1);
      }
    for (const [k, qtd] of automacaoDia) {
      const [id, dia] = k.split("|");
      disparos.push({
        id: k,
        nome: `Automação · ${nomesAutomacao.get(id) ?? "sem nome"}`,
        situacao: "automacao",
        base: null,
        dia,
        hora: null,
        publico: qtd,
        recentes: null,
        link: { tipo: "automacao", id },
      });
    }

    // Próximos disparos (21 dias): público estimado e quanto dele recebeu
    // e-mail nos últimos 7 dias.
    const recentes = new Set(
      envios
        .filter((e) => e.status === "enviado" && e.dia >= somarDias(hoje, -LIMITES.diasRecentes))
        .map((e) => e.email),
    );
    const proximos = disparos
      .filter(
        (d) =>
          (d.situacao === "agendada" || d.situacao === "planejada") &&
          d.dia >= hoje &&
          d.dia <= somarDias(hoje, 21) &&
          d.base,
      )
      .sort((a, b) => a.dia.localeCompare(b.dia))
      .slice(0, 10);
    const publicoPorBase = new Map<string, string[] | null>();
    for (const d of proximos) {
      const baseId = d.base!.id;
      if (!publicoPorBase.has(baseId)) {
        const regras = segmentos.get(baseId)?.regras ?? regrasPlanejadas.get(baseId);
        publicoPorBase.set(baseId, regras ? await emailsDaRegra(db, regras) : null);
      }
      const emails = publicoPorBase.get(baseId);
      if (!emails) continue;
      d.publico = emails.length;
      d.recentes = emails.filter((e) => recentes.has(e)).length;
    }

    const semanas = metricasPorSemana(envios, hoje, 8);
    const porSemana = disparosPorSemana(disparos, semanas);
    const ultimos30 = envios.filter((e) => e.dia >= somarDias(hoje, -29));
    const disparos30 = disparos.filter(
      (d) =>
        ["enviada", "enviando", "pausada", "automacao"].includes(d.situacao) &&
        d.dia >= somarDias(hoje, -29) &&
        d.dia <= hoje,
    ).length;
    return {
      hoje,
      limiteDiario,
      disparos: disparos.sort((a, b) => `${a.dia} ${a.hora}`.localeCompare(`${b.dia} ${b.hora}`)),
      resumo30: { ...taxas(ultimos30), disparos: disparos30 },
      frequencia7: frequenciaPorContato(envios, hoje, 7),
      frequencia30: frequenciaPorContato(envios, hoje, 30),
      semanas: semanas.map((s, i) => ({ ...s, disparos: porSemana[i] })),
      bases: resumoDasBases(disparos, hoje, 30),
      dicas: dicasDeDisparo({ hoje, envios, limiteDiario, disparos }),
    };
  });
