import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/*
 * A IA do Customer Success.
 *
 * Separada da IA do SDR de propósito. As duas conversam por WhatsApp, mas não
 * fazem a mesma coisa: a do SDR qualifica e vende, a do CS resolve. Fossem a
 * mesma configuração, uma herdaria as ofertas e o objetivo da outra — e a IA do
 * CS oferecendo desconto a um cliente é exatamente o que não pode acontecer.
 *
 * O que ela sabe vem do playbook do CS, que o time já mantém. Fora dele, a
 * resposta é abrir ticket — melhor devolver "vou acionar quem resolve" do que
 * inventar procedimento.
 */

const MODEL = "google/gemini-2.5-flash";
const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";

export type ConfigIaCs = {
  enabled: boolean;
  autoReplyEnabled: boolean;
  /** Abre ticket sozinho quando o cliente pede suporte, mesmo sem a IA responder. */
  detectarTickets: boolean;
  objetivo: string;
  tom: string;
  limites: string;
  abrirTicketQuando: string;
  assinaturaFallback: string;
};

const PADRAO: ConfigIaCs = {
  enabled: false,
  autoReplyEnabled: false,
  detectarTickets: true,
  objetivo:
    "Atender o cliente no WhatsApp: entender o pedido, resolver o que o playbook cobre e abrir ticket para o que precisa de gente.",
  tom: "Tom de analista de CS: próximo, direto e resolutivo. Sem formalidade excessiva e sem prometer prazo que não depende de você.",
  limites:
    "Nunca falar de preço, desconto, renovação, upgrade ou condição comercial: isso é do executivo de carteira. Nunca prometer prazo de entrega, correção ou desenvolvimento. Não inventar funcionalidade que não está no playbook.",
  abrirTicketQuando:
    "Abra ticket quando o pedido exigir alguém do time: erro no sistema, dado errado, pedido de configuração, dúvida que o playbook não responde, ou qualquer insatisfação.",
  assinaturaFallback: "Equipe Grou",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function lerConfigIaCs(supabase: any): Promise<ConfigIaCs> {
  const { data } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", "cs_ai_agent")
    .maybeSingle();
  const v = (data?.value ?? {}) as Partial<ConfigIaCs>;
  return { ...PADRAO, ...v };
}

/**
 * O que a IA do CS sabe.
 *
 * Os blocos ativos do playbook, na ordem que o time definiu. É o mesmo material
 * que o analista consulta — assim a resposta automática e a humana contam a
 * mesma história, e manter o playbook passa a valer para as duas.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function playbookDoCs(supabase: any): Promise<string> {
  const { data } = await supabase
    .from("cs_playbook_blocks")
    .select("tipo, titulo, corpo, cor")
    .eq("ativo", true)
    .order("ordem");
  const blocos = (data ?? []) as Array<{
    tipo: string;
    titulo: string;
    corpo: string;
    cor: string;
  }>;
  if (blocos.length === 0) return "";
  return blocos
    .map(
      (b) =>
        `[${b.tipo}${b.cor && b.cor !== "geral" ? ` · ${b.cor}` : ""}] ${b.titulo}\n${b.corpo}`,
    )
    .join("\n\n");
}

function montarPrompt(cfg: ConfigIaCs, playbook: string, assinatura: string, empresa: string) {
  return [
    "Você faz o atendimento de suporte da Grou no WhatsApp, para clientes que já usam os produtos.",
    `Você se apresenta e assina como ${assinatura}. Nunca se apresente como inteligência artificial e nunca use o nome de outra pessoa do time.`,
    `Você está falando com alguém de ${empresa}, que é cliente.`,
    `Objetivo: ${cfg.objetivo}`,
    `Tom: ${cfg.tom}`,
    `Limites obrigatórios: ${cfg.limites}`,
    /*
     * A separação entre CS e comercial é a regra que mais importa aqui. Cliente
     * perguntando preço de upgrade parece pergunta de suporte, mas quem
     * responde é o executivo de carteira — e a IA improvisando um valor cria
     * expectativa que alguém vai ter que desfazer.
     */
    "Assunto comercial não é seu: renovação, upgrade, recompra, preço e desconto vão para o executivo de carteira. Reconheça o pedido, diga que vai acionar a pessoa certa e abra ticket.",
    "Cumprimente uma vez só. Se já houve saudação antes na conversa, vá direto ao ponto.",
    "Uma ideia por mensagem, no máximo duas frases curtas.",
    playbook
      ? `Playbook do CS — é daqui que saem as suas respostas:\n${playbook}`
      : "Não há playbook configurado. Sem material, não invente procedimento: reconheça o pedido e abra ticket.",
    `Quando abrir ticket: ${cfg.abrirTicketQuando}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

async function chamarIa(
  mensagens: Array<{ role: string; content: string }>,
  tool?: unknown,
  /** Obriga a IA a responder pela ferramenta (classificação). */
  forcar?: string,
) {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("LOVABLE_API_KEY ausente");
  const body: Record<string, unknown> = { model: MODEL, messages: mensagens };
  if (tool) {
    body.tools = [tool];
    body.tool_choice = forcar ? { type: "function", function: { name: forcar } } : "auto";
  }
  const res = await fetch(GATEWAY, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`AI gateway ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<{
    choices: Array<{
      message: {
        content?: string;
        tool_calls?: Array<{ function: { name: string; arguments: string } }>;
      };
    }>;
  }>;
}

