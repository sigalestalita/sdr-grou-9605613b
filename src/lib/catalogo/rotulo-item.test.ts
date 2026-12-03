import { describe, expect, it } from "vitest";
import { opcaoForaDosAtivos } from "./rotulo-item";

describe("nome do item com produto inativo", () => {
  it("mostra o nome salvo com o sufixo, no lugar do traço", () => {
    expect(
      opcaoForaDosAtivos({
        productId: "p-inativo",
        nome: "Licença PDA 350",
        ativo: false,
        estaNosAtivos: false,
      }),
    ).toEqual({ value: "p-inativo", label: "Licença PDA 350 (inativo)" });
  });

  it("usa o nome do item quando o catálogo não devolve o do produto", () => {
    expect(
      opcaoForaDosAtivos({
        productId: "p-inativo",
        nome: "  Licença PDA 350  ",
        ativo: null,
        estaNosAtivos: false,
      })?.label,
    ).toBe("Licença PDA 350 (inativo)");
  });

  it("produto ativo que já está na lista não ganha opção duplicada", () => {
    expect(
      opcaoForaDosAtivos({
        productId: "p-ativo",
        nome: "Licença PDA 350",
        ativo: true,
        estaNosAtivos: true,
      }),
    ).toBeNull();
  });

  it("ativo ainda sem o catálogo carregado mostra o nome, sem dizer inativo", () => {
    expect(
      opcaoForaDosAtivos({
        productId: "p-ativo",
        nome: "Licença PDA 350",
        ativo: true,
        estaNosAtivos: false,
      }),
    ).toEqual({ value: "p-ativo", label: "Licença PDA 350" });
  });

  it("item sem produto oferece o nome ou o convite do catálogo", () => {
    expect(
      opcaoForaDosAtivos({
        productId: null,
        nome: "Serviço avulso",
        ativo: null,
        estaNosAtivos: false,
      }),
    ).toEqual({ value: "", label: "Serviço avulso" });
    expect(
      opcaoForaDosAtivos({ productId: null, nome: "  ", ativo: null, estaNosAtivos: false })?.label,
    ).toBe("Escolha do catálogo");
  });
});
