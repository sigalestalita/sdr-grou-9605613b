import { describe, expect, it } from "vitest";
import {
  desembrulharAutomacao,
  extrairJson,
  formatoParaIa,
  lerAutomacaoDaIa,
  lerRespostaDaIa,
  normalizarAutomacaoDaIa,
} from "./ia";
import {
  AutomacaoSchema,
  CENARIOS,
  DESTINOS,
  ENTIDADES,
  OPERADORES,
  TIPOS_GATILHO,
  TIPOS_PASSO,
  problemasDaAutomacao,
} from "./modelo";

const errosDoZod = (v: unknown) => {
  const r = AutomacaoSchema.safeParse(v);
  return r.success ? "" : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
};

/*
 * Saída real-looking que gerou o erro relatado pelo marketing:
 * "gatilho.tipo: Required; gatilho.entidade: Required; condicoes.0.campo: Required;
 *  condicoes.0.op: Required; condicoes.1.campo: Required; condicoes.1.op: Required;
 *  passos.0: Invalid input"
 */
const SAIDA_DO_ERRO = {
  explicacao:
    "Quando um lead clicar em um e-mail de campanha, a SDR recebe um aviso. Confira a campanha.",
  automacao: {
    nome: "Lead clicou no e-mail: avisar a SDR",
    descricao: "Aviso imediato para a SDR quando o lead clica.",
    gatilho: { type: "email_clicked", entity: "lead" },
    condicoes: [
      { field: "priority", operator: "igual", value: "alta" },
      { field: "email", operador: "preenchido" },
    ],
    passos: [
      {
        action: "notificar",
        to: "sdr",
        title: "{{nome}} clicou no e-mail: ligar hoje",
        message: "Lead engajado, aproveite o momento.",
      },
    ],
    limite_diario: 200,
  },
};

