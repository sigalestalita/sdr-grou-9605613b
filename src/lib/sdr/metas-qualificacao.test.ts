import { describe, expect, it } from "vitest";
import {
  LISIANE_USER_ID,
  MARIANA_BORGES_USER_ID,
  META_PADRAO_LISIANE,
  TEMPERATURAS_PADRAO,
  contarDoSdr,
  entraNaMeta,
  erroDoResultado,
  intervaloDoMes,
  mesDoInstante,
  metaVigente,
  montarPainel,
  normalizarMeta,
  pctDaMeta,
  podeRegistrarResultado,
  slugDaTemperatura,
  temperaturasQueQualificam,
  textoDaMeta,
  type LeadDaMeta,
  type MetaGravada,
} from "./metas-qualificacao";

const L = LISIANE_USER_ID;
const M = MARIANA_BORGES_USER_ID;
const EXEC = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

function lead(p: Partial<LeadDaMeta> & Pick<LeadDaMeta, "sdrId">): LeadDaMeta {
  return {
    leadType: "empresa",
    bookedAt: "2026-12-02T15:00:00Z",
    meetingAt: "2026-12-10T15:00:00Z",
    resultado: null,
    temperatura: null,
    ...p,
  };
}

const DEZ = "2026-12-01";

describe("mês de Brasília", () => {
  it("uma reunião às 23h30 do dia 30 ainda é novembro", () => {
    expect(mesDoInstante("2026-12-01T02:30:00Z")).toBe("2026-11-01");
  });

  it("meia-noite de Brasília já é o mês novo", () => {
    expect(mesDoInstante("2026-12-01T03:00:00Z")).toBe("2026-12-01");
  });

  it("o intervalo do mês começa e termina à meia-noite de Brasília", () => {
    expect(intervaloDoMes("2026-12-01")).toEqual({
      de: "2026-12-01T00:00:00-03:00",
      ate: "2027-01-01T00:00:00-03:00",
    });
  });
});

describe("o que entra na meta", () => {
  it("empresa e pessoa física entram; consultoria não", () => {
    expect(entraNaMeta("empresa")).toBe(true);
    expect(entraNaMeta("pessoa_fisica")).toBe(true);
    expect(entraNaMeta(null)).toBe(true);
    expect(entraNaMeta("consultoria")).toBe(false);
  });

  it("a semente qualifica muito quente, quente e morno", () => {
    expect([...temperaturasQueQualificam(TEMPERATURAS_PADRAO)].sort()).toEqual([
      "morno",
      "muito_quente",
      "quente",
    ]);
    expect(META_PADRAO_LISIANE).toEqual({ agendas: 35, qualificadas: 30 });
  });
});

describe("contarDoSdr", () => {
  const leads: LeadDaMeta[] = [
    lead({ sdrId: L }),
    lead({ sdrId: L, bookedAt: "2026-12-05T18:00:00Z", resultado: "realizada", temperatura: "quente" }),
    lead({
      sdrId: L,
      resultado: "realizada",
      temperatura: "muito_quente",
    }),
    lead({ sdrId: L, resultado: "realizada", temperatura: "morno" }),
    lead({ sdrId: L, resultado: "realizada", temperatura: "frio" }),
    lead({ sdrId: L, resultado: "realizada", temperatura: "congelado" }),
    lead({ sdrId: L, resultado: "no_show", temperatura: "quente" }),
    lead({ sdrId: L, leadType: "consultoria", resultado: "realizada", temperatura: "quente" }),
    lead({
      sdrId: L,
      bookedAt: "2026-11-20T15:00:00Z",
      meetingAt: "2026-12-03T15:00:00Z",
      resultado: "realizada",
      temperatura: "quente",
    }),
    lead({
      sdrId: L,
      bookedAt: "2026-12-20T15:00:00Z",
      meetingAt: "2027-01-05T15:00:00Z",
      resultado: "realizada",
      temperatura: "quente",
    }),
    lead({ sdrId: M, leadType: "consultoria", resultado: "realizada", temperatura: "quente" }),
    lead({ sdrId: L, leadType: "pessoa_fisica", resultado: "realizada", temperatura: "morno" }),
  ];

  it("conta marcadas no mês da marcação e qualificadas no mês da reunião", () => {
    const c = contarDoSdr(leads, L, DEZ, TEMPERATURAS_PADRAO);
    // 1 sem resultado + 5 realizadas em dez marcadas em dez + no-show + a de janeiro
    // a de novembro foi marcada fora; a consultoria não entra; pessoa física entra
    expect(c.marcadas).toBe(9);
    // quente, muito quente, morno, a herdada de novembro, morno de pessoa física
    // frio e congelado não; no-show não; a de janeiro é outro mês; consultoria não
    expect(c.qualificadas).toBe(5);
    expect(c.realizadas).toBe(7);
  });

  it("mostra a contagem de cada temperatura, inclusive as que não qualificam", () => {
    const c = contarDoSdr(leads, L, DEZ, TEMPERATURAS_PADRAO);
    const mapa = Object.fromEntries(c.porTemperatura.map((t) => [t.slug, t.n]));
    expect(mapa.muito_quente).toBe(1);
    expect(mapa.quente).toBe(2);
    expect(mapa.morno).toBe(2);
    expect(mapa.frio).toBe(1);
    expect(mapa.congelado).toBe(1);
    expect(c.porTemperatura.find((t) => t.slug === "frio")?.qualifica).toBe(false);
    expect(c.porTemperatura.find((t) => t.slug === "quente")?.qualifica).toBe(true);
  });

  it("uma temperatura que a gestão desliga deixa de qualificar na hora", () => {
    const temps = TEMPERATURAS_PADRAO.map((t) =>
      t.slug === "morno" ? { ...t, qualifica: false } : t,
    );
    const c = contarDoSdr(leads, L, DEZ, temps);
    expect(c.qualificadas).toBe(3);
  });

  it("consultoria da Mariana não conta", () => {
    const c = contarDoSdr(leads, M, DEZ, TEMPERATURAS_PADRAO);
    expect(c.marcadas).toBe(0);
    expect(c.qualificadas).toBe(0);
  });
});

