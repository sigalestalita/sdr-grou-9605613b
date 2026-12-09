import { describe, expect, it } from "vitest";
import { expiracaoDeCreditosDaSinaleira } from "./sinaleira-painel";
import {
  compararRenovacoes,
  delegacaoAtiva,
  dentroDoPeriodo,
  faixaDeSaude,
  hojeEmBrasilia,
  prepararRenovacoes,
  selecionarRenovacoes,
  valorDaRenovacao,
  type EntradaRenovacao,
  type LinhaRenovacao,
  type QuemVe,
} from "./renovacoes";

const hoje = "2026-12-06";

function entrada(
  p: Partial<EntradaRenovacao> & Pick<EntradaRenovacao, "clientUid">,
): EntradaRenovacao {
  return {
    nome: p.clientUid,
    companyId: "emp-" + p.clientUid,
    tipoLead: "empresa",
    empresaConsultoria: false,
    ativo: true,
    mesclado: false,
    exemplo: false,
    arquivada: false,
    data: "2027-01-05",
    aporte: 1000,
    negocioId: null,
    negocioValor: null,
    csId: "cs-1",
    csNome: "Marina",
    executivoId: "ex-1",
    executivoNome: "Tais",
    saude: 80,
    sinal: "verde",
    ultimoContato: null,
    ...p,
  };
}

const gestao: QuemVe = { gestao: true, carteira: [] };
const cs: QuemVe = { gestao: false, carteira: ["cs-1"] };

describe("período da renovação", () => {
  it("hoje entra em 30, 60 e 90 e não é vencida", () => {
    expect(dentroDoPeriodo(0, 30)).toBe(true);
    expect(dentroDoPeriodo(0, 60)).toBe(true);
    expect(dentroDoPeriodo(0, 90)).toBe(true);
    expect(dentroDoPeriodo(0, "vencidas")).toBe(false);
  });

  it("30 inclui o dia 30 e deixa o 31 para as janelas maiores", () => {
    expect(dentroDoPeriodo(30, 30)).toBe(true);
    expect(dentroDoPeriodo(31, 30)).toBe(false);
    expect(dentroDoPeriodo(31, 60)).toBe(true);
    expect(dentroDoPeriodo(60, 60)).toBe(true);
    expect(dentroDoPeriodo(61, 60)).toBe(false);
    expect(dentroDoPeriodo(61, 90)).toBe(true);
  });

  it("90 inclui o dia 90 e deixa o 91 de fora", () => {
    expect(dentroDoPeriodo(90, 90)).toBe(true);
    expect(dentroDoPeriodo(91, 90)).toBe(false);
    expect(dentroDoPeriodo(91, "vencidas")).toBe(false);
  });

  it("vencida é só data passada", () => {
    expect(dentroDoPeriodo(-1, "vencidas")).toBe(true);
    expect(dentroDoPeriodo(-400, "vencidas")).toBe(true);
    expect(dentroDoPeriodo(-1, 90)).toBe(false);
  });

  it("data inválida não entra em período nenhum", () => {
    expect(dentroDoPeriodo(Number.NaN, 90)).toBe(false);
    expect(dentroDoPeriodo(Number.NaN, "vencidas")).toBe(false);
  });

  it("a seleção respeita o período em cima da lista preparada", () => {
    const { linhas } = prepararRenovacoes(
      [
        entrada({ clientUid: "hoje", data: "2026-12-06" }),
        entrada({ clientUid: "d30", data: "2027-01-05" }),
        entrada({ clientUid: "d31", data: "2027-01-06" }),
        entrada({ clientUid: "d90", data: "2027-03-06" }),
        entrada({ clientUid: "d91", data: "2027-03-07" }),
        entrada({ clientUid: "ontem", data: "2026-12-05" }),
      ],
      { hoje, quem: gestao },
    );
    const ids = (periodo: 30 | 60 | 90 | "vencidas") =>
      selecionarRenovacoes(linhas, { periodo, ordem: "data" }).map((l) => l.clientUid);

    expect(ids(30)).toEqual(["hoje", "d30"]);
    expect(ids(60)).toEqual(["hoje", "d30", "d31"]);
    expect(ids(90)).toEqual(["hoje", "d30", "d31", "d90"]);
    expect(ids("vencidas")).toEqual(["ontem"]);
    expect(linhas.map((l) => l.clientUid)).not.toContain("d91");
  });
});

