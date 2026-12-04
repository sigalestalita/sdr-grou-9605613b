import { describe, expect, it } from "vitest";
import { camposDaSinaleira, tipoLeadDaPlanilha } from "./sinaleira-campos";

describe("tipo da planilha", () => {
  it("CreditsPlan vira empresa e consultoria continua consultoria", () => {
    expect(tipoLeadDaPlanilha("CreditsPlan")).toBe("empresa");
    expect(tipoLeadDaPlanilha("Consultoria")).toBe("consultoria");
    expect(tipoLeadDaPlanilha("")).toBeNull();
  });
});

describe("sinaleira não reverte edição manual", () => {
  it("tipo_lead manual não volta para empresa", () => {
    const patch = camposDaSinaleira(
      { tipo_lead: "consultoria", provenance: { tipo_lead: "manual", login_pda: "rd" } },
      { tipo_lead: "empresa" },
    );
    expect(patch.tipo_lead).toBeUndefined();
    expect(patch.provenance).toBeUndefined();
  });

  it("data_renovacao manual não volta para a data da planilha", () => {
    const patch = camposDaSinaleira(
      {
        data_renovacao: "2026-12-31",
        provenance: { data_renovacao: "manual", cs_responsavel_id: "rd" },
      },
      { data_renovacao: "2026-09-30" },
    );
    expect(patch.data_renovacao).toBeUndefined();
    expect(patch.provenance).toBeUndefined();
  });

  it("consultoria sem marca de provenance não vira empresa por CreditsPlan", () => {
    const patch = camposDaSinaleira(
      { tipo_lead: "consultoria", provenance: { login_pda: "rd" } },
      { tipo_lead: tipoLeadDaPlanilha("CreditsPlan") },
    );
    expect(patch.tipo_lead).toBeUndefined();
  });

  it("pessoa física sem marca também não vira empresa", () => {
    expect(
      camposDaSinaleira({ tipo_lead: "pessoa_fisica", provenance: {} }, { tipo_lead: "empresa" })
        .tipo_lead,
    ).toBeUndefined();
  });

  it("data do Compass diferente da planilha, ainda não assumida por ela, fica", () => {
    // Grupo Mascarello (marca rd) e Gedore (sem marca): a data da ficha não é a da planilha.
    expect(
      camposDaSinaleira(
        { data_renovacao: "2026-10-02", provenance: { data_renovacao: "rd" } },
        { data_renovacao: "2026-03-30" },
      ).data_renovacao,
    ).toBeUndefined();
    expect(
      camposDaSinaleira(
        { data_renovacao: "2026-12-31", provenance: { juncao_duplicada: { sai: "6J4X" } } },
        { data_renovacao: "2026-09-30" },
      ).data_renovacao,
    ).toBeUndefined();
  });
});

describe("sinaleira ainda preenche o que não está protegido", () => {
  it("campo vazio recebe a data da planilha e passa a ser origem planilha", () => {
    const patch = camposDaSinaleira(
      { data_renovacao: null, provenance: { login_pda: "rd" } },
      { data_renovacao: "2027-04-03" },
    );
    expect(patch.data_renovacao).toBe("2027-04-03");
    expect(patch.provenance).toMatchObject({ login_pda: "rd", data_renovacao: "planilha" });
  });

  it("empresa sem marca manual acompanha a planilha", () => {
    const patch = camposDaSinaleira(
      { tipo_lead: "empresa", provenance: {} },
      { tipo_lead: "consultoria" },
    );
    expect(patch.tipo_lead).toBe("consultoria");
    expect(patch.provenance).toMatchObject({ tipo_lead: "planilha" });
  });

  it("data que a planilha já assumiu é atualizada quando a planilha muda", () => {
    const patch = camposDaSinaleira(
      { data_renovacao: "2026-03-30", provenance: { data_renovacao: "planilha" } },
      { data_renovacao: "2027-03-30" },
    );
    expect(patch.data_renovacao).toBe("2027-03-30");
    expect(patch.provenance).toBeUndefined();
  });

  it("data igual à planilha, com outra origem, passa a ser da planilha sem trocar o dia", () => {
    const patch = camposDaSinaleira(
      { data_renovacao: "2027-02-27T00:00:00+00:00", provenance: { data_renovacao: "rd" } },
      { data_renovacao: "2027-02-27" },
    );
    expect(patch.data_renovacao).toBeUndefined();
    expect(patch.provenance).toMatchObject({ data_renovacao: "planilha" });
  });

  it("ficha nova, sem nada gravado, recebe tipo e data", () => {
    const patch = camposDaSinaleira(null, {
      tipo_lead: "empresa",
      data_renovacao: "2026-11-01",
    });
    expect(patch.tipo_lead).toBe("empresa");
    expect(patch.data_renovacao).toBe("2026-11-01");
  });
});

describe("data do Compass já vencida", () => {
  it("data do RD vencida dá lugar à data mais nova da planilha", () => {
    const r = camposDaSinaleira(
      { data_renovacao: "2025-12-15", provenance: { data_renovacao: "rd" } },
      { data_renovacao: "2026-12-11" },
      "2026-12-04",
    );
    expect(r.data_renovacao).toBe("2026-12-11");
    expect(r.provenance?.data_renovacao).toBe("planilha");
  });
  it("vencida mas planilha com data mais antiga: fica a do Compass", () => {
    expect(
      camposDaSinaleira(
        { data_renovacao: "2026-10-02", provenance: { data_renovacao: "rd" } },
        { data_renovacao: "2026-03-30" },
        "2026-12-04",
      ).data_renovacao,
    ).toBeUndefined();
  });
  it("manual nunca é trocada, mesmo vencida", () => {
    expect(
      camposDaSinaleira(
        { data_renovacao: "2025-12-15", provenance: { data_renovacao: "manual" } },
        { data_renovacao: "2026-12-11" },
        "2026-12-04",
      ).data_renovacao,
    ).toBeUndefined();
  });
});
