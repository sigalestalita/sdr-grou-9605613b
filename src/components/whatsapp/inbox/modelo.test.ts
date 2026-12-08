import { describe, expect, it } from "vitest";
import {
  dataDaUltima,
  aplicarLista,
  casaBusca,
  chaveDoRemetente,
  contagens,
  decidirRolagem,
  eUltimaDoGrupo,
  exibirRemetente,
  horaCurta,
  iniciais,
  montarConversa,
  naCaixa,
  ordenarConversas,
  rotuloDeQuem,
  rotuloNovas,
  statusEmPortugues,
  ultimaFoiNossa,
  type ConversaDaLista,
} from "./modelo";

const AGORA = new Date(2026, 11, 6, 15, 30);

function conversa(p: Partial<ConversaDaLista> & Pick<ConversaDaLista, "id">): ConversaDaLista {
  return {
    nome: "Ana",
    empresa: null,
    telefone: null,
    preview: null,
    ultimaEm: null,
    naoLidas: 0,
    status: "open",
    atribuidaA: null,
    assumidaPor: null,
    assumedAt: null,
    quem: "ia",
    leadId: null,
    clientUid: null,
    tipo: null,
    porte: null,
    ultimaFoiNossa: null,
    aguardandoResposta: false,
    janelaEstado: null,
    janelaRotulo: null,
    papel: null,
    papelManual: false,
    ...p,
  };
}

describe("hora e rótulos", () => {
  it("mostra a hora de hoje, Ontem e o dia/mês", () => {
    const hoje = new Date(2026, 11, 6, 9, 5).toISOString();
    expect(horaCurta(hoje, AGORA)).toBe(
      new Date(2026, 11, 6, 9, 5).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    );
    expect(horaCurta(new Date(2026, 11, 5, 18, 0).toISOString(), AGORA)).toBe("Ontem");
    expect(horaCurta(new Date(2026, 10, 3, 12, 0).toISOString(), AGORA)).toBe("03/11");
  });

  it("traduz o status e o quem-atende do CS", () => {
    expect(statusEmPortugues("open")).toBe("Aberta");
    expect(statusEmPortugues("pending")).toBe("Pendente");
    expect(statusEmPortugues("closed")).toBe("Encerrada");
    expect(rotuloDeQuem("humano", "sdr")).toBe("Com humano");
    expect(rotuloDeQuem("humano", "cs")).toBe("Com humano");
    expect(rotuloDeQuem("aguardando_humano", "cs")).toBe("Aguardando CS");
  });

  it("monta iniciais e ignora número no começo do nome", () => {
    expect(iniciais("Sarah Johnson")).toBe("SJ");
    expect(iniciais("Ana")).toBe("AN");
    expect(iniciais("(11) 98888-7777")).toBe("77");
  });
});

describe("remetente da prévia", () => {
  const agora = AGORA.getTime();

  it("marca a nossa quando a janela recente não está esperando o contato", () => {
    const recente = new Date(agora - 60_000).toISOString();
    expect(ultimaFoiNossa(recente, false, agora)).toBe(true);
    expect(ultimaFoiNossa(recente, true, agora)).toBe(false);
  });

  it("não inventa remetente numa mensagem antiga", () => {
    const antiga = new Date(agora - 30 * 60 * 60 * 1000).toISOString();
    expect(ultimaFoiNossa(antiga, false, agora)).toBeNull();
  });

  it("copia o nome de exibição e a empresa ao montar a linha", () => {
    const c = montarConversa(
      {
        id: "1",
        nome_exibicao: "Marina Costa",
        last_preview: "Oi",
        last_message_at: new Date(agora - 1000).toISOString(),
        unread_count: 2,
        status: "open",
        leads: { id: "l1", company_name: "Grou", phone: "11988887777", lead_type: "empresa" },
      },
      { state: "aberta", label: "Janela aberta", aguardandoResposta: true },
      agora,
    );
    expect(c.nome).toBe("Marina Costa");
    expect(c.empresa).toBe("Grou");
    expect(c.naoLidas).toBe(2);
    expect(c.ultimaFoiNossa).toBe(false);
    expect(c.leadId).toBe("l1");
  });
});