describe("meta vigente", () => {
  const metas: MetaGravada[] = [
    { userId: L, periodo: null, metaAgendas: 35, metaQualificadas: 30 },
    { userId: L, periodo: "2026-01-01", metaAgendas: 10, metaQualificadas: null },
  ];

  it("sem exceção, vale o padrão", () => {
    expect(metaVigente(metas, L, DEZ)).toEqual({
      agendas: 35,
      qualificadas: 30,
      origem: "padrao",
    });
  });

  it("a exceção do mês vence o padrão, e campo vazio da exceção é sem meta", () => {
    expect(metaVigente(metas, L, "2026-01-01")).toEqual({
      agendas: 10,
      qualificadas: null,
      origem: "mes",
    });
  });

  it("quem não tem linha não tem meta", () => {
    expect(metaVigente(metas, M, DEZ).origem).toBe("nenhuma");
  });

  it("zero vira sem meta", () => {
    expect(normalizarMeta(0)).toBeNull();
    expect(normalizarMeta(null)).toBeNull();
    expect(normalizarMeta(35.9)).toBe(35);
  });
});

describe("painel", () => {
  it("a Lisiane aparece com 0/35 e 0/30 mesmo sem reunião no mês", () => {
    const linhas = montarPainel({
      leads: [],
      metas: [{ userId: L, periodo: null, metaAgendas: 35, metaQualificadas: 30 }],
      temperaturas: TEMPERATURAS_PADRAO,
      pessoas: [
        { id: L, nome: "Lisiane Baudini" },
        { id: M, nome: "Mariana Borges" },
      ],
      periodo: DEZ,
    });
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      nome: "Lisiane Baudini",
      marcadas: 0,
      qualificadas: 0,
      metaAgendas: 35,
      metaQualificadas: 30,
    });
    expect(textoDaMeta(0, 35)).toBe("0/35");
    expect(textoDaMeta(0, 30)).toBe("0/30");
    expect(pctDaMeta(15, 30)).toBe(50);
  });

  it("a Mariana com só consultoria não aparece", () => {
    const linhas = montarPainel({
      leads: [
        lead({ sdrId: M, leadType: "consultoria", resultado: "realizada", temperatura: "quente" }),
      ],
      metas: [{ userId: L, periodo: null, metaAgendas: 35, metaQualificadas: 30 }],
      temperaturas: TEMPERATURAS_PADRAO,
      pessoas: [
        { id: L, nome: "Lisiane Baudini" },
        { id: M, nome: "Mariana Borges" },
      ],
      periodo: DEZ,
    });
    expect(linhas.map((l) => l.nome)).toEqual(["Lisiane Baudini"]);
  });
});

describe("resultado da reunião", () => {
  it("realizada sem temperatura não passa", () => {
    expect(erroDoResultado("realizada", null, TEMPERATURAS_PADRAO)).toMatch(/temperatura/);
    expect(erroDoResultado("realizada", "quente", TEMPERATURAS_PADRAO)).toBeNull();
    expect(erroDoResultado("no_show", null, TEMPERATURAS_PADRAO)).toBeNull();
    expect(erroDoResultado("cancelada", null, TEMPERATURAS_PADRAO)).toBeNull();
  });

  it("temperatura desligada ou inventada não passa", () => {
    const temps = TEMPERATURAS_PADRAO.map((t) =>
      t.slug === "frio" ? { ...t, ativa: false } : t,
    );
    expect(erroDoResultado("realizada", "frio", temps)).toMatch(/lista/);
    expect(erroDoResultado("realizada", "gelada", TEMPERATURAS_PADRAO)).toMatch(/lista/);
  });

  it("só o executivo da reunião qualifica; a SDR registra no-show", () => {
    expect(
      podeRegistrarResultado({
        userId: EXEC,
        gestor: false,
        executivoId: EXEC,
        sdrId: L,
        resultado: "realizada",
      }),
    ).toBe(true);
    expect(
      podeRegistrarResultado({
        userId: L,
        gestor: false,
        executivoId: EXEC,
        sdrId: L,
        resultado: "realizada",
      }),
    ).toBe(false);
    expect(
      podeRegistrarResultado({
        userId: L,
        gestor: false,
        executivoId: EXEC,
        sdrId: L,
        resultado: "no_show",
      }),
    ).toBe(true);
    expect(
      podeRegistrarResultado({
        userId: M,
        gestor: true,
        executivoId: EXEC,
        sdrId: L,
        resultado: "realizada",
      }),
    ).toBe(true);
    expect(
      podeRegistrarResultado({
        userId: M,
        gestor: false,
        executivoId: EXEC,
        sdrId: L,
        resultado: "cancelada",
      }),
    ).toBe(false);
  });

  it("o slug da temperatura sai do rótulo", () => {
    expect(slugDaTemperatura("Muito quente")).toBe("muito_quente");
    expect(slugDaTemperatura("  Frio ")).toBe("frio");
  });
});