/*
 * No número pessoal de quem é do CS o cliente também conversa sobre outras
 * coisas (combinados, agradecimentos, relacionamento). A IA só entra quando é
 * pedido de suporte; no resto ela fica quieta e quem responde é o dono.
 */
export const NAO_RESPONDER = "[NAO_RESPONDER]";
const REGRA_NUMERO_PESSOAL = [
  "Este é o número pessoal de quem cuida da conta, e o cliente também conversa com essa pessoa sobre outros assuntos.",
  "Só responda se a última mensagem for pedido de suporte: dúvida de uso da plataforma, erro, acesso, configuração, dado errado, pedido operacional ou reclamação.",
  `Em qualquer outro caso (cumprimento solto, agradecimento, combinado de reunião, conversa de relacionamento, assunto pessoal, assunto comercial sem pedido de suporte), responda exatamente ${NAO_RESPONDER} e nada mais, sem abrir ticket.`,
].join(" ");

const FERRAMENTA_TICKET = {
  type: "function",
  function: {
    name: "abrir_ticket",
    description:
      "Abre um ticket para o time do CS quando o pedido do cliente precisa de alguém, ou quando é assunto comercial.",
    parameters: {
      type: "object",
      properties: {
        titulo: { type: "string", description: "Resumo do pedido em uma linha." },
        descricao: { type: "string", description: "O que o cliente pediu, nas palavras dele." },
        prioridade: { type: "string", enum: ["baixa", "normal", "alta", "urgente"] },
      },
      required: ["titulo", "descricao", "prioridade"],
      additionalProperties: false,
    },
  },
};

/**
 * Responde uma conversa do CS, e abre ticket quando precisa.
 *
 * Devolve a resposta em texto e o número do ticket, se algum foi aberto — a
 * conversa continua sendo o canal, o ticket é o que dá estado ao pedido.
 */