describe("IA das automações: normalizar e validar a resposta", () => {
  it("reproduz o erro relatado e passa depois de normalizar", () => {
    expect(errosDoZod(SAIDA_DO_ERRO.automacao)).toBe(
      "gatilho.tipo: Required; gatilho.entidade: Required; condicoes.0.campo: Required; " +
        "condicoes.0.op: Required; condicoes.1.campo: Required; condicoes.1.op: Required; " +
        "passos.0: Invalid input",
    );
    const r = lerAutomacaoDaIa(SAIDA_DO_ERRO.automacao);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.automacao.gatilho).toEqual({ tipo: "email_clicado", entidade: "lead" });
    expect(r.automacao.condicoes).toEqual([
      { campo: "priority", op: "igual", valor: "alta" },
      { campo: "email", op: "preenchido" },
    ]);
    expect(r.automacao.passos).toEqual([
      {
        tipo: "notificar",
        para: "sdr",
        titulo: "{{nome}} clicou no e-mail: ligar hoje",
        mensagem: "Lead engajado, aproveite o momento.",
      },
    ]);
    expect(r.avisos).toEqual([]);
    expect(problemasDaAutomacao(r.automacao)).toEqual([]);
  });

  it("lê os argumentos da ferramenta no formato novo (automacao_json com ```json)", () => {
    const args = JSON.stringify({
      explicacao: "Kickoff três dias depois da venda.",
      automacao_json:
        "```json\n" +
        JSON.stringify({
          nome: "Venda ganha: kickoff",
          gatilho: { tipo: "ganho", entidade: "negocio" },
          condicoes: [],
          passos: [
            { tipo: "esperar", dias: 3 },
            { tipo: "criar_tarefa", para: "cs", titulo: "Kickoff de {{empresa}}" },
          ],
        }) +
        "\n```",
    });
    const resp = lerRespostaDaIa(args);
    expect(resp?.explicacao).toBe("Kickoff três dias depois da venda.");
    const r = lerAutomacaoDaIa(resp?.automacao);
    expect(r.ok && r.automacao.passos.map((p) => p.tipo)).toEqual(["esperar", "criar_tarefa"]);
  });

  it("aceita o formato antigo ({explicacao, automacao: {…}}) sem mudar nada", () => {
    const resp = lerRespostaDaIa(
      JSON.stringify({ explicacao: "ok", automacao: CENARIOS[0].automacao }),
    );
    expect(resp?.automacao).toEqual(CENARIOS[0].automacao);
  });

  it("IA que respondeu em texto, com o JSON no meio e embrulhado em {automacao: …}", () => {
    const conteudo =
      "Claro! Segue a automação:\n```json\n" +
      JSON.stringify({
        automacao: {
          nome: "Ticket urgente",
          gatilho: { tipo: "criado", entidade: "ticket" },
          condicoes: [{ campo: "prioridade", op: "igual", valor: "urgente" }],
          passos: [{ tipo: "notificar", para: "gestao", titulo: "Ticket urgente: {{nome}}" }],
        },
      }) +
      "\n```\nQualquer coisa, é só pedir.";
    const resp = lerRespostaDaIa(undefined, conteudo);
    const r = lerAutomacaoDaIa(resp?.automacao);
    expect(r.ok).toBe(true);
    expect(r.ok && r.automacao.gatilho).toEqual({ tipo: "criado", entidade: "ticket" });
  });

  it("formato todo em inglês (trigger/conditions/steps, type/entity/field/operator)", () => {
    const r = lerAutomacaoDaIa({
      name: "Big deal won",
      trigger: { type: "won" },
      conditions: [{ field: "amount", operator: ">", value: "10000" }],
      steps: [
        { type: "wait", days: "3", hours: 0 },
        { type: "create_task", to: "owner", title: "Kickoff de {{empresa}}", due_days: "2" },
        { type: "notify", to: "manager", title: "Venda grande: {{nome}}" },
      ],
      daily_limit: "50",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // "won" só vale para negócio: a entidade é completada.
    expect(r.automacao.gatilho).toEqual({ tipo: "ganho", entidade: "negocio" });
    expect(r.automacao.condicoes).toEqual([{ campo: "amount", op: "maior", valor: "10000" }]);
    expect(r.automacao.passos).toEqual([
      { tipo: "esperar", dias: 3, horas: 0 },
      {
        tipo: "criar_tarefa",
        para: "responsavel",
        titulo: "Kickoff de {{empresa}}",
        prazo_dias: 2,
      },
      { tipo: "notificar", para: "gestao", titulo: "Venda grande: {{nome}}" },
    ]);
    expect(r.automacao.limite_diario).toBe(50);
  });

  it("retira passos de tipo que o Compass não tem e avisa, sem derrubar a automação", () => {
    const r = lerAutomacaoDaIa({
      nome: "Lead novo",
      gatilho: { tipo: "criado", entidade: "lead" },
      condicoes: [],
      passos: [
        { tipo: "enviar_sms", texto: "Oi {{primeiro_nome}}" },
        { tipo: "notificar", para: "sdr", titulo: "Lead novo: {{nome}}" },
        { tipo: "atualizar_planilha", planilha: "Leads" },
        {},
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.automacao.passos).toEqual([
      { tipo: "notificar", para: "sdr", titulo: "Lead novo: {{nome}}" },
    ]);
    expect(r.avisos).toEqual([
      "O passo 1 (“enviar_sms”) não existe nas automações do Compass e foi retirado.",
      "O passo 3 (“atualizar_planilha”) não existe nas automações do Compass e foi retirado.",
      "O passo 4 (sem tipo) não existe nas automações do Compass e foi retirado.",
    ]);
  });

  it("ramo 'se' com then/else, condition e passos de tipo desconhecido lá dentro", () => {
    const r = lerAutomacaoDaIa({
      nome: "Boas-vindas",
      gatilho: { tipo: "criado", entidade: "lead" },
      passos: [
        {
          id: "bv",
          type: "send_email",
          to: "contato",
          subject: "Oi {{primeiro_nome}}",
          body: "Bem-vindo!",
        },
        { type: "wait", hours: 48 },
        {
          type: "if",
          condition: { type: "opened", step: "bv" },
          then: [{ type: "notify", to: "sdr", title: "Abriu" }],
          else: [{ type: "ligar_por_voip" }, { type: "email", subject: "Lembrete", body: "Oi!" }],
        },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [email, espera, se] = r.automacao.passos;
    expect(email).toMatchObject({ tipo: "enviar_email", assunto: "Oi {{primeiro_nome}}" });
    expect(espera).toEqual({ tipo: "esperar", dias: 2, horas: 0 });
    expect(se).toMatchObject({
      tipo: "se",
      condicao: { tipo: "abriu_email", passo: "bv" },
      entao: [{ tipo: "notificar", para: "sdr", titulo: "Abriu" }],
      senao: [{ tipo: "enviar_email", assunto: "Lembrete", corpo: "Oi!" }],
    });
    expect(r.avisos).toEqual([
      "O passo 3.não.1 (“ligar_por_voip”) não existe nas automações do Compass e foi retirado.",
    ]);
    expect(problemasDaAutomacao(r.automacao)).toEqual([]);
  });

  it("objetos vazios continuam inválidos: gatilho e condições nunca são inventados nem descartados", () => {
    const r = lerAutomacaoDaIa({
      nome: "Vazia",
      gatilho: {},
      condicoes: [{}, {}],
      passos: [{}],
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros).toEqual(
      expect.arrayContaining([
        "gatilho.tipo: Required",
        "gatilho.entidade: Required",
        "condicoes.0.campo: Required",
        "condicoes.1.op: Required",
        "passos: Array must contain at least 1 element(s)",
      ]),
    );
    expect(r.avisos).toHaveLength(1);
  });

  it("saídas válidas (todos os cenários prontos) passam iguais e sem avisos", () => {
    for (const c of CENARIOS) {
      const r = lerAutomacaoDaIa(c.automacao);
      expect(r.ok, c.id).toBe(true);
      if (!r.ok) continue;
      expect(r.automacao, c.id).toEqual(AutomacaoSchema.parse(c.automacao));
      expect(r.avisos, c.id).toEqual([]);
    }
  });

  it("extrairJson e desembrulharAutomacao", () => {
    expect(extrairJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extrairJson('Aqui está: {"a": 1} ok')).toEqual({ a: 1 });
    expect(extrairJson("sem json")).toBeUndefined();
    const a = { nome: "x", gatilho: { tipo: "criado", entidade: "lead" }, passos: [] };
    expect(desembrulharAutomacao({ resultado: { automacao: JSON.stringify(a) } })).toEqual(a);
    expect(desembrulharAutomacao([a])).toEqual(a);
    expect(desembrulharAutomacao({ automacao: {}, automacao_json: JSON.stringify(a) })).toEqual(a);
  });

  it("gatilho como texto e entidade fora do gatilho", () => {
    const { automacao } = normalizarAutomacaoDaIa({
      nome: "x",
      entidade: "deal",
      gatilho: "stage_change",
      passos: [],
    });
    expect((automacao as { gatilho: unknown }).gatilho).toEqual({
      tipo: "etapa",
      entidade: "negocio",
    });
  });
});

describe("IA das automações: formato no prompt", () => {
  const f = formatoParaIa();

  it("lista os valores permitidos a partir do código", () => {
    for (const v of [...TIPOS_GATILHO, ...ENTIDADES, ...OPERADORES, ...TIPOS_PASSO, ...DESTINOS])
      expect(f, v).toContain(v);
    expect(f).toContain('"campo": texto');
    expect(f).toContain('"op": ' + OPERADORES.join("|"));
    expect(f).toContain('"tipo": ' + TIPOS_GATILHO.join("|"));
    expect(f).toContain('"entidade": ' + ENTIDADES.join("|"));
  });

  it("descreve cada tipo de passo com as chaves do schema", () => {
    for (const t of TIPOS_PASSO) expect(f).toMatch(new RegExp(`- \\{"tipo": ${t}[,}]`));
    expect(f).toContain('"entao"?: [PASSO]');
    expect(f).toContain('"url": url https://…');
  });

  it("os exemplos do prompt são automações válidas", () => {
    const exemplos = f
      .split("\n")
      .filter((l) => l.startsWith('{"nome"'))
      .map((l) => JSON.parse(l));
    expect(exemplos.length).toBeGreaterThan(0);
    for (const e of exemplos) expect(AutomacaoSchema.safeParse(e).success).toBe(true);
  });
});
