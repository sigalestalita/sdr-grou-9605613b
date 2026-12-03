import { describe, expect, it } from "vitest";
import { computeCadence, type CadenceSnapshot } from "@/lib/cs/cadence";
import { normalizarCorSinaleira } from "@/lib/cs/sinaleira-cor";
import {
  aplicarEmMemoria,
  idDaRodada,
  mesclarRun,
  responderPingSinaleira,
  validarPingSinaleira,
  type SinaleiraRunPing,
} from "@/lib/cs/sinaleira-runs";
import { temSinaleira } from "@/lib/cs/saude";
import { DEFAULT_HEALTH_WEIGHTS, analyzeSignalTrend, computeHealthScore } from "@/lib/cs-types";

const full = {
  hasSinaleira: true,
  agendaLast90d: 2,
  whatsappAnswered: true,
  propostaAberta: true,
  masterclass: true,
  analistaPda: true,
  usaPlataforma: true,
};

describe("normalizarCorSinaleira — azul ilimitado", () => {
  it.each(["AZUL", "Azul", "azul", "AZUL — Ilimitado", "blue", "ilimitado", "unlimited"])(
    "lê %s como azul",
    (raw) => {
      expect(normalizarCorSinaleira(raw)).toBe("azul");
    },
  );

  it("azul explícito não cai no consumo", () => {
    expect(normalizarCorSinaleira("AZUL", 0.1)).toBe("azul");
    expect(normalizarCorSinaleira("ilimitado", 0.95)).toBe("azul");
  });

  it("mantém verde, amarelo, vermelho, preto e n/d", () => {
    expect(normalizarCorSinaleira("VERDE")).toBe("verde");
    expect(normalizarCorSinaleira("green")).toBe("verde");
    expect(normalizarCorSinaleira("ok")).toBe("verde");
    expect(normalizarCorSinaleira("Amarelo")).toBe("amarelo");
    expect(normalizarCorSinaleira("atenção")).toBe("amarelo");
    expect(normalizarCorSinaleira("Vermelho")).toBe("vermelho");
    expect(normalizarCorSinaleira("red")).toBe("vermelho");
    expect(normalizarCorSinaleira("crítico")).toBe("vermelho");
    expect(normalizarCorSinaleira("Preto")).toBe("preto");
    expect(normalizarCorSinaleira("vencido")).toBe("preto");
    expect(normalizarCorSinaleira("N/D")).toBe("sem_dado");
    expect(normalizarCorSinaleira("")).toBe("sem_dado");
    expect(normalizarCorSinaleira(null)).toBe("sem_dado");
  });

  it("sem cor explícita, o consumo continua decidindo", () => {
    expect(normalizarCorSinaleira("", 0.8)).toBe("verde");
    expect(normalizarCorSinaleira("N/D", 0.5)).toBe("amarelo");
    expect(normalizarCorSinaleira("sem dado", 0.1)).toBe("vermelho");
  });

  it("o nome Sicredi sozinho não vira azul", () => {
    expect(normalizarCorSinaleira("sicredi", 0.9)).toBe("verde");
  });
});

describe("azul na saúde e na cadência", () => {
  it("pontua como verde: conta ilimitada não perde saúde", () => {
    const verde = computeHealthScore({ signal: "verde", ...full }, DEFAULT_HEALTH_WEIGHTS);
    const azul = computeHealthScore({ signal: "azul", ...full }, DEFAULT_HEALTH_WEIGHTS);
    expect(azul).toBe(verde);
    expect(azul).toBe(100);
  });

  it("conta como sinaleira mesmo sem login PDA", () => {
    expect(temSinaleira({ login_pda: null }, "azul")).toBe(true);
  });

  it("sequência azul não vira oportunidade de expansão nem queda a partir do verde", () => {
    const azul: Array<"azul"> = ["azul", "azul", "azul", "azul", "azul"];
    expect(analyzeSignalTrend(azul)).toEqual({ kind: "estavel" });
    expect(analyzeSignalTrend(["verde", "verde", "verde", "verde", "verde"])).toEqual({
      kind: "oportunidade",
      weeks: 5,
    });
    expect(analyzeSignalTrend(["verde", "verde", "azul"])).toEqual({ kind: "estavel" });
  });

  it("segue a cadência do verde e mostra a cor azul", () => {
    const snapshots: CadenceSnapshot[] = [
      { week_start: "2026-10-05", signal: "verde" },
      { week_start: "2026-10-12", signal: "verde" },
      { week_start: "2026-10-19", signal: "verde" },
      { week_start: "2026-10-26", signal: "azul" },
      { week_start: "2026-11-02", signal: "azul" },
      { week_start: "2026-11-09", signal: "azul" },
    ];
    const p = computeCadence({
      snapshots,
      contractStart: "2026-01-01",
      renewal: "2027-06-01",
      lastContactAt: "2026-11-01",
      now: new Date("2026-12-02T12:00:00Z"),
    });
    expect(p.color).toBe("azul");
    expect(p.trend).toBe("estavel");
    expect(p.weeksInColor).toBe(3);
    expect(p.urgency).not.toBe("crise");
    expect(p.naRenovacao).toBeFalsy();
  });
});