export async function responderComoCs(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  conversationId: string,
  /** Número pessoal de alguém do CS: a IA só entra em pedido de suporte. */
  opcoes: { numeroPessoal?: boolean } = {},
): Promise<{ resposta: string; ticket: number | null } | null> {
  const cfg = await lerConfigIaCs(admin);
  if (!cfg.enabled || !cfg.autoReplyEnabled) return null;

  const { data: conv } = await admin
    .from("whatsapp_conversations")
    .select("id, client_uid, area, assigned_user_id")
    .eq("id", conversationId)
    .maybeSingle();
  const c = conv as {
    id: string;
    client_uid: string | null;
    area: string | null;
    assigned_user_id: string | null;
  } | null;
  // No número pessoal a conversa segue na caixa do dono: basta estar ligada ao cliente.
  if (!c?.client_uid || (c.area !== "cs" && !opcoes.numeroPessoal)) return null;

  const { data: cliente } = await admin
    .from("cs_clients")
    .select("nome_empresa, cs_responsavel_id")
    .eq("client_uid", c.client_uid)
    .maybeSingle();
  const empresa = (cliente as { nome_empresa?: string } | null)?.nome_empresa ?? "sua empresa";

  // Assina com quem cuida da conta, como a IA do SDR assina com o responsável.
  const dono =
    (cliente as { cs_responsavel_id?: string | null } | null)?.cs_responsavel_id ??
    c.assigned_user_id;
  let assinatura = cfg.assinaturaFallback;
  if (dono) {
    const { data: perfil } = await admin
      .from("profiles")
      .select("full_name, email")
      .eq("id", dono)
      .maybeSingle();
    const nome = (perfil as { full_name?: string; email?: string } | null)?.full_name;
    if (nome) assinatura = nome.split(/\s+/)[0];
  }

  const { data: msgs } = await admin
    .from("whatsapp_messages")
    .select("sender_type, body, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(30);
  const mensagens = (msgs ?? []) as Array<{ sender_type: string; body: string | null }>;
  const ultima = [...mensagens].reverse().find((m) => m.sender_type === "lead" && m.body?.trim());
  if (!ultima) return null;

  const playbook = await playbookDoCs(admin);
  const transcricao = mensagens
    .map((m) => `${m.sender_type === "lead" ? "Cliente" : assinatura}: ${m.body ?? ""}`)
    .join("\n");

  const r = await chamarIa(
    [
      {
        role: "system",
        content:
          montarPrompt(cfg, playbook, assinatura, empresa) +
          (opcoes.numeroPessoal ? `\n\n${REGRA_NUMERO_PESSOAL}` : ""),
      },
      {
        role: "user",
        content: `Conversa:\n${transcricao}\n\nÚltima mensagem do cliente: ${ultima.body}\n\nResponda como mensagem de WhatsApp pronta, curta e direta.`,
      },
    ],
    FERRAMENTA_TICKET,
  );

  const msg = r.choices?.[0]?.message;
  let ticket: number | null = null;

  const chamada = msg?.tool_calls?.find((t) => t.function.name === "abrir_ticket");
  if (chamada) {
    try {
      const args = JSON.parse(chamada.function.arguments) as {
        titulo?: string;
        descricao?: string;
        prioridade?: "baixa" | "normal" | "alta" | "urgente";
      };
      const { abrirTicketPelaIa } = await import("./cs-tickets.functions");
      const criado = await abrirTicketPelaIa({
        clientUid: c.client_uid,
        conversationId,
        titulo: args.titulo ?? "Pedido do cliente pelo WhatsApp",
        descricao: args.descricao ?? ultima.body ?? null,
        prioridade: args.prioridade ?? "normal",
      });
      ticket = criado?.numero ?? null;
    } catch {
      ticket = null;
    }
  }

  const resposta = (msg?.content ?? "").trim();
  if (!resposta || (resposta.includes(NAO_RESPONDER) && !ticket)) return null;

  const { removerSaudacaoRepetida } = await import("./whatsapp/saudacao");
  const jaFalamosAntes = mensagens.some((m) =>
    ["bot", "automation", "sdr", "agent", "human"].includes(m.sender_type),
  );
  return { resposta: removerSaudacaoRepetida(resposta, jaFalamosAntes), ticket };
}

export const getConfigIaCs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const cfg = await lerConfigIaCs(context.supabase);
    const playbook = await playbookDoCs(context.supabase);
    return { cfg, blocosNoPlaybook: playbook ? playbook.split("\n\n").length : 0 };
  });

