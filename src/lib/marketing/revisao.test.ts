import { describe, expect, it } from "vitest";
import {
  baseMudou,
  canonico,
  faixaReenvio,
  podeAprovarCampanha,
  podeAvisarAgora,
  mudouSoAHora,
  precisaReenviar,
  reconciliar,
  resumoDosRevisores,
  revisoresParaAvisar,
  tokenBemFormado,
  validadeDoLink,
} from "./revisao";

const agora = new Date("2026-12-02T12:00:00Z");
describe("link do revisor", () => {
  it("valida token, revogação e validade", () => {
    expect(validadeDoLink(null, agora)).toBe("inexistente");
    expect(
      validadeDoLink(
        { revogado_em: "2026-12-01T00:00:00Z", expira_em: "2027-01-01T00:00:00Z" },
        agora,
      ),
    ).toBe("revogado");
    expect(validadeDoLink({ revogado_em: null, expira_em: "2026-12-02T11:59:00Z" }, agora)).toBe(
      "expirado",
    );
    expect(validadeDoLink({ revogado_em: null, expira_em: "2026-12-03T00:00:00Z" }, agora)).toBe(
      "ok",
    );
    expect(tokenBemFormado("a".repeat(43))).toBe(true);
    expect(tokenBemFormado("a".repeat(42))).toBe(false);
    expect(tokenBemFormado("a".repeat(42) + "/")).toBe(false);
  });
});
describe("versões das peças", () => {
  it("hash independe da ordem das chaves", () => {
    expect(canonico({ b: 1, a: [1, { d: 2, c: 3 }] })).toBe(
      canonico({ a: [1, { c: 3, d: 2 }], b: 1 }),
    );
  });
  it("peça aprovada que mudou volta a pendente e pede reenvio", () => {
    const r = reconciliar(
      [
        { peca_chave: "E1", hash: "h1", status: "aprovou", anterior: null },
        { peca_chave: "E2", hash: "h2", status: "pendente", anterior: null },
        { peca_chave: "X", hash: "hx", status: "pendente", anterior: null },
      ],
      [
        { chave: "E1", hash: "h1b", conteudo: {} },
        { chave: "E2", hash: "h2", conteudo: {} },
        { chave: "E3", hash: "h3", conteudo: {} },
      ],
      (c) => ({ antes: c }),
    );
    expect(r.mudaram).toEqual([
      { peca_chave: "E1", hash: "h1b", status_antes: "aprovou", anterior: { antes: "E1" } },
    ]);
    expect(r.novas).toEqual([{ peca_chave: "E3", hash: "h3" }]);
    expect(r.removidas).toEqual(["X"]);
    expect(precisaReenviar(r)).toBe(true);
  });
  it("trocar só a hora mantém a decisão do revisor e não reenvia", () => {
    const antes = { canal: "email", data: "2026-12-16", hora: "15:43", assunto: "Natal" };
    const r = reconciliar(
      [{ peca_chave: "E1", hash: "h1", status: "aprovou", anterior: null }],
      [{ chave: "E1", hash: "h2", conteudo: { ...antes, hora: "16:00" } }],
      () => antes,
    );
    expect(r.soHora).toEqual([{ peca_chave: "E1", hash: "h2" }]);
    expect(r.mudaram).toEqual([]);
    expect(precisaReenviar(r)).toBe(false);
  });
  it("trocar a data ou o texto continua pedindo nova revisão", () => {
    const antes = { canal: "email", data: "2026-12-16", hora: "15:43", assunto: "Natal" };
    expect(mudouSoAHora(antes, { ...antes, hora: "16:00" })).toBe(true);
    expect(mudouSoAHora(antes, { ...antes, hora: "16:00", data: "2026-12-17" })).toBe(false);
    expect(mudouSoAHora(antes, { ...antes, assunto: "Outro" })).toBe(false);
    expect(mudouSoAHora(antes, { ...antes })).toBe(false);
    expect(mudouSoAHora(null, antes)).toBe(false);
  });
  it("mudança em peça ainda pendente não reenvia", () => {
    const r = reconciliar(
      [{ peca_chave: "E1", hash: "a", status: "pendente", anterior: null }],
      [{ chave: "E1", hash: "b", conteudo: {} }],
      () => null,
    );
    expect(precisaReenviar(r)).toBe(false);
  });
  it("aprovar a campanha exige todas as peças aprovadas", () => {
    expect(podeAprovarCampanha(["E1", "E2"], [{ peca_chave: "E1", status: "aprovou" }])).toBe(
      false,
    );
    expect(podeAprovarCampanha(["E1"], [{ peca_chave: "E1", status: "aprovou" }])).toBe(true);
  });
});
describe("avisos agrupados", () => {
  it("de 10 em 10 minutos", () => {
    expect(podeAvisarAgora(null, agora)).toBe(true);
    expect(podeAvisarAgora("2026-12-02T11:55:00Z", agora)).toBe(false);
    expect(podeAvisarAgora("2026-12-02T11:50:00Z", agora)).toBe(true);
  });
  it("a rotina solta o lote que ficou esperando, fora da janela e sem link desativado", () => {
    const pend = [
      { revisor_id: "a" },
      { revisor_id: "a" },
      { revisor_id: "b" },
      { revisor_id: "c" },
    ];
    const revs = [
      { id: "a", ultimo_aviso_em: "2026-12-02T11:45:00Z", revogado_em: null },
      { id: "b", ultimo_aviso_em: "2026-12-02T11:58:00Z", revogado_em: null },
      { id: "c", ultimo_aviso_em: null, revogado_em: "2026-12-02T10:00:00Z" },
      { id: "d", ultimo_aviso_em: null, revogado_em: null },
    ];
    expect(revisoresParaAvisar(pend, revs, agora)).toEqual(["a"]);
  });
  it("resumo do painel", () => {
    expect(
      resumoDosRevisores([
        { status: "aprovou", revogado_em: null },
        { status: "aprovou", revogado_em: null },
        { status: "pediu_ajuste", revogado_em: null },
        { status: "aprovou", revogado_em: "2026-12-01T00:00:00Z" },
      ]),
    ).toBe("2 de 3 revisores aprovaram · 1 pedido de ajuste aberto");
  });
});
describe("estimativa de reenvio", () => {
  it("faixa pela menor e maior taxa recente", () => {
    const f = faixaReenvio(1000, "nao_abriu", [
      { enviados: 100, aberturas: 20, cliques: 2 },
      { enviados: 200, aberturas: 80, cliques: 10 },
      { enviados: 0, aberturas: 0, cliques: 0 },
    ]);
    expect(f).toEqual({ maximo: 1000, min: 600, max: 800, amostras: 2 });
    expect(
      faixaReenvio(1000, "nao_clicou", [{ enviados: 100, aberturas: 20, cliques: 5 }]),
    ).toMatchObject({ min: 950, max: 950 });
    expect(faixaReenvio(50, "nao_abriu", [])).toEqual({ maximo: 50, min: 0, max: 50, amostras: 0 });
  });
  it("base mudou mais de 10%", () => {
    expect(baseMudou(1000, 1090)).toBe(false);
    expect(baseMudou(1000, 1110)).toBe(true);
    expect(baseMudou(1000, 880)).toBe(true);
  });
});
