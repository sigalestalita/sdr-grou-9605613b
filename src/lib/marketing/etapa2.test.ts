import { describe, expect, it } from "vitest";
import { RegrasSchema } from "@/lib/email-marketing/regras";
import { AutomacaoSchema, todosOsPassos } from "@/lib/automacoes/modelo";
import { PecaSchema, planoVazio, type Plano, type Peca } from "./modelo";
import {
  checarWhatsApp,
  checarEtapa2,
  prazoMeta,
  publicoWhatsApp,
  montarWhatsApp,
  montarAutomacoes,
  comentariosBloqueiam,
} from "./etapa2";
function peca(patch: Partial<Peca> = {}): Peca {
  return PecaSchema.parse({
    chave: "W1",
    canal: "whatsapp",
    data: "2026-12-08",
    hora: "09:00",
    publico: "clientes",
    reengajar: null,
    assunto: "",
    preheader: "",
    corpo: "",
    objetivo_da_peca: "Relacionamento",
    modelo: "Conheça a Capacitação PDA!",
    cabecalho: "Grou",
    rodape: "Time Grou",
    botoes: [
      { type: "QUICK_REPLY", text: "Quero saber mais" },
      { type: "QUICK_REPLY", text: "Agora não" },
    ],
    ...patch,
  });
}
function plano(): Plano {
  return {
    ...planoVazio(),
    publicos: [
      {
        chave: "clientes",
        nome: "Clientes",
        justificativa: "Relacionamento",
        regras: RegrasSchema.parse({ cliente: "sim" }),
      },
    ],
    regua: [
      peca({
        chave: "E1",
        canal: "email",
        data: "2026-12-03",
        assunto: "Capacitação PDA",
        corpo: "Conheça a Capacitação PDA",
      }),
      peca(),
    ],
  };
}
const erro = (p: Partial<Peca>, codigo: string) =>
  expect(checarWhatsApp(peca(p))).toContainEqual(
    expect.objectContaining({ codigo, nivel: "erro" }),
  );