export const salvarConfigIaCs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        enabled: z.boolean(),
        autoReplyEnabled: z.boolean(),
        detectarTickets: z.boolean().default(true),
        objetivo: z.string().max(2000),
        tom: z.string().max(2000),
        limites: z.string().max(2000),
        abrirTicketQuando: z.string().max(2000),
        assinaturaFallback: z.string().max(120),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isMgr } = await supabase.rpc("is_manager", { _user_id: userId });
    if (!isMgr) throw new Error("Apenas gestores configuram a IA do CS.");
    const { error } = await supabase.from("app_settings").upsert({
      key: "cs_ai_agent",
      value: data,
      updated_at: new Date().toISOString(),
    } as never);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/*
 * Ticket automático a partir da conversa do cliente.
 *
 * A IA do suporte pode estar desligada (ninguém responde no automático) e mesmo
 * assim o pedido precisa virar ticket: é assim que o time vê o que está em
 * aberto e mede o tempo de resposta. Aqui a IA só lê e classifica; não manda
 * nada ao cliente. Um pedido, um ticket: com ticket aberto na conversa, nada.
 */
const FERRAMENTA_CLASSIFICAR = {
  type: "function",
  function: {
    name: "classificar_pedido",
    description: "Diz se as mensagens do cliente são um pedido de suporte e, se forem, resume.",
    parameters: {
      type: "object",
      properties: {
        pedido_de_suporte: {
          type: "boolean",
          description:
            "true se o cliente pede ajuda, tira dúvida de uso, relata erro, problema de acesso, dado errado, pede configuração ou reclama. false para cumprimento, agradecimento, combinado de agenda, conversa de relacionamento ou assunto só comercial.",
        },
        titulo: { type: "string", description: "Resumo do pedido em uma linha." },
        descricao: { type: "string", description: "O que o cliente pediu, nas palavras dele." },
        prioridade: { type: "string", enum: ["baixa", "normal", "alta", "urgente"] },
      },
      required: ["pedido_de_suporte"],
      additionalProperties: false,
    },
  },
};

