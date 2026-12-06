import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EditorDeItens, type LinhaEditor } from "./editor-de-itens";

const linha: LinhaEditor = {
  product_id: "11111111-1111-4111-8111-111111111111",
  nome: "Licença PDA",
  quantidade: 1,
  valor_unitario: 1000,
  tipo: "produto",
  ativo: true,
  desconto_tipo: "pct",
  desconto: 0,
  recorrencia: "unico",
};

const produtos = [
  {
    id: linha.product_id!,
    nome: "Licença PDA",
    marca: "PDA",
    tipo: "produto" as const,
    preco_tabela: 1000,
    ativo: true,
  },
];

function preco() {
  return screen.getByRole("textbox", { name: /valor unitário|preço de tabela/i });
}

describe("editor de itens", () => {
  it("trava o preço unitário de quem não é do Administrativo nem admin", () => {
    const onChange = vi.fn();
    render(
      <EditorDeItens
        linhas={[linha]}
        onChange={onChange}
        editavel
        podeAlterarPreco={false}
        mostrarAvisoPreco
        produtos={produtos}
      />,
    );
    const campo = preco() as HTMLInputElement;
    expect(campo.disabled).toBe(true);
    expect(
      (screen.getByRole("spinbutton", { name: "Quantidade" }) as HTMLInputElement).disabled,
    ).toBe(false);
    expect(screen.getByText(/só o time administrativo ou um admin/i)).toBeTruthy();
    fireEvent.change(campo, { target: { value: "1,00" } });
    for (const [linhas] of onChange.mock.calls) {
      expect(linhas[0]?.valor_unitario).toBe(1000);
    }
  });

  it("quem pode mudar o preço unitário edita o campo", () => {
    render(
      <EditorDeItens
        linhas={[linha]}
        onChange={vi.fn()}
        editavel
        podeAlterarPreco
        produtos={produtos}
      />,
    );
    expect((preco() as HTMLInputElement).disabled).toBe(false);
  });
});
