import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { demonstracaoDaCaixa } from "@/components/whatsapp/inbox/dados-previa";
import { FioDemonstracao } from "@/components/whatsapp/inbox/previa";
import { WhatsappInbox } from "@/components/whatsapp/inbox/whatsapp-inbox";
import type { AreaDaCaixa } from "@/components/whatsapp/inbox/modelo";

export const Route = createFileRoute("/whatsapp-v2-previa")({
  validateSearch: z.object({
    trilho: z.enum(["aberto"]).optional(),
    vista: z.enum(["lista"]).optional(),
  }),
  head: () => ({
    meta: [{ title: "Prévia da caixa | Grou Compass" }, { name: "robots", content: "noindex" }],
  }),
  component: PreviaDaCaixa,
});

/** Layout com dados fictícios, para ver a caixa sem entrar no Compass. */
function PreviaDaCaixa() {
  const search = Route.useSearch();
  const [demo] = useState(demonstracaoDaCaixa);
  const [area, setArea] = useState<AreaDaCaixa>("sdr");
  const [conta, setConta] = useState("meu");
  const [selecionada, setSelecionada] = useState<string | null>(
    search.vista === "lista" ? null : (demo.conversas[0]?.id ?? null),
  );

  return (
    <div className="flex h-screen flex-col bg-muted/30">
      <p className="px-4 py-2 text-center text-[11px] text-muted-foreground">
        Prévia com dados fictícios. A caixa de verdade fica em /whatsapp-v2, para quem está logado.
      </p>
      <div className="min-h-0 flex-1 px-3 pb-3 md:px-6 md:pb-6">
        <div className="h-full overflow-hidden rounded-lg border border-border bg-background shadow-sm">
          <WhatsappInbox
            area={area}
            trocaDeArea
            onMudarArea={setArea}
            config={{ titulo: area === "cs" ? "Atendimento" : "Inbox" }}
            conta={conta}
            onConta={setConta}
            selecionada={selecionada}
            onSelecionar={setSelecionada}
            demonstracao={demo}
            trilhoInicial={search.trilho === "aberto" ? false : undefined}
            renderMiolo={(c) => <FioDemonstracao conversa={c} />}
            renderPainel={() => (
              <div className="space-y-2 p-4 text-sm">
                <p className="font-semibold">Marina Costa</p>
                <p className="text-xs text-muted-foreground">Consultora · Alfa Consultoria</p>
                <p className="text-xs text-muted-foreground">
                  Na caixa de verdade este painel é o do lead, com etapa, telefone e notas.
                </p>
              </div>
            )}
          />
        </div>
      </div>
    </div>
  );
}