export async function detectarTicketNaConversa(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  conversationId: string,
  clientUid: string,
): Promise<{ numero: number } | null> {
  const cfg = await lerConfigIaCs(admin);
  if (!cfg.detectarTickets) return null;

  const { STATUS_EM_ABERTO } = await import("@/lib/cs/tickets-parados");
  const { data: tickets } = await admin
    .from("cs_tickets")
    .select("status, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(5);
  const lista = (tickets ?? []) as Array<{ status: string; created_at: string }>;
  if (lista.some((t) => (STATUS_EM_ABERTO as readonly string[]).includes(t.status))) return null;

  // Só o que veio depois do último ticket (e no máximo dos últimos 2 dias).
  const desde = new Date(
    Math.max(Date.now() - 48 * 3600 * 1000, lista[0] ? Date.parse(lista[0].created_at) : 0),
  ).toISOString();
  const { data: msgs } = await admin
    .from("whatsapp_messages")
    .select("sender_type, body, created_at")
    .eq("conversation_id", conversationId)
    .gte("created_at", desde)
    .order("created_at", { ascending: true })
    .limit(30);
  const mensagens = (msgs ?? []) as Array<{ sender_type: string; body: string | null }>;
  const doCliente = mensagens.filter((m) => m.sender_type === "lead" && m.body?.trim());
  if (doCliente.length === 0) return null;
  if (mensagens[mensagens.length - 1]?.sender_type !== "lead") return null;

  const transcricao = mensagens
    .map((m) => `${m.sender_type === "lead" ? "Cliente" : "Grou"}: ${m.body ?? ""}`)
    .join("\n");
  const r = await chamarIa(
    [
      {
        role: "system",
        content:
          "Você triagem mensagens de clientes da Grou no WhatsApp. Classifique se há um pedido de suporte que o time precisa acompanhar. Na dúvida entre suporte e conversa, considere suporte só se houver uma pergunta ou problema concreto.",
      },
      { role: "user", content: `Conversa:\n${transcricao}` },
    ],
    FERRAMENTA_CLASSIFICAR,
    "classificar_pedido",
  );
  const chamada = r.choices?.[0]?.message?.tool_calls?.find(
    (t) => t.function.name === "classificar_pedido",
  );
  if (!chamada) return null;
  let args: {
    pedido_de_suporte?: boolean;
    titulo?: string;
    descricao?: string;
    prioridade?: "baixa" | "normal" | "alta" | "urgente";
  } = {};
  try {
    args = JSON.parse(chamada.function.arguments);
  } catch {
    return null;
  }
  if (!args.pedido_de_suporte) return null;
  const { abrirTicketPelaIa } = await import("./cs-tickets.functions");
  return abrirTicketPelaIa({
    clientUid,
    conversationId,
    titulo: args.titulo?.trim() || "Pedido do cliente pelo WhatsApp",
    descricao:
      args.descricao?.trim() ||
      doCliente
        .map((m) => m.body)
        .join("\n")
        .slice(0, 2000),
    prioridade: args.prioridade ?? "normal",
  });
}

const FERRAMENTA_RESOLUCAO = {
  type: "function",
  function: {
    name: "avaliar_resolucao",
    description: "Diz se o pedido de suporte do cliente foi resolvido na conversa.",
    parameters: {
      type: "object",
      properties: {
        resolvido: {
          type: "boolean",
          description:
            "true se a conversa mostra que o pedido foi atendido: o time entregou a solução/informação pedida ou avisou que fez/enviou/ajustou o que foi pedido (ex.: 'Enviado', 'Pronto, ajustei', 'Segue o link'), e o cliente confirmou, agradeceu, ou não voltou a reclamar depois. false se ainda falta algo, se o time só prometeu fazer depois, ou se o cliente segue com dúvida ou problema.",
        },
        certeza: {
          type: "string",
          enum: ["alta", "media", "baixa"],
          description:
            "alta: o cliente confirmou ou agradeceu, ou a entrega é clara e o cliente ficou em silêncio por 24 h ou mais. media: o time avisou que entregou, mas o cliente ainda não reagiu. baixa: não dá para saber.",
        },
        solucao: { type: "string", description: "Em uma ou duas frases, o que resolveu o pedido." },
      },
      required: ["resolvido", "certeza"],
      additionalProperties: false,
    },
  },
};

/**
 * Confere, pela conversa desde a abertura, se o ticket foi resolvido.
 * Usado por tickets-andamento.server.ts; só fecha com certeza alta.
 */
export async function avaliarResolucaoDoTicket(input: {
  titulo: string;
  descricao: string | null;
  transcricao: string;
  /** horas desde a última mensagem da conversa */
  horasDeSilencio?: number;
  ultimaDoTime?: boolean;
}): Promise<{ resolvido: boolean; certeza: string; solucao: string } | null> {
  const r = await chamarIa(
    [
      {
        role: "system",
        content:
          "Você acompanha tickets de suporte da Grou. Leia o pedido e a conversa e diga se o pedido foi resolvido. Quando o time avisa que entregou o que foi pedido e o cliente não volta a reclamar, o pedido está resolvido. Na dúvida real (falta algo, o time só prometeu), não resolvido.",
      },
      {
        role: "user",
        content: `Pedido: ${input.titulo}\n${input.descricao ?? ""}\n\nConversa (mensagens marcadas "antes da abertura" são o contexto do pedido):\n${input.transcricao}${
          input.horasDeSilencio !== undefined
            ? `\n\nDesde a última mensagem passaram ${input.horasDeSilencio} h; a última foi ${input.ultimaDoTime ? "do time da Grou" : "do cliente"}.`
            : ""
        }`,
      },
    ],
    FERRAMENTA_RESOLUCAO,
    "avaliar_resolucao",
  );
  const chamada = r.choices?.[0]?.message?.tool_calls?.find(
    (t) => t.function.name === "avaliar_resolucao",
  );
  if (!chamada) return null;
  try {
    const a = JSON.parse(chamada.function.arguments) as {
      resolvido?: boolean;
      certeza?: string;
      solucao?: string;
    };
    return {
      resolvido: a.resolvido === true,
      certeza: a.certeza ?? "baixa",
      solucao: (a.solucao ?? "").trim(),
    };
  } catch {
    return null;
  }
}
