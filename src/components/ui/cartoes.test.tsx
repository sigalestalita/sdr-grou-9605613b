import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  AlternarVistaDaFicha,
  ModoDaFichaProvider,
  Recolhivel,
  reiniciarLojasDaFicha,
} from "./cartoes";

describe("cartões recolhíveis", () => {
  beforeEach(() => {
    window.localStorage.clear();
    reiniciarLojasDaFicha();
  });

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

  it("ver essencial recolhe o secundário, ver tudo abre, e um painel ainda abre sozinho", () => {
    render(
      <ModoDaFichaProvider>
        <AlternarVistaDaFicha />
        <Recolhivel id="teste:sobre" titulo="Sobre" essencial>
          <p>conteúdo sobre</p>
        </Recolhivel>
        <Recolhivel id="teste:saude-sec" titulo="Saúde">
          <p>conteúdo saúde</p>
        </Recolhivel>
      </ModoDaFichaProvider>,
    );
    expect(screen.getByText("conteúdo sobre")).toBeTruthy();
    expect(screen.queryByText("conteúdo saúde")).toBeNull();
    expect(window.localStorage.getItem("compass:ficha-modo")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /recolhido · abrir/ }));
    expect(screen.getByText("conteúdo saúde")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ver essencial" }));
    expect(screen.queryByText("conteúdo saúde")).toBeNull();
    expect(screen.getByText("conteúdo sobre")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ver tudo" }));
    expect(screen.getByText("conteúdo saúde")).toBeTruthy();
    expect(window.localStorage.getItem("compass:ficha-modo")).toBe("tudo");
  });
});
