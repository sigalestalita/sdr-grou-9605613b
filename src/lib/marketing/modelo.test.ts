import { describe, expect, it } from "vitest";
import { RegrasSchema } from "@/lib/email-marketing/regras";
import {
  argumentoValido,
  cansacoDaBase,
  checarPlano,
  checarTexto,
  montarPublicacao,
  PecaSchema,
  planoVazio,
  podeAprovar,
  podeExcluirPlano,
  utmSugerida,
  type Plano,
} from "./modelo";

function exemplo(): Plano {
  return {
    ...planoVazio(),
    objetivo: "Oferecer Capacitação PDA",
    publicos: [
      {
        chave: "clientes",
        nome: "Clientes",
        justificativa: "Relacionamento ativo",
        regras: RegrasSchema.parse({ cliente: "sim" }),
      },
    ],
    regua: [
      PecaSchema.parse({
        chave: "E1",
        data: "2026-12-03",
        hora: "09:00",
        canal: "email",
        publico: "clientes",
        reengajar: null,
        assunto: "Capacitação PDA",
        preheader: "Turma aberta",
        corpo:
          "Conheça a turma.\n\n[[Saiba mais|https://grougp.com.br/?utm_source=compass&utm_medium=email&utm_campaign=natal-2026&utm_content=E1]]",
        objetivo_da_peca: "Apresentar a turma",
      }),
    ],
  };
}
describe("Regras de texto da Grou", () => {
  it("recusa Certificação PDA para o curso", () =>
    expect(checarTexto("Certificação PDA")).toContainEqual(
      expect.objectContaining({ codigo: "capacitacao", nivel: "erro" }),
    ));
  it("permite Capacitação PDA e certificado de conclusão", () =>
    expect(checarTexto("Capacitação PDA com certificado de conclusão")).toEqual([]));
  it.each(["—", "–"])("recusa o travessão %s", (s) =>
    expect(checarTexto(`Oferta ${s} PDA`)).toContainEqual(
      expect.objectContaining({ codigo: "travessao", nivel: "erro" }),
    ),
  );
  it.each(["a Lumi", "da Lumi"])("recusa %s", (s) =>
    expect(checarTexto(s)).toContainEqual(
      expect.objectContaining({ codigo: "lumi", nivel: "erro" }),
    ),
  );
  it("permite o Lumi", () => expect(checarTexto("Conheça o Lumi")).toEqual([]));
  it.each(["Você receberá multa", "Sua empresa sofrerá autuação", "Prazo de fiscalização"])(
    "bloqueia ameaça %s",
    (s) =>
      expect(checarTexto(s)).toContainEqual(
        expect.objectContaining({ codigo: "ameaca", nivel: "erro" }),
      ),
  );
  it.each(["{{primeiro_nome}}", "{{empresa}}"])("avisa sobre nomes não confiáveis %s", (s) =>
    expect(checarTexto(s)).toContainEqual(
      expect.objectContaining({ codigo: "variavel", nivel: "atencao" }),
    ),
  );
});
describe("Datas e conteúdos", () => {
  it("bloqueia e-mail vazio pelo mesmo verificador do editor", () => {
    const p = exemplo();
    const e = p.regua[0];
    if (!e) throw new Error("Exemplo ausente");
    e.assunto = "";
    e.corpo = "";
    expect(
      checarPlano(p, "2026-12-03", "2026-12-21", "Natal").filter(
        (a) => a.codigo === "conteudo" && a.nivel === "erro",
      ),
    ).toHaveLength(2);
  });
  it("recusa datas fora de 03/12 a 21/12", () => {
    const p = exemplo();
    const e = p.regua[0];
    if (!e) throw new Error("Exemplo ausente");
    e.data = "2026-12-22";
    expect(checarPlano(p, "2026-12-03", "2026-12-21", "Natal")).toContainEqual(
      expect.objectContaining({ codigo: "fora_periodo", nivel: "erro" }),
    );
  });
  it("recusa sábado", () => {
    const p = exemplo();
    const e = p.regua[0];
    if (!e) throw new Error("Exemplo ausente");
    e.data = "2026-12-05";
    expect(checarPlano(p, "2026-12-03", "2026-12-21", "Natal")).toContainEqual(
      expect.objectContaining({ codigo: "dia_util", nivel: "erro" }),
    );
  });
  it("recusa feriado nacional", () => {
    const p = exemplo();
    const e = p.regua[0];
    if (!e) throw new Error("Exemplo ausente");
    e.data = "2026-12-25";
    expect(checarPlano(p, "2026-12-03", "2026-12-31", "Natal")).toContainEqual(
      expect.objectContaining({ codigo: "dia_util", nivel: "erro" }),
    );
  });
  it("recusa feriado configurado pela gestão", () => {
    expect(
      checarPlano(exemplo(), "2026-12-03", "2026-12-21", "Natal", ["2026-12-03"]),
    ).toContainEqual(expect.objectContaining({ codigo: "dia_util" }));
  });
  it("avisa link sem UTM e sugere as quatro marcações", () => {
    const u = new URL(utmSugerida("https://wa.me/5551991892049?text=Oi", "Natal 2026", "E1"));
    expect(Object.fromEntries(u.searchParams)).toEqual({
      text: "Oi",
      utm_source: "compass",
      utm_medium: "email",
      utm_campaign: "natal-2026",
      utm_content: "E1",
    });
    const p = exemplo();
    const e = p.regua[0];
    if (!e) throw new Error("Exemplo ausente");
    e.corpo = "[[Quero|https://wa.me/5551991892049]]";
    expect(checarPlano(p, "2026-12-03", "2026-12-21", "Natal")).toContainEqual(
      expect.objectContaining({ codigo: "utm", nivel: "atencao" }),
    );
  });
});
describe("Cansaço da base", () => {
  it("conta contatos únicos em comum no mesmo dia, sem diferenciar maiúsculas", () =>
    expect(
      cansacoDaBase(
        [{ chave: "E1", data: "2026-12-03", emails: ["A@exemplo.com", "b@exemplo.com"] }],
        [
          {
            id: "c1",
            nome: "Outra",
            dia: "2026-12-03",
            emails: ["a@exemplo.com", "a@exemplo.com", "c@exemplo.com"],
          },
        ],
      ),
    ).toEqual([{ peca: "E1", campanha_id: "c1", campanha: "Outra", comuns: 1 }]));
  it("não acusa campanhas em outro dia", () =>
    expect(
      cansacoDaBase(
        [{ chave: "E1", data: "2026-12-03", emails: ["a@exemplo.com"] }],
        [{ id: "c1", nome: "Outra", dia: "2026-12-04", emails: ["a@exemplo.com"] }],
      ),
    ).toEqual([]));
  it("não acusa públicos sem contatos em comum", () =>
    expect(
      cansacoDaBase(
        [{ chave: "E1", data: "2026-12-03", emails: ["a@exemplo.com"] }],
        [{ id: "c1", nome: "Outra", dia: "2026-12-03", emails: ["b@exemplo.com"] }],
      ),
    ).toEqual([]));
});
describe("Publicar só rascunhos", () => {
  it("não agenda e preserva o mesmo formato de regras", () => {
    const r = montarPublicacao(exemplo(), "Natal");
    expect(r.campanhas[0]).toMatchObject({
      status: "rascunho",
      agendada_para: null,
      formato: "texto",
      remetente_email: "marketing@grougp.com.br",
    });
    expect(r.segmentos[0]?.regras).toEqual(RegrasSchema.parse({ cliente: "sim" }));
  });
  it("montador de e-mails continua separando WhatsApp e tarefas", () => {
    const p = exemplo();
    const e = p.regua[0];
    if (!e) throw new Error("Exemplo ausente");
    p.regua.push({ ...e, chave: "W1", canal: "whatsapp" }, { ...e, chave: "T1", canal: "tarefa" });
    expect(montarPublicacao(p, "Natal").campanhas.map((e) => e.chave)).toEqual(["E1"]);
  });
  it("liga E2 a E1 para quem não abriu", () => {
    const p = exemplo();
    const e = p.regua[0];
    if (!e) throw new Error("Exemplo ausente");
    p.regua.push({
      ...e,
      chave: "E2",
      data: "2026-12-10",
      publico: null,
      reengajar: { de: "E1", criterio: "nao_abriu" },
    });
    expect(montarPublicacao(p, "Natal").campanhas[1]).toMatchObject({
      origem: "E1",
      reengajar: "nao_abriu",
      publico: null,
      status: "rascunho",
    });
  });
  it("erro impede aprovar mesmo sendo gestor", () =>
    expect(podeAprovar(true, [{ codigo: "conteudo", nivel: "erro", texto: "Corpo vazio" }])).toBe(
      false,
    ));
  it("só gestão pode aprovar", () => {
    expect(podeAprovar(false, [])).toBe(false);
    expect(podeAprovar(true, [])).toBe(true);
  });
  it("aviso não impede aprovação", () =>
    expect(podeAprovar(true, [{ codigo: "utm", nivel: "atencao", texto: "Sem UTM" }])).toBe(true));
  it("só o rascunho pode ser excluído na lista", () => {
    expect(podeExcluirPlano("rascunho")).toBe(true);
    for (const status of [
      "em_revisao",
      "aprovado_solicitantes",
      "aprovado",
      "publicado",
      "arquivado",
      "",
    ])
      expect(podeExcluirPlano(status)).toBe(false);
  });
});
describe("Biblioteca usada na IA", () => {
  it("não usa argumento pendente", () =>
    expect(argumentoValido({ aprovado: false, valido_ate: null }, "2026-12-02")).toBe(false));
  it("não usa argumento arquivado", () =>
    expect(
      argumentoValido({ aprovado: true, arquivado: true, valido_ate: null }, "2026-12-02"),
    ).toBe(false));
  it("prova NR-1 vale até 31/03/2027, não depois", () => {
    expect(argumentoValido({ aprovado: true, valido_ate: "2027-03-31" }, "2027-03-31")).toBe(true);
    expect(argumentoValido({ aprovado: true, valido_ate: "2027-03-31" }, "2027-04-01")).toBe(false);
  });
});