describe("classificação de saúde", () => {
  it("usa as faixas do health score da ficha", () => {
    expect(faixaDeSaude(100)).toBe("saudavel");
    expect(faixaDeSaude(70)).toBe("saudavel");
    expect(faixaDeSaude(69)).toBe("atencao");
    expect(faixaDeSaude(40)).toBe("atencao");
    expect(faixaDeSaude(39)).toBe("risco");
    expect(faixaDeSaude(0)).toBe("risco");
  });

  it("nota ausente vale risco, como a ficha trata nota vazia", () => {
    expect(faixaDeSaude(null)).toBe("risco");
    expect(faixaDeSaude(undefined)).toBe("risco");
  });

  it("ordenar por risco põe a nota baixa na frente, mesmo com data mais tarde", () => {
    const linhas = [
      linha("saudavel", "2026-12-10", 90),
      linha("risco", "2027-02-01", 20),
      linha("atencao", "2026-12-20", 55),
      linha("risco-pior", "2027-03-01", 10),
    ];
    expect(
      selecionarRenovacoes(linhas, { periodo: 90, ordem: "risco" }).map((l) => l.clientUid),
    ).toEqual(["risco-pior", "risco", "atencao", "saudavel"]);
  });

  it("ordenar por data põe a mais próxima na frente, mesmo saudável", () => {
    const linhas = [linha("depois", "2027-02-01", 10), linha("antes", "2026-12-10", 95)];
    expect(
      selecionarRenovacoes(linhas, { periodo: 90, ordem: "data" }).map((l) => l.clientUid),
    ).toEqual(["antes", "depois"]);
  });

  it("empate de risco desempata pela data", () => {
    const ordem = compararRenovacoes(
      { data: "2027-01-01", saude: 20 },
      { data: "2026-12-20", saude: 20 },
      "risco",
    );
    expect(ordem).toBeGreaterThan(0);
  });
});

