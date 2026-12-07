import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { buscaGlobal } from "@/lib/busca.functions";
import { getOrCreateConversationForLead } from "@/lib/whatsapp.functions";

/**
 * A conversa nova continua nascendo de um lead (getOrCreateConversationForLead).
 * A busca é a mesma da paleta do topo.
 */
export function NovaConversaDialog({
  aberto,
  onAberto,
  onCriada,
}: {
  aberto: boolean;
  onAberto: (aberto: boolean) => void;
  onCriada: (conversationId: string) => void;
}) {
  const buscar = useServerFn(buscaGlobal);
  const criar = useServerFn(getOrCreateConversationForLead);
  const [q, setQ] = useState("");
  const [termo, setTermo] = useState("");
  const [mostrarArquivados, setMostrarArquivados] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setTermo(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (!aberto) {
      setQ("");
      setTermo("");
    }
  }, [aberto]);

  const { data, isFetching } = useQuery({
    queryKey: ["wa-v2-busca-lead", termo, mostrarArquivados],
    queryFn: () => buscar({ data: { q: termo, incluirArquivados: mostrarArquivados } }),
    enabled: aberto && termo.length >= 2,
  });

  const leads = (data?.resultados ?? []).filter((r) => r.tipo === "lead");

  const iniciar = useMutation({
    mutationFn: (leadId: string) => criar({ data: { leadId } }),
    onSuccess: (r) => {
      const id = r.conversation?.id as string | undefined;
      if (!id) {
        toast.error("A conversa não voltou do servidor.");
        return;
      }
      toast.success("Conversa aberta.");
      onAberto(false);
      onCriada(id);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não deu para abrir a conversa"),
  });

  return (
    <Dialog open={aberto} onOpenChange={onAberto}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nova conversa</DialogTitle>
          <DialogDescription>
            Procure o lead pelo nome, empresa ou e-mail. Ele precisa ter telefone.
          </DialogDescription>
        </DialogHeader>
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Nome ou empresa"
          aria-label="Buscar lead"
          autoFocus
        />
        <label className="flex items-center gap-2 text-[12px] text-muted-foreground">
          <input
            type="checkbox"
            checked={mostrarArquivados}
            onChange={(e) => setMostrarArquivados(e.target.checked)}
          />
          Mostrar arquivados
        </label>
        <div className="max-h-64 overflow-y-auto">
          {termo.length < 2 && (
            <p className="px-1 py-6 text-center text-xs text-muted-foreground">
              Digite pelo menos 2 letras.
            </p>
          )}
          {termo.length >= 2 && isFetching && (
            <p className="px-1 py-6 text-center text-xs text-muted-foreground">Buscando…</p>
          )}
          {termo.length >= 2 && !isFetching && leads.length === 0 && (
            <p className="px-1 py-6 text-center text-xs text-muted-foreground">
              Nenhum lead com esse nome.
            </p>
          )}
          <ul>
            {leads.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  disabled={iniciar.isPending}
                  onClick={() => iniciar.mutate(l.id)}
                  className="flex w-full flex-col rounded-md px-2 py-2 text-left hover:bg-muted disabled:opacity-50"
                >
                  <span className="truncate text-sm">{l.titulo}</span>
                  {l.subtitulo && (
                    <span className="truncate text-[11px] text-muted-foreground">
                      {l.subtitulo}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex justify-end">
          <Button type="button" variant="ghost" onClick={() => onAberto(false)}>
            Cancelar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
