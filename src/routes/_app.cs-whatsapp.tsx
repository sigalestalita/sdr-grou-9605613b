import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Building2, Ticket } from "lucide-react";
import { listConversations } from "@/lib/whatsapp.functions";
import { ConversationView } from "@/components/whatsapp/conversation-view";
import { useCaixaAoVivo } from "@/lib/whatsapp/caixa-ao-vivo.realtime";
import { AbrirTicketDaConversa } from "@/components/cs/abrir-ticket-da-conversa";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { FiltroPapel, MarcarPapel, SeloPapel } from "@/components/whatsapp/papel-da-conversa-ui";
import {
  passaNoFiltroDePapel,
  papelManualValido,
  type FiltroDePapel,
  type Papel,
} from "@/lib/whatsapp/papel-da-conversa";

export const Route = createFileRoute("/_app/cs-whatsapp")({
  component: CsWhatsappPage,
  head: () => ({ meta: [{ title: "WhatsApp CS | Grou Compass" }] }),
});

/*
 * A caixa de entrada do CS.
 *
 * É a mesma tabela de conversas do SDR, filtrada por área. Quando quem escreve
 * já é cliente, o webhook move a conversa para cá — com o histórico inteiro,
 * porque é a mesma conversa, só em outra caixa.
 */
function CsWhatsappPage() {
  const fn = useServerFn(listConversations);
  useCaixaAoVivo("cs");
  const [busca, setBusca] = useState("");
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [papelFiltro, setPapelFiltro] = useState<FiltroDePapel>("trabalho");

  const { data, isLoading } = useQuery({
    queryKey: ["cs-conversas", busca],
    queryFn: () => fn({ data: { area: "cs", search: busca || undefined } }),
    refetchInterval: 20_000,
  });

  const conversas = data?.conversations ?? [];
  const atual = conversas.find((c) => c.id === selecionada) ?? null;
  const papelDe = (c: unknown) => (c as { papel?: Papel | null }).papel ?? null;
  const naLista = conversas.filter(
    (c) => passaNoFiltroDePapel(papelDe(c), papelFiltro) || c.id === selecionada,
  );

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[320px] shrink-0 flex-col border-r border-border">
        <div className="space-y-2 border-b border-border p-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-sm font-semibold">Atendimento do CS</h1>
            <Link
              to="/whatsapp-v2"
              search={{ area: "cs" }}
              className="text-[11px] text-muted-foreground hover:text-foreground"
            >
              Caixa nova
            </Link>
            <Link
              to="/cs-tickets"
              className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
            >
              <Ticket className="h-3 w-3" /> Tickets
            </Link>
          </div>
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar cliente ou mensagem…"
            className="h-8 text-xs"
          />
          <FiltroPapel
            conversas={conversas.map((c) => ({ papel: papelDe(c) }))}
            valor={papelFiltro}
            onChange={setPapelFiltro}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {isLoading && <p className="p-3 text-[12px] text-muted-foreground">Carregando…</p>}
          {!isLoading && conversas.length === 0 && (
            <p className="p-4 text-[12px] text-muted-foreground">
              Nenhuma conversa aqui ainda. Quando um cliente escrever no WhatsApp, a conversa vem do
              SDR para cá automaticamente, já no nome de quem cuida da conta.
            </p>
          )}
          {naLista.map((c) => {
            const lead = c.leads as { name?: string | null; company_name?: string | null } | null;
            return (
              <button
                key={c.id}
                onClick={() => setSelecionada(c.id)}
                className={`block w-full border-b border-border px-3 py-2.5 text-left transition-colors hover:bg-muted/50 ${
                  selecionada === c.id ? "bg-muted" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-[13px] font-medium">
                    {lead?.name ?? "Cliente"}
                  </p>
                  {c.unread_count > 0 && (
                    <Badge className="h-[18px] px-1.5 text-[10px]">{c.unread_count}</Badge>
                  )}
                </div>
                {lead?.company_name && (
                  <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                    <Building2 className="h-3 w-3 shrink-0" />
                    {lead.company_name}
                  </p>
                )}
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  {c.last_preview ?? "—"}
                </p>
                <div className="mt-1">
                  <SeloPapel
                    papel={papelDe(c)}
                    manual={papelManualValido((c as { papel_manual?: string | null }).papel_manual)}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-w-0 flex-1">
        {atual ? (
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex items-center justify-end gap-2 border-b border-border px-3 py-1.5">
              <span className="mr-auto truncate text-[12px] text-muted-foreground">
                {(atual as { client_uid?: string | null }).client_uid
                  ? "Pedido de suporte? Vira ticket ligado a esta conversa."
                  : ""}
              </span>
              <MarcarPapel
                conversationId={atual.id}
                papel={papelDe(atual)}
                manual={(atual as { papel_manual?: string | null }).papel_manual}
              />
              {(atual as { client_uid?: string | null }).client_uid && (
                <AbrirTicketDaConversa
                  conversationId={atual.id}
                  clientUid={(atual as { client_uid: string }).client_uid}
                  sugestao={atual.last_preview}
                />
              )}
            </div>
            <div className="min-h-0 flex-1">
              <ConversationView conversationId={atual.id} />
            </div>
          </div>
        ) : (
          <div className="grid h-full place-items-center p-8 text-center text-[13px] text-muted-foreground">
            Escolha uma conversa à esquerda
          </div>
        )}
      </div>
    </div>
  );
}
