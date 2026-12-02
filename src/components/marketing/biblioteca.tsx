import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Pencil, Check, Archive, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/use-auth";
import {
  salvarArgumento,
  argumentoAcao,
  type listarGerador,
} from "@/lib/marketing-gerador.functions";
import { TIPOS_ARGUMENTO, ArgumentoSchema, argumentoValido } from "@/lib/marketing/modelo";
import { Campo, SELECT } from "./campos";
import type { z } from "zod";
type Catalogo = Awaited<ReturnType<typeof listarGerador>>;
const novo = (): z.infer<typeof ArgumentoSchema> => ({
  id: null,
  tipo: "prova",
  titulo: "",
  texto: "",
  produto_id: null,
  turma_id: null,
  fonte: "",
  valido_ate: null,
});
export function Biblioteca({ dados }: { dados: Catalogo }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const salvarFn = useServerFn(salvarArgumento);
  const acaoFn = useServerFn(argumentoAcao);
  const [tipo, setTipo] = useState("");
  const [produto, setProduto] = useState("");
  const [arquivados, setArquivados] = useState(false);
  const [ed, setEd] = useState<z.infer<typeof ArgumentoSchema> | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["marketing-gerador"] });
  const salvar = useMutation({
    mutationFn: () => salvarFn({ data: ArgumentoSchema.parse(ed) }),
    onSuccess: () => {
      setEd(null);
      refresh();
      toast.success("Argumento salvo; aprovação pendente.");
    },
    onError: (e) => toast.error(e.message),
  });
  const acao = useMutation({
    mutationFn: (data: z.infer<typeof import("@/lib/marketing/modelo").ArgumentoAcaoSchema>) =>
      acaoFn({ data }),
    onSuccess: refresh,
    onError: (e) => toast.error(e.message),
  });
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Filtrar argumentos por tipo"
          className={`${SELECT} sm:w-44`}
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
        >
          <option value="">Todos os tipos</option>
          {TIPOS_ARGUMENTO.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          aria-label="Filtrar argumentos por produto"
          className={`${SELECT} sm:w-64`}
          value={produto}
          onChange={(e) => setProduto(e.target.value)}
        >
          <option value="">Todos os produtos</option>
          {dados.produtos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
        <Button variant="outline" onClick={() => setArquivados(!arquivados)}>
          {arquivados ? "Ativos" : "Arquivados"}
        </Button>
        <Button className="sm:ml-auto" onClick={() => setEd(novo())}>
          <Plus className="mr-2 h-4 w-4" />
          Novo argumento
        </Button>
      </div>
      {ed && (
        <section className="space-y-4 border-y py-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{ed.id ? "Editar argumento" : "Novo argumento"}</h2>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Fechar edição"
              onClick={() => setEd(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo nome="Tipo">
              <select
                className={SELECT}
                value={ed.tipo}
                onChange={(e) =>
                  setEd({ ...ed, tipo: ArgumentoSchema.shape.tipo.parse(e.target.value) })
                }
              >
                {TIPOS_ARGUMENTO.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Campo>
            <Campo nome="Título">
              <Input value={ed.titulo} onChange={(e) => setEd({ ...ed, titulo: e.target.value })} />
            </Campo>
            <Campo nome="Produto">
              <select
                className={SELECT}
                value={ed.produto_id ?? ""}
                onChange={(e) => setEd({ ...ed, produto_id: e.target.value || null })}
              >
                <option value="">Sem produto</option>
                {dados.produtos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo nome="Turma">
              <select
                className={SELECT}
                value={ed.turma_id ?? ""}
                onChange={(e) => setEd({ ...ed, turma_id: e.target.value || null })}
              >
                <option value="">Sem turma</option>
                {dados.turmas.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome} · {t.inicio}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo nome="Fonte">
              <Input value={ed.fonte} onChange={(e) => setEd({ ...ed, fonte: e.target.value })} />
            </Campo>
            <Campo nome="Válido até">
              <Input
                type="date"
                value={ed.valido_ate ?? ""}
                onChange={(e) => setEd({ ...ed, valido_ate: e.target.value || null })}
              />
            </Campo>
          </div>
          <Campo nome="Texto">
            <Textarea
              rows={5}
              value={ed.texto}
              onChange={(e) => setEd({ ...ed, texto: e.target.value })}
            />
          </Campo>
          <Button disabled={salvar.isPending} onClick={() => salvar.mutate()}>
            Salvar argumento
          </Button>
        </section>
      )}
      <div className="divide-y">
        {dados.argumentos
          .filter(
            (a) =>
              a.arquivado === arquivados &&
              (!tipo || a.tipo === tipo) &&
              (!produto || a.produto_id === produto),
          )
          .map((a) => (
            <article key={a.id} className="py-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs uppercase text-muted-foreground">{a.tipo}</span>
                <h3 className="flex-1 font-semibold">{a.titulo}</h3>
                <span
                  className={`text-xs ${argumentoValido(a, hoje) ? "text-primary" : "text-muted-foreground"}`}
                >
                  {a.arquivado
                    ? "Arquivado"
                    : !a.aprovado
                      ? "Pendente"
                      : a.valido_ate && a.valido_ate < hoje
                        ? "Validade vencida"
                        : "Aprovado"}
                </span>
                {(dados.gestor || a.criado_por === user?.id) && (
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Editar argumento"
                    aria-label="Editar argumento"
                    onClick={() => setEd(ArgumentoSchema.parse(a))}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                )}
                {dados.gestor && (
                  <>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Aprovar argumento"
                      aria-label="Aprovar argumento"
                      disabled={acao.isPending}
                      onClick={() => acao.mutate({ id: a.id, acao: "aprovar" })}
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Arquivar argumento"
                      aria-label="Arquivar argumento"
                      disabled={acao.isPending}
                      onClick={() => acao.mutate({ id: a.id, acao: "arquivar" })}
                    >
                      <Archive className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{a.texto}</p>
              {a.fonte && (
                <p className="mt-2 break-all text-xs text-muted-foreground">Fonte: {a.fonte}</p>
              )}
              {a.valido_ate && (
                <p className="mt-1 text-xs text-muted-foreground">Validade: {a.valido_ate}</p>
              )}
            </article>
          ))}
      </div>
    </div>
  );
}
