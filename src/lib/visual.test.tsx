import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useVisual } from "./use-visual";
import {
  CHAVE_VISUAL,
  CHAVE_VISUAL_LEGADA,
  aplicarVisual,
  resolverVisual,
  rotaComVisual,
  temCorCrua,
  tomDoSelo,
} from "./visual";

describe("resolverVisual", () => {
  it("sem nada gravado, o padrão é o clássico", () => {
    expect(resolverVisual({})).toBe("classico");
    expect(resolverVisual({ salvo: null, legado: null, param: null })).toBe("classico");
  });

  it("quem tinha o vidro gravado cai no clássico, sem quebrar", () => {
    expect(resolverVisual({ legado: "flutuante" })).toBe("classico");
    expect(resolverVisual({ legado: "glass" })).toBe("classico");
    expect(resolverVisual({ salvo: "flutuante" })).toBe("classico");
    expect(resolverVisual({ salvo: "lixo" })).toBe("classico");
    expect(resolverVisual({ legado: "" })).toBe("classico");
  });

  it("quem já tinha escolhido o clássico continua nele", () => {
    expect(resolverVisual({ legado: "classico" })).toBe("classico");
    expect(resolverVisual({ salvo: "classico" })).toBe("classico");
    expect(resolverVisual({ salvo: "antigo" })).toBe("classico");
  });

  it("o que está em ui:visual vale mais que a chave antiga", () => {
    expect(resolverVisual({ salvo: "minimal", legado: "flutuante" })).toBe("minimal");
    expect(resolverVisual({ salvo: "novo", legado: "classico" })).toBe("minimal");
  });

  it("?visual=novo liga e ?visual=antigo desliga, mesmo contra o gravado", () => {
    expect(resolverVisual({ param: "novo", salvo: "classico" })).toBe("minimal");
    expect(resolverVisual({ param: "minimalista", salvo: "classico" })).toBe("minimal");
    expect(resolverVisual({ param: "antigo", salvo: "minimal" })).toBe("classico");
    expect(resolverVisual({ param: "classic", salvo: "novo" })).toBe("classico");
  });

  it("parâmetro desconhecido não liga o modo", () => {
    expect(resolverVisual({ param: "vidro", salvo: "classico" })).toBe("classico");
    expect(resolverVisual({ param: "talvez" })).toBe("classico");
  });
});

describe("rotaComVisual", () => {
  it("só marca a rota quando o modo novo está ligado", () => {
    expect(rotaComVisual("/kanban", "classico")).toBe("/kanban");
    expect(rotaComVisual("/kanban", "minimal")).toBe("/kanban·novo");
    expect(rotaComVisual("/kanban·novo", "classico")).toBe("/kanban");
    expect(rotaComVisual("/kanban·novo", "minimal")).toBe("/kanban·novo");
  });
});

describe("temCorCrua", () => {
  it("reconhece selo com cor de status e ignora a variante primária", () => {
    expect(temCorCrua("bg-amber-500/10 text-amber-700")).toBe(true);
    expect(temCorCrua("border-emerald-500 text-emerald-700")).toBe(true);
    expect(temCorCrua("hover:bg-red-500")).toBe(true);
    expect(temCorCrua("bg-primary text-primary-foreground")).toBe(false);
    expect(temCorCrua("bg-muted text-muted-foreground")).toBe(false);
    expect(temCorCrua(undefined)).toBe(false);
  });
});

describe("tomDoSelo", () => {
  it("separa âmbar e verde das outras cores cruas", () => {
    expect(tomDoSelo("bg-amber-500/10 text-amber-700")).toBe("ambar");
    expect(tomDoSelo("border-emerald-500/40 text-emerald-600")).toBe("verde");
    expect(tomDoSelo("text-green-700")).toBe("verde");
    expect(tomDoSelo("border-red-500/60 bg-red-500/10 text-red-600")).toBe("alerta");
    expect(tomDoSelo("text-violet-600")).toBe("outro");
    expect(tomDoSelo("bg-sky-500/10 text-sky-700")).toBe("info");
    expect(tomDoSelo("bg-primary text-primary-foreground")).toBeNull();
    expect(tomDoSelo(undefined)).toBeNull();
  });
});

describe("aplicarVisual", () => {
  it("nunca deixa o html no vidro", () => {
    document.documentElement.dataset.ui = "glass";
    aplicarVisual("classico");
    expect(document.documentElement.dataset.ui).toBe("classic");
    aplicarVisual("minimal");
    expect(document.documentElement.dataset.ui).toBe("minimal");
  });
});

function Probe({ search }: { search: string }) {
  const { visual, setVisual, pronto } = useVisual(search);
  return (
    <button
      type="button"
      data-pronto={pronto ? "1" : "0"}
      onClick={() => setVisual(visual === "minimal" ? "classico" : "minimal")}
    >
      {visual}
    </button>
  );
}

describe("useVisual", () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.ui;
  });

  it("nasce no clássico e grava, mesmo com o vidro na chave antiga", () => {
    window.localStorage.setItem(CHAVE_VISUAL_LEGADA, "flutuante");
    render(<Probe search="" />);
    expect(screen.getByRole("button").textContent).toBe("classico");
    expect(document.documentElement.dataset.ui).toBe("classic");
    expect(window.localStorage.getItem(CHAVE_VISUAL)).toBe("classico");
  });

  it("respeita o modo gravado e o parâmetro da URL", () => {
    window.localStorage.setItem(CHAVE_VISUAL, "minimal");
    const { rerender } = render(<Probe search="" />);
    expect(screen.getByRole("button").textContent).toBe("minimal");
    expect(document.documentElement.dataset.ui).toBe("minimal");

    rerender(<Probe search="?visual=antigo" />);
    expect(screen.getByRole("button").textContent).toBe("classico");
    expect(window.localStorage.getItem(CHAVE_VISUAL)).toBe("classico");
    expect(document.documentElement.dataset.ui).toBe("classic");
  });

  it("?visual=novo liga e o botão desliga sem voltar sozinho", () => {
    render(<Probe search="?visual=novo" />);
    expect(screen.getByRole("button").textContent).toBe("minimal");
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button").textContent).toBe("classico");
    expect(document.documentElement.dataset.ui).toBe("classic");
    expect(window.localStorage.getItem(CHAVE_VISUAL)).toBe("classico");
  });
});
