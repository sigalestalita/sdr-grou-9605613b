import { describe, expect, it } from "vitest";
import {
  type Disparo,
  dicasDeDisparo,
  disparosPorSemana,
  resumoDasBases,
  frequenciaPorContato,
  metricasPorSemana,
  semanasDoMes,
  taxas,
  volumePorDia,
  type EnvioLeve,
} from "./cronograma";

const env = (p: Partial<EnvioLeve>): EnvioLeve => ({
  email: "a@x.com",
  dia: "2026-12-01",
  campanha_id: "c1",
  automacao_id: null,
  status: "enviado",
  aberto: false,
  clicado: false,
  descadastrou: false,
  ...p,
});

describe("volume e taxas", () => {
  it("conta só o que saiu e separa automações", () => {
    const v = volumePorDia([
      env({}),
      env({ email: "b@x.com", campanha_id: null, automacao_id: "a1" }),
      env({ email: "c@x.com", status: "falhou" }),
    ]);
    expect(v.get("2026-12-01")).toEqual({ total: 2, automacoes: 1 });
    const t = taxas([env({ aberto: true }), env({ email: "b@x.com" }), env({ status: "falhou" })]);
    expect(t).toMatchObject({ enviados: 2, contatos: 2, aberturas: 1, falhas: 1 });
  });
});

describe("frequenciaPorContato", () => {
  it("separa por faixas e acha quem recebe sem abrir", () => {
    const envios = [
      env({ dia: "2026-12-01" }),
      env({ dia: "2026-12-02" }),
      env({ dia: "2026-12-03" }),
      env({ email: "b@x.com", dia: "2026-12-03", aberto: true }),
      env({ email: "c@x.com", dia: "2026-11-01" }),
    ];
    const f = frequenciaPorContato(envios, "2026-12-04", 7);
    expect(f.contatos).toBe(2);
    expect(f.faixas).toEqual({ um: 1, dois: 0, tres: 1, quatroMais: 0 });
    expect(f.semAbrir).toBe(1);
  });
});

describe("metricasPorSemana", () => {
  it("semanas de segunda a domingo terminando na atual", () => {
    const s = metricasPorSemana([env({ dia: "2026-12-01" })], "2026-12-04", 2);
    expect(s.map((x) => [x.inicio, x.fim, x.enviados])).toEqual([
      ["2026-11-23", "2026-11-29", 0],
      ["2026-11-30", "2026-12-06", 1],
    ]);
  });
});

describe("dicasDeDisparo", () => {
  it("avisa excesso por contato, dia cheio, público já impactado e fim de semana", () => {
    const envios = [
      env({ dia: "2026-12-01" }),
      env({ dia: "2026-12-02" }),
      env({ dia: "2026-12-03" }),
    ];
    const d = dicasDeDisparo({
      hoje: "2026-12-04",
      envios,
      limiteDiario: 1000,
      disparos: [
        {
          id: "1",
          nome: "Natal",
          situacao: "agendada",
          base: { id: "b1", nome: "Clientes" },
          dia: "2026-12-08",
          hora: "09:00",
          publico: 800,
          recentes: 400,
          link: { tipo: "campanha", id: "1" },
        },
        {
          id: "2",
          nome: "PDA",
          situacao: "planejada",
          base: null,
          dia: "2026-12-08",
          hora: "10:00",
          publico: 500,
          recentes: null,
          link: { tipo: "plano", id: "p" },
        },
        {
          id: "3",
          nome: "Sábado",
          situacao: "agendada",
          base: null,
          dia: "2026-12-12",
          hora: "09:00",
          publico: 10,
          recentes: 0,
          link: { tipo: "campanha", id: "3" },
        },
      ],
    });
    const titulos = d.map((x) => x.titulo);
    expect(titulos).toContain("Contatos recebendo disparos demais");
    expect(titulos).toContain("Gente que não abre nada");
    expect(titulos).toContain("2 disparos em 08/12");
    expect(titulos).toContain("Acima do limite diário em 08/12");
    expect(titulos).toContain("Público já impactado: Natal");
    expect(titulos).toContain("Disparo no fim de semana: Sábado");
    expect(d[0].nivel).toBe("alerta");
  });
});

describe("semanasDoMes", () => {
  it("cobre o mês com semanas completas", () => {
    const s = semanasDoMes("2026-12");
    expect(s[0][0]).toBe("2026-11-29");
    expect(s.at(-1)!.at(-1)).toBe("2027-01-02");
    expect(s).toHaveLength(5);
  });
});

describe("resumoDasBases", () => {
  const d = (id: string, dia: string, situacao: string, base = "b1"): Disparo => ({
    id,
    nome: id,
    situacao,
    base: { id: base, nome: "Clientes" },
    dia,
    hora: null,
    publico: null,
    recentes: null,
    link: { tipo: "campanha", id },
  });
  it("conta quantas vezes a base recebeu, o intervalo e o próximo", () => {
    const lista = [
      d("1", "2026-11-20", "enviada"),
      d("2", "2026-11-27", "enviada"),
      d("3", "2026-12-05", "agendada"),
      d("4", "2026-10-01", "enviada"),
      d("5", "2026-12-01", "enviada", "b2"),
    ];
    const r = resumoDasBases(lista, "2026-12-04");
    expect(r[0]).toMatchObject({
      id: "b1",
      disparos: 2,
      ultimo: "2026-11-27",
      proximo: "2026-12-05",
      previstos: 1,
      menorIntervalo: 7,
    });
    expect(disparosPorSemana(lista, [{ inicio: "2026-11-23", fim: "2026-11-29" }])).toEqual([1]);
  });
});
