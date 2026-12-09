import { beforeAll, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MultiSelectPessoas } from "./multi-select-pessoas";

beforeAll(() => {
  // cmdk e o Popover usam APIs que o jsdom não tem.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= vi.fn();
});

function Exemplo({ inicial = [] as string[] }) {
  const [v, setV] = useState<string[]>(inicial);
  return (
    <>
      <MultiSelectPessoas
        todos="Todos os executivos"
        plural="executivos"
        especiais={[{ id: "sem", nome: "Sem responsável" }]}
        opcoes={[
          { id: "a", nome: "Maicon" },
          { id: "b", nome: "Tais" },
        ]}
        value={v}
        onChange={setV}
      />
      <output data-testid="valor">{v.join(",")}</output>
    </>
  );
}

describe("filtro de várias pessoas", () => {
  it("marca mais de uma pessoa e o botão mostra a quantidade", () => {
    render(<Exemplo />);
    expect(screen.getByRole("button", { name: "Todos os executivos" }).textContent).toContain(
      "Todos os executivos",
    );
    fireEvent.click(screen.getByRole("button", { name: "Todos os executivos" }));
    fireEvent.click(screen.getByText("Maicon"));
    expect(screen.getByTestId("valor").textContent).toBe("a");
    fireEvent.click(screen.getByText("Tais"));
    fireEvent.click(screen.getByText("Sem responsável"));
    expect(screen.getByTestId("valor").textContent).toBe("a,b,sem");
    expect(screen.getByRole("button", { name: "Todos os executivos" }).textContent).toContain(
      "3 executivos",
    );
    // Clicar de novo desmarca.
    fireEvent.click(screen.getByText("Tais"));
    expect(screen.getByTestId("valor").textContent).toBe("a,sem");
  });

  it("um só mostra o nome; limpar volta para todos", () => {
    render(<Exemplo inicial={["b"]} />);
    const botao = screen.getByRole("button", { name: "Todos os executivos" });
    expect(botao.textContent).toContain("Tais");
    fireEvent.click(screen.getByLabelText("Limpar seleção"));
    expect(screen.getByTestId("valor").textContent).toBe("");
  });
});
