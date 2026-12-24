import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { podeFaturar } from "@/lib/faturamento/politica.server";
import { notificar, notificarFaturamento } from "@/lib/notificacoes.server";
import { negociosGanhosNoPeriodo, type NegocioRealizado } from "@/lib/catalogo/realizado.server";
import {
  calcularComissao,
  calcularPorMeta,
  REGRA_PADRAO,
  somarGrupos,
  trimestre,
  type GrupoDeComissao,
  type LinhaComissao,
  type Regra,
  type Resultado,
} from "@/lib/comissao/calculo";
import {
  linhaDaVenda,
  linhaDoEscopo,
  linhasDaPessoa,
  type LinhaDeMeta,
} from "@/lib/comercial/linhas-de-meta";

/*
 * Comissionamento. O executivo acompanha o dele em função da meta; o ADM
 * confere linha a linha, ajusta com justificativa e envia; o executivo aprova
 * ou contesta; o ADM fecha. A integridade (fechado imutável, ajuste depois de
 * enviado reabre, trilha de eventos) está no banco — aqui fica o cálculo e a
 * orquestração.
 */
const solto = (s: unknown) => s as SupabaseClient;
const r2 = (v: number) => Math.round(v * 100) / 100;

async function regraDoAno(db: SupabaseClient, ano: number): Promise<Regra> {
  const { data } = await db
    .from("comissao_regras")
    .select("base_pct, faixas, super_meta_soma, meta_self_guru_mensal")
    .eq("ano", ano)
    .maybeSingle();
  if (!data) return REGRA_PADRAO;
  const d = data as Record<string, unknown>;
  return {
    base_pct: Number(d.base_pct),
    faixas: (d.faixas as Regra["faixas"]) ?? REGRA_PADRAO.faixas,
    super_meta_soma: !!d.super_meta_soma,
    meta_self_guru_mensal: Number(d.meta_self_guru_mensal ?? 0),
  };
}

type MetaDoMes = {
  linha: LinhaDeMeta;
  produto: number;
  servico: number;
  valor: number;
  dividida: boolean;
};

/** Só separa quando a pessoa tem mais de uma meta; senão tudo é a geral. */
const linhasDe = (metas: MetaDoMes[]) =>
  metas.length ? metas.map((m) => m.linha) : linhasDaPessoa([]);
const soGeral = (linhas: LinhaDeMeta[]) => linhas.length === 1 && linhas[0] === "geral";
const somaDas = (metas: MetaDoMes[], campo: "produto" | "servico") =>
  r2(metas.reduce((a, m) => a + m[campo], 0));

/** Metas de cada mês (commercial_goals), uma por linha de meta. Sem divisão, avisa. */
async function metasDoMes(db: SupabaseClient, userId: string, ano: number) {
  const { data } = await db
    .from("commercial_goals")
    .select("periodo, escopo, meta_valor, meta_produto, meta_servico")
    .eq("user_id", userId)
    .gte("periodo", `${ano}-01-01`)
    .lt("periodo", `${ano + 1}-01-01`);
  const porMes = new Map<number, MetaDoMes[]>();
  for (const g of (data ?? []) as Array<Record<string, unknown>>) {
    const mes = Number(String(g.periodo).slice(5, 7));
    const linha = linhaDoEscopo(String(g.escopo));
    if (!linha) continue;
    const doMes = porMes.get(mes) ?? [];
    let cur = doMes.find((m) => m.linha === linha);
    if (!cur) {
      cur = { linha, produto: 0, servico: 0, valor: 0, dividida: false };
      doMes.push(cur);
    }
    cur.valor += Number(g.meta_valor ?? 0);
    if (g.meta_produto != null || g.meta_servico != null) {
      cur.dividida = true;
      cur.produto += Number(g.meta_produto ?? 0);
      cur.servico += Number(g.meta_servico ?? 0);
    }
    porMes.set(mes, doMes);
  }
  return porMes;
}

/** Metas do fechamento: as guardadas por linha ou, sem elas, a meta única. */
function metasDoFechamento(f: Record<string, unknown>) {
  const guardadas = (f.metas ?? null) as Array<Record<string, unknown>> | null;
  if (!guardadas?.length)
    return [
      {
        linha: "geral" as LinhaDeMeta,
        produto: Number(f.meta_produto),
        servico: Number(f.meta_servico),
        realizadoProduto: Number(f.realizado_produto ?? 0),
        realizadoServico: Number(f.realizado_servico ?? 0),
      },
    ];
  return guardadas.map((m) => ({
    linha: m.linha as LinhaDeMeta,
    produto: Number(m.produto ?? 0),
    servico: Number(m.servico ?? 0),
    realizadoProduto: Number(m.realizado_produto ?? 0),
    realizadoServico: Number(m.realizado_servico ?? 0),
  }));
}