describe("webhook da rodada da sinaleira", () => {
  const token = "segredo-cs";

  it("rejeita token ausente ou errado antes de olhar o corpo", async () => {
    const sem = await responderPingSinaleira({
      token: "",
      expected: token,
      body: { status: "coletando" },
      aplicar: async () => {
        throw new Error("não devia gravar");
      },
    });
    expect(sem.status).toBe(401);
    expect(sem.body).toEqual({ ok: false, error: "Unauthorized" });

    const errado = await responderPingSinaleira({
      token: "outro",
      expected: token,
      body: { lixo: true },
      aplicar: async () => {
        throw new Error("não devia gravar");
      },
    });
    expect(errado.status).toBe(401);

    const semConfig = await responderPingSinaleira({
      token,
      expected: null,
      body: { data_rodada: "2026-12-02", status: "coletando" },
      aplicar: async () => {
        throw new Error("não devia gravar");
      },
    });
    expect(semConfig.status).toBe(401);
  });

  it("recusa payload inválido com 400", () => {
    expect(validarPingSinaleira(null).ok).toBe(false);
    expect(validarPingSinaleira([]).ok).toBe(false);
    expect(validarPingSinaleira({ status: "coletando" }).ok).toBe(false);
    expect(validarPingSinaleira({ data_rodada: "2026-13-40", status: "coletando" }).ok).toBe(false);
    expect(validarPingSinaleira({ data_rodada: "02/12/2026", status: "coletando" }).ok).toBe(false);
    expect(validarPingSinaleira({ data_rodada: "2026-12-02", status: "rodando" }).ok).toBe(false);
    expect(
      validarPingSinaleira({ data_rodada: "2026-12-02", status: "coletando", progresso_pct: 120 })
        .ok,
    ).toBe(false);
    expect(
      validarPingSinaleira({ data_rodada: "2026-12-02", status: "coletando", extra: 1 }).ok,
    ).toBe(false);
    expect(
      validarPingSinaleira({
        data_rodada: "2026-12-02",
        status: "coletando",
        cores: { roxo: 1 },
      }).ok,
    ).toBe(false);
  });

  it("run_id omisso vira a data da rodada", () => {
    const v = validarPingSinaleira({ data_rodada: "2026-12-02", status: "coletando" });
    expect(v.ok).toBe(true);
    if (v.ok) expect(idDaRodada(v.ping)).toBe("2026-12-02");
  });

  it("um ping de 30% não apaga o que já foi gravado e o fim marca finished_at", async () => {
    const mem = aplicarEmMemoria();
    const t0 = new Date("2026-12-02T10:00:00.000Z");
    const inicio = await responderPingSinaleira({
      token,
      expected: token,
      agora: t0,
      body: {
        data_rodada: "2026-12-02",
        status: "coletando",
        etapa_atual: "Lendo a base 1",
        progresso_pct: 10,
        bases_total: 10,
        sheet_tab_name: "Sinaleira 2026-12-02",
        sheet_url: "https://docs.google.com/spreadsheets/d/abc",
        cores: { verde: 100 },
      },
      aplicar: mem.aplicar,
    });
    expect(inicio.status).toBe(200);
    if (inicio.status !== 200) return;
    expect(inicio.body.run.run_id).toBe("2026-12-02");
    expect(inicio.body.run.started_at).toBe(t0.toISOString());
    expect(inicio.body.run.finished_at).toBeNull();

    const t1 = new Date("2026-12-02T10:05:00.000Z");
    const meio = await responderPingSinaleira({
      token,
      expected: token,
      agora: t1,
      body: {
        run_id: "2026-12-02",
        status: "coletando",
        etapa_atual: "Lendo a base 3",
        progresso_pct: 30,
        bases_coletadas: 3,
        cores: { azul: 4 },
      },
      aplicar: mem.aplicar,
    });
    expect(meio.status).toBe(200);
    if (meio.status !== 200) return;
    expect(mem.rows.size).toBe(1);
    expect(meio.body.run.started_at).toBe(t0.toISOString());
    expect(meio.body.run.progresso_pct).toBe(30);
    expect(meio.body.run.bases_total).toBe(10);
    expect(meio.body.run.bases_coletadas).toBe(3);
    expect(meio.body.run.sheet_url).toBe("https://docs.google.com/spreadsheets/d/abc");
    expect(meio.body.run.sheet_tab_name).toBe("Sinaleira 2026-12-02");
    expect(meio.body.run.cores).toEqual({ verde: 100, azul: 4 });
    expect(meio.body.run.finished_at).toBeNull();

    const t2 = new Date("2026-12-02T10:40:00.000Z");
    const fim = await responderPingSinaleira({
      token,
      expected: token,
      agora: t2,
      body: {
        data_rodada: "2026-12-02",
        status: "concluida",
        progresso_pct: 100,
        bases_coletadas: 10,
        contas_total: 4200,
        cores: { azul: 12, verde: 800, amarelo: 200, vermelho: 50, preto: 10, nd: 3 },
        pendencias: ["Base X sem login", { tipo: "aviso", mensagem: "Aba antiga ignorada" }],
        sync_compass_status: { ok: true, resumo: "1500 fichas" },
      },
      aplicar: mem.aplicar,
    });
    expect(fim.status).toBe(200);
    if (fim.status !== 200) return;
    expect(fim.body.ok).toBe(true);
    expect(fim.body.run.finished_at).toBe(t2.toISOString());
    expect(fim.body.run.started_at).toBe(t0.toISOString());
    expect(fim.body.run.contas_total).toBe(4200);
    expect(fim.body.run.cores.azul).toBe(12);
    expect(fim.body.run.cores.verde).toBe(800);
    expect(fim.body.run.pendencias).toHaveLength(2);
    expect(fim.body.run.sync_compass_status).toEqual({ ok: true, resumo: "1500 fichas" });
    expect(mem.rows.size).toBe(1);

    const deNovo = await responderPingSinaleira({
      token,
      expected: token,
      agora: new Date("2026-12-02T11:00:00.000Z"),
      body: { run_id: "2026-12-02", status: "concluida", progresso_pct: 100 },
      aplicar: mem.aplicar,
    });
    expect(deNovo.status).toBe(200);
    if (deNovo.status !== 200) return;
    expect(deNovo.body.run.finished_at).toBe(t2.toISOString());
    expect(deNovo.body.run.cores.azul).toBe(12);
  });

  it("erro sem finished_at preenche o fim e guarda a mensagem", () => {
    const agora = new Date("2026-12-03T08:00:00.000Z");
    const ping = validarPingSinaleira({
      run_id: "pda-2026-12-03",
      data_rodada: "2026-12-03",
      status: "erro",
      error_message: "planilha bloqueada",
    });
    expect(ping.ok).toBe(true);
    if (!ping.ok) return;
    const run = mesclarRun(null, ping.ping, agora);
    expect(run.finished_at).toBe(agora.toISOString());
    expect(run.error_message).toBe("planilha bloqueada");
    expect(run.run_id).toBe("pda-2026-12-03");
  });

  it("run_id que não é data exige data_rodada na primeira mensagem", () => {
    const ping = { run_id: "rodada-manual", status: "planejando" } as SinaleiraRunPing;
    expect(() => mesclarRun(null, ping, new Date())).toThrow(/data_rodada/);
  });
});
