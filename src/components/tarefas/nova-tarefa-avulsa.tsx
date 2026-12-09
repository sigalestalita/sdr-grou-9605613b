import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Building2, ListTodo, X } from "lucide-react";
import {
  opcoesDaTarefa,
  salvarTarefaAvulsa,
  TIPOS_TAREFA,
  type TarefaAvulsa,
  type TipoTarefa,
} from "@/lib/tarefas.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const doisDigitos = (n: number) => String(n).padStart(2, "0");
/** Data/hora local no formato do <input type="datetime-local">. */
const paraInput = (d: Date) =>
  `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}T${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;

/** Próxima hora cheia (ou a data pedida, às 9h). */
function vencimentoPadrao(dia?: Date) {
  if (dia) {
    const d = new Date(dia);
    d.setHours(9, 0, 0, 0);
    return d;
  }
  const d = new Date(Date.now() + 3600000);
  d.setMinutes(0, 0, 0);
  return d;
}

/**
 * Tarefa avulsa: para qualquer empresa (ou nenhuma), sem precisar de negócio,
 * lead ou cliente de CS. Ex.: "ligar para o RH da Lupeon na sexta".
 */
export function NovaTarefaAvulsa({
  aberta,
  onClose,
  onSalva,
  empresa: empresaInicial,
  tarefa,
  dia,
}: {
  aberta: boolean;
  onClose: () => void;
  onSalva: () => void;
  /** Na ficha da empresa: já vem escolhida. */
  empresa?: { id: string; nome: string } | null;
  /** Editar uma tarefa que existe. */
  tarefa?: TarefaAvulsa | null;
  /** Clicou num dia do cronograma: a tarefa nasce nele. */
  dia?: Date;
}) {
  const opcoesFn = useServerFn(opcoesDaTarefa);
  const salvarFn = useServerFn(salvarTarefaAvulsa);
  const [empresa, setEmpresa] = useState<{ id: string; nome: string } | null>(
    tarefa?.companyId
      ? { id: tarefa.companyId, nome: tarefa.empresa ?? "" }
      : (empresaInicial ?? null),
  );
  const [busca, setBusca] = useState("");
  const [atrasada, setAtrasada] = useState("");
  const [titulo, setTitulo] = useState(tarefa?.titulo ?? "");
  const [tipo, setTipo] = useState<TipoTarefa>(tarefa?.tipo ?? "ligacao");
  const [venceEm, setVenceEm] = useState(() =>
    paraInput(tarefa ? new Date(tarefa.venceEm) : vencimentoPadrao(dia)),
  );
  const [dono, setDono] = useState(tarefa?.ownerId ?? "");
  const [contato, setContato] = useState(tarefa?.contactId ?? "");
  const [notas, setNotas] = useState(tarefa?.notas ?? "");

  useEffect(() => {
    const t = setTimeout(() => setAtrasada(busca.trim()), 300);
    return () => clearTimeout(t);
  }, [busca]);

  const { data: op } = useQuery({
    queryKey: ["tarefa-avulsa", "opcoes", atrasada, empresa?.id ?? null],
    queryFn: () => opcoesFn({ data: { q: empresa ? "" : atrasada, companyId: empresa?.id } }),
    enabled: aberta,
    staleTime: 30_000,
  });
  useEffect(() => {
    if (!dono && op?.eu) setDono(op.eu);
  }, [op?.eu, dono]);

  const salvar = useMutation({
    mutationFn: () =>
      salvarFn({
        data: {
          id: tarefa?.id,
          titulo:
            titulo.trim() ||
            `${TIPOS_TAREFA.find((t) => t.valor === tipo)?.rotulo ?? "Tarefa"}${empresa ? ` · ${empresa.nome}` : ""}`,
          tipo,
          venceEm: new Date(venceEm).toISOString(),
          ownerId: dono || null,
          companyId: empresa?.id ?? null,
          contactId: contato || null,
          notas: notas || null,
        },
      }),
    onSuccess: () => {
      toast.success(tarefa ? "Tarefa atualizada" : "Tarefa criada");
      onSalva();
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível salvar"),
  });

  return (
    <Dialog open={aberta} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{tarefa ? "Editar tarefa" : "Nova tarefa"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">
          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-muted-foreground">O que fazer</span>
            <Input
              autoFocus
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              maxLength={200}
              placeholder="Ex.: Ligar para o RH sobre a renovação"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-[12px] font-medium text-muted-foreground">Tipo</span>
              <select
                className="h-9 w-full rounded-md border bg-background px-2"
                value={tipo}
                onChange={(e) => setTipo(e.target.value as TipoTarefa)}
              >
                {TIPOS_TAREFA.map((t) => (
                  <option key={t.valor} value={t.valor}>
                    {t.rotulo}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[12px] font-medium text-muted-foreground">Quando</span>
              <Input
                type="datetime-local"
                value={venceEm}
                onChange={(e) => setVenceEm(e.target.value)}
              />
            </label>
          </div>
          <div className="space-y-1">
            <span className="text-[12px] font-medium text-muted-foreground">
              Empresa <span className="font-normal">(opcional; não precisa de negócio)</span>
            </span>
            {empresa ? (
              <div className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{empresa.nome}</span>
                </span>
                {!empresaInicial && (
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => {
                      setEmpresa(null);
                      setContato("");
                    }}
                    title="Trocar empresa"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ) : (
              <>
                <Input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar empresa pelo nome…"
                />
                {atrasada.length >= 2 && (
                  <div className="max-h-44 overflow-y-auto rounded-md border">
                    {(op?.empresas ?? []).length === 0 ? (
                      <p className="p-2 text-[12px] text-muted-foreground">Nenhuma empresa.</p>
                    ) : (
                      op!.empresas.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          className="block w-full border-b px-2 py-1.5 text-left last:border-0 hover:bg-muted/50"
                          onClick={() => {
                            setEmpresa({ id: e.id, nome: e.nome });
                            setBusca("");
                          }}
                        >
                          {e.nome}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-[12px] font-medium text-muted-foreground">Contato</span>
              <select
                className="h-9 w-full rounded-md border bg-background px-2 disabled:opacity-50"
                value={contato}
                disabled={!empresa}
                onChange={(e) => setContato(e.target.value)}
              >
                <option value="">{empresa ? "Nenhum" : "Escolha a empresa"}</option>
                {(op?.contatos ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome ?? "—"}
                    {c.cargo ? ` · ${c.cargo}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[12px] font-medium text-muted-foreground">Responsável</span>
              <select
                className="h-9 w-full rounded-md border bg-background px-2"
                value={dono}
                onChange={(e) => setDono(e.target.value)}
              >
                {(op?.pessoas ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === op?.eu ? `${p.nome} (eu)` : p.nome}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-muted-foreground">Observações</span>
            <Textarea
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              rows={3}
              maxLength={4000}
            />
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>
              {tarefa ? "Salvar" : "Criar tarefa"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Botão "Tarefa" da ficha da empresa: cria uma tarefa para ela, sem negócio. */
export function BotaoNovaTarefa({
  empresa,
  className,
}: {
  empresa: { id: string; nome: string } | null;
  className?: string;
}) {
  const qc = useQueryClient();
  const [aberta, setAberta] = useState(false);
  if (!empresa) return null;
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className={className}
        onClick={() => setAberta(true)}
        title="Criar uma tarefa para esta empresa (não precisa de negócio)"
      >
        <ListTodo className="mr-1.5 h-3.5 w-3.5" /> Tarefa
      </Button>
      {aberta && (
        <NovaTarefaAvulsa
          aberta
          empresa={empresa}
          onClose={() => setAberta(false)}
          onSalva={() => qc.invalidateQueries({ queryKey: ["tarefas"] })}
        />
      )}
    </>
  );
}
