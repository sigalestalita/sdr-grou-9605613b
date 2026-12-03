import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SelectProdutoDoItem } from "./select-produto-do-item";

const grupos: Array<[string, Array<{ id: string; nome: string; preco_tabela: number | null }>]> = [
  ["PDA · Produto", [{ id: "ativo-1", nome: "Licença PDA 500", preco_tabela: 42000 }]],
];

describe("select do item", () => {
  it("exibe o produto inativo e ainda deixa trocar por um ativo", () => {
    const onEscolher = vi.fn();
    render(
      <SelectProdutoDoItem
        productId="inativo-1"
        nome="Licença PDA 350"
        ativo={false}
        grupos={grupos}
        onEscolher={onEscolher}
      />,
    );
    const select = screen.getByRole("combobox", { name: "Produto do item" });
    expect((select as HTMLSelectElement).value).toBe("inativo-1");
    expect(screen.getByRole("option", { name: "Licença PDA 350 (inativo)" })).toBeTruthy();
    expect(screen.getByRole("option", { name: /Licença PDA 500/ })).toBeTruthy();
    fireEvent.change(select, { target: { value: "ativo-1" } });
    expect(onEscolher).toHaveBeenCalledWith("ativo-1");
  });
});
