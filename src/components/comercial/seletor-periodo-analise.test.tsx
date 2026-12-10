import { beforeAll, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { SeletorPeriodoAnalise } from "./seletor-periodo-analise";
import type { PeriodoAnalise } from "@/lib/comercial/periodo-analise";

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

function Exemplo({ inicial }: { inicial?: PeriodoAnalise }) {
  const [p, setP] = useState<PeriodoAnalise>(inicial ?? { tipo: "meses", meses: 12 });
  return (
    <>
      <SeletorPeriodoAnalise value={p} onChange={setP} />
      <output data-testid="valor">{JSON.stringify(p)}</output>
    </>
  );
}

function abrir() {
  const botao = screen.getByRole("combobox");
  fireEvent.pointerDown(botao, { button: 0, pointerType: "mouse", ctrlKey: false });
  fireEvent.click(botao);
}

describe("seletor de período", () => {
  it("abre em Últimos 12 meses, com o personalizado e as duas datas na lista", () => {
    render(<Exemplo />);
    expect(screen.getByRole("combobox").textContent).toContain("Últimos 12 meses");
    abrir();
    expect(screen.getByRole("option", { name: "Últimos 6 meses" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Últimos 12 meses" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Últimos 24 meses" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Período personalizado" })).toBeTruthy();
    expect(screen.getByLabelText("Data inicial")).toBeTruthy();
    expect(screen.getByLabelText("Data final")).toBeTruthy();
    expect(screen.getAllByPlaceholderText("dd/mm/aaaa")).toHaveLength(2);
  });

  it("atalho de 6 meses continua valendo e o padrão não muda sozinho", () => {
    render(<Exemplo />);
    abrir();
    fireEvent.click(screen.getByRole("option", { name: "Últimos 6 meses" }));
    expect(screen.getByTestId("valor").textContent).toBe(
      JSON.stringify({ tipo: "meses", meses: 6 }),
    );
    expect(screen.getByRole("combobox").textContent).toContain("Últimos 6 meses");
  });

  it("aplica o intervalo e o botão mostra as datas; recusa fim anterior", () => {
    const onChange = vi.fn();
    render(<SeletorPeriodoAnalise value={{ tipo: "meses", meses: 12 }} onChange={onChange} />);
    abrir();
    fireEvent.change(screen.getByLabelText("Data inicial"), { target: { value: "01/03/2026" } });
    fireEvent.change(screen.getByLabelText("Data final"), { target: { value: "15/01/2026" } });
    expect(screen.getByText(/não pode ser anterior/)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Data final"), { target: { value: "15/06/2026" } });
    expect(onChange).toHaveBeenCalledWith({
      tipo: "personalizado",
      de: "2026-03-01",
      ate: "2026-06-15",
    });
  });

  it("com o intervalo aplicado, o botão mostra dd/mm/aa", () => {
    render(<Exemplo inicial={{ tipo: "personalizado", de: "2026-03-01", ate: "2026-06-15" }} />);
    expect(screen.getByRole("combobox").textContent).toContain("01/03/26 – 15/06/26");
  });
});
