import { describe, expect, it } from "vitest";
import type { CsSignal } from "@/lib/cs-types";
import {
  planejarCriacaoDaSinaleira,
  planejarSnapshotsDaSinaleira,
  type ClienteDeSinaleira,
  type EmpresaDeSinaleira,
  type LinhaDeSinaleira,
} from "./sinaleira-sync";

const semana = "2026-11-30";

function cliente(
  p: Partial<ClienteDeSinaleira> & Pick<ClienteDeSinaleira, "client_uid" | "nome_empresa">,
): ClienteDeSinaleira {
  return {
    login_pda: null,
    mesclado_em: null,
    tipo_lead: "empresa",
    company_id: null,
    ...p,
  };
}

function linha(nome: string, extra: Partial<LinhaDeSinaleira> = {}): LinhaDeSinaleira {
  return {
    nome,
    uid: "",
    login: "",
    tipoRaw: "CreditsPlan",
    signal: "verde",
    consumo_pct: 0.8,
    metadata: { nome },
    cadastro: { login_pda: null, tipo_lead: "empresa" },
    ...extra,
  };
}

function plano(
  linhas: LinhaDeSinaleira[],
  clientes: ClienteDeSinaleira[],
  empresas: EmpresaDeSinaleira[],
  createMissing = true,
) {
  const criacao = planejarCriacaoDaSinaleira({ linhas, clientes, empresas, createMissing });
  const snaps = planejarSnapshotsDaSinaleira({
    linhas,
    clientes,
    empresas,
    apelidos: criacao.apelidos,
    weekStart: semana,
    source: "planilha:teste",
  });
  return { criacao, snaps };
}

