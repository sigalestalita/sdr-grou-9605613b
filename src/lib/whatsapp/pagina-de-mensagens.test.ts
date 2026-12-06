import { describe, expect, it } from "vitest";
import {
  juntarAntesDoCursor,
  juntarMensagens,
  mensagensQueSairamDaJanela,
  paginaCronologica,
} from "./pagina-de-mensagens";

const linha = (id: string, em: string) => ({ id, created_at: em, body: id });

describe("paginaCronologica", () => {
  it("devolve as mais novas em ordem cronológica e esconde o restante", () => {
    const desc = Array.from({ length: 501 }, (_, i) => {
      const n = 501 - i;
      return linha(
        String(n).padStart(3, "0"),
        `2026-12-01T00:00:${String(n % 60).padStart(2, "0")}.000Z`,
      );
    });
    // created_at acima não é estritamente decrescente; o teste usa a ordem da lista.
    const pagina = paginaCronologica(desc, 500);
    expect(pagina.temMais).toBe(true);
    expect(pagina.mensagens).toHaveLength(500);
    expect(pagina.mensagens[0]?.id).toBe(desc[499]?.id);
    expect(pagina.mensagens.at(-1)?.id).toBe(desc[0]?.id);
    expect(pagina.antes).toEqual({ em: desc[499]?.created_at, id: desc[499]?.id });
  });

  it("conversa curta não pede página anterior", () => {
    const desc = [linha("b", "2026-12-02T00:00:00.000Z"), linha("a", "2026-12-01T00:00:00.000Z")];
    const pagina = paginaCronologica(desc, 500);
    expect(pagina.temMais).toBe(false);
    expect(pagina.antes).toBeNull();
    expect(pagina.mensagens.map((m) => m.id)).toEqual(["a", "b"]);
  });
});

describe("mensagensQueSairamDaJanela", () => {
  const m = (id: string) => ({ id, created_at: `2026-12-01T00:00:${id}.000Z` });

  it("guarda a mensagem que a janela empurrou para fora", () => {
    expect(
      mensagensQueSairamDaJanela([m("01"), m("02"), m("03")], [m("02"), m("03"), m("04")]).map(
        (x) => x.id,
      ),
    ).toEqual(["01"]);
  });

  it("mensagem escondida no meio da janela não volta", () => {
    expect(mensagensQueSairamDaJanela([m("01"), m("02"), m("03")], [m("01"), m("03")])).toEqual([]);
  });

  it("página vazia não apaga o que já estava", () => {
    expect(mensagensQueSairamDaJanela([m("01")], [])).toEqual([]);
  });
});

describe("juntarMensagens", () => {
  it("deduplica, deixa a versão nova e ordena", () => {
    const antigo = { id: "a", created_at: "2026-12-01T00:00:01.000Z", body: "velho" };
    const novo = { id: "a", created_at: "2026-12-01T00:00:01.000Z", body: "novo" };
    const b = { id: "b", created_at: "2026-12-01T00:00:02.000Z", body: "b" };
    expect(juntarMensagens([b, antigo], [novo]).map((x) => x.body)).toEqual(["novo", "b"]);
  });
});

describe("juntarAntesDoCursor", () => {
  it("prefere o mesmo instante com id menor e completa com o que é mais antigo", () => {
    const mesmo = [linha("c", "2026-12-01T00:00:01.000Z")];
    const antigas = [
      linha("b", "2026-12-01T00:00:00.000Z"),
      linha("a", "2026-11-30T00:00:00.000Z"),
    ];
    expect(juntarAntesDoCursor(mesmo, antigas, 500).map((m) => m.id)).toEqual(["c", "b", "a"]);
  });

  it("não busca mais antigo quando o mesmo instante já enche a página", () => {
    const mesmo = [linha("c", "t"), linha("b", "t"), linha("a", "t")];
    const antigas = [linha("z", "s")];
    expect(juntarAntesDoCursor(mesmo, antigas, 2).map((m) => m.id)).toEqual(["c", "b", "a"]);
  });
});
