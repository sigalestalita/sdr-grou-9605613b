import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  AutomacaoSchema,
  CAMPOS,
  CondicaoSchema,
  problemasDasCondicoes,
  OPERADORES_POR_TIPO,
  CAMPOS_EDITAVEIS,
  CAMPO_DATA,
  DESTINOS,
  ENTIDADES,
  GATILHOS,
  NOME_ENTIDADE,
  PASSOS,
  VARIAVEIS,
  comIds,
  problemasDaAutomacao,
  type Automacao,
} from "@/lib/automacoes/modelo";
import { formatoParaIa, lerAutomacaoDaIa, lerRespostaDaIa } from "@/lib/automacoes/ia";

/*
 * Automações (só a gestão): listar, salvar, ligar/testar/desligar, histórico,
 * rodar agora e a IA que monta uma automação a partir de uma descrição.
 */
type Db = SupabaseClient;
async function exigirGestao(supabase: unknown, userId: string) {
  const { data } = await (supabase as Db).rpc("is_manager", { _user_id: userId });
  if (!data) throw new Error("Só a gestão cria e mexe em automações");
}
async function admin(): Promise<Db> {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Db;
}

/** O que a tela e a IA precisam conhecer: etapas, funis, pessoas, templates. */
async function catalogo(db: Db) {
  const [etapasLead, funis, etapasNegocio, perfis, templates, campanhas, automacoes] =
    await Promise.all([
      db.from("stages").select("id, name, position").order("position"),
      db.from("pipelines").select("id, nome, tipo, ordem").eq("ativo", true).order("ordem"),
      db.from("pipeline_stages").select("id, nome, pipeline_id, ordem, kind").order("ordem"),
      db.from("profiles").select("id, full_name, email"),
      db
        .from("whatsapp_templates")
        .select("id, name, provider_template_name, status")
        .eq("status", "approved"),
      db
        .from("email_campanhas")
        .select("id, nome, created_at")
        .order("created_at", { ascending: false })
        .limit(100),
      db.from("automacoes").select("id, nome").order("nome"),
    ]);
  const { data: ativos } = await db
    .from("mkt_ativos")
    .select("id, nome, tipo")
    .order("nome")
    .limit(200);
  return {
    campanhas: ((campanhas.data ?? []) as Array<{ id: string; nome: string | null }>).map((c) => ({
      id: c.id,
      nome: c.nome || "Campanha",
    })),
    automacoes: ((automacoes.data ?? []) as Array<{ id: string; nome: string }>).map((a) => ({
      id: a.id,
      nome: a.nome,
    })),
    formularios: ((ativos ?? []) as Array<{ id: string; nome: string; tipo: string | null }>).map(
      (f) => ({ id: f.id, nome: f.tipo ? `${f.nome} (${f.tipo})` : f.nome }),
    ),
    etapasLead: ((etapasLead.data ?? []) as Array<{ id: string; name: string }>).map((e) => ({
      id: e.id,
      nome: e.name,
    })),
    funis: ((funis.data ?? []) as Array<{ id: string; nome: string; tipo: string }>).map((f) => ({
      id: f.id,
      nome: f.nome,
      tipo: f.tipo,
    })),
    etapasNegocio: (
      (etapasNegocio.data ?? []) as Array<{
        id: string;
        nome: string;
        pipeline_id: string;
        kind: string;
      }>
    ).map((e) => ({
      id: e.id,
      nome: e.nome,
      funil: e.pipeline_id,
      kind: e.kind,
    })),
    pessoas: (
      (perfis.data ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>
    )
      .map((p) => ({ id: p.id, nome: p.full_name || p.email || "—" }))
      .sort((a, b) => a.nome.localeCompare(b.nome)),
    templates: (
      (templates.data ?? []) as Array<{
        id: string;
        name: string | null;
        provider_template_name: string | null;
      }>
    ).map((t) => ({
      id: t.id,
      nome: t.name || t.provider_template_name || "template",
    })),
  };
}
export type CatalogoAutomacoes = Awaited<ReturnType<typeof catalogo>>;

export const listarAutomacoes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirGestao(context.supabase, context.userId);
    const db = await admin();
    const { data: lista, error } = await db
      .from("automacoes")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const ids = ((lista ?? []) as Array<{ id: string }>).map((a) => a.id);
    const desde = new Date(Date.now() - 7 * 86400000).toISOString();
    const { data: execs } = ids.length
      ? await db
          .from("automacao_execucoes")
          .select("automacao_id, status, teste, created_at")
          .in("automacao_id", ids)
          .gte("created_at", desde)
          .limit(20000)
      : { data: [] };
    const stats = new Map<
      string,
      { semana: number; erros: number; emAndamento: number; testes: number }
    >();
    for (const e of (execs ?? []) as Array<{
      automacao_id: string;
      status: string;
      teste: boolean;
    }>) {
      const s = stats.get(e.automacao_id) ?? { semana: 0, erros: 0, emAndamento: 0, testes: 0 };
      s.semana++;
      if (e.status === "erro") s.erros++;
      if (e.status === "agendada") s.emAndamento++;
      if (e.teste) s.testes++;
      stats.set(e.automacao_id, s);
    }
    return {
      automacoes: ((lista ?? []) as Array<Record<string, unknown> & { id: string }>).map((a) => ({
        ...a,
        stats: stats.get(a.id) ?? { semana: 0, erros: 0, emAndamento: 0, testes: 0 },
      })),
      catalogo: await catalogo(db),
    };
  });

