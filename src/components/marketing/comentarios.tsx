import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, MessageCircle, Undo2 } from "lucide-react";
import { comentarPlano, resolverComentario } from "@/lib/marketing-comentarios.functions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Campo, SELECT } from "./campos";
type Comentario = {
  id: string;
  autor: string;
  texto: string;
  bloqueante: boolean;
  resolvido: boolean;
  peca_chave: string | null;
  updated_at: string;
  created_at: string;
};
export function Comentarios({
  id,
  comentarios,
  pessoas,
  pecas,
  atualizar,
}: {
  id: string;
  comentarios: Comentario[];
  pessoas: Array<{ id: string; nome: string }>;
  pecas: string[];
  atualizar: () => Promise<void>;
}) {
  const comentar = useServerFn(comentarPlano);
  const resolver = useServerFn(resolverComentario);
  const [texto, setTexto] = useState("");
  const [peca, setPeca] = useState("");
  const [bloqueante, setBloqueante] = useState(false);
  const acao = useMutation({
    mutationFn: async (c: Comentario | null) =>
      c
        ? resolver({ data: { id: c.id, resolvido: !c.resolvido, versao: c.updated_at } })
        : comentar({ data: { plano_id: id, peca_chave: peca || null, texto, bloqueante } }),
    onSuccess: async (_r, c) => {
      if (!c) {
        setTexto("");
        setBloqueante(false);
      }
      await atualizar();
    },
    onError: (e) => toast.error(e.message),
  });
  const visiveis = comentarios.filter((c) => !peca || c.peca_chave === peca);
  return (
    <section className="space-y-4 border-t pt-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <MessageCircle className="h-4 w-4" />
        Comentários · {comentarios.filter((c) => !c.resolvido).length} abertos
      </h2>
      <Campo nome="Comentários">
        <select className={SELECT} value={peca} onChange={(e) => setPeca(e.target.value)}>
          <option value="">Gerais e todas as peças</option>
          {pecas.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </Campo>
      <ul className="divide-y">
        {visiveis.map((c) => (
          <li key={c.id} className="flex items-start justify-between gap-4 py-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">
                {pessoas.find((p) => p.id === c.autor)?.nome ?? "Colaborador"} ·{" "}
                {c.peca_chave ?? "Geral"} · {new Date(c.created_at).toLocaleString("pt-BR")}
                {c.bloqueante ? " · Bloqueante" : ""}
                {c.resolvido ? " · Resolvido" : ""}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm">{c.texto}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              title={c.resolvido ? "Reabrir comentário" : "Marcar como resolvido"}
              aria-label={c.resolvido ? "Reabrir comentário" : "Marcar como resolvido"}
              disabled={acao.isPending}
              onClick={() => acao.mutate(c)}
            >
              {c.resolvido ? <Undo2 className="h-4 w-4" /> : <Check className="h-4 w-4" />}
            </Button>
          </li>
        ))}
      </ul>
      <Campo nome={peca ? `Comentar ${peca}` : "Comentário geral"}>
        <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={5000} />
      </Campo>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={bloqueante} onCheckedChange={(v) => setBloqueante(v === true)} />
          Bloqueia aprovação
        </label>
        <Button disabled={acao.isPending || !texto.trim()} onClick={() => acao.mutate(null)}>
          <MessageCircle className="mr-2 h-4 w-4" />
          Comentar
        </Button>
      </div>
    </section>
  );
}