describe("caixas, busca e ordem", () => {
  const eu = "user-1";
  const lista = [
    conversa({
      id: "a",
      nome: "Marina Costa",
      empresa: "Alfa Ltda",
      telefone: "5511988887777",
      atribuidaA: eu,
      naoLidas: 2,
      aguardandoResposta: true,
      ultimaEm: "2026-12-06T14:00:00.000Z",
    }),
    conversa({
      id: "b",
      nome: "Paulo",
      empresa: "Beta",
      atribuidaA: "outra",
      ultimaEm: "2026-12-06T12:00:00.000Z",
      quem: "humano",
    }),
    conversa({
      id: "c",
      nome: "Sem dono",
      status: "open",
      ultimaEm: "2026-12-05T12:00:00.000Z",
    }),
    conversa({
      id: "d",
      nome: "Encerrada",
      status: "closed",
      ultimaEm: "2026-12-06T16:00:00.000Z",
      naoLidas: 1,
    }),
  ];

  it("conta cada caixa sem tirar a conversa das outras", () => {
    expect(contagens(lista, eu)).toEqual({
      todas: 3,
      minhas: 1,
      aguardando: 1,
      sem_atribuicao: 1,
      encerradas: 1,
    });
    expect(naCaixa(lista[3], "todas", eu)).toBe(false);
  });

  it("busca por nome, empresa e telefone", () => {
    expect(lista.filter((c) => casaBusca(c, "alfa")).map((c) => c.id)).toEqual(["a"]);
    expect(lista.filter((c) => casaBusca(c, "paulo")).map((c) => c.id)).toEqual(["b"]);
    expect(lista.filter((c) => casaBusca(c, "98888")).map((c) => c.id)).toEqual(["a"]);
    expect(casaBusca(lista[0], "12")).toBe(false);
  });

  it("ordena por recentes, não lidas e antigas", () => {
    expect(ordenarConversas(lista, "recentes").map((c) => c.id)).toEqual(["d", "a", "b", "c"]);
    expect(ordenarConversas(lista, "antigas").map((c) => c.id)).toEqual(["c", "b", "a", "d"]);
    expect(ordenarConversas(lista, "nao_lidas").map((c) => c.id)[0]).toBe("d");
  });

  it("aplica caixa, aba e busca juntas", () => {
    const ids = aplicarLista({
      conversas: lista,
      caixa: "todas",
      aba: "nao_lidas",
      busca: "",
      ordenacao: "recentes",
      atendente: null,
      userId: eu,
    }).map((c) => c.id);
    expect(ids).toEqual(["a"]);
  });
});

describe("bolhas e rolagem", () => {
  it("mostra o remetente só na troca e fecha o grupo na última", () => {
    expect(exibirRemetente({ remetente: "time", anterior: "time", mudouDeDia: false })).toBe(false);
    expect(exibirRemetente({ remetente: "ia", anterior: "time", mudouDeDia: false })).toBe(true);
    expect(exibirRemetente({ remetente: "time", anterior: "time", mudouDeDia: true })).toBe(true);
    expect(eUltimaDoGrupo({ remetente: "lead", proximo: "lead", proximoEmOutroDia: false })).toBe(
      false,
    );
    expect(eUltimaDoGrupo({ remetente: "lead", proximo: null, proximoEmOutroDia: false })).toBe(
      true,
    );
    expect(chaveDoRemetente("sdr")).toBe(chaveDoRemetente("agent"));
    expect(chaveDoRemetente("bot")).toBe("ia");
  });

  it("não rouba o scroll de quem está lendo o histórico", () => {
    expect(decidirRolagem({ estavaNoFim: true, quantidadeAntes: 0, quantidadeAgora: 4 })).toEqual({
      rolar: true,
      acrescentar: 0,
    });
    expect(decidirRolagem({ estavaNoFim: true, quantidadeAntes: 4, quantidadeAgora: 5 })).toEqual({
      rolar: true,
      acrescentar: 0,
    });
    expect(decidirRolagem({ estavaNoFim: false, quantidadeAntes: 4, quantidadeAgora: 6 })).toEqual({
      rolar: false,
      acrescentar: 2,
    });
    expect(rotuloNovas(0)).toBe("Ir para o fim");
    expect(rotuloNovas(1)).toBe("1 nova");
    expect(rotuloNovas(3)).toBe("3 novas");
  });
});

describe("dataDaUltima", () => {
  const agora = new Date(2026, 11, 8, 18, 0);
  it("hoje, ontem, este ano e outro ano", () => {
    expect(dataDaUltima(new Date(2026, 11, 8, 9, 5).toISOString(), agora)).toBe("Hoje 09:05");
    expect(dataDaUltima(new Date(2026, 11, 7, 22, 40).toISOString(), agora)).toBe("Ontem 22:40");
    expect(dataDaUltima(new Date(2026, 10, 30, 14, 3).toISOString(), agora)).toBe("30/11 14:03");
    expect(dataDaUltima(new Date(2025, 11, 5, 8, 0).toISOString(), agora)).toBe("05/12/25");
    expect(dataDaUltima(null, agora)).toBe("");
  });
});