describe("quem entra na central", () => {
  it("consultoria, exemplo, inativa, ficha mesclada e empresa arquivada ficam de fora", () => {
    const { linhas, semData } = prepararRenovacoes(
      [
        entrada({ clientUid: "ok" }),
        entrada({ clientUid: "consultoria", tipoLead: "consultoria" }),
        entrada({ clientUid: "empresa-consultoria", empresaConsultoria: true }),
        entrada({ clientUid: "exemplo", exemplo: true }),
        entrada({ clientUid: "inativa", ativo: false }),
        entrada({ clientUid: "mesclada", mesclado: true }),
        entrada({ clientUid: "arquivada", arquivada: true }),
      ],
      { hoje, quem: gestao },
    );
    expect(linhas.map((l) => l.clientUid)).toEqual(["ok"]);
    expect(semData).toBe(0);
  });

  it("sem data na Sinaleira entra na lista como sem data, só na carteira visível", () => {
    const { linhas, semData } = prepararRenovacoes(
      [
        entrada({ clientUid: "sem", data: null }),
        entrada({ clientUid: "consultoria-sem", data: null, tipoLead: "consultoria" }),
        entrada({ clientUid: "de-outro", data: null, csId: "cs-2", executivoId: "ex-2" }),
      ],
      { hoje, quem: cs },
    );
    expect(linhas.map((l) => l.clientUid)).toEqual(["sem"]);
    expect(linhas[0].data).toBeNull();
    expect(linhas[0].dias).toBeNull();
    expect(semData).toBe(1);
    expect(selecionarRenovacoes(linhas, { periodo: "sem_data", ordem: "data" })).toHaveLength(1);
    expect(selecionarRenovacoes(linhas, { periodo: 90, ordem: "data" })).toHaveLength(0);
    expect(selecionarRenovacoes(linhas, { periodo: "vencidas", ordem: "data" })).toHaveLength(0);
  });

  it("data longe demais não vira sem data", () => {
    const { linhas, semData } = prepararRenovacoes(
      [entrada({ clientUid: "longe", data: "2028-06-01" })],
      { hoje, quem: gestao },
    );
    expect(linhas).toEqual([]);
    expect(semData).toBe(0);
  });

  it("Sicredi azul sem expiração de créditos fica sem data, e não usa outra data", () => {
    const data = expiracaoDeCreditosDaSinaleira({
      data_expiracao_creditos: null,
      data_expiracao_conta: "31/12/2027",
      sheet: { "Data Expiracao da Conta (informativo)": "31/12/2027" },
    });
    expect(data).toBeNull();
    const { linhas } = prepararRenovacoes(
      [entrada({ clientUid: "sicredi-coop", data, sinal: "azul" })],
      { hoje, quem: gestao },
    );
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ data: null, dias: null, sinal: "azul" });
    expect(
      selecionarRenovacoes(linhas, { periodo: "sem_data", ordem: "data" }).map((l) => l.clientUid),
    ).toEqual(["sicredi-coop"]);
  });

  it("quando a Sinaleira traz a expiração, azul usa essa data como as outras contas", () => {
    const data = expiracaoDeCreditosDaSinaleira({ data_expiracao_creditos: "06/03/2027" });
    expect(data).toBe("2027-03-06");
    const { linhas } = prepararRenovacoes(
      [entrada({ clientUid: "sicredi", data, sinal: "azul" })],
      { hoje, quem: gestao },
    );
    expect(linhas.map((l) => [l.clientUid, l.data, l.sinal])).toEqual([
      ["sicredi", "2027-03-06", "azul"],
    ]);
    expect(selecionarRenovacoes(linhas, { periodo: 90, ordem: "data" })).toHaveLength(1);
  });

  it("a gestão vê todas; o CS vê a própria carteira", () => {
    const lista = [
      entrada({ clientUid: "minha", csId: "cs-1", executivoId: "ex-9" }),
      entrada({ clientUid: "do-executivo", csId: "cs-9", executivoId: "ex-1" }),
      entrada({ clientUid: "alheia", csId: "cs-2", executivoId: "ex-2" }),
    ];
    expect(
      prepararRenovacoes(lista, { hoje, quem: gestao })
        .linhas.map((l) => l.clientUid)
        .sort(),
    ).toEqual(["alheia", "do-executivo", "minha"]);
    expect(prepararRenovacoes(lista, { hoje, quem: cs }).linhas.map((l) => l.clientUid)).toEqual([
      "minha",
    ]);
    expect(
      prepararRenovacoes(lista, { hoje, quem: { gestao: false, carteira: ["ex-1"] } }).linhas.map(
        (l) => l.clientUid,
      ),
    ).toEqual(["do-executivo"]);
  });

  it("delegação ativa inclui a carteira de quem está coberto", () => {
    expect(delegacaoAtiva({ starts_at: "2026-12-01", ends_at: "2026-12-10" }, hoje)).toBe(true);
    expect(delegacaoAtiva({ starts_at: "2026-12-01", ends_at: null }, hoje)).toBe(true);
    expect(delegacaoAtiva({ starts_at: "2026-12-07", ends_at: null }, hoje)).toBe(false);
    expect(delegacaoAtiva({ starts_at: "2026-12-01", ends_at: "2026-12-05" }, hoje)).toBe(false);

    const { linhas } = prepararRenovacoes(
      [entrada({ clientUid: "coberta", csId: "cs-afastada", executivoId: null })],
      { hoje, quem: { gestao: false, carteira: ["cs-1", "cs-afastada"] } },
    );
    expect(linhas.map((l) => l.clientUid)).toEqual(["coberta"]);
  });

  it("filtra por CS e por executivo, inclusive quem está sem alguém", () => {
    const { linhas } = prepararRenovacoes(
      [
        entrada({ clientUid: "a", csId: "cs-1", executivoId: "ex-1" }),
        entrada({ clientUid: "b", csId: "cs-2", executivoId: null }),
        entrada({ clientUid: "c", csId: null, executivoId: "ex-1" }),
      ],
      { hoje, quem: gestao },
    );
    expect(
      selecionarRenovacoes(linhas, { periodo: 90, ordem: "data", cs: "cs-2" }).map(
        (l) => l.clientUid,
      ),
    ).toEqual(["b"]);
    expect(
      selecionarRenovacoes(linhas, { periodo: 90, ordem: "data", responsavel: "ex-1" }).map(
        (l) => l.clientUid,
      ),
    ).toEqual(["a", "c"]);
    expect(
      selecionarRenovacoes(linhas, { periodo: 90, ordem: "data", responsavel: "sem" }).map(
        (l) => l.clientUid,
      ),
    ).toEqual(["b"]);
    expect(
      selecionarRenovacoes(linhas, { periodo: 90, ordem: "data", cs: "sem" }).map(
        (l) => l.clientUid,
      ),
    ).toEqual(["c"]);
    // Vários ao mesmo tempo (e "sem" junto com pessoas); lista vazia = todos.
    expect(selecionarRenovacoes(linhas, { periodo: 90, ordem: "data", cs: [] }).length).toBe(
      selecionarRenovacoes(linhas, { periodo: 90, ordem: "data" }).length,
    );
    const variosCs = selecionarRenovacoes(linhas, {
      periodo: 90,
      ordem: "data",
      cs: ["cs-2", "sem"],
    });
    expect(variosCs.every((l) => l.csId === "cs-2" || !l.csId)).toBe(true);
    expect(variosCs.length).toBe(
      selecionarRenovacoes(linhas, { periodo: 90, ordem: "data", cs: "cs-2" }).length +
        selecionarRenovacoes(linhas, { periodo: 90, ordem: "data", cs: "sem" }).length,
    );
  });

  it("valor da ficha vence; negócio aberto cobre aporte vazio", () => {
    expect(valorDaRenovacao(1500, 900)).toEqual({ valor: 1500, fonte: "ficha" });
    expect(valorDaRenovacao(0, 900)).toEqual({ valor: 900, fonte: "negocio" });
    expect(valorDaRenovacao(null, null)).toEqual({ valor: 0, fonte: "sem" });
  });
});

describe("hoje em Brasília", () => {
  it("vira o dia às 21h de Brasília, que ainda é o dia seguinte em UTC", () => {
    expect(hojeEmBrasilia(new Date("2026-12-07T02:30:00Z"))).toBe("2026-12-06");
    expect(hojeEmBrasilia(new Date("2026-12-07T03:00:00Z"))).toBe("2026-12-07");
  });
});

function linha(clientUid: string, data: string, saude: number): LinhaRenovacao {
  const dias = Math.round(
    (Date.parse(`${data}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86400000,
  );
  return {
    clientUid,
    nome: clientUid,
    companyId: null,
    data,
    dias,
    valor: 0,
    valorFonte: "sem",
    csId: null,
    csNome: null,
    executivoId: null,
    executivoNome: null,
    saude,
    faixa: faixaDeSaude(saude),
    sinal: "sem_dado",
    ultimoContato: null,
    negocioId: null,
  };
}
