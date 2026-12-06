import { montarConversa, type ConversaDaLista } from "./modelo";
import type { DemonstracaoDaInbox } from "./whatsapp-inbox";

/**
 * Dados fictícios para a prévia e para o print. Não é conversa de cliente.
 */
export function demonstracaoDaCaixa(): DemonstracaoDaInbox {
  const hoje = new Date();
  const asHora = (h: number, min: number, diasAtras = 0) =>
    new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - diasAtras, h, min).toISOString();

  const eu = "demo-eu";
  const linhas: ConversaDaLista[] = [
    montarConversa(
      {
        id: "11111111-1111-4111-8111-111111111111",
        nome_exibicao: "Marina Costa",
        last_preview: "Consigo te mandar o organograma ainda hoje?",
        last_message_at: asHora(hoje.getHours(), Math.max(0, hoje.getMinutes() - 12)),
        unread_count: 2,
        status: "pending",
        assigned_user_id: eu,
        leads: {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
          name: "Marina Costa",
          company_name: "Alfa Consultoria",
          phone: "5511988881111",
          lead_type: "consultoria",
          company_size: "50-200",
        },
      },
      { state: "aberta", label: "Janela aberta · 18h", aguardandoResposta: true },
    ),
    montarConversa(
      {
        id: "22222222-2222-4222-8222-222222222222",
        nome_exibicao: "Paulo Mendes",
        last_preview: "Te envio a proposta no fim do dia.",
        last_message_at: asHora(hoje.getHours(), Math.max(0, hoje.getMinutes() - 40)),
        unread_count: 0,
        status: "open",
        assigned_user_id: eu,
        assumed_by_user_id: eu,
        assumed_at: asHora(9, 0),
        tem_mensagem_humana: true,
        leads: {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
          name: "Paulo Mendes",
          company_name: "Beta Indústria",
          phone: "5511977772222",
          lead_type: "empresa",
          company_size: "200-500",
        },
      },
      { state: "aberta", label: "Janela aberta", aguardandoResposta: false },
    ),
    montarConversa(
      {
        id: "33333333-3333-4333-8333-333333333333",
        nome_exibicao: "Helena Dias",
        last_preview: "Oi, vi o anúncio de vocês",
        last_message_at: asHora(11, 20),
        unread_count: 1,
        status: "open",
        leads: {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
          name: "Helena Dias",
          company_name: "Clínica Horizonte",
          phone: "5511966663333",
          lead_type: "empresa",
        },
      },
      { state: "fechando", label: "Janela fecha em 2h", aguardandoResposta: true },
    ),
    montarConversa(
      {
        id: "44444444-4444-4444-8444-444444444444",
        nome_exibicao: "Ricardo Nunes",
        last_preview: "Pode ser amanhã às 10?",
        last_message_at: asHora(18, 40, 1),
        unread_count: 0,
        status: "open",
        assigned_user_id: "demo-outra",
        tem_mensagem_humana: true,
        assumed_at: asHora(16, 0, 1),
        leads: {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4",
          name: "Ricardo Nunes",
          company_name: "Nunes & Filhos",
          phone: "5511955554444",
        },
      },
      { state: "aberta", label: "Janela aberta", aguardandoResposta: false },
    ),
    montarConversa(
      {
        id: "55555555-5555-4555-8555-555555555555",
        nome_exibicao: "Camila Rocha",
        last_preview: "Obrigada, fico no aguardo",
        last_message_at: asHora(15, 10, 4),
        unread_count: 0,
        status: "closed",
        assigned_user_id: eu,
        leads: {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5",
          name: "Camila Rocha",
          company_name: "Estúdio Leste",
          phone: "5511944445555",
        },
      },
      null,
    ),
    montarConversa(
      {
        id: "66666666-6666-4666-8666-666666666666",
        last_preview: "Segue o contato do financeiro",
        last_message_at: asHora(9, 5),
        unread_count: 0,
        status: "open",
        sem_ia: true,
        contato: { name: "João Lima", phone: "5511933336666" },
      },
      { state: "aberta", label: "Janela aberta", aguardandoResposta: false },
    ),
  ];

  return {
    userId: eu,
    conversas: linhas,
    padraoTodos: false,
    contas: [
      { id: "conta-1", nome: "Grou Atendimento", minha: false },
      { id: "conta-2", nome: "Talita", minha: true },
    ],
    pessoas: [
      { id: eu, nome: "Talita Sigales" },
      { id: "demo-outra", nome: "Lisiane" },
    ],
  };
}