describe("sinaleira ignora consultoria", () => {
  it("não grava snapshot nem sinal quando a ficha já é consultoria", () => {
    const { criacao, snaps } = plano(
      [linha("Ana Consultoria", { signal: "vermelho", consumo_pct: 0.1, uid: "C1" })],
      [cliente({ client_uid: "C1", nome_empresa: "Ana Consultoria", tipo_lead: "consultoria" })],
      [],
    );
    expect(criacao.criar).toEqual([]);
    expect(snaps.snapshots).toEqual([]);
    expect(snaps.atualizacoes.size).toBe(0);
    expect(snaps.ignoradosConsultoria).toBe(1);
    expect(snaps.unmatched).toEqual([]);
  });

  it("pula a linha quando a empresa é consultoria e a ficha ainda não existe", () => {
    const empresas: EmpresaDeSinaleira[] = [
      { id: "e1", uid: "U1", nome: "Ana Consultoria", tipo_lead: "consultoria" },
    ];
    const { criacao, snaps } = plano(
      [linha("Ana Consultoria", { signal: "verde", consumo_pct: 0.9 })],
      [],
      empresas,
    );
    expect(criacao.criar).toEqual([]);
    expect(criacao.criar.some((c) => c.tipo_lead === "empresa" || c.client_uid === "U1")).toBe(
      false,
    );
    expect(snaps.snapshots).toEqual([]);
    expect(snaps.atualizacoes.size).toBe(0);
    expect(snaps.ignoradosConsultoria).toBe(1);
    expect(snaps.unmatched).toEqual([]);
  });

  it("pula quando a empresa é consultoria e a ficha existe sem vínculo, ainda como empresa", () => {
    const empresas: EmpresaDeSinaleira[] = [
      { id: "e1", uid: "U1", nome: "Ana Consultoria", tipo_lead: "consultoria" },
    ];
    const { criacao, snaps } = plano(
      [linha("Ana Consultoria", { signal: "verde" })],
      [
        cliente({
          client_uid: "C1",
          nome_empresa: "Ana Consultoria",
          tipo_lead: "empresa",
          company_id: null,
        }),
      ],
      empresas,
    );
    expect(criacao.criar).toEqual([]);
    expect(snaps.snapshots).toEqual([]);
    expect(snaps.atualizacoes.has("C1")).toBe(false);
    expect(snaps.ignoradosConsultoria).toBe(1);
  });

  it("pula a ficha defasada quando a empresa ligada já é consultoria", () => {
    const empresas: EmpresaDeSinaleira[] = [
      { id: "e1", uid: "U1", nome: "Ana Consultoria", tipo_lead: "consultoria" },
    ];
    const { criacao, snaps } = plano(
      [linha("Ana Consultoria", { signal: "amarelo", consumo_pct: 0.4 })],
      [
        cliente({
          client_uid: "C1",
          nome_empresa: "Ana Consultoria",
          tipo_lead: "empresa",
          company_id: "e1",
        }),
      ],
      empresas,
    );
    expect(criacao.criar).toEqual([]);
    expect(snaps.snapshots).toEqual([]);
    expect(snaps.atualizacoes.has("C1")).toBe(false);
    expect(snaps.ignoradosConsultoria).toBe(1);
  });

  it("não cria ficha empresa quando a própria planilha diz consultoria", () => {
    const { criacao, snaps } = plano(
      [linha("Nova Conta", { tipoRaw: "Consultoria", signal: "verde" })],
      [],
      [],
    );
    expect(criacao.criar).toEqual([]);
    expect(snaps.snapshots).toEqual([]);
    expect(snaps.ignoradosConsultoria).toBe(1);
  });

  it("não cria outra ficha em cima de consultoria achada por prefixo curto", () => {
    const empresas: EmpresaDeSinaleira[] = [
      { id: "e9", uid: "U-RENATA", nome: "RENATA MENEGHELO", tipo_lead: "consultoria" },
    ];
    const { criacao, snaps } = plano([linha("Renata", { signal: "verde" })], [], empresas);
    expect(criacao.criar).toEqual([]);
    expect(criacao.criar.some((c) => c.client_uid === "U-RENATA")).toBe(false);
    expect(snaps.snapshots).toEqual([]);
    expect(snaps.ignoradosConsultoria).toBe(1);
  });

  it("ficha mesclada segue para a consultoria que ficou e não grava sinal", () => {
    const { snaps } = plano(
      [linha("Acme", { uid: "OLD", signal: "vermelho" })],
      [
        cliente({
          client_uid: "OLD",
          nome_empresa: "Acme",
          tipo_lead: "empresa",
          mesclado_em: "NEW",
        }),
        cliente({ client_uid: "NEW", nome_empresa: "Acme", tipo_lead: "consultoria" }),
      ],
      [],
    );
    expect(snaps.snapshots).toEqual([]);
    expect(snaps.ignoradosConsultoria).toBe(1);
  });
});

