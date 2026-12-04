import { describe, expect, it } from "vitest";
import { RegrasSchema } from "@/lib/email-marketing/regras";
import { PecaSchema, planoVazio, type Plano } from "./modelo";
import { disparosParaAgendar, fluxoDoPlano, mesesDoCalendario, momentoDaPeca } from "./agenda";

const peca = (p: Record<string, unknown>) =>
  PecaSchema.parse({
    publico: null,
    reengajar: null,
    assunto: "",
    preheader: "",
    corpo: "",
    objetivo_da_peca: "",
    hora: "09:00",
    canal: "email",
    ...p,
  });

function plano(): Plano {
  return {
    ...planoVazio(),
    publicos: [
      {
        chave: "clientes",
        nome: "Clientes ativos",
        justificativa: "",
        regras: RegrasSchema.parse({}),
      },
    ],
    regua: [
      peca({ chave: "E2", data: "2027-01-14", reengajar: { de: "E1", criterio: "nao_abriu" } }),
      peca({ chave: "E1", data: "2027-01-12", publico: "clientes", assunto: "Turma nova" }),
      peca({
        chave: "W1",
        data: "2027-01-13",
        hora: "10:30",
        canal: "whatsapp",
        publico: "clientes",
      }),
      peca({
        chave: "T1",
        data: "2027-01-12",
        hora: "15:00",
        canal: "tarefa",
        referencia: "E1",
        titulo: "Ligar para quem clicou",
      }),
    ],
    nutricao: {
      principal: "E1",
      dias: 2,
      emails: [
        { chave: "N1", dias: 2, assunto: "Mais sobre a turma", preheader: "", corpo: "" },
        { chave: "N2", dias: 3, assunto: "Últimas vagas", preheader: "", corpo: "" },
      ].map((e) => ({ ...e, formato: "texto" as const, imagem_topo: null })),
    },
  };
}

describe("momentoDaPeca", () => {
  it("usa o horário de Brasília", () => {
    expect(momentoDaPeca("2027-01-12", "09:00")).toBe("2027-01-12T12:00:00.000Z");
  });
});

describe("fluxoDoPlano", () => {
  it("põe reengajamento, tarefa e nutrição abaixo da peça de origem", () => {
    const f = fluxoDoPlano(plano());
    expect(f.map((p) => [p.chave, p.nivel])).toEqual([
      ["E1", 0],
      ["N1", 1],
      ["N2", 1],
      ["T1", 1],
      ["E2", 1],
      ["W1", 0],
    ]);
    expect(f[0].para).toBe("Clientes ativos");
    expect(f[1].para).toBe("quem clicou em E1, 2 dias depois");
    expect(f[2].para).toBe("quem clicou em E1, 5 dias depois");
    expect(f[3].para).toBe("quem clicou em E1 → CS responsável");
    expect(f[4].para).toBe("quem não abriu E1");
  });
});

describe("mesesDoCalendario", () => {
  it("cobre o período com semanas completas e marca feriados", () => {
    const m = mesesDoCalendario(
      plano(),
      "2027-01-11",
      "2027-01-29",
      [{ data: "2027-01-01", nome: "Confraternização" }],
      "2026-12-04",
    );
    expect(m).toHaveLength(1);
    expect(m[0].mes).toBe("2027-01");
    expect(m[0].semanas[0][0].data).toBe("2026-12-27");
    expect(m[0].semanas.flat().find((d) => d.data === "2027-01-01")?.feriado).toBe(
      "Confraternização",
    );
    const d12 = m[0].semanas.flat().find((d) => d.data === "2027-01-12")!;
    expect(d12.pecas.map((p) => p.chave)).toEqual(["E1", "T1"]);
    expect(d12.dentroDoPeriodo).toBe(true);
  });
});

describe("disparosParaAgendar", () => {
  const criados = { campanhas: { E1: "c1", E2: "c2" }, whatsapp: { W1: "w1" } };
  it("agenda rascunhos futuros e respeita o que já saiu", () => {
    const d = disparosParaAgendar(
      plano(),
      criados,
      {
        c1: { id: "c1", status: "agendada", agendada_para: "2027-01-12T12:00:00.000Z" },
        c2: { id: "c2", status: "rascunho", agendada_para: null },
        w1: { id: "w1", status: "draft", agendada_para: null, template: "pending" },
      },
      new Date("2026-12-04T12:00:00Z"),
    );
    expect(d.map((x) => [x.chave, x.acao])).toEqual([
      ["E1", "ok"],
      ["W1", "agendar"],
      ["E2", "agendar"],
    ]);
    expect(d[1].motivo).toContain("template");
  });
  it("não agenda no passado nem campanha encerrada", () => {
    const d = disparosParaAgendar(
      plano(),
      criados,
      {
        c1: { id: "c1", status: "enviada", agendada_para: null },
        c2: { id: "c2", status: "rascunho", agendada_para: null },
      },
      new Date("2027-01-20T12:00:00Z"),
    );
    expect(d.map((x) => [x.chave, x.acao])).toEqual([
      ["E1", "pular"],
      ["W1", "pular"],
      ["E2", "pular"],
    ]);
  });
});
