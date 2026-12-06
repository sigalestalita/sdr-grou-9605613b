import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { abrirTicket, PRIORIDADES } from "@/lib/cs-tickets.functions";

/*
 * "Abrir ticket" na própria conversa de WhatsApp do cliente: o pedido vira
 * ticket ligado à conversa, no nome de quem cuida da conta, sem sair da tela.
 */
export function AbrirTicketDaConversa({
  conversationId,
  clientUid,
  sugestao,
  className,
  compacto,
}: {
  conversationId: string;
  clientUid: string;
  /** Última mensagem do cliente, para já vir no título. */
  sugestao?: string | null;
  className?: string;
  /** Ícone só, para a barra da caixa nova. A caixa atual continua com o botão escrito. */
  compacto?: boolean;
}) {
  const qc = useQueryClient();
  const fn = useServerFn(abrirTicket);
  const [aberto, setAberto] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [prioridade, setPrioridade] = useState<(typeof PRIORIDADES)[number]>("normal");
  const abrir = useMutation({
    mutationFn: () =>
      fn({
        data: {
          clientUid,
          conversationId,
          canal: "whatsapp",
          titulo: titulo.trim(),
          descricao: descricao.trim() || null,
          prioridade,
        },
      }),
    onSuccess: (r) => {
      toast.success(`Ticket #${r.numero} aberto`, {
        action: { label: "Ver tickets", onClick: () => (window.location.href = "/cs-tickets") },
      });
      qc.invalidateQueries({ queryKey: ["cs-tickets"] });
      setAberto(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao abrir o ticket"),
  });

  return (
    <>
      <Button
        size={compacto ? "icon" : "sm"}
        variant={compacto ? "ghost" : "outline"}
        className={compacto ? "h-8 w-8 text-muted-foreground" : (className ?? "h-8 text-xs")}
        aria-label="Abrir ticket"
        onClick={() => {
          setTitulo((sugestao ?? "").replace(/\s+/g, " ").trim().slice(0, 120));
          setDescricao(sugestao ?? "");
          setPrioridade("normal");
          setAberto(true);
        }}
      >
        <Ticket className={compacto ? "h-4 w-4" : "mr-1 h-3.5 w-3.5"} />
        {compacto ? <span className="sr-only">Abrir ticket</span> : "Abrir ticket"}
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Abrir ticket</DialogTitle>
            <DialogDescription>
              Fica ligado a esta conversa e vai para quem cuida da conta.{" "}
              <Link to="/cs-tickets" className="text-primary hover:underline">
                Ver tickets
              </Link>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Resumo do pedido em uma linha"
            />
            <Textarea
              rows={4}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="O que o cliente pediu"
            />
            <div className="flex flex-wrap gap-1.5">
              {PRIORIDADES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPrioridade(p)}
                  className={`rounded-full border px-2.5 py-1 text-[12px] capitalize ${
                    prioridade === p
                      ? "border-primary bg-primary/10 text-primary"
                      : "text-muted-foreground"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            <Button
              disabled={abrir.isPending || titulo.trim().length < 3}
              onClick={() => abrir.mutate()}
            >
              {abrir.isPending ? "Abrindo…" : "Abrir ticket"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
