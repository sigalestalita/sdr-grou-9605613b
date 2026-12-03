import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CurrencyInput } from "./currency-input";

function Campo({
  inicial,
  vazio = "zero" as "zero" | "nulo",
  onCommit,
}: {
  inicial: number | null;
  vazio?: "zero" | "nulo";
  onCommit?: (v: number | null) => void;
}) {
  const [valor, setValor] = useState<number | null>(inicial);
  return (
    <div>
      <CurrencyInput
        aria-label="Valor"
        value={valor}
        vazio={vazio}
        onValueChange={setValor}
        onCommit={onCommit}
      />
      <output>{valor == null ? "vazio" : valor.toFixed(2)}</output>
    </div>
  );
}

describe("CurrencyInput", () => {
  it("mostra o prefixo R$ e o valor em pt-BR com centavos", () => {
    render(<Campo inicial={2066.7} />);
    expect(screen.getByText("R$")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Valor" })).toHaveProperty("value", "2.066,70");
    expect(screen.getByText("2066.70")).toBeTruthy();
  });

  it("digitar no meio não reformata nem vira NaN", () => {
    render(<Campo inicial={2066.7} />);
    const input = screen.getByRole("textbox", { name: "Valor" }) as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "2.0166,70", selectionStart: 4 } });
    expect(input.value).toBe("2.0166,70");
    expect(screen.getByText("20166.70")).toBeTruthy();
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it("colar R$ 14.466,90, 14466,9 e 2066.70 formata no blur", () => {
    const commit = vi.fn();
    render(<Campo inicial={null} vazio="nulo" onCommit={commit} />);
    const input = screen.getByRole("textbox", { name: "Valor" }) as HTMLInputElement;

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "R$ 14.466,90", selectionStart: 12 } });
    expect(input.value).toBe("14.466,90");
    fireEvent.blur(input);
    expect(input.value).toBe("14.466,90");
    expect(screen.getByText("14466.90")).toBeTruthy();

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "14466,9", selectionStart: 8 } });
    expect(input.value).toBe("14466,9");
    fireEvent.blur(input);
    expect(input.value).toBe("14.466,90");

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "2066.70", selectionStart: 7 } });
    expect(input.value).toBe("2066.70");
    fireEvent.blur(input);
    expect(input.value).toBe("2.066,70");
    expect(commit).toHaveBeenLastCalledWith(2066.7);
    expect(screen.queryByText(/NaN/)).toBeNull();
  });

  it("apagar tudo e zero", () => {
    render(<Campo inicial={10} vazio="zero" />);
    const input = screen.getByRole("textbox", { name: "Valor" }) as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "", selectionStart: 0 } });
    expect(input.value).toBe("");
    fireEvent.blur(input);
    expect(input.value).toBe("0,00");
    expect(screen.getByText("0.00")).toBeTruthy();
  });

  it("vazio opcional continua em branco", () => {
    render(<Campo inicial={null} vazio="nulo" />);
    const input = screen.getByRole("textbox", { name: "Valor" }) as HTMLInputElement;
    expect(input.value).toBe("");
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(input.value).toBe("");
    expect(screen.getByText("vazio")).toBeTruthy();
  });
});