describe("empresa e azul seguem na sinaleira", () => {
  it("grava snapshot e cadastro da empresa, inclusive a cor azul", () => {
    const casos: CsSignal[] = ["verde", "azul"];
    for (const signal of casos) {
      const { criacao, snaps } = plano(
        [linha("Sicredi", { uid: "SIC", signal, consumo_pct: signal === "azul" ? null : 0.8 })],
        [
          cliente({
            client_uid: "SIC",
            nome_empresa: "Sicredi",
            tipo_lead: "empresa",
            login_pda: "sicredi",
          }),
        ],
        [],
      );
      expect(criacao.criar).toEqual([]);
      expect(snaps.ignoradosConsultoria).toBe(0);
      expect(snaps.snapshots).toEqual([
        {
          client_uid: "SIC",
          week_start: semana,
          signal,
          consumo_pct: signal === "azul" ? null : 0.8,
          source: "planilha:teste",
          metadata: { nome: "Sicredi" },
        },
      ]);
      expect(snaps.atualizacoes.get("SIC")).toMatchObject({ tipo_lead: "empresa" });
      expect(snaps.atualizacoes.get("SIC")).not.toHaveProperty("current_signal");
      expect(snaps.atualizacoes.get("SIC")).not.toHaveProperty("pda_consumo_pct");
    }
  });

  it("cria ficha de empresa ligada e não mexe na consultoria do lado", () => {
    const empresas: EmpresaDeSinaleira[] = [
      { id: "e-bocchi", uid: "U-BOCCHI", nome: "Bocchi Agrobios", tipo_lead: "empresa" },
      { id: "e9", uid: "U-RENATA", nome: "RENATA MENEGHELO", tipo_lead: "consultoria" },
    ];
    const linhas = [
      linha("Bocchi", { signal: "amarelo", consumo_pct: 0.5 }),
      linha("Renata", { signal: "vermelho" }),
    ];
    const criacao = planejarCriacaoDaSinaleira({
      linhas,
      clientes: [],
      empresas,
      createMissing: true,
    });
    expect(criacao.criar).toEqual([
      {
        nome_empresa: "Bocchi Agrobios",
        login_pda: null,
        tipo_lead: "empresa",
        origem: "marketing",
        client_uid: "U-BOCCHI",
        company_id: "e-bocchi",
      },
    ]);
    const ficha = cliente({
      client_uid: "U-BOCCHI",
      nome_empresa: "Bocchi Agrobios",
      tipo_lead: "empresa",
      company_id: "e-bocchi",
    });
    // Nome curto só aponta para a ficha depois que ela existe (o apelido da empresa).
    const deNovo = planejarCriacaoDaSinaleira({
      linhas,
      clientes: [ficha],
      empresas,
      createMissing: true,
    });
    expect(deNovo.criar).toEqual([]);
    expect(deNovo.apelidos.get("bocchi")).toBe("U-BOCCHI");
    const snaps = planejarSnapshotsDaSinaleira({
      linhas,
      clientes: [ficha],
      empresas,
      apelidos: deNovo.apelidos,
      weekStart: semana,
      source: "planilha:teste",
    });
    expect(snaps.snapshots.map((s) => [s.client_uid, s.signal])).toEqual([["U-BOCCHI", "amarelo"]]);
    expect(snaps.ignoradosConsultoria).toBe(1);
    expect(snaps.unmatched).toEqual([]);
  });

  it("apontamento por nome curto de empresa continua gravando o sinal", () => {
    const empresas: EmpresaDeSinaleira[] = [
      {
        id: "e-pgt",
        uid: "U-PGT",
        nome: "PGT CONSULTORIA E TREINAMENTO",
        tipo_lead: "empresa",
      },
    ];
    const linhas = [linha("PGT CONSULTORIA", { signal: "verde", consumo_pct: 0.8 })];
    const criacao = planejarCriacaoDaSinaleira({
      linhas,
      clientes: [
        cliente({
          client_uid: "U-PGT",
          nome_empresa: "PGT CONSULTORIA E TREINAMENTO",
          company_id: "e-pgt",
        }),
      ],
      empresas,
      createMissing: true,
    });
    expect(criacao.criar).toEqual([]);
    expect(criacao.apelidos.get("pgt consultoria")).toBe("U-PGT");
    const snaps = planejarSnapshotsDaSinaleira({
      linhas,
      clientes: [
        cliente({
          client_uid: "U-PGT",
          nome_empresa: "PGT CONSULTORIA E TREINAMENTO",
          company_id: "e-pgt",
        }),
      ],
      empresas,
      apelidos: criacao.apelidos,
      weekStart: semana,
      source: "planilha:teste",
    });
    expect(snaps.snapshots.map((s) => [s.client_uid, s.signal])).toEqual([["U-PGT", "verde"]]);
    expect(snaps.ignoradosConsultoria).toBe(0);
  });

  it("ficha mesclada de empresa continua recebendo a cor", () => {
    const { snaps } = plano(
      [linha("Acme Ltda", { uid: "OLD", signal: "azul", consumo_pct: null })],
      [
        cliente({ client_uid: "OLD", nome_empresa: "Acme", mesclado_em: "NEW" }),
        cliente({ client_uid: "NEW", nome_empresa: "Acme Ltda", tipo_lead: "empresa" }),
      ],
      [],
    );
    expect(snaps.snapshots.map((s) => [s.client_uid, s.signal])).toEqual([["NEW", "azul"]]);
    expect(snaps.ignoradosConsultoria).toBe(0);
  });
});
