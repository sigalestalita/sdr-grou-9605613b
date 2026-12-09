import { describe, expect, it } from "vitest";
import {
  alternar,
  chaveDaSelecao,
  listaDoFiltro,
  mesmaSelecao,
  passaNaSelecao,
  rotuloDaSelecao,
  valorParaSalvar,
} from "./filtro-multiplo";

describe("filtro de várias pessoas", () => {
  it("lê o formato antigo (texto) e o novo (lista)", () => {
    expect(listaDoFiltro(undefined)).toEqual([]);
    expect(listaDoFiltro("todos")).toEqual([]);
    expect(listaDoFiltro("all")).toEqual([]);
    expect(listaDoFiltro("")).toEqual([]);
    expect(listaDoFiltro("eu")).toEqual(["eu"]);
    expect(listaDoFiltro("abc")).toEqual(["abc"]);
    expect(listaDoFiltro(["a", "b", "a"])).toEqual(["a", "b"]);
    expect(listaDoFiltro(["a", "todos"])).toEqual([]);
  });

  it("salva um só como texto, para a visão antiga continuar igual", () => {
    expect(valorParaSalvar([])).toBe("todos");
    expect(valorParaSalvar(["eu"])).toBe("eu");
    expect(valorParaSalvar(["a", "b"])).toEqual(["a", "b"]);
    expect(listaDoFiltro(valorParaSalvar(["a", "b"]))).toEqual(["a", "b"]);
  });

  it("alterna, compara e ignora a ordem", () => {
    expect(alternar(["a"], "b")).toEqual(["a", "b"]);
    expect(alternar(["a", "b"], "a")).toEqual(["b"]);
    expect(mesmaSelecao(["a", "b"], ["b", "a"])).toBe(true);
    expect(mesmaSelecao(["a"], ["a", "b"])).toBe(false);
    expect(chaveDaSelecao(["b", "a"])).toBe(chaveDaSelecao(["a", "b"]));
  });

  it("vazio deixa passar tudo; sem responsável combina com pessoas", () => {
    expect(passaNaSelecao("x", [])).toBe(true);
    expect(passaNaSelecao(null, [])).toBe(true);
    expect(passaNaSelecao("x", ["x", "y"])).toBe(true);
    expect(passaNaSelecao("z", ["x", "y"])).toBe(false);
    expect(passaNaSelecao(null, ["x"])).toBe(false);
    expect(passaNaSelecao(null, ["x", "sem"])).toBe(true);
    expect(passaNaSelecao("", ["__sem"], "__sem")).toBe(true);
  });

  it("rótulo: todos, o nome ou a quantidade", () => {
    const nomes: Record<string, string> = { a: "Maicon", b: "Tais" };
    const opts = {
      todos: "Todos os executivos",
      plural: "executivos",
      nomeDe: (id: string) => nomes[id],
    };
    expect(rotuloDaSelecao([], opts)).toBe("Todos os executivos");
    expect(rotuloDaSelecao(["a"], opts)).toBe("Maicon");
    expect(rotuloDaSelecao(["a", "b"], opts)).toBe("2 executivos");
  });
});