function gruposDoFechamento(f: Record<string, unknown>, regra: Regra): GrupoDeComissao[] {
  return metasDoFechamento(f).map((m) => ({
    linha: m.linha,
    resultado: calcularComissao(
      {
        metaProduto: m.produto,
        metaServico: m.servico,
        realizadoProduto: m.realizadoProduto,
        realizadoServico: m.realizadoServico,
      },
      regra,
    ),
  }));
}

function linhasDosNegocios(ns: NegocioRealizado[], linhas: LinhaDeMeta[]) {
  const escopoDe = (n: NegocioRealizado) =>
    soGeral(linhas) ? null : (linhaDaVenda(n, linhas) as string | null);
  return ns.flatMap((n) => {
    const base = {
      deal_id: n.id,
      cliente: n.empresa ?? n.nome,
      parcelas: n.parcelas,
      cliente_novo: /novo/i.test(n.tipoVenda ?? ""),
      escopo: escopoDe(n),
    };
    if (n.itens.length === 0)
      return [{ ...base, item: n.nome, marca: null, tipo: null, valor: r2(n.valor) }];
    return n.itens.map((i) => ({
      ...base,
      item: i.nome,
      marca: i.marca,
      tipo: i.tipo,
      valor: i.total,
    }));
  });
}

// ---------------------------------------------------------------------------
// Regras
// ---------------------------------------------------------------------------
export const getRegrasComissao = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ano: z.number().int().min(2020).max(2100) }).parse(d))
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const [regra, podeEditar] = await Promise.all([
      regraDoAno(db, data.ano),
      podeFaturar(db, context.userId),
    ]);
    return { regra, podeEditar };
  });

