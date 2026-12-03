import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DetalheDaSemana, SinaleiraComMovimento } from "./sinaleira-movimentacao";
import { movimentacaoSemanal, type SnapshotSinaleira } from "@/lib/cs/sinaleira-movimentacao";

function snap(
  week_start: string,
  signal: string,
  metadata: SnapshotSinaleira["metadata"],
): SnapshotSinaleira {
  return { week_start, signal, metadata };
}

const semanas = [
  "2026-10-12",
  "2026-10-19",
  "2026-10-26",
  "2026-11-02",
  "2026-11-09",
  "2026-11-16",
  "2026-11-23",
  "2026-11-30",
];

const snapshots: SnapshotSinaleira[] = [
  snap("2026-10-05", "verde", {
    saldo_atual: 2000,
    consumo_ultimo_mes: 100,
    creditos_utilizados: 4000,
    meta_mensal: 200,
    tab: "Sinaleira 2026-10-05",
  }),
  snap("2026-10-12", "verde", {
    saldo_atual: 1500,
    consumo_ultimo_mes: 140,
    creditos_utilizados: 4500,
    meta_mensal: 200,
    motivo: "uso da semana",
    tab: "Sinaleira 2026-10-12",
  }),
  snap("2026-10-19", "amarelo", {
    saldo_atual: 1500,
    consumo_ultimo_mes: 140,
    creditos_utilizados: 4500,
    motivo: "passou para amarelo",
  }),
  snap("2026-10-26", "verde", {
    saldo_atual: 3200,
    consumo_ultimo_mes: 90,
    creditos_utilizados: 4600,
    motivo: "aporte do contrato",
  }),
  snap("2026-11-02", "verde", {
    saldo_atual: 3000,
    consumo_ultimo_mes: 90,
    creditos_utilizados: 4800,
  }),
  snap("2026-11-09", "verde", {
    saldo_atual: 2800,
    consumo_ultimo_mes: 90,
    creditos_utilizados: 5000,
  }),
  snap("2026-11-16", "verde", {
    saldo_atual: 2600,
    consumo_ultimo_mes: 90,
    creditos_utilizados: 5200,
  }),
  snap("2026-11-23", "azul", { saldo_atual: null, motivo: "Sicredi ilimitado" }),
  snap("2026-11-30", "azul", { saldo_atual: null }),
];

describe("SinaleiraComMovimento", () => {
  it("mostra 8 bolinhas, a tabela da mais recente e a troca de cor", () => {
    render(<SinaleiraComMovimento snapshots={snapshots} weeks={semanas} />);

    const bolinhas = screen.getAllByTestId(/^sinaleira-bolinha-/);
    expect(bolinhas).toHaveLength(8);
    expect(bolinhas[0].getAttribute("data-signal")).toBe("verde");
    expect(bolinhas[0].getAttribute("aria-label")).toContain("12/10/2026");
    expect(bolinhas[7].getAttribute("data-signal")).toBe("azul");
    expect(bolinhas[7].getAttribute("aria-label")).toContain("Ilimitado");

    const linhas = screen.getAllByTestId(/^sinaleira-linha-/);
    expect(linhas).toHaveLength(8);
    expect(linhas[0].getAttribute("data-week")).toBe("2026-11-30");
    expect(linhas[7].getAttribute("data-week")).toBe("2026-10-12");

    const tabela = screen.getByTestId("sinaleira-movimentacao");
    const texto = tabela.textContent ?? "";
    expect(texto).toContain("recarga");
    expect(texto).toContain("queda");
    expect(texto).toContain("Verde → Amarelo");
    expect(texto).toContain("Amarelo → Verde");
    expect(texto).toContain("Verde → Azul");
    expect(texto).toContain("Ilimitado");
    expect(texto).toContain("aporte do contrato");
    expect(texto).not.toMatch(/NaN/);
    expect(texto.toLowerCase()).not.toContain("sem saldo");
    expect(texto).not.toContain("null");

    const troca = screen.getByTestId("sinaleira-linha-2026-10-19");
    expect(troca.getAttribute("data-mudou-cor")).toBe("1");
    expect(troca.className).toContain("bg-amber-400/10");
  });

  it("o detalhe da bolinha traz saldo, consumo, total, meta e motivo", () => {
    const linha = movimentacaoSemanal(snapshots, semanas).find((l) => l.weekStart === "2026-10-12");
    expect(linha).toBeTruthy();
    render(<DetalheDaSemana l={linha!} />);
    expect(screen.getByText("Sinaleira 2026-10-12")).toBeTruthy();
    expect(screen.getByText(/Semana de 12\/10\/2026/)).toBeTruthy();
    expect(screen.getByText("1.500")).toBeTruthy();
    expect(screen.getByText(/−500 · queda/)).toBeTruthy();
    expect(screen.getByText("140")).toBeTruthy();
    expect(screen.getByText("+40")).toBeTruthy();
    expect(screen.getByText("4.500")).toBeTruthy();
    expect(screen.getByText("+500")).toBeTruthy();
    expect(screen.getByText("200")).toBeTruthy();
    expect(screen.getByText("uso da semana")).toBeTruthy();
  });

  it("recolhe a tabela num clique e some quando não há metadata útil", () => {
    const { rerender } = render(<SinaleiraComMovimento snapshots={snapshots} weeks={semanas} />);
    fireEvent.click(screen.getByTestId("sinaleira-movimentacao-toggle"));
    expect(screen.queryByTestId("sinaleira-movimentacao")).toBeNull();
    expect(screen.getByTestId("sinaleira-movimentacao-toggle").textContent).toContain(
      "Movimentação",
    );

    rerender(
      <SinaleiraComMovimento
        snapshots={semanas.map((week_start) => snap(week_start, "verde", {}))}
        weeks={semanas}
      />,
    );
    expect(screen.queryByTestId("sinaleira-movimentacao")).toBeNull();
    expect(screen.queryByTestId("sinaleira-movimentacao-toggle")).toBeNull();
    expect(screen.getAllByTestId(/^sinaleira-bolinha-/)).toHaveLength(8);
    expect(screen.getByTestId("sinaleira-bolinhas").textContent ?? "").not.toMatch(/NaN|null/);
  });
});