/** Só o catálogo (pessoas, etapas, funis, campanhas, formulários) para editores de condição fora das Automações. */
export const lerCatalogoDeCondicoes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirGestao(context.supabase, context.userId);
    const db = context.supabase as unknown as Db;
    return catalogo(db);
  });

export const salvarAutomacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid().optional(),
        automacao: AutomacaoSchema,
        cenario: z.string().max(60).optional(),
        criadaComIa: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await exigirGestao(context.supabase, context.userId);
    const problemas = problemasDaAutomacao(data.automacao);
    if (problemas.length) throw new Error(problemas.join(" "));
    const db = await admin();
    const linha = {
      nome: data.automacao.nome,
      descricao: data.automacao.descricao ?? "",
      gatilho: data.automacao.gatilho,
      condicoes: data.automacao.condicoes,
      passos: comIds(data.automacao.passos),
      limite_diario: data.automacao.limite_diario,
      atualizado_por: context.userId,
      updated_at: new Date().toISOString(),
    };
    if (data.id) {
      const { error } = await db.from("automacoes").update(linha).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    const { data: nova, error } = await db
      .from("automacoes")
      .insert({
        ...linha,
        // Nasce desligada: a gestão revisa, testa e liga.
        estado: "desligada",
        cenario: data.cenario ?? null,
        criada_com_ia: !!data.criadaComIa,
        criado_por: context.userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: (nova as { id: string }).id };
  });

export const mudarEstadoAutomacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ id: z.string().uuid(), estado: z.enum(["desligada", "teste", "ligada"]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await exigirGestao(context.supabase, context.userId);
    const db = await admin();
    const { data: atual } = await db
      .from("automacoes")
      .select("estado")
      .eq("id", data.id)
      .maybeSingle();
    const antes = (atual as { estado?: string } | null)?.estado;
    const patch: Record<string, unknown> = {
      estado: data.estado,
      atualizado_por: context.userId,
      updated_at: new Date().toISOString(),
    };
    // Ao ligar ou testar, só entra o que acontecer daqui em diante (sem disparo no histórico).
    if (data.estado !== "desligada" && antes !== data.estado)
      patch.ultimo_check = new Date().toISOString();
    if (data.estado === "ligada" && antes === "teste") {
      // O que entrou no teste pode entrar de verdade.
      await db.from("automacao_execucoes").delete().eq("automacao_id", data.id).eq("teste", true);
    }
    const { error } = await db.from("automacoes").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const excluirAutomacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirGestao(context.supabase, context.userId);
    const db = await admin();
    const { error } = await db.from("automacoes").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const execucoesDaAutomacao = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await exigirGestao(context.supabase, context.userId);
    const db = await admin();
    const { data: lista, error } = await db
      .from("automacao_execucoes")
      .select(
        "id, entidade, registro_id, titulo, teste, status, passo_atual, proxima_em, log, erro, created_at, updated_at",
      )
      .eq("automacao_id", data.id)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return lista ?? [];
  });