export const salvarRegrasComissao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        ano: z.number().int().min(2020).max(2100),
        base_pct: z.number().min(0).max(100),
        faixas: z
          .array(z.object({ min: z.number().min(0).max(1000), fator: z.number().min(0).max(1000) }))
          .min(1)
          .max(20),
        super_meta_soma: z.boolean(),
        meta_self_guru_mensal: z.number().min(0).max(100_000_000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    if (!(await podeFaturar(db, context.userId)))
      throw new Error("Só o Administrativo altera a regra de comissão");
    const { error } = await db.from("comissao_regras").upsert({
      ...data,
      faixas: [...data.faixas].sort((a, b) => a.min - b.min),
      updated_at: new Date().toISOString(),
      updated_by: context.userId,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Painel do ano
// ---------------------------------------------------------------------------
export const painelComissao = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        ano: z.number().int().min(2020).max(2100),
        executivoId: z.string().uuid().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const adm = await podeFaturar(db, context.userId);
    // O executivo só vê o próprio painel, mesmo que peça outro.
    const alvo = adm && data.executivoId ? data.executivoId : context.userId;

    const [regra, metas, ganhos, { data: fechamentos }, executivos] = await Promise.all([
      regraDoAno(db, data.ano),
      metasDoMes(db, alvo, data.ano),
      negociosGanhosNoPeriodo(db, `${data.ano}-01-01`, `${data.ano + 1}-01-01`, alvo),
      db
        .from("comissao_fechamentos")
        .select("*")
        .eq("user_id", alvo)
        .gte("mes", `${data.ano}-01-01`)
        .lt("mes", `${data.ano + 1}-01-01`),
      adm
        ? db
            .from("user_roles")
            .select("user_id")
            .eq("role", "executivo")
            .then(async ({ data: rs }) => {
              const ids = ((rs ?? []) as Array<{ user_id: string }>).map((r) => r.user_id);
              if (!ids.length) return [];
              const { data: ps } = await db
                .from("profiles")
                .select("id, full_name, email")
                .in("id", ids);
              return (
                (ps ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>
              )
                .map((p) => ({ id: p.id, nome: p.full_name || p.email || p.id }))
                .sort((a, b) => a.nome.localeCompare(b.nome));
            })
        : Promise.resolve([] as Array<{ id: string; nome: string }>),
    ]);

    const fechPorMes = new Map(
      ((fechamentos ?? []) as Array<Record<string, unknown>>).map((f) => [
        Number(String(f.mes).slice(5, 7)),
        f,
      ]),
    );

    const meses = Array.from({ length: 12 }, (_, i) => {
      const mes = i + 1;
      const f = fechPorMes.get(mes);
      const m = metas.get(mes) ?? [];
      if (f) {
        const grupos = gruposDoFechamento(f, regra);
        return {
          mes,
          fonte: "fechamento" as const,
          fechamentoId: f.id as string,
          status: f.status as string,
          metaSemDivisao: false,
          realizadoSelfGuru: Number(f.realizado_self_guru),
          semTipo: Number(f.sem_tipo),
          semMeta: 0,
          grupos,
          resultado: somarGrupos(grupos),
        };
      }
      const doMes = ganhos.filter((n) => Number(n.dataGanho.slice(5, 7)) === mes);
      const conta = calcularPorMeta(
        m,
        linhasDosNegocios(doMes, linhasDe(m)).map((l) => ({
          marca: l.marca,
          tipo: l.tipo,
          valor_considerado: l.valor,
          excluida: false,
          escopo: l.escopo,
        })),
        regra,
      );
      return {
        mes,
        fonte: "previa" as const,
        fechamentoId: null,
        status: "previa",
        metaSemDivisao: m.some((x) => x.valor > 0 && !x.dividida),
        realizadoSelfGuru: conta.selfGuru,
        semTipo: conta.semTipo,
        semMeta: conta.semMeta,
        grupos: conta.grupos,
        resultado: conta.resultado,
      };
    });

    const somaQ = (q: number) => {
      const ms = meses.filter((x) => trimestre(x.mes) === q);
      const s = (fn: (r: Resultado) => number) => r2(ms.reduce((a, x) => a + fn(x.resultado), 0));
      return {
        q,
        metaProduto: s((r) => r.produto.meta),
        realizadoProduto: s((r) => r.produto.realizado),
        metaServico: s((r) => r.servico.meta),
        realizadoServico: s((r) => r.servico.realizado),
        total: s((r) => r.total),
      };
    };

    return {
      podeEditar: adm,
      alvo,
      executivos,
      regra,
      meses,
      trimestres: [1, 2, 3, 4].map(somaQ),
      totalAno: r2(meses.reduce((a, x) => a + x.resultado.total, 0)),
    };
  });

// ---------------------------------------------------------------------------
// Fechamento do mês
// ---------------------------------------------------------------------------
async function recalcular(db: SupabaseClient, fechamentoId: string) {
  const { data: f } = await db
    .from("comissao_fechamentos")
    .select("id, mes, status, meta_produto, meta_servico, metas")
    .eq("id", fechamentoId)
    .maybeSingle();
  if (!f) throw new Error("Fechamento não encontrado");
  const fech = f as Record<string, unknown> & { mes: string; status: string };
  if (fech.status === "fechado") return;
  const [{ data: linhas }, regra] = await Promise.all([
    db
      .from("comissao_linhas")
      .select("marca, tipo, valor_considerado, excluida, escopo")
      .eq("fechamento_id", fechamentoId),
    regraDoAno(db, Number(fech.mes.slice(0, 4))),
  ]);
  const conta = calcularPorMeta(
    metasDoFechamento(fech),
    (linhas ?? []) as Array<LinhaComissao & { escopo: string | null }>,
    regra,
  );
  const res = conta.resultado;
  const { error } = await db
    .from("comissao_fechamentos")
    .update({
      realizado_produto: res.produto.realizado,
      realizado_servico: res.servico.realizado,
      realizado_self_guru: conta.selfGuru,
      sem_tipo: conta.semTipo,
      // Com uma meta só, as colunas de sempre bastam.
      ...(fech.metas
        ? {
            metas: conta.grupos.map((g) => ({
              linha: g.linha,
              produto: g.resultado.produto.meta,
              servico: g.resultado.servico.meta,
              realizado_produto: g.resultado.produto.realizado,
              realizado_servico: g.resultado.servico.realizado,
            })),
          }
        : {}),
      comissao_produto: res.produto.comissao,
      comissao_servico: res.servico.comissao,
      super_meta: res.superMeta,
      total: res.total,
    })
    .eq("id", fechamentoId);
  if (error) throw new Error(error.message);
}

async function exigeAdm(db: SupabaseClient, userId: string) {
  if (!(await podeFaturar(db, userId)))
    throw new Error("Só o Administrativo mexe no fechamento de comissão");
}

/**
 * Gera (ou atualiza) o fechamento do mês a partir dos negócios ganhos.
 * Linhas ajustadas pelo ADM (conferidas, excluídas, valor alterado) e linhas
 * manuais são preservadas; as demais acompanham o CRM.
 */
export const gerarFechamento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ executivoId: z.string().uuid(), mes: z.string().regex(/^\d{4}-\d{2}$/) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    await exigeAdm(db, context.userId);
    const ano = Number(data.mes.slice(0, 4));
    const mesNum = Number(data.mes.slice(5, 7));
    const ini = `${data.mes}-01`;
    const fim = new Date(Date.UTC(ano, mesNum, 1)).toISOString().slice(0, 10);
    const [metas, regra, ganhos] = await Promise.all([
      metasDoMes(db, data.executivoId, ano),
      regraDoAno(db, ano),
      negociosGanhosNoPeriodo(db, ini, fim, data.executivoId),
    ]);
    const m = metas.get(mesNum) ?? [];
    const linhasMeta = linhasDe(m);
    const daMeta = {
      meta_produto: somaDas(m, "produto"),
      meta_servico: somaDas(m, "servico"),
      metas: soGeral(linhasMeta)
        ? null
        : m.map((x) => ({ linha: x.linha, produto: x.produto, servico: x.servico })),
    };

    const { data: existente } = await db
      .from("comissao_fechamentos")
      .select("id, status")
      .eq("user_id", data.executivoId)
      .eq("mes", ini)
      .maybeSingle();
    let id = (existente as { id: string } | null)?.id ?? null;
    if ((existente as { status: string } | null)?.status === "fechado")
      throw new Error("Este mês já está fechado");
    if (!id) {
      const { data: novo, error } = await db
        .from("comissao_fechamentos")
        .insert({
          user_id: data.executivoId,
          mes: ini,
          ...daMeta,
          meta_self_guru: regra.meta_self_guru_mensal,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      id = (novo as { id: string }).id;
    } else {
      const { error } = await db.from("comissao_fechamentos").update(daMeta).eq("id", id);
      if (error) throw new Error(error.message);
    }

    const { data: atuais } = await db
      .from("comissao_linhas")
      .select(
        "id, deal_id, item, marca, tipo, origem, conferida, excluida, valor_original, valor_considerado, escopo",
      )
      .eq("fechamento_id", id);
    const lista = (atuais ?? []) as Array<{
      id: string;
      deal_id: string | null;
      item: string;
      marca: string | null;
      tipo: string | null;
      origem: string;
      conferida: boolean;
      excluida: boolean;
      valor_original: number;
      valor_considerado: number;
      escopo: string | null;
    }>;
    const chave = (dealId: string | null, item: string) => `${dealId}|${item}`;
    const mexida = (l: (typeof lista)[number]) =>
      l.origem === "manual" ||
      l.conferida ||
      l.excluida ||
      Number(l.valor_original) !== Number(l.valor_considerado);
    const existentes = new Map(lista.map((l) => [chave(l.deal_id, l.item), l]));
    const novas = linhasDosNegocios(ganhos, linhasMeta);
    const chavesNovas = new Set(novas.map((l) => chave(l.deal_id, l.item)));

    const inserir = novas
      .filter((l) => !existentes.has(chave(l.deal_id, l.item)))
      .map((l) => ({
        fechamento_id: id,
        deal_id: l.deal_id,
        cliente: l.cliente,
        item: l.item,
        marca: l.marca,
        tipo: l.tipo,
        valor_original: l.valor,
        valor_considerado: l.valor,
        parcelas: l.parcelas,
        cliente_novo: l.cliente_novo,
        escopo: l.escopo,
      }));
    if (inserir.length) {
      const { error } = await db.from("comissao_linhas").insert(inserir);
      if (error) throw new Error(error.message);
    }
    // Linha não tocada acompanha o CRM (valor, tipo e marca). Linha tocada pelo
    // ADM mantém o valor, mas ganha a classificação do catálogo se ainda não tinha.
    for (const l of novas) {
      const e = existentes.get(chave(l.deal_id, l.item));
      if (!e) continue;
      let patch: Record<string, unknown> | null = null;
      if (!mexida(e)) {
        if (
          Number(e.valor_original) !== l.valor ||
          e.tipo !== l.tipo ||
          e.marca !== l.marca ||
          e.escopo !== l.escopo
        )
          patch = {
            valor_original: l.valor,
            valor_considerado: l.valor,
            tipo: l.tipo,
            marca: l.marca,
            escopo: l.escopo,
          };
      } else if (!e.tipo && l.tipo) {
        patch = { tipo: l.tipo, marca: l.marca };
      }
      // Linha já mexida só ganha a meta se ainda não tinha uma.
      if (mexida(e) && !e.escopo && l.escopo) patch = { ...patch, escopo: l.escopo };
      if (patch) {
        const { error } = await db.from("comissao_linhas").update(patch).eq("id", e.id);
        if (error) throw new Error(error.message);
      }
    }
    const remover = lista
      .filter(
        (l) => l.origem === "sistema" && !mexida(l) && !chavesNovas.has(chave(l.deal_id, l.item)),
      )
      .map((l) => l.id);
    if (remover.length) {
      const { error } = await db.from("comissao_linhas").delete().in("id", remover);
      if (error) throw new Error(error.message);
    }

    await recalcular(db, id);
    return { id };
  });

export const getFechamentoComissao = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const [{ data: f, error }, { data: linhas }, { data: eventos }, { data: perfis }, adm] =
      await Promise.all([
        db.from("comissao_fechamentos").select("*").eq("id", data.id).maybeSingle(),
        db
          .from("comissao_linhas")
          .select("*")
          .eq("fechamento_id", data.id)
          .order("cliente")
          .order("item"),
        db
          .from("comissao_eventos")
          .select("id, autor, acao, created_at, antes, depois")
          .eq("fechamento_id", data.id)
          .order("id", { ascending: false })
          .limit(200),
        db.from("profiles").select("id, full_name, email"),
        podeFaturar(db, context.userId),
      ]);
    if (error) throw new Error(error.message);
    if (!f) throw new Error("Fechamento não encontrado");
    const nome = new Map(
      ((perfis ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>).map(
        (p) => [p.id, p.full_name || p.email || ""],
      ),
    );
    const { metas, ...resto } = f as Record<string, unknown>;
    const fech = resto as Record<string, string | number | boolean | null>;
    const regra = await regraDoAno(db, Number(String(fech.mes).slice(0, 4)));
    return {
      fechamento: fech,
      /** Uma conta por meta; vazio quando a pessoa tem uma meta só. */
      grupos: metas ? gruposDoFechamento(f as Record<string, unknown>, regra) : [],
      executivo: nome.get(String(fech.user_id)) ?? null,
      regra,
      linhas: (linhas ?? []) as Array<Record<string, string | number | boolean | null>>,
      eventos: ((eventos ?? []) as Array<Record<string, unknown>>).map((e) => ({
        id: Number(e.id),
        autor: nome.get(e.autor as string) ?? "sistema",
        acao: e.acao as string,
        quando: e.created_at as string,
        resumo: resumoEvento(
          e.acao as string,
          e.antes as Record<string, unknown> | null,
          e.depois as Record<string, unknown> | null,
        ),
      })),
      podeEditar: adm,
      souDono: fech.user_id === context.userId,
    };
  });

function resumoEvento(
  acao: string,
  antes: Record<string, unknown> | null,
  depois: Record<string, unknown> | null,
): string {
  if (acao.startsWith("linha_")) {
    const l = depois ?? antes ?? {};
    const partes: string[] = [String(l.item ?? "")];
    if (antes && depois) {
      if (antes.valor_considerado !== depois.valor_considerado)
        partes.push(`valor ${antes.valor_considerado} → ${depois.valor_considerado}`);
      if (antes.excluida !== depois.excluida)
        partes.push(depois.excluida ? "excluída" : "reincluída");
      if (antes.conferida !== depois.conferida)
        partes.push(depois.conferida ? "conferida" : "desconferida");
      if (depois.ajuste_motivo && antes.ajuste_motivo !== depois.ajuste_motivo)
        partes.push(`motivo: ${depois.ajuste_motivo}`);
    }
    return partes.filter(Boolean).join(" · ");
  }
  if (acao === "status_contestado" && depois?.contestacao) return String(depois.contestacao);
  if (acao === "recalculado" && antes && depois && antes.total !== depois.total)
    return `total ${antes.total} → ${depois.total}`;
  return "";
}

export const ajustarLinhaComissao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        linhaId: z.string().uuid(),
        conferida: z.boolean().optional(),
        excluida: z.boolean().optional(),
        valorConsiderado: z.number().min(0).max(100_000_000).optional(),
        tipo: z.enum(["produto", "servico"]).nullable().optional(),
        escopo: z.enum(["geral", "empresas", "consultorias", "sicredi"]).optional(),
        motivo: z.string().trim().max(500).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    await exigeAdm(db, context.userId);
    const patch: Record<string, unknown> = {};
    if (data.conferida !== undefined) patch.conferida = data.conferida;
    if (data.excluida !== undefined) patch.excluida = data.excluida;
    if (data.valorConsiderado !== undefined) patch.valor_considerado = data.valorConsiderado;
    if (data.tipo !== undefined) patch.tipo = data.tipo;
    if (data.escopo !== undefined) patch.escopo = data.escopo;
    if (data.motivo !== undefined) patch.ajuste_motivo = data.motivo || null;
    const { data: l, error } = await db
      .from("comissao_linhas")
      .update(patch)
      .eq("id", data.linhaId)
      .select("fechamento_id")
      .maybeSingle();
    if (error) {
      if (error.message.includes("check"))
        throw new Error("Alterar valor ou excluir pede o motivo");
      throw new Error(error.message);
    }
    if (l) await recalcular(db, (l as { fechamento_id: string }).fechamento_id);
    return { ok: true };
  });

