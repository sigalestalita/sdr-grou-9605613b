import { z } from "zod";
import { RegrasSchema } from "@/lib/email-marketing/regras";
import { avisosDoConteudo, type Aviso } from "@/lib/email-marketing/render";
import { FERIADOS_NACIONAIS } from "@/lib/cs/agenda-tarefas";

export const TIPOS_ARGUMENTO = [
  "produto",
  "prova",
  "objecao",
  "regra_texto",
  "regra_lgpd",
  "cta",
  "sazonal",
  "aprendizado",
] as const;
const chave = z.string().regex(/^[a-zA-Z0-9_-]{1,60}$/);
export const DiaSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(`${v}T12:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Data inválida");
export const PecaSchema = z.object({
  chave,
  data: DiaSchema,
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  canal: z.enum(["email", "whatsapp", "tarefa"]),
  publico: chave.nullable(),
  reengajar: z.object({ de: chave, criterio: z.enum(["nao_abriu", "nao_clicou"]) }).nullable(),
  assunto: z.string().max(200),
  preheader: z.string().max(200),
  corpo: z.string().max(100_000),
  objetivo_da_peca: z.string().max(2000),
  formato: z.enum(["texto", "html"]).default("texto"),
  imagem_topo: z.union([z.literal("sem-topo"), z.string().url()]).nullable().default(null),
  modelo: z.string().max(4096).default(""),
  cabecalho: z.string().max(200).default(""),
  rodape: z.string().max(200).default(""),
  botoes: z
    .array(z.object({ type: z.literal("QUICK_REPLY"), text: z.string().max(100) }))
    .max(10)
    .default([]),
  categoria: z.enum(["marketing", "utility", "authentication"]).default("marketing"),
  fontes: z.array(z.string().uuid()).default([]),
  para: z
    .union([z.enum(["cs_responsavel", "comercial_responsavel"]), z.string().uuid()])
    .default("cs_responsavel"),
  gatilho: z.enum(["clicou", "respondeu_whatsapp_quero", "abriu_2x"]).default("clicou"),
  referencia: chave.nullable().default(null),
  titulo: z.string().max(180).default(""),
  instrucao: z.string().max(1500).default(""),
});
export const NutricaoSchema = z.object({
  principal: chave,
  dias: z.number().int().min(1).max(180),
  emails: z
    .array(
      z.object({
        chave,
        dias: z.number().int().min(1).max(180),
        assunto: z.string().max(200),
        preheader: z.string().max(200),
        corpo: z.string().max(60000),
        formato: z.enum(["texto", "html"]).default("texto"),
        imagem_topo: z.union([z.literal("sem-topo"), z.string().url()]).nullable().default(null),
      }),
    )
    .min(2)
    .max(3),
});
export const PlanoSchema = z.object({
  objetivo: z.string().max(4000),
  mensagem_central: z.string().max(4000),
  ganchos: z.array(z.string().max(2000)).max(30),
  publicos: z
    .array(
      z.object({
        chave,
        nome: z.string().min(1).max(160),
        regras: RegrasSchema,
        justificativa: z.string().max(3000),
      }),
    )
    .max(30),
  regua: z.array(PecaSchema).max(60),
  metas: z.object({
    abertura: z.string(),
    clique: z.string(),
    respostas: z.string(),
    reunioes: z.string(),
    vendas: z.string(),
  }),
  riscos: z.array(z.string().max(2000)).max(40),
  remetente_nome: z.string().min(1).max(80),
  remetente_email: z.string().regex(/^[^@\s]+@grougp\.com\.br$/i),
  responder_para: z.string().email(),
  nutricao: NutricaoSchema.nullable().default(null),
});
export type Plano = z.infer<typeof PlanoSchema>;
export type Peca = z.infer<typeof PecaSchema>;
export const BriefingSchema = z.object({
  objetivo: z.string(),
  oferta: z.string(),
  produtos: z.array(z.string().uuid()),
  publico: z.string(),
  periodo: z.string(),
  canais: z.array(z.enum(["email", "whatsapp", "tarefa"])),
  atendimento: z.string(),
  observacoes: z.string(),
});
export const ResultadoIaSchema = z.object({
  briefing: BriefingSchema,
  perguntas: z.array(z.string().max(2000)).max(30),
  plano: PlanoSchema,
});
export const SalvarPlanoSchema = z.object({
  id: z.string().uuid().nullable(),
  nome: z.string().min(1).max(160),
  origem: z.enum(["cs", "comercial", "marketing", "outro"]),
  solicitante: z.string().max(200),
  briefing_texto: z.string().max(30000),
  briefing: BriefingSchema,
  perguntas: z.array(z.string().max(2000)).max(30),
  plano: PlanoSchema,
  inicio: DiaSchema.nullable(),
  fim: DiaSchema.nullable(),
  versao: z.string().nullable(),
});
export const ArgumentoSchema = z.object({
  id: z.string().uuid().nullable(),
  tipo: z.enum(TIPOS_ARGUMENTO),
  titulo: z.string().min(1).max(200),
  texto: z.string().min(1).max(15000),
  produto_id: z.string().uuid().nullable(),
  turma_id: z.string().uuid().nullable(),
  fonte: z.string().max(1000),
  valido_ate: DiaSchema.nullable(),
});
export const StatusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["rascunho", "em_revisao", "aprovado", "arquivado"]),
  versao: z.string(),
  comentario: z.string().max(5000).default(""),
});
export const IdSchema = z.object({ id: z.string().uuid() });
export const ArgumentoAcaoSchema = z.object({
  id: z.string().uuid(),
  acao: z.enum(["aprovar", "arquivar"]),
});
export const GerarPlanoSchema = SalvarPlanoSchema.pick({
  id: true,
  nome: true,
  origem: true,
  solicitante: true,
  briefing_texto: true,
  inicio: true,
  fim: true,
  versao: true,
}).extend({
  produtos: z.array(z.string().uuid()).max(40),
  canais: z.array(z.enum(["email", "whatsapp", "tarefa"])),
  observacoes: z.string().max(5000),
});
export function planoVazio(): Plano {
  return PlanoSchema.parse({
    objetivo: "",
    mensagem_central: "",
    ganchos: [],
    publicos: [],
    regua: [],
    metas: {
      abertura: "A definir",
      clique: "A definir",
      respostas: "A definir",
      reunioes: "A definir",
      vendas: "A definir",
    },
    riscos: [],
    remetente_nome: "Grou",
    remetente_email: "marketing@grougp.com.br",
    responder_para: "marketing@grougp.com.br",
  });
}
export function briefingVazio() {
  return BriefingSchema.parse({
    objetivo: "",
    oferta: "",
    produtos: [],
    publico: "",
    periodo: "",
    canais: ["email"],
    atendimento: "",
    observacoes: "",
  });
}
export function slugDoPlano(nome: string) {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
export function utmSugerida(url: string, nome: string, peca: string) {
  const u = new URL(url);
  u.searchParams.set("utm_source", "compass");
  u.searchParams.set("utm_medium", "email");
  u.searchParams.set("utm_campaign", slugDoPlano(nome));
  u.searchParams.set("utm_content", peca);
  return u.toString();
}
export type Checagem = Aviso & { peca?: string; codigo: string };
export function checarTexto(texto: string): Checagem[] {
  const regras: Array<[RegExp, string, string, "erro" | "atencao"]> = [
    [
      /certifica(?:ç|c)[aã]o\b/i,
      "capacitacao",
      "Usar Capacitação PDA, nunca Certificação para o curso.",
      "erro",
    ],
    [/[—–]/, "travessao", "Remover o travessão.", "erro"],
    [/\b(?:a|da|na|pela|uma)\s+Lumi\b/i, "lumi", "Lumi é masculino: o Lumi.", "erro"],
    [
      /\b(?:multa(?:s)?|autua(?:ç|c)[aã]o|fiscaliza(?:ç|c)[aã]o)\b/i,
      "ameaca",
      "Revisar ameaça de multa, autuação ou prazo de fiscalização.",
      "erro",
    ],
    [
      /\{\{\s*(?:primeiro_nome|empresa)(?:\s*[|}]|\s*$)/i,
      "variavel",
      "Nomes da base não são confiáveis; conferir antes de personalizar.",
      "atencao",
    ],
  ];
  return regras
    .filter(([re]) => re.test(texto))
    .map(([, codigo, texto, nivel]) => ({ codigo, texto, nivel }));
}
export function checarPlano(
  plano: Plano,
  inicio: string | null,
  fim: string | null,
  nome: string,
  feriados: string[] = FERIADOS_NACIONAIS.map((f) => f.data),
): Checagem[] {
  const a: Checagem[] = [];
  if (!inicio || !fim)
    a.push({ nivel: "erro", codigo: "periodo", texto: "Definir o início e o fim do plano." });
  if (inicio && fim && inicio > fim)
    a.push({ nivel: "erro", codigo: "periodo", texto: "O fim vem antes do início." });
  if (!plano.regua.length) a.push({ nivel: "erro", codigo: "regua", texto: "A régua está vazia." });
  a.push(...checarTexto([plano.objetivo, plano.mensagem_central, ...plano.ganchos].join("\n")));
  const chaves = plano.regua.map((p) => p.chave);
  const pubs = plano.publicos.map((p) => p.chave);
  if (new Set(chaves).size !== chaves.length || new Set(pubs).size !== pubs.length)
    a.push({
      nivel: "erro",
      codigo: "chaves",
      texto: "Chaves de peças e públicos precisam ser únicas.",
    });
  for (const p of plano.regua) {
    const add = (x: Checagem) => a.push({ ...x, peca: p.chave });
    const dia = new Date(`${p.data}T12:00:00Z`).getUTCDay();
    if ((inicio && p.data < inicio) || (fim && p.data > fim))
      add({ nivel: "erro", codigo: "fora_periodo", texto: "Data fora do período do plano." });
    if (dia === 0 || dia === 6 || feriados.includes(p.data))
      add({ nivel: "erro", codigo: "dia_util", texto: "Data em fim de semana ou feriado." });
    if (p.canal !== "email") continue;
    for (const x of avisosDoConteudo({ ...p, formato: p.formato }))
      add({ ...x, codigo: "conteudo" });
    checarTexto(`${p.assunto}\n${p.preheader}\n${p.corpo}`).forEach(add);
    if (Boolean(p.publico) === Boolean(p.reengajar))
      add({
        nivel: "erro",
        codigo: "destino",
        texto: "Escolher um público ou um reengajamento, não os dois.",
      });
    if (p.publico && !pubs.includes(p.publico))
      add({ nivel: "erro", codigo: "publico", texto: "Público não encontrado." });
    if (p.reengajar) {
      const origem = plano.regua.find((o) => o.chave === p.reengajar?.de);
      if (
        !origem ||
        origem.canal !== "email" ||
        origem.chave === p.chave ||
        `${origem.data} ${origem.hora}` >= `${p.data} ${p.hora}`
      )
        add({
          nivel: "erro",
          codigo: "reengajar",
          texto: "Reengajamento precisa apontar para um e-mail anterior.",
        });
    }
    const urls = [...p.corpo.matchAll(/https?:\/\/[^\s\])<>"']+/g)].map((m) => m[0]);
    for (const url of new Set(urls)) {
      try {
        const u = new URL(url);
        if (
          ["utm_source", "utm_medium", "utm_campaign", "utm_content"].some(
            (k) => !u.searchParams.get(k),
          )
        )
          add({
            nivel: "atencao",
            codigo: "utm",
            texto: `Link sem UTM completa. Sugestão: ${utmSugerida(url, nome, p.chave)}`,
          });
      } catch {
        add({ nivel: "erro", codigo: "link", texto: "Link inválido." });
      }
    }
  }
  return a;
}
export type AudienciaCampanha = { id: string; nome: string; dia: string; emails: string[] };
export function cansacoDaBase(
  pecas: Array<{ chave: string; data: string; emails: string[] }>,
  campanhas: AudienciaCampanha[],
) {
  return pecas.flatMap((p) =>
    campanhas
      .filter((c) => c.dia === p.data)
      .flatMap((c) => {
        const base = new Set(p.emails.map((e) => e.trim().toLowerCase()));
        const comuns = new Set(
          c.emails.map((e) => e.trim().toLowerCase()).filter((e) => base.has(e)),
        ).size;
        return comuns ? [{ peca: p.chave, campanha_id: c.id, campanha: c.nome, comuns }] : [];
      }),
  );
}
export function montarPublicacao(plano: Plano, nome: string) {
  return {
    segmentos: plano.publicos.map((p) => ({
      chave: p.chave,
      nome: `${nome} · ${p.nome}`.slice(0, 160),
      descricao: p.justificativa,
      regras: p.regras,
    })),
    campanhas: plano.regua
      .filter((p) => p.canal === "email")
      .sort((a, b) => `${a.data} ${a.hora}`.localeCompare(`${b.data} ${b.hora}`))
      .map((p) => ({
        chave: p.chave,
        nome: `${nome} · ${p.chave} · ${p.data}`.slice(0, 160),
        assunto: p.assunto,
        preheader: p.preheader,
        corpo: p.corpo,
        formato: p.formato,
        imagem_topo: p.imagem_topo,
        publico: p.publico,
        origem: p.reengajar?.de ?? null,
        reengajar: p.reengajar?.criterio ?? null,
        remetente_nome: plano.remetente_nome,
        remetente_email: plano.remetente_email,
        responder_para: plano.responder_para,
        status: "rascunho" as const,
        agendada_para: null,
      })),
  };
}
export function argumentoValido(
  a: { aprovado: boolean; arquivado?: boolean; valido_ate: string | null },
  hoje: string,
) {
  return a.aprovado && !a.arquivado && (!a.valido_ate || a.valido_ate >= hoje);
}
export function podeAprovar(gestor: boolean, avisos: Checagem[]) {
  return gestor && !avisos.some((a) => a.nivel === "erro");
}

/** Na visão geral do gerador, só o rascunho pode ser excluído. */
export function podeExcluirPlano(status: string) {
  return status === "rascunho";
}
