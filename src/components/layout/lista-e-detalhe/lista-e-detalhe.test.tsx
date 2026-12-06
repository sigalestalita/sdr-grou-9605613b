import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ListaEDetalhe, ListaItem, PontoDeEstado } from "./index";
import { modoDaLista } from "./modo";

describe("modoDaLista", () => {
  it("no computador mostra os dois painéis", () => {
    expect(modoDaLista(false, false)).toBe("ambos");
    expect(modoDaLista(false, true)).toBe("ambos");
  });

  it("no celular troca lista e detalhe", () => {
    expect(modoDaLista(true, false)).toBe("lista");
    expect(modoDaLista(true, true)).toBe("detalhe");
  });
});

describe("ListaEDetalhe", () => {
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
      onchange: null,
    })) as typeof window.matchMedia;
  });

  it("no celular mostra só a lista, e o detalhe quando há seleção", () => {
    const { rerender } = render(
      <ListaEDetalhe
        mobile
        temSelecao={false}
        lista={<p>lista de empresas</p>}
        detalhe={<p>ficha aberta</p>}
      />,
    );
    expect(screen.getByText("lista de empresas")).toBeTruthy();
    expect(screen.queryByText("ficha aberta")).toBeNull();
    rerender(
      <ListaEDetalhe
        mobile
        temSelecao
        lista={<p>lista de empresas</p>}
        detalhe={<p>ficha aberta</p>}
      />,
    );
    expect(screen.queryByText("lista de empresas")).toBeNull();
    expect(screen.getByText("ficha aberta")).toBeTruthy();
  });
});

describe("ListaItem", () => {
  it("avisa a seleção e chama o clique", () => {
    const cliques: string[] = [];
    render(
      <ListaItem
        titulo="Valgroup"
        subtitulo="Indústria"
        ponto={<PontoDeEstado tom="ok" rotulo="Em dia" />}
        onClick={() => cliques.push("ok")}
        selecionado
      />,
    );
    const botao = screen.getByRole("button", { name: /Valgroup/ });
    expect(botao.getAttribute("data-selected")).toBe("true");
    fireEvent.click(botao);
    expect(cliques).toEqual(["ok"]);
    expect(screen.getByText("Em dia")).toBeTruthy();
  });
});