/** Roda o motor na hora (para testar sem esperar os 5 minutos). */
export const rodarAutomacoesAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirGestao(context.supabase, context.userId);
    const { rodarAutomacoes } = await import("@/lib/automacoes/motor.server");
    return rodarAutomacoes();
  });

/* ------------------------------- IA ---------------------------------- */

function manualParaIa(c: CatalogoAutomacoes): string {
  const linhas: string[] = [];
  linhas.push("ENTIDADES: " + ENTIDADES.map((e) => `${e} (${NOME_ENTIDADE[e]})`).join("; "));
  linhas.push(
    "GATILHOS (gatilho.tipo → entidades): " +
      Object.entries(GATILHOS)
        .map(([k, g]) => `${k} → ${g.entidades.join("/")}: ${g.ajuda}`)
        .join(" | "),
  );
  linhas.push(
    "gatilho.etapas: ids de etapa (só no tipo etapa). gatilho.dias: inteiro (tipos data e sem_atividade). " +
      "email_aberto/email_clicado: gatilho.campanha_id (campanha de e-mail marketing) ou gatilho.automacao_id (e-mail de outra automação), ambos opcionais (vazio = qualquer e-mail). " +
      "O tipo data olha: " +
      Object.entries(CAMPO_DATA)
        .map(([e, d]) => `${e}=${d!.nome}`)
        .join(", "),
  );
  linhas.push(
    "CAMPOS para condições: " +
      ENTIDADES.map(
        (e) =>
          `${e}: ` +
          CAMPOS[e]
            .map((f) => `${f.campo}(${f.nome}${f.opcoes ? ": " + f.opcoes.join("/") : ""})`)
            .join(", "),
      ).join(" || "),
  );
  linhas.push(
    "TIPOS DE CAMPO e operadores: " +
      Object.entries(OPERADORES_POR_TIPO)
        .map(([t, ops]) => `${t}: ${ops.join("/")}`)
        .join("; ") +
      ". 'em': valor é lista. 'entre': de/ate (datas aaaa-mm-dd ou números). " +
      "'ultimos_dias'/'proximos_dias': dias. Sinal (aconteceu/nao_aconteceu): de/ate ou dias opcionais = período; ref = id da campanha (email.*) ou do formulário (formulario.converteu). " +
      "Campos com ponto (empresa.*, email.*, whatsapp.*, formulario.*) vêm de outras partes do CRM. Valores de status do negócio: open/won/lost.",
  );
  linhas.push(
    "GATILHO publico: entra todo registro que passa nas condições (inclusive antigos), cada um uma vez; use-o para 'leads que X de tal a tal data', 'negócios ganhos de tal a tal data' etc. As condições viram o filtro do público.",
  );
  linhas.push(
    "PASSOS (tipo → entidades): " +
      Object.entries(PASSOS)
        .map(([k, p]) => `${k} → ${p.entidades.join("/")}: ${p.ajuda}`)
        .join(" | "),
  );
  linhas.push(
    "Todo passo pode ter id (texto curto, ex. 'boas_vindas'). O passo 'se' divide o fluxo em entao (sim) e senao (não): " +
      "abriu_email/clicou_email apontam (passo) para o id de um enviar_email ANTERIOR; campos testa condições no registro agora. " +
      "Para testar abertura/clique, ponha antes um esperar (ex. 2 dias) depois do e-mail. Variáveis nos textos aceitam padrão: {{primeiro_nome|padrão}}.",
  );
  linhas.push("Destinos (para): " + DESTINOS.join(", ") + " ou o id de uma pessoa.");
  linhas.push(
    "Campos que mudar_campo aceita: " +
      ENTIDADES.map((e) => `${e}: ${CAMPOS_EDITAVEIS[e].join(", ")}`).join("; "),
  );
  linhas.push("Variáveis nos textos: " + VARIAVEIS.map((v) => `{{${v.chave}}}`).join(", "));
  linhas.push("ETAPAS DE LEAD: " + c.etapasLead.map((e) => `${e.nome}=${e.id}`).join("; "));
  linhas.push(
    "FUNIS: " +
      c.funis.map((f) => `${f.nome}(${f.tipo})=${f.id}`).join("; ") +
      ". ETAPAS DE NEGÓCIO: " +
      c.etapasNegocio
        .map(
          (e) => `${e.nome}[funil ${c.funis.find((f) => f.id === e.funil)?.nome ?? "?"}]=${e.id}`,
        )
        .join("; "),
  );
  linhas.push("CAMPANHAS DE E-MAIL: " + c.campanhas.map((x) => `${x.nome}=${x.id}`).join("; "));
  linhas.push("FORMULÁRIOS/PÁGINAS: " + c.formularios.map((x) => `${x.nome}=${x.id}`).join("; "));
  linhas.push("AUTOMAÇÕES: " + c.automacoes.map((x) => `${x.nome}=${x.id}`).join("; "));
  linhas.push("PESSOAS: " + c.pessoas.map((p) => `${p.nome}=${p.id}`).join("; "));
  linhas.push(
    "TEMPLATES DE WHATSAPP APROVADOS: " +
      (c.templates.map((t) => `${t.nome}=${t.id}`).join("; ") || "nenhum"),
  );
  linhas.push("");
  linhas.push(formatoParaIa());
  return linhas.join("\n");
}