describe("WhatsApp da régua", () => {
  it("aceita 600 caracteres", () =>
    expect(
      checarWhatsApp(peca({ modelo: "x".repeat(600) })).filter((a) => a.nivel === "erro"),
    ).toEqual([]));
  it("recusa mais de 600", () => erro({ modelo: "x".repeat(601) }, "wa_tamanho"));
  it("recusa cabeçalho acima de 60", () => erro({ cabecalho: "x".repeat(61) }, "wa_cabecalho"));
  it("recusa rodapé acima de 60", () => erro({ rodape: "x".repeat(61) }, "wa_cabecalho"));
  it("aceita botão com 25", () =>
    expect(
      checarWhatsApp(
        peca({
          botoes: [
            { type: "QUICK_REPLY", text: "x".repeat(25) },
            { type: "QUICK_REPLY", text: "Agora não" },
          ],
        }),
      ).some((a) => a.codigo === "wa_botao"),
    ).toBe(false));
  it("recusa botão acima de 25", () =>
    erro({ botoes: [{ type: "QUICK_REPLY", text: "x".repeat(26) }] }, "wa_botao"));
  it("exige saída Agora não", () =>
    erro({ botoes: [{ type: "QUICK_REPLY", text: "Quero" }] }, "wa_saida"));
  it("exige marketing", () => erro({ categoria: "utility" }, "wa_categoria"));
  it("recusa link encurtado", () => erro({ modelo: "Veja https://bit.ly/abc" }, "wa_encurtador"));
  it("recusa variável de nome", () => erro({ modelo: "Olá {{primeiro_nome}}" }, "wa_variavel"));
  it("aplica regra Capacitação também ao WhatsApp", () =>
    erro({ modelo: "Certificação PDA" }, "capacitacao"));
  it("exige fonte aprovada para promessa", () =>
    expect(checarWhatsApp(peca({ modelo: "Ganhe um presente" }), [], [])).toContainEqual(
      expect.objectContaining({ codigo: "wa_promessa", nivel: "erro" }),
    ));
  it("não aceita números fora das fontes", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(
      checarWhatsApp(
        peca({ modelo: "Ganhe 50% de desconto", fontes: [id] }),
        [],
        [{ id, texto: "Ganhe 10% de desconto" }],
      ),
    ).toContainEqual(expect.objectContaining({ codigo: "wa_promessa", nivel: "erro" }));
  });
  it("não aceita presente sustentado só por fonte institucional", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(
      checarWhatsApp(
        peca({ modelo: "Ganhe um presente", fontes: [id] }),
        [],
        [{ id, texto: "A Grou é um ecossistema" }],
      ),
    ).toContainEqual(expect.objectContaining({ codigo: "wa_promessa", nivel: "erro" }));
  });
  it("calcula 2 dias úteis para terça 08/12", () =>
    expect(prazoMeta("2026-12-08")).toBe("2026-12-04"));
  it("pula feriado no prazo Meta", () =>
    expect(prazoMeta("2026-12-08", ["2026-12-07"])).toBe("2026-12-03"));
});
describe("Público WhatsApp sem alargamento", () => {
  it("traduz carteira, tipo, etapa e datas", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(
      publicoWhatsApp(
        RegrasSchema.parse({
          carteiras: [id],
          etapas: [id],
          tipos: ["empresa"],
          prioridades: ["alta"],
          criado_desde: "2026-12-03",
          criado_ate: "2026-12-21",
        }),
      ),
    ).toMatchObject({
      source: "filters",
      filters: {
        carteiras: [id],
        stageIds: [id],
        leadType: ["empresa"],
        priorities: ["alta"],
        createdFrom: "2026-12-03",
        createdTo: "2026-12-21",
      },
    });
  });
  it.each([
    { cliente: "sim" },
    { excluir_emails: ["grougp.com.br"] },
    { base: "marketing" },
    { email_contem: "grou" },
    { condicoes: [{ campo: "empresa_nome", operador: "contem", valor: "grou" }] },
  ])("não ignora regra incompatível %j", (r) =>
    expect(publicoWhatsApp(RegrasSchema.parse(r))).toBeNull(),
  );
  it("não aceita prioridade fora do WhatsApp", () =>
    expect(publicoWhatsApp(RegrasSchema.parse({ prioridades: ["fora_icp"] }))).toBeNull());
  it("público incompatível fica vazio, nunca todos", () =>
    expect(montarWhatsApp(plano(), "Natal", "2026-12-21")[0]?.audience_filters).toEqual({
      source: "phones",
      phones: [],
    }));
  it("publica WhatsApp draft com data Brasília e validade do fim", () =>
    expect(montarWhatsApp(plano(), "Natal", "2026-12-21")[0]).toMatchObject({
      status: "draft",
      category: "marketing",
      variables: [],
      valido_ate: "2026-12-21",
      scheduled_at: "2026-12-08T12:00:00.000Z",
    }));
});
describe("Automações desligadas e pendências", () => {
  it.each(["cs_responsavel", "comercial_responsavel"] as const)(
    "resolve %s por empresa",
    (para) => {
      const p = plano();
      p.regua.push(
        peca({
          chave: "T1",
          canal: "tarefa",
          referencia: "E1",
          para,
          titulo: "Entrar em contato",
          instrucao: "Conversar sobre Capacitação PDA",
        }),
      );
      const a = montarAutomacoes(p, "Natal").automacoes[0];
      expect(a).toMatchObject({
        estado: "desligada",
        referencia: "E1",
        gatilho: { tipo: "email_clicado", entidade: "lead" },
        passos: [
          {
            tipo: "criar_tarefa",
            para: para === "cs_responsavel" ? "cs_empresa" : "comercial_empresa",
            vencimento_em: "2026-12-08T12:00:00.000Z",
          },
        ],
      });
      expect(AutomacaoSchema.safeParse(a).success).toBe(true);
    },
  );
  it("preserva pessoa fixa", () => {
    const p = plano(),
      id = "11111111-1111-4111-8111-111111111111";
    p.regua.push(
      peca({
        chave: "T1",
        canal: "tarefa",
        referencia: "E1",
        para: id,
        titulo: "Contato",
        instrucao: "Conversar",
      }),
    );
    expect(montarAutomacoes(p, "Natal").automacoes[0]?.passos[0]).toMatchObject({ para: id });
  });
  it("abriu 2x usa email_aberto e mínimo de duas", () => {
    const p = plano();
    p.regua.push(
      peca({
        chave: "T1",
        canal: "tarefa",
        referencia: "E1",
        gatilho: "abriu_2x",
        titulo: "Contato",
        instrucao: "Conversar",
      }),
    );
    expect(montarAutomacoes(p, "Natal").automacoes[0]?.gatilho).toMatchObject({
      tipo: "email_aberto",
      min_aberturas: 2,
    });
  });
  it("Quero WhatsApp vira pendência e nenhuma automação", () => {
    const p = plano();
    p.regua.push(
      peca({
        chave: "T1",
        canal: "tarefa",
        referencia: "W1",
        gatilho: "respondeu_whatsapp_quero",
        titulo: "Contato",
        instrucao: "Conversar",
      }),
    );
    const r = montarAutomacoes(p, "Natal");
    expect(r.automacoes).toEqual([]);
    expect(r.pendencias[0]?.chave).toBe("T1");
  });
  it("nutrição de 2 emails usa esperas, editor existente e guardas por envio", () => {
    const p = plano();
    p.nutricao = {
      principal: "E1",
      dias: 5,
      emails: ["N1", "N2"].map((chave) => ({
        chave,
        dias: 3,
        assunto: "Capacitação PDA",
        preheader: "Turma",
        corpo: "Conheça a turma",
        formato: "texto",
        imagem_topo: null,
      })),
    };
    const a = montarAutomacoes(p, "Natal").automacoes[0];
    if (!a) throw new Error("Nutrição ausente");
    expect(a).toMatchObject({
      estado: "desligada",
      referencia: "E1",
      gatilho: { tipo: "email_clicado" },
    });
    const passos = todosOsPassos(a.passos);
    expect(
      passos.filter((s) => s.tipo === "esperar").map((s) => (s.tipo === "esperar" ? s.dias : null)),
    ).toEqual([5, 3]);
    expect(passos.filter((s) => s.tipo === "enviar_email")).toHaveLength(2);
    expect(
      passos.filter((s) => s.tipo === "se").map((s) => (s.tipo === "se" ? s.condicao.tipo : null)),
    ).toEqual(["campanha_sem_retorno", "campanha_sem_retorno"]);
  });
  it("comentário aberto bloqueante impede aprovação", () =>
    expect(comentariosBloqueiam([{ bloqueante: true, resolvido: false }])).toBe(true));
  it("comentário resolvido não bloqueia", () =>
    expect(comentariosBloqueiam([{ bloqueante: true, resolvido: true }])).toBe(false));
  it("comentário comum aberto não bloqueia", () =>
    expect(comentariosBloqueiam([{ bloqueante: false, resolvido: false }])).toBe(false));
  it("referências do Natal não são revalidadas como novos modelos", () =>
    expect(checarEtapa2(plano(), [], [], ["W1"]).some((c) => c.peca === "W1")).toBe(false));
});
