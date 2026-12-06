import { describe, expect, it } from "vitest";
import {
  CARDS_POR_LEVA,
  PAGINA,
  TETO_FECHADOS,
  carregarNegociosDoFunil,
  gruposPorTipo,
  recortarCards,
  textoDaListagem,
  type Pagina,
  type PedidoDeals,
} from "./pipeline-lista";

type Negocio = {
  id: string;
  pipeline_id: string;
  status: string;
  executivo_user_id: string | null;
  owner_user_id: string | null;
  updated_at: string;
  amount: number;
  created_at?: string;
  absorvido_por?: string | null;
};

const NOVOS = "11111111-1111-4111-8111-111111111111";
const UP = "22222222-2222-4222-8222-222222222222";
const CROSS = "33333333-3333-4333-8333-33333333c033";
const INDICACAO = "44444444-4444-4444-8444-444444444444";
const FORA = "55555555-5555-4555-8555-555555555555";
const EXEC_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EXEC_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const FUNIS = [
  { id: NOVOS, nome: "Novos Negócios", slug: "novos-negocios" },
  { id: UP, nome: "UP SELL – Recompra", slug: "up-sell-recompra" },
  { id: CROSS, nome: "CROSS SELL – Cliente", slug: "cross-sell-cliente" },
  { id: INDICACAO, nome: "Indicação", slug: "indicacao" },
];

/**
 * Imita o PostgREST: aplica o filtro e a ordem, e devolve no máximo 1.000
 * linhas mesmo se o pedido pedir mais. Um .limit(600) ou uma página só
 * falha nos testes de 601 e de 1.141.
 */
function banco(rows: Negocio[]) {
  const MAX_ROWS = 1000;
  const chamadas: Array<{ de: number; ate: number; status: string | null }> = [];

  const criar = (): PedidoDeals => {
    const ops: Array<(row: Negocio) => boolean> = [];
    const ordens: Array<{ col: keyof Negocio; ascending: boolean }> = [];
    let status: string | null = null;
    const pedido: PedidoDeals = {
      select: () => pedido,
      order: (col, opts) => {
        ordens.push({ col: col as keyof Negocio, ascending: opts.ascending });
        return pedido;
      },
      in: (col, vals) => {
        const conjunto = new Set(vals);
        ops.push((row) => conjunto.has(String(row[col as keyof Negocio] ?? "")));
        return pedido;
      },
      eq: (col, val) => {
        if (col === "status") status = `eq:${val}`;
        ops.push((row) => String(row[col as keyof Negocio] ?? "") === val);
        return pedido;
      },
      neq: (col, val) => {
        if (col === "status") status = `neq:${val}`;
        ops.push((row) => String(row[col as keyof Negocio] ?? "") !== val);
        return pedido;
      },
      is: (col) => {
        ops.push((row) => row[col as keyof Negocio] == null);
        return pedido;
      },
      or: (expr) => {
        const m = expr.match(
          /^executivo_user_id\.eq\.([^,]+),and\(executivo_user_id\.is\.null,owner_user_id\.eq\.([^)]+)\)$/,
        );
        if (!m) throw new Error(`filtro de responsável inesperado: ${expr}`);
        const exec = m[1];
        const dono = m[2];
        ops.push(
          (row) =>
            row.executivo_user_id === exec ||
            (row.executivo_user_id == null && row.owner_user_id === dono),
        );
        return pedido;
      },
      gte: (col, val) => {
        ops.push((row) => String((row as Record<string, unknown>)[col] ?? "") >= val);
        return pedido;
      },
      lt: (col, val) => {
        ops.push((row) => String((row as Record<string, unknown>)[col] ?? "") < val);
        return pedido;
      },
      range: (de, ate) => {
        chamadas.push({ de, ate, status });
        let lista = rows.filter((row) => ops.every((passa) => passa(row)));
        lista = [...lista].sort((a, b) => {
          for (const o of ordens) {
            const av = String(a[o.col] ?? "");
            const bv = String(b[o.col] ?? "");
            if (av === bv) continue;
            const cmp = av < bv ? -1 : 1;
            return o.ascending ? cmp : -cmp;
          }
          return 0;
        });
        const data = lista.slice(de, ate + 1).slice(0, MAX_ROWS);
        const pagina: Pagina = { data, error: null };
        return Promise.resolve(pagina);
      },
    };
    return pedido;
  };

  return { criar, chamadas };
}

