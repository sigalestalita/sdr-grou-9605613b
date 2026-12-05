import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Recolhivel } from "./cartoes";

describe("cartões recolhíveis", () => {
  it("já nasce recolhido quando a pessoa recolheu antes (sem piscar aberto)", () => {
    window.localStorage.setItem(
      "compass:cartoes-recolhidos",
      JSON.stringify({ "teste:saude": true }),
    );
    render(
      <Recolhivel id="teste:saude" titulo="Saúde do cliente">
        <p>conteúdo da saúde</p>
      </Recolhivel>,
    );
    expect(screen.queryByText("conteúdo da saúde")).toBeNull();
    expect(screen.getByText("recolhido · abrir")).toBeTruthy();
  });

  it("recolher num lugar recolhe nos outros com o mesmo id, e guarda", () => {
    render(
      <>
        <Recolhivel id="teste:contrato" titulo="Contrato A">
          <p>contrato A</p>
        </Recolhivel>
        <Recolhivel id="teste:contrato" titulo="Contrato B">
          <p>contrato B</p>
        </Recolhivel>
      </>,
    );
    expect(screen.getByText("contrato B")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Recolher Contrato A"));
    expect(screen.queryByText("contrato A")).toBeNull();
    expect(screen.queryByText("contrato B")).toBeNull();
    expect(
      JSON.parse(window.localStorage.getItem("compass:cartoes-recolhidos")!)["teste:contrato"],
    ).toBe(true);
  });
});
