import { describe, expect, it } from "vitest";
import {
  listarPropostasDoDeal,
  mapearPropostaRd,
  planejarUpsertPropostas,
  sincronizarPropostasRd,
  type PropostaExistente,
} from "./propostas-rd";

const DEAL = "c465ddfc-ef2e-47fc-b827-af861e961973";
const RD = "6a60cdeb906d48002697635f";

function aprovada(parcial: Record<string, unknown> = {}) {
  return mapearPropostaRd(
    {
      id: "aa11bb22cc33dd44ee55ff66",
      status: "active",
      approval_status: "approved",
      approved_at: "2026-03-01T15:00:00.000Z",
      total: 38100,
      created_at: "2026-02-20T12:00:00.000Z",
      token: "tok/publico",
      ...parcial,
    },
    { dealId: DEAL, companyId: "emp-1" },
  )!;
}

describe("proposta do RD", () => {
  it("mapeia status, datas, valor e o link público", () => {
    const p = aprovada();
    expect(p.status).toBe("aceita");
    expect(p.valor_final).toBe(38100);
    expect(p.aceita_em).toBe("2026-03-01T15:00:00.000Z");
    expect(p.enviada_em).toBe("2026-02-20T12:00:00.000Z");
    expect(p.rd_public_url).toBe(
      "https://crm.rdstation.com/public/proposals/aa11bb22cc33dd44ee55ff66?token=tok%2Fpublico",
    );
    expect(p.conteudo.origem).toBe("rd");
    expect(p.deal_id).toBe(DEAL);
    expect(p.company_id).toBe("emp-1");
  });

  it("sem sent_at, a data de envio é o created_at; inativa vira cancelada", () => {
    const enviada = mapearPropostaRd(
      {
        id: "bbbbbbbbbbbbbbbbbbbbbbbb",
        status: "active",
        total: 10,
        created_at: "2026-01-02T00:00:00Z",
      },
      { dealId: DEAL, companyId: null },
    )!;
    expect(enviada.status).toBe("enviada");
    expect(enviada.enviada_em).toBe("2026-01-02T00:00:00.000Z");
    expect(enviada.aceita_em).toBeNull();
    expect(enviada.rd_public_url).toBeNull();

    const inativa = mapearPropostaRd(
      {
        id: "cccccccccccccccccccccccc",
        status: "inactive",
        total: 0,
        created_at: "2026-01-01T00:00:00Z",
      },
      { dealId: DEAL, companyId: null },
    )!;
    expect(inativa.status).toBe("cancelada");
  });

  it("é idempotente por rd_proposal_id e não reusa a versão de outra proposta do negócio", () => {
    const primeira = aprovada();
    const plano1 = planejarUpsertPropostas([], [primeira]);
    expect(plano1.inserir).toHaveLength(1);
    expect(plano1.atualizar).toHaveLength(0);
    expect(plano1.inserir[0].versao).toBe(1);
    expect(plano1.inserir[0].rd_proposal_id).toBe(primeira.rd_proposal_id);

    const existentes: PropostaExistente[] = [
      { id: "prop-1", rd_proposal_id: primeira.rd_proposal_id, deal_id: DEAL, versao: 1 },
      { id: "prop-compass", rd_proposal_id: null, deal_id: DEAL, versao: 2 },
    ];
    const deNovo = aprovada({ total: 40000 });
    const outra = mapearPropostaRd(
      {
        id: "dddddddddddddddddddddddd",
        status: "active",
        total: 500,
        created_at: "2026-04-01T00:00:00Z",
        token: "t",
      },
      { dealId: DEAL, companyId: "emp-1" },
    )!;
    const plano2 = planejarUpsertPropostas(existentes, [deNovo, outra, deNovo]);
    expect(plano2.inserir.map((p) => p.rd_proposal_id)).toEqual(["dddddddddddddddddddddddd"]);
    expect(plano2.inserir[0].versao).toBe(3);
    expect(plano2.atualizar).toHaveLength(1);
    expect(plano2.atualizar[0].id).toBe("prop-1");
    expect(plano2.atualizar[0].patch.valor_final).toBe(40000);
    expect(plano2.atualizar[0].patch.status).toBe("aceita");
  });
});

describe("sync de propostas quando a API falha ou vem vazia", () => {
  const negocio = { id: DEAL, rdDealId: RD, companyId: "emp-1" };

  it("401 não gera linha e marca a v2 como indisponível", async () => {
    const r = await sincronizarPropostasRd({
      negocios: [negocio],
      existentes: [],
      buscar: async () => ({
        ok: false,
        motivo: "indisponivel",
        status: 401,
        detalhe: "RD propostas 401",
      }),
    });
    expect(r.indisponivel).toBe(true);
    expect(r.plano.inserir).toEqual([]);
    expect(r.plano.atualizar).toEqual([]);
    expect(r.processados).toBe(0);
    expect(r.avisos[0]).toMatch(/401/);
  });

  it("lista vazia não é erro e não cria proposta", async () => {
    const r = await sincronizarPropostasRd({
      negocios: [negocio],
      existentes: [],
      buscar: async () => ({ ok: true, propostas: [] }),
    });
    expect(r.indisponivel).toBe(false);
    expect(r.vazias).toBe(1);
    expect(r.plano.inserir).toEqual([]);
    expect(r.processados).toBe(1);
  });

  it("404 repetido sem nenhum sucesso não avança a fila", async () => {
    const negocios = Array.from({ length: 5 }, (_, i) => ({
      id: `deal-${i}`,
      rdDealId: RD,
      companyId: null,
    }));
    const r = await sincronizarPropostasRd({
      negocios,
      existentes: [],
      buscar: async () => ({
        ok: false,
        motivo: "ausente",
        status: 404,
        detalhe: "RD propostas 404",
      }),
    });
    expect(r.indisponivel).toBe(true);
    expect(r.processados).toBe(0);
    expect(r.plano.inserir).toEqual([]);
  });

  it("pagina, respeita 429 e devolve o que veio", async () => {
    const urls: string[] = [];
    let vezes429 = 0;
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      urls.push(url);
      if (vezes429 === 0) {
        vezes429++;
        return new Response("{}", { status: 429, headers: { "retry-after": "0" } });
      }
      if (!url.includes("page%5Bnumber%5D=2") && !url.includes("page[number]=2")) {
        return Response.json({
          data: [
            {
              id: "aaaaaaaaaaaaaaaaaaaaaaaa",
              status: "active",
              total: 10,
              created_at: "2026-01-01T00:00:00Z",
            },
          ],
          links: { next: "https://api.rd.services/crm/v2/deals/x/proposals?page[number]=2" },
        });
      }
      return Response.json({ data: [], links: { next: null } });
    };
    const r = await listarPropostasDoDeal(RD, "token-v1", {
      fetch: fetchImpl,
      esperar: async () => undefined,
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.propostas).toHaveLength(1);
    expect(urls.some((u) => u.startsWith("https://api.rd.services/crm/v2/deals/"))).toBe(true);
    expect(urls.length).toBeGreaterThan(1);
  });

  it("não segue paginação para fora da API do RD", async () => {
    const fetchImpl: typeof fetch = async () =>
      Response.json({
        data: [{ id: "aaaaaaaaaaaaaaaaaaaaaaaa", status: "active", total: 1 }],
        links: { next: "https://evil.example/roubar" },
      });
    const r = await listarPropostasDoDeal(RD, "token", {
      fetch: fetchImpl,
      esperar: async () => undefined,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toBe("erro");
  });
});
