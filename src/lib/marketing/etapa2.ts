import { AutomacaoSchema, type Passo } from "@/lib/automacoes/modelo";
import { RegrasSchema, type Regras } from "@/lib/email-marketing/regras";
import { checarTexto, slugDoPlano, type Plano, type Peca, type Checagem } from "./modelo";
import { avisosDoConteudo } from "@/lib/email-marketing/render";

export function publicoWhatsApp(regras: Regras) {
  const padrao = RegrasSchema.parse({});
  const suportados = new Set([
    "etapas",
    "prioridades",
    "tipos",
    "carteiras",
    "criado_desde",
    "criado_ate",
  ]);
  for (const [k, v] of Object.entries(regras)) {
    if (!suportados.has(k) && JSON.stringify(v) !== JSON.stringify(padrao[k as keyof Regras]))
      return null;
  }
  if (regras.prioridades.some((p) => !["alta", "media", "baixa"].includes(p))) return null;
  if (regras.etapas.some((p) => !/^[0-9a-f-]{36}$/i.test(p))) return null;
  return {
    source: "filters" as const,
    filters: {
      stageIds: regras.etapas,
      priorities: regras.prioridades,
      leadType: regras.tipos,
      carteiras: regras.carteiras,
      createdFrom: regras.criado_desde,
      createdTo: regras.criado_ate,
    },
  };
}
export function prazoMeta(data: string, feriados: string[] = []) {
  const d = new Date(`${data}T12:00:00Z`);
  let n = 0;
  while (n < 2) {
    d.setUTCDate(d.getUTCDate() - 1);
    if (![0, 6].includes(d.getUTCDay()) && !feriados.includes(d.toISOString().slice(0, 10))) n++;
  }
  return d.toISOString().slice(0, 10);
}
export function checarWhatsApp(
  p: Peca,
  feriados: string[] = [],
  argumentos?: Array<{ id: string; texto: string }>,
): Checagem[] {
  const a: Checagem[] = [];
  const add = (codigo: string, texto: string, nivel: "erro" | "atencao" = "erro") =>
    a.push({ codigo, texto, nivel, peca: p.chave });
  const texto = [p.modelo, p.cabecalho, p.rodape, ...p.botoes.map((b) => b.text)].join("\n");
  a.push(...checarTexto(texto).map((x) => ({ ...x, peca: p.chave })));
  if (!p.modelo.trim()) add("wa_corpo", "Preencha a mensagem do WhatsApp.");
  if ([...p.modelo].length > 600) add("wa_tamanho", "WhatsApp: máximo de 600 caracteres.");
  if ([...p.cabecalho].length > 60 || [...p.rodape].length > 60)
    add("wa_cabecalho", "Cabeçalho e rodapé: até 60 caracteres cada.");
  if (p.botoes.some((b) => !b.text.trim() || [...b.text].length > 25))
    add("wa_botao", "Cada botão QUICK_REPLY precisa ter de 1 a 25 caracteres.");
  if (!p.botoes.some((b) => /agora n[aã]o|n[aã]o quero|sair|parar|descadastrar/i.test(b.text)))
    add("wa_saida", "Inclua um botão de saída, como Agora não.");
  if (p.categoria !== "marketing") add("wa_categoria", "A categoria do modelo deve ser marketing.");
  if (
    /https?:\/\/(?:www\.)?(?:bit\.ly|tinyurl\.com|t\.co|shorturl\.at|is\.gd|cutt\.ly|lnkd\.in|rb\.gy|rebrand\.ly|goo\.gl)\//i.test(
      texto,
    )
  )
    add("wa_encurtador", "Não usar links encurtados.");
  if (/\{\{\s*(?:nome|primeiro_nome|empresa|\d+)\s*\}\}/i.test(texto))
    add("wa_variavel", "Não usar variáveis de nome sem conferir a base.");
  if (argumentos) {
    const fontes = argumentos.filter((x) => p.fontes.includes(x.id));
    if (p.fontes.some((id) => !argumentos.some((x) => x.id === id)))
      add("wa_fonte", "Uma fonte está sem aprovação ou fora da validade.");
    if (
      /ganh[ae]|gr[aá]tis|gratuit|presente|garant|desconto|\d+\s*(?:%|horas|h\b|reais)|R\$/i.test(
        texto,
      )
    ) {
      if (!fontes.length)
        add("wa_promessa", "Associe a promessa a um argumento aprovado da biblioteca.");
      const evidencia = fontes
        .map((x) => x.texto)
        .join(" ")
        .toLowerCase();
      const numeros = texto.replace(/https?:\/\/\S+/g, "").match(/\d+(?:[.,]\d+)?/g) ?? [];
      const numerosDasFontes = new Set(
        evidencia.replace(/https?:\/\/\S+/g, "").match(/\d+(?:[.,]\d+)?/g) ?? [],
      );
      if (fontes.length && numeros.some((n) => !numerosDasFontes.has(n)))
        add("wa_promessa", "Há número ou prazo não sustentado pelos argumentos selecionados.");
      for (const promessa of [/ganh[ae]|gr[aá]tis|gratuit|presente/i, /desconto/i, /garant/i]) {
        if (fontes.length && promessa.test(texto) && !promessa.test(evidencia))
          add("wa_promessa", "A oferta prometida não consta dos argumentos selecionados.");
      }
      if (fontes.length)
        add(
          "wa_validar_promessa",
          "Confirme que a condição prometida corresponde integralmente às fontes selecionadas.",
          "atencao",
        );
    }
  }
  add(
    "wa_meta",
    `O modelo precisa de aprovação da Meta até ${prazoMeta(p.data, feriados)} (2 dias úteis antes).`,
    "atencao",
  );
  return a;
}
export function checarEtapa2(
  plano: Plano,
  feriados: string[] = [],
  argumentos?: Array<{ id: string; texto: string }>,
  referencias: string[] = [],
): Checagem[] {
  const a: Checagem[] = [];
  for (const p of plano.regua) {
    if (p.canal === "whatsapp") {
      if (referencias.includes(p.chave)) continue;
      a.push(...checarWhatsApp(p, feriados, argumentos));
      const publico = plano.publicos.find((x) => x.chave === p.publico);
      if (!publico)
        a.push({
          codigo: "wa_publico",
          nivel: "erro",
          peca: p.chave,
          texto: "Escolha um público do plano.",
        });
      else if (!publicoWhatsApp(publico.regras))
        a.push({
          codigo: "wa_publico_manual",
          nivel: "atencao",
          peca: p.chave,
          texto: "defina o público na tela de campanhas de WhatsApp",
        });
    }
    if (p.canal === "tarefa") {
      const origem = plano.regua.find((x) => x.chave === p.referencia);
      if (!p.titulo.trim() || !p.instrucao.trim())
        a.push({
          codigo: "tarefa_texto",
          nivel: "erro",
          peca: p.chave,
          texto: "Preencha título e instrução da tarefa.",
        });
      if (
        !origem ||
        origem.canal !== (p.gatilho === "respondeu_whatsapp_quero" ? "whatsapp" : "email")
      )
        a.push({
          codigo: "tarefa_origem",
          nivel: "erro",
          peca: p.chave,
          texto: "Escolha a peça de referência do gatilho.",
        });
      if (p.gatilho === "respondeu_whatsapp_quero")
        a.push({
          codigo: "tarefa_pendente",
          nivel: "atencao",
          peca: p.chave,
          texto:
            "Pendência: o motor ainda não tem gatilho de resposta Quero no WhatsApp; nenhuma automação será criada para esta tarefa.",
        });
    }
  }
  if (plano.nutricao) {
    if (!plano.regua.some((p) => p.chave === plano.nutricao?.principal && p.canal === "email"))
      a.push({
        codigo: "nutricao_origem",
        nivel: "erro",
        texto: "Selecione o e-mail principal da nutrição.",
      });
    for (const e of plano.nutricao.emails) {
      a.push(
        ...avisosDoConteudo(e).map((x) => ({ ...x, codigo: "nutricao_conteudo", peca: e.chave })),
      );
      a.push(...checarTexto(`${e.assunto}\n${e.corpo}`).map((x) => ({ ...x, peca: e.chave })));
    }
  }
  return a;
}
export function montarWhatsApp(plano: Plano, nome: string, fim: string | null) {
  return plano.regua
    .filter((p) => p.canal === "whatsapp")
    .map((p) => {
      const publico = plano.publicos.find((x) => x.chave === p.publico);
      return {
        chave: p.chave,
        name: `${nome} · ${p.chave} · ${p.data}`.slice(0, 120),
        provider_template_name: `${slugDoPlano(nome).replace(/-/g, "_").slice(0, 40)}_${p.chave.toLowerCase()}`,
        body: p.modelo,
        category: "marketing",
        language: "pt_BR",
        variables: [],
        header_text: p.cabecalho || null,
        footer_text: p.rodape || null,
        buttons: p.botoes,
        valido_ate: fim,
        status: "draft",
        scheduled_at: new Date(`${p.data}T${p.hora}:00-03:00`).toISOString(),
        audience_filters: (publico && publicoWhatsApp(publico.regras)) || {
          source: "phones",
          phones: [],
        },
      };
    });
}
const guardar = (passos: Passo[]): Passo[] => [
  {
    tipo: "se",
    id: `guarda_${passos[0]?.id ?? "fim"}`,
    condicao: { tipo: "campanha_sem_retorno" },
    entao: passos,
    senao: [],
  },
];
export function montarAutomacoes(plano: Plano, nome: string) {
  const automacoes = [];
  const pendencias = [];
  for (const p of plano.regua.filter((p) => p.canal === "tarefa")) {
    if (p.gatilho === "respondeu_whatsapp_quero") {
      pendencias.push({ chave: p.chave, motivo: "Gatilho Quero no WhatsApp indisponível." });
      continue;
    }
    if (!p.referencia) continue;
    const para =
      p.para === "cs_responsavel"
        ? "cs_empresa"
        : p.para === "comercial_responsavel"
          ? "comercial_empresa"
          : p.para;
    const origem = plano.regua.find((e) => e.chave === p.referencia);
    const prazo = origem
      ? Math.max(0, Math.round((Date.parse(p.data) - Date.parse(origem.data)) / 86400000))
      : 1;
    const registro = AutomacaoSchema.parse({
      nome: `${nome} · ${p.chave}`.slice(0, 120),
      descricao: p.instrucao.slice(0, 1000),
      gatilho: {
        tipo: p.gatilho === "clicou" ? "email_clicado" : "email_aberto",
        entidade: "lead",
        ...(p.gatilho === "abriu_2x" ? { min_aberturas: 2 } : {}),
      },
      passos: [
        {
          id: `${p.chave}_tarefa`,
          tipo: "criar_tarefa",
          para,
          titulo: p.titulo,
          instrucao: p.instrucao,
          prazo_dias: prazo,
          vencimento_em: new Date(`${p.data}T${p.hora}:00-03:00`).toISOString(),
        },
      ],
    });
    automacoes.push({ chave: p.chave, referencia: p.referencia, ...registro, estado: "desligada" });
  }
  if (plano.nutricao) {
    const n = plano.nutricao;
    let sequencia: Passo[] = [];
    for (let i = n.emails.length - 1; i >= 0; i--) {
      const e = n.emails[i];
      if (!e) continue;
      sequencia = [
        { id: `${e.chave}_espera`, tipo: "esperar", dias: i === 0 ? n.dias : e.dias, horas: 0 },
        ...guardar([
          {
            id: e.chave,
            tipo: "enviar_email",
            para: "contato",
            remetente: "personalizado",
            remetente_nome: plano.remetente_nome,
            remetente_email: plano.remetente_email,
            responder_para: plano.responder_para,
            ...e,
          },
          ...sequencia,
        ]),
      ];
    }
    const registro = AutomacaoSchema.parse({
      nome: `${nome} · Nutrição`.slice(0, 120),
      descricao: "Parar envios após resposta, compra ou negócio aberto da empresa.",
      gatilho: { tipo: "email_clicado", entidade: "lead" },
      passos: sequencia,
    });
    automacoes.push({
      chave: "nutricao",
      referencia: n.principal,
      ...registro,
      estado: "desligada",
    });
  }
  return { automacoes, pendencias };
}
export function comentariosBloqueiam(
  comentarios: Array<{ bloqueante: boolean; resolvido: boolean }>,
) {
  return comentarios.some((c) => c.bloqueante && !c.resolvido);
}