/*
 * A automação vai como TEXTO JSON (automacao_json), não como objeto: com
 * gatilho/condições/passos declarados como "object" sem propriedades, o modelo
 * ficava livre para devolver objetos vazios ou chaves em inglês, e nada validava.
 * O formato exato está no manual (gerado do schema) e lerRespostaDaIa ainda
 * aceita o objeto antigo ({automacao: {…}}) e texto com ```json.
 */
const FERRAMENTA = {
  type: "function",
  function: {
    name: "propor_automacao",
    description: "Devolve a automação montada e uma explicação curta para a gestão.",
    parameters: {
      type: "object",
      properties: {
        explicacao: {
          type: "string",
          description: "Em português, 2 a 4 frases: o que a automação faz e o que conferir.",
        },
        automacao_json: {
          type: "string",
          description:
            "A automação como JSON (um objeto AUTOMACAO), exatamente no FORMATO EXATO do manual: " +
            "chaves nome, descricao, gatilho {tipo, entidade, …}, condicoes [{campo, op, …}], passos [{tipo, …}], limite_diario. Sem ``` nem texto em volta.",
        },
      },
      required: ["explicacao", "automacao_json"],
    },
  },
};

const GATEWAY_IA = "https://ai.gateway.lovable.dev/v1/chat/completions";

/** Erro do gateway de IA em português (402 = créditos de IA do workspace no Lovable). */
function erroDoGateway(status: number): Error {
  if (status === 402)
    return new Error(
      "Os créditos de IA do Compass acabaram (erro 402 do gateway de IA do Lovable). " +
        "Quem administra o workspace no Lovable precisa recarregar os créditos de IA; depois é só tentar de novo.",
    );
  if (status === 429)
    return new Error("A IA está recebendo pedidos demais agora (429). Tente de novo em instantes.");
  return new Error(`A IA respondeu ${status}. Tente de novo em instantes.`);
}

