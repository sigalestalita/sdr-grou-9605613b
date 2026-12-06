import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { AbrirTicketDaConversa } from "@/components/cs/abrir-ticket-da-conversa";
import { WhatsappInbox } from "@/components/whatsapp/inbox/whatsapp-inbox";

export const Route = createFileRoute("/_app/whatsapp-v2")({
  validateSearch: z.object({
    c: z.string().uuid().optional(),
    conta: z.string().optional(),
    area: z.enum(["sdr", "cs"]).optional(),
  }),
  head: () => ({ meta: [{ title: "WhatsApp | Grou Compass" }] }),
  component: WhatsappV2Page,
});

function WhatsappV2Page() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/whatsapp-v2" });
  const area = search.area ?? "sdr";

  return (
    <div className="h-full min-h-0 overflow-hidden">
      <WhatsappInbox
        area={area}
        trocaDeArea
        config={{
          titulo: area === "cs" ? "Atendimento" : "Inbox",
          acoesExtras: (c) =>
            area === "cs" && c.clientUid ? (
              <AbrirTicketDaConversa
                compacto
                conversationId={c.id}
                clientUid={c.clientUid}
                sugestao={c.preview}
              />
            ) : null,
        }}
        onMudarArea={(proxima) =>
          navigate({
            search: { area: proxima, conta: search.conta, c: undefined },
            replace: true,
          })
        }
        conta={search.conta ?? "meu"}
        onConta={(conta) =>
          navigate({
            search: {
              area,
              c: search.c,
              conta: conta === "meu" ? undefined : conta,
            },
            replace: true,
          })
        }
        selecionada={search.c ?? null}
        onSelecionar={(id) =>
          navigate({
            search: { area, conta: search.conta, c: id ?? undefined },
            replace: true,
          })
        }
      />
    </div>
  );
}
