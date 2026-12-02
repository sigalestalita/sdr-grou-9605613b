import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, MessageCircle, Undo2 } from "lucide-react";
import { comentarPlano, resolverComentario } from "@/lib/marketing-comentarios.functions";
import { responderComentario } from "@/lib/marketing-revisao.functions";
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
  revisor_id?: string | null;
  trecho?: string | null;
  origem?: string;
  resposta_de?: string | null;
};
export function Comentarios({
  id,
  comentarios,
  pessoas,
  revisores = [],
  pecas,
  atualizar,
}: {
  revisores?: Array<{ id: string; nome: string }>;
  id: string;
  comentarios: Comentario[];
  pessoas: Array<{ id: string; nome: string }>;
  pecas: string[];
  atualizar: () => Promise<void>;
}) {
  const comentar = useServerFn(comentarPlano);
  const resolver = useServerFn(resolverComentario);
  const responderFn = useServerFn(responderComentario);
  const [respostas, setRespostas] = useState<Record<string, string>>({});
  const responder = useMutation({
    mutationFn: (v: { comentario_id: string; texto: string }) => responderFn({ data: v }),
    onSuccess: async (_r, v) => {
      setRespostas((x) => ({ ...x, [v.comentario_id]: "" }));
      await atualizar();
    },
    onError: (e) => toast.error(e.message),
  });
  const nomeDe = (c: Comentario) =>
    c.revisor_id
      ? `${revisores.find((r) => r.id === c.revisor_id)?.nome ?? "Revisor"} (pelo link)`
      : (pessoas.find((p) => p.id === c.autor)?.nome ?? "Colaborador");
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
  const visiveis = comentarios.filter((c) => !c.resposta_de && (!peca || c.peca_chave === peca));
  const respostasDe = (id: string) => comentarios.filter((c) => c.resposta_de === id);
  return (
    <section className="space-y-4 border-t pt-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <MessageCircle className="h-4 w-4" />
        Comentários · {comentarios.filter((c) => !c.resolvido && !c.resposta_de).length} abertos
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
                {nomeDe(c)} · {c.peca_chave ?? "Geral"} ·{" "}
                {new Date(c.created_at).toLocaleString("pt-BR")}
                {c.bloqueante ? " · Bloqueante" : ""}
                {c.resolvido ? " · Resolvido" : ""}
              </p>
              {c.trecho && (
                <blockquote className="mt-1 border-l-2 border-amber-400 bg-amber-50 px-2 text-xs italic">
                  “{c.trecho}”
                </blockquote>
              )}
              <p className="mt-1 whitespace-pre-wrap break-words text-sm">{c.texto}</p>
              {respostasDe(c.id).map((r) => (
                <p key={r.id} className="mt-1 border-l-2 pl-2 text-xs">
                  <span className="text-muted-foreground">{nomeDe(r)}: </span>
                  {r.texto}
                </p>
              ))}
              {c.origem === "link" && (
                <div className="mt-2 flex gap-2">
                  <input
                    className="h-8 min-w-0 flex-1 rounded border px-2 text-xs"
                    placeholder="Responder ao revisor (ele vê no link)"
                    value={respostas[c.id] ?? ""}
                    onChange={(e) => setRespostas((x) => ({ ...x, [c.id]: e.target.value }))}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={responder.isPending || !(respostas[c.id] ?? "").trim()}
                    onClick={() =>
                      responder.mutate({ comentario_id: c.id, texto: respostas[c.id]! })
                    }
                  >
                    Responder
                  </Button>
                </div>
              )}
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