export const montarAutomacaoComIa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        pedido: z.string().trim().min(8).max(3000),
        /** Para ajustar uma automação já montada ("mude o prazo para 5 dias"). */
        atual: AutomacaoSchema.optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await exigirGestao(context.supabase, context.userId);
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("IA indisponível: falta a chave da IA no Compass");
    const c = await catalogo(await admin());
    const sistema = [
      "Você monta automações do Compass, o CRM da Grou (SDR, comercial, CS, administrativo e trainers).",
      "Responda SEMPRE chamando propor_automacao, com a automação em automacao_json no FORMATO EXATO do fim do manual. Use só os gatilhos, campos, passos, ids e variáveis do manual abaixo; não invente ids nem tipos.",
      "Prefira poucos passos e claros. Textos de e-mail e tarefa em português do Brasil, tom próximo e profissional da Grou, com variáveis.",
      "Se o pedido precisar de algo que o manual não tem, monte o mais próximo possível e diga na explicação o que ficou de fora.",
      "limite_diario: um número prudente (padrão 100; e-mail em massa, 50).",
      "",
      manualParaIa(c),
    ].join("\n");
    const mensagens: Array<{ role: string; content: string }> = [
      { role: "system", content: sistema },
      {
        role: "user",
        content: data.atual
          ? `Automação atual:\n${JSON.stringify(data.atual)}\n\nAjuste pedido: ${data.pedido}`
          : data.pedido,
      },
    ];
    let ultimoErro = "";
    // Duas tentativas: se a primeira não valida, a IA recebe os erros e corrige uma vez.
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const res = await fetch(GATEWAY_IA, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "google/gemini-2.5-pro",
          messages: mensagens,
          tools: [FERRAMENTA],
          tool_choice: { type: "function", function: { name: "propor_automacao" } },
        }),
      });
      if (!res.ok) throw erroDoGateway(res.status);
      const j = (await res.json()) as {
        choices?: Array<{
          message?: {
            content?: string | null;
            tool_calls?: Array<{ function: { arguments: string } }>;
          };
        }>;
      };
      const msg = j.choices?.[0]?.message;
      const args = msg?.tool_calls?.[0]?.function.arguments;
      const resposta = lerRespostaDaIa(args, msg?.content);
      if (!resposta) {
        ultimoErro =
          args || msg?.content
            ? "Resposta da IA em formato inválido."
            : "A IA não devolveu uma automação.";
        mensagens.push({
          role: "user",
          content:
            "Chame propor_automacao com explicacao e automacao_json (JSON no FORMATO EXATO do manual).",
        });
        continue;
      }
      const lida = lerAutomacaoDaIa(resposta.automacao);
      if (!lida.ok) {
        ultimoErro = lida.erros.join("; ");
        console.warn("automacao_ia_invalida", { tentativa, erros: lida.erros });
        mensagens.push(
          { role: "assistant", content: args ?? msg?.content ?? "" },
          {
            role: "user",
            content:
              `O JSON não passou na validação: ${ultimoErro}. ` +
              "Use exatamente as chaves e os valores do FORMATO EXATO do manual (gatilho.tipo, gatilho.entidade, condicoes[].campo, condicoes[].op, passos[].tipo…) e chame propor_automacao de novo.",
          },
        );
        continue;
      }
      const problemas = problemasDaAutomacao(lida.automacao);
      if (problemas.length && tentativa === 0) {
        mensagens.push(
          { role: "assistant", content: args ?? msg?.content ?? "" },
          {
            role: "user",
            content: `Corrija e chame propor_automacao de novo: ${problemas.join(" ")}`,
          },
        );
        ultimoErro = problemas.join(" ");
        continue;
      }
      return {
        automacao: lida.automacao as Automacao,
        explicacao: resposta.explicacao,
        problemas,
        avisos: lida.avisos,
      };
    }
    throw new Error(`A IA não conseguiu montar uma automação válida. ${ultimoErro}`);
  });

/** Quantos registros passam no filtro agora (para conferir antes de ligar). */
export const contarPublico = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        entidade: z.enum(ENTIDADES),
        condicoes: z.array(CondicaoSchema).max(20),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await exigirGestao(context.supabase, context.userId);
    const problemas = problemasDasCondicoes(data.entidade, data.condicoes);
    if (problemas.length) return { total: null, problemas };
    const { data: n, error } = await (
      context.supabase as unknown as {
        rpc: (
          f: string,
          a: unknown,
        ) => Promise<{ data: unknown; error: { message: string } | null }>;
      }
    ).rpc("automacao_contar_publico", { _entidade: data.entidade, _condicoes: data.condicoes });
    if (error) throw new Error(error.message);
    return { total: Number(n ?? 0), problemas: [] as string[] };
  });