export const adicionarLinhaComissao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        fechamentoId: z.string().uuid(),
        cliente: z.string().trim().min(1).max(160),
        item: z.string().trim().min(1).max(160),
        marca: z.string().trim().max(40).nullable(),
        tipo: z.enum(["produto", "servico"]),
        valor: z.number().min(0).max(100_000_000),
        escopo: z.enum(["geral", "empresas", "consultorias", "sicredi"]).nullable().optional(),
        motivo: z.string().trim().min(3).max(500),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    await exigeAdm(db, context.userId);
    const { error } = await db.from("comissao_linhas").insert({
      fechamento_id: data.fechamentoId,
      cliente: data.cliente,
      item: data.item,
      marca: data.marca,
      tipo: data.tipo,
      valor_original: data.valor,
      valor_considerado: data.valor,
      escopo: data.escopo ?? null,
      origem: "manual",
      conferida: true,
      ajuste_motivo: data.motivo,
    });
    if (error) throw new Error(error.message);
    await recalcular(db, data.fechamentoId);
    return { ok: true };
  });

/** ADM conferiu: manda para o executivo aprovar. */
export const enviarComissao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    await exigeAdm(db, context.userId);
    await recalcular(db, data.id);
    const { data: pendentes } = await db
      .from("comissao_linhas")
      .select("id")
      .eq("fechamento_id", data.id)
      .eq("conferida", false)
      .eq("excluida", false);
    if ((pendentes ?? []).length > 0)
      throw new Error(`Faltam ${(pendentes ?? []).length} linha(s) para conferir`);
    const { data: f, error } = await db
      .from("comissao_fechamentos")
      .update({ status: "conferido_adm", enviado_em: new Date().toISOString(), contestacao: null })
      .eq("id", data.id)
      .in("status", ["aberto", "contestado"])
      .select("user_id, mes, total")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!f) throw new Error("Este fechamento não está em aberto");
    const fe = f as { user_id: string; mes: string; total: number };
    await notificar(db, context.userId, {
      para: [fe.user_id],
      tipo: "comissao",
      titulo: `Sua comissão de ${fe.mes.slice(5, 7)}/${fe.mes.slice(0, 4)} está pronta para aprovar`,
      corpo: `Total: R$ ${Number(fe.total).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
      link: "/comissao",
    });
    return { ok: true };
  });

/** Executivo aprova ou contesta (função no banco: só o dono responde). */
export const responderComissao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        aprova: z.boolean(),
        texto: z.string().max(4000).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    const { error } = await db.rpc("comissao_responder", {
      _fechamento: data.id,
      _aprova: data.aprova,
      _texto: data.texto,
    });
    if (error) throw new Error(error.message);
    await notificarFaturamento(db, {
      tipo: "comissao",
      titulo: data.aprova ? "Executivo aprovou a comissão" : "Executivo contestou a comissão",
      corpo: data.aprova ? null : data.texto,
      link: "/comissao",
    });
    return { ok: true };
  });

/** Fecha o mês: só depois da aprovação do executivo (o banco confere). */
export const fecharComissao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = solto(context.supabase);
    await exigeAdm(db, context.userId);
    const { error } = await db
      .from("comissao_fechamentos")
      .update({
        status: "fechado",
        fechado_em: new Date().toISOString(),
        fechado_por: context.userId,
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