function negocio(
  i: number,
  pipeline_id: string,
  status: string,
  extra?: Partial<Negocio>,
): Negocio {
  const n = String(i).padStart(5, "0");
  return {
    id: `${pipeline_id.slice(0, 8)}-${n}-0000-0000-000000000000`,
    pipeline_id,
    status,
    executivo_user_id: EXEC_A,
    owner_user_id: null,
    updated_at: `2026-01-01T00:00:${String(i % 60).padStart(2, "0")}.${n}Z`,
    amount: 100 + (i % 7),
    ...extra,
  };
}

function faixa(
  qtd: number,
  pipeline: string,
  status: string,
  extra?: Partial<Negocio>,
  inicio = 0,
) {
  return Array.from({ length: qtd }, (_, i) => negocio(inicio + i, pipeline, status, extra));
}

const cols = "id, pipeline_id, status, amount, updated_at";

describe("listagem do pipeline comercial", () => {
  it("não lista negócio arquivado numa mescla", async () => {
    const vivo = negocio(1, NOVOS, "open");
    const arquivado = negocio(2, NOVOS, "open", {
      absorvido_por: "22222222-2222-4222-8222-222222222222",
    });
    const db = banco([vivo, arquivado]);
    const { negocios } = await carregarNegociosDoFunil<Negocio>(db.criar, {
      cols,
      pipelineIds: [NOVOS],
      semResponsavel: false,
      executivoId: null,
      incluirFechados: false,
    });
    expect(negocios.map((n) => n.id)).toEqual([vivo.id]);
  });

  it("traz os 1.141 abertos de Novos Negócios, sem parar em 600 nem em 1.000", async () => {
    const rows = [
      ...faixa(1141, NOVOS, "open"),
      ...faixa(400, UP, "open", {}, 2000),
      ...faixa(80, NOVOS, "won", {}, 3000),
    ];
    const db = banco(rows);
    const { negocios, fechadosLimitados } = await carregarNegociosDoFunil<Negocio>(db.criar, {
      cols,
      pipelineIds: [NOVOS],
      semResponsavel: false,
      executivoId: null,
      incluirFechados: false,
    });

    expect(negocios).toHaveLength(1141);
    expect(negocios.every((n) => n.pipeline_id === NOVOS && n.status === "open")).toBe(true);
    expect(fechadosLimitados).toBe(false);
    const pedidos = db.chamadas.map((c) => c.ate - c.de + 1);
    expect(pedidos.every((n) => n === PAGINA)).toBe(true);
    expect(db.chamadas.map((c) => c.de)).toEqual([0, PAGINA]);
    expect(db.chamadas.every((c) => c.status === "eq:open")).toBe(true);
    const ids = new Set(negocios.map((n) => n.id));
    expect(ids.has(negocio(1140, NOVOS, "open").id)).toBe(true);
    expect(ids.has(negocio(0, NOVOS, "open").id)).toBe(true);
  });

  it("passa de duas páginas cheias (2.500 abertos) e não mistura outro funil", async () => {
    const db = banco([...faixa(2500, NOVOS, "open"), ...faixa(2500, UP, "open", {}, 5000)]);
    const { negocios } = await carregarNegociosDoFunil<Negocio>(db.criar, {
      cols,
      pipelineIds: [UP],
      semResponsavel: false,
      executivoId: null,
      incluirFechados: false,
    });
    expect(negocios).toHaveLength(2500);
    expect(negocios.every((n) => n.pipeline_id === UP)).toBe(true);
    expect(db.chamadas.map((c) => c.de)).toEqual([0, 1000, 2000]);
  });

  it("não corta em 600: 601 abertos voltam todos", async () => {
    const db = banco(faixa(601, CROSS, "open"));
    const { negocios } = await carregarNegociosDoFunil<Negocio>(db.criar, {
      cols,
      pipelineIds: [CROSS],
      semResponsavel: false,
      executivoId: null,
      incluirFechados: false,
    });
    expect(negocios).toHaveLength(601);
  });

  it("com exatamente 1.000 abertos, confere a página seguinte e não descarta ninguém", async () => {
    const db = banco(faixa(1000, INDICACAO, "open"));
    const { negocios } = await carregarNegociosDoFunil<Negocio>(db.criar, {
      cols,
      pipelineIds: [INDICACAO],
      semResponsavel: false,
      executivoId: null,
      incluirFechados: false,
    });
    expect(negocios).toHaveLength(1000);
    expect(db.chamadas.map((c) => c.de)).toEqual([0, 1000]);
  });

  it("todos os funis de Vendas trazem os abertos de cada tipo e deixam de fora o que não é comercial", async () => {
    const db = banco([
      ...faixa(1141, NOVOS, "open"),
      ...faixa(800, UP, "open", {}, 2000),
      ...faixa(50, CROSS, "open", {}, 4000),
      ...faixa(10, INDICACAO, "open", {}, 5000),
      ...faixa(20, FORA, "open", {}, 6000),
    ]);
    const { negocios } = await carregarNegociosDoFunil<Negocio>(db.criar, {
      cols,
      pipelineIds: FUNIS.map((f) => f.id),
      semResponsavel: false,
      executivoId: null,
      incluirFechados: false,
    });
    expect(negocios).toHaveLength(1141 + 800 + 50 + 10);
    const porFunil = Object.fromEntries(
      FUNIS.map((f) => [f.slug, negocios.filter((n) => n.pipeline_id === f.id).length]),
    );
    expect(porFunil).toEqual({
      "novos-negocios": 1141,
      "up-sell-recompra": 800,
      "cross-sell-cliente": 50,
      indicacao: 10,
    });
    expect(negocios.some((n) => n.pipeline_id === FORA)).toBe(false);
  });

  it("fechados recentes não empurram aberto para fora, e o teto de fechados é avisado", async () => {
    const abertos = faixa(1141, NOVOS, "open", { updated_at: "2020-01-01T00:00:00.000Z" });
    const fechados = faixa(
      TETO_FECHADOS + 40,
      NOVOS,
      "won",
      { updated_at: "2026-06-01T00:00:00.000Z" },
      10000,
    );
    const db = banco([...abertos, ...fechados]);
    const res = await carregarNegociosDoFunil<Negocio>(db.criar, {
      cols,
      pipelineIds: [NOVOS],
      semResponsavel: false,
      executivoId: null,
      incluirFechados: true,
    });
    const abertosLidos = res.negocios.filter((n) => n.status === "open");
    const fechadosLidos = res.negocios.filter((n) => n.status !== "open");
    expect(abertosLidos).toHaveLength(1141);
    expect(fechadosLidos).toHaveLength(TETO_FECHADOS);
    expect(res.fechadosLimitados).toBe(true);
    expect(res.fechadosCarregados).toBe(TETO_FECHADOS);
    expect(db.chamadas.some((c) => c.status === "eq:open")).toBe(true);
    expect(db.chamadas.some((c) => c.status === "neq:open")).toBe(true);
  });

  it("com fechados exatamente no teto, não avisa corte", async () => {
    const db = banco([...faixa(3, UP, "open"), ...faixa(TETO_FECHADOS, UP, "lost", {}, 100)]);
    const res = await carregarNegociosDoFunil<Negocio>(db.criar, {
      cols,
      pipelineIds: [UP],
      semResponsavel: false,
      executivoId: null,
      incluirFechados: true,
    });
    expect(res.negocios.filter((n) => n.status === "open")).toHaveLength(3);
    expect(res.fechadosCarregados).toBe(TETO_FECHADOS);
    expect(res.fechadosLimitados).toBe(false);
  });

  it("filtra por responsável e segue paginando acima de 1.000", async () => {
    const db = banco([
      ...faixa(1200, NOVOS, "open", { executivo_user_id: EXEC_A, owner_user_id: null }),
      ...faixa(400, NOVOS, "open", { executivo_user_id: null, owner_user_id: EXEC_A }, 2000),
      ...faixa(900, NOVOS, "open", { executivo_user_id: EXEC_B, owner_user_id: EXEC_A }, 3000),
      ...faixa(30, NOVOS, "open", { executivo_user_id: null, owner_user_id: null }, 4000),
    ]);
    const { negocios } = await carregarNegociosDoFunil<Negocio>(db.criar, {
      cols,
      pipelineIds: [NOVOS],
      semResponsavel: false,
      executivoId: EXEC_A,
      incluirFechados: false,
    });
    expect(negocios).toHaveLength(1600);
    expect(
      negocios.every(
        (n) =>
          n.executivo_user_id === EXEC_A ||
          (n.executivo_user_id == null && n.owner_user_id === EXEC_A),
      ),
    ).toBe(true);
  });

  it("sem responsável só devolve negócio sem executivo e sem dono", async () => {
    const db = banco([
      ...faixa(4, NOVOS, "open", { executivo_user_id: null, owner_user_id: null }),
      ...faixa(6, NOVOS, "open", { executivo_user_id: null, owner_user_id: EXEC_A }, 10),
      ...faixa(2, NOVOS, "open", { executivo_user_id: EXEC_A, owner_user_id: null }, 20),
    ]);
    const { negocios } = await carregarNegociosDoFunil<Negocio>(db.criar, {
      cols,
      pipelineIds: [NOVOS],
      semResponsavel: true,
      executivoId: null,
      incluirFechados: false,
    });
    expect(negocios).toHaveLength(4);
    expect(negocios.every((n) => n.executivo_user_id == null && n.owner_user_id == null)).toBe(
      true,
    );
  });

  it("sem funil comercial não consulta e não devolve negócio", async () => {
    const db = banco(faixa(10, NOVOS, "open"));
    const res = await carregarNegociosDoFunil<Negocio>(db.criar, {
      cols,
      pipelineIds: [],
      semResponsavel: false,
      executivoId: null,
      incluirFechados: false,
    });
    expect(res.negocios).toEqual([]);
    expect(db.chamadas).toHaveLength(0);
  });

  it("se os abertos não cabem na leitura, erra em vez de devolver a lista cortada", async () => {
    const db = banco(faixa(5000, NOVOS, "open"));
    await expect(
      carregarNegociosDoFunil<Negocio>(db.criar, {
        cols,
        pipelineIds: [NOVOS],
        semResponsavel: false,
        executivoId: null,
        incluirFechados: false,
        maxPaginasAbertas: 2,
      }),
    ).rejects.toThrow(/não coube/);
  });

  it("quebra a coluna por tipo de venda, na ordem dos funis, sem misturar card", () => {
    const deals = [
      { id: "c", pipeline_id: CROSS },
      { id: "n", pipeline_id: NOVOS },
      { id: "i", pipeline_id: INDICACAO },
      { id: "u", pipeline_id: UP },
      { id: "n2", pipeline_id: NOVOS },
    ];
    const grupos = gruposPorTipo(deals, FUNIS);
    expect(grupos.map((g) => g.funil.nome)).toEqual([
      "Novos Negócios",
      "UP SELL – Recompra",
      "CROSS SELL – Cliente",
      "Indicação",
    ]);
    expect(grupos[0].deals.map((d) => d.id)).toEqual(["n", "n2"]);
    expect(grupos.every((g) => g.deals.every((d) => d.pipeline_id === g.funil.id))).toBe(true);
  });

  it("o recorte da coluna não muda a conta: o restante continua existindo", () => {
    const items = Array.from({ length: 1141 }, (_, i) => i);
    const primeira = recortarCards(items, CARDS_POR_LEVA);
    expect(primeira.visiveis).toHaveLength(CARDS_POR_LEVA);
    expect(primeira.restantes).toBe(1141 - CARDS_POR_LEVA);
    const tudo = recortarCards(items, 5000);
    expect(tudo.visiveis).toHaveLength(1141);
    expect(tudo.restantes).toBe(0);
  });

  it("o subtítulo nomeia o funil, ou os funis de Vendas quando estão juntos", () => {
    expect(textoDaListagem({ quantidade: 1141, fechados: false, onde: "em Novos Negócios" })).toBe(
      "1.141 negócios abertos em Novos Negócios",
    );
    expect(
      textoDaListagem({ quantidade: 2001, fechados: false, onde: "nos funis de Vendas" }),
    ).toBe("2.001 negócios abertos nos funis de Vendas");
    expect(textoDaListagem({ quantidade: 80, fechados: true, onde: "em UP SELL – Recompra" })).toBe(
      "80 negócios em UP SELL – Recompra",
    );
  });

  it("a data de criação vale para abertos e fechados, nas duas pontas", async () => {
    const rows = [
      negocio(1, NOVOS, "open", { created_at: "2026-10-31T02:30:00.000Z" }),
      negocio(2, NOVOS, "open", { created_at: "2026-11-15T15:00:00.000Z" }),
      negocio(3, NOVOS, "won", { created_at: "2026-11-30T23:00:00.000Z" }),
      negocio(4, NOVOS, "open", { created_at: "2026-12-01T15:00:00.000Z" }),
    ];
    const db = banco(rows);
    const { negocios } = await carregarNegociosDoFunil<Negocio & { created_at?: string }>(
      db.criar,
      {
        cols,
        pipelineIds: [NOVOS],
        semResponsavel: false,
        executivoId: null,
        incluirFechados: true,
        criadoDesde: "2026-11-01T00:00:00-03:00",
        criadoAntes: "2026-12-01T00:00:00-03:00",
      },
    );
    expect(negocios.map((d) => d.id).sort()).toEqual([rows[1].id, rows[2].id].sort());
  });
});
