import { Paperclip, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { BolhaMensagem, SeparadorDeDia, type MensagemVisual } from "./bolha";
import {
  chaveDoRemetente,
  eUltimaDoGrupo,
  exibirRemetente,
  rotuloNovas,
  type ConversaDaLista,
} from "./modelo";

const CONVERSA_ABERTA = "11111111-1111-4111-8111-111111111111";

function msg(
  id: string,
  sender: string,
  body: string,
  quando: string,
  status = "read",
): MensagemVisual {
  return {
    id,
    body,
    sender_type: sender,
    message_type: "text",
    status,
    created_at: quando,
    media_url: null,
  };
}

export function FioDemonstracao({ conversa }: { conversa: ConversaDaLista }) {
  const hoje = new Date();
  const asHora = (h: number, min: number, diasAtras = 0) =>
    new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - diasAtras, h, min).toISOString();
  const mensagens =
    conversa.id === CONVERSA_ABERTA
      ? [
          msg("m1", "lead", "Oi! Vi o anúncio sobre o PDA.", asHora(17, 10, 1)),
          msg(
            "m2",
            "sdr",
            "Oi, Marina. Posso te explicar em dois minutos?",
            asHora(17, 14, 1),
            "read",
          ),
          msg("m3", "lead", "Pode sim. Somos uma consultoria de RH.", asHora(9, 2), "delivered"),
          msg(
            "m4",
            "lead",
            "Consigo te mandar o organograma ainda hoje?",
            asHora(9, 3),
            "delivered",
          ),
          msg(
            "m5",
            "bot",
            "Anotei: consultoria de RH, organograma a caminho.",
            asHora(9, 4),
            "read",
          ),
          msg(
            "m6",
            "sdr",
            "Perfeito. Quando chegar, eu olho e te retorno.",
            asHora(9, 12),
            "delivered",
          ),
        ]
      : [msg("m1", "lead", conversa.preview ?? "Oi", conversa.ultimaEm ?? asHora(10, 0))];

  return (
    <div className="flex h-full min-h-0 flex-col bg-muted/20">
      <div className="relative min-h-0 flex-1">
        <div className="h-full overflow-y-auto px-4 py-3">
          {mensagens.map((m, i) => {
            const prev = mensagens[i - 1];
            const next = mensagens[i + 1];
            const mudou =
              !prev ||
              new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
            const proximoOutro =
              !next ||
              new Date(m.created_at).toDateString() !== new Date(next.created_at).toDateString();
            const chave = chaveDoRemetente(m.sender_type);
            return (
              <div key={m.id}>
                {mudou && <SeparadorDeDia iso={m.created_at} variante="minimal" />}
                <BolhaMensagem
                  m={m}
                  leadName={conversa.nome}
                  variante="minimal"
                  mostrarRemetente={exibirRemetente({
                    remetente: chave,
                    anterior: prev ? chaveDoRemetente(prev.sender_type) : null,
                    mudouDeDia: mudou,
                  })}
                  ultimaDoGrupo={eUltimaDoGrupo({
                    remetente: chave,
                    proximo: next ? chaveDoRemetente(next.sender_type) : null,
                    proximoEmOutroDia: proximoOutro,
                  })}
                />
              </div>
            );
          })}
        </div>
        {/* No chat de verdade o botão só aparece fora do fim. Aqui fica visível na prévia larga. */}
        {conversa.id === CONVERSA_ABERTA && (
          <button
            type="button"
            className="absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 rounded-full border border-border bg-card px-3 py-1 text-[11px] font-medium shadow-sm md:inline-flex"
          >
            {rotuloNovas(2)}
          </button>
        )}
      </div>
      <form className="flex items-end gap-2 border-t border-border bg-background p-3">
        <Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label="Sugerir">
          <Sparkles className="h-4 w-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label="Anexar">
          <Paperclip className="h-4 w-4" />
        </Button>
        <Textarea
          readOnly
          placeholder="Digite uma mensagem"
          className="min-h-[44px] max-h-[120px] resize-none"
        />
        <Button type="button" size="icon" className="h-9 w-9" aria-label="Enviar">
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
