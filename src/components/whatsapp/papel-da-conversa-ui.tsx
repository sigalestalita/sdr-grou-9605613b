import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { marcarPapelDaConversa } from "@/lib/whatsapp.functions";
import {
  COR_DO_PAPEL,
  EXPLICACAO_DO_PAPEL,
  ORDEM_DOS_PAPEIS,
  PAPEIS_MANUAIS,
  ROTULO_DO_PAPEL,
  contarPorPapel,
  papelManualValido,
  type FiltroDePapel,
  type Papel,
} from "@/lib/whatsapp/papel-da-conversa";

/** Chips de filtro por papel, com a contagem de cada um na lista atual. */
export function FiltroPapel({
  conversas,
  valor,
  onChange,
}: {
  conversas: Array<{ papel?: Papel | null }>;
  valor: FiltroDePapel;
  onChange: (v: FiltroDePapel) => void;
}) {
  const n = contarPorPapel(conversas);
  const trabalho = conversas.length - n.pessoal;
  const chip = (id: FiltroDePapel, rotulo: string, qtd: number, titulo?: string) => (
    <button
      key={id}
      type="button"
      onClick={() => onChange(valor === id && id !== "trabalho" ? "trabalho" : id)}
      title={titulo}
      aria-pressed={valor === id}
      className={cn(
        "rounded-full border px-2 py-0.5 text-[11px] tabular-nums transition-colors",
        valor === id
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {rotulo} {qtd}
    </button>
  );
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar por tipo de conversa">
      {chip("trabalho", "Trabalho", trabalho, "Todas, menos as marcadas como pessoais")}
      {ORDEM_DOS_PAPEIS.filter((p) => n[p] > 0 || valor === p).map((p) =>
        chip(p, ROTULO_DO_PAPEL[p], n[p], EXPLICACAO_DO_PAPEL[p]),
      )}
    </div>
  );
}

export function SeloPapel({ papel, manual }: { papel?: Papel | null; manual?: boolean }) {
  if (!papel) return null;
  return (
    <Badge
      variant="outline"
      className={cn("h-4 px-1.5 text-[10px]", COR_DO_PAPEL[papel])}
      title={`${EXPLICACAO_DO_PAPEL[papel]}${manual ? " (marcado à mão)" : ""}`}
    >
      {ROTULO_DO_PAPEL[papel]}
      {manual ? " ·" : ""}
    </Badge>
  );
}

/** Seletor do papel da conversa aberta: automático ou marcado à mão. */
export function MarcarPapel({
  conversationId,
  papel,
  manual,
}: {
  conversationId: string;
  papel?: Papel | null;
  manual?: string | null;
}) {
  const qc = useQueryClient();
  const marcar = useServerFn(marcarPapelDaConversa);
  const m = useMutation({
    mutationFn: (v: string) =>
      marcar({
        data: { conversationId, papel: papelManualValido(v) ? v : null },
      }),
    onSuccess: () => {
      toast.success("Tipo da conversa atualizado.");
      qc.invalidateQueries({ queryKey: ["wa-conversations"] });
      qc.invalidateQueries({ queryKey: ["cs-conversas"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao marcar a conversa"),
  });
  const valor = papelManualValido(manual) ? manual : "auto";
  const automatico = papel && !papelManualValido(manual) ? ROTULO_DO_PAPEL[papel] : null;
  return (
    <Select value={valor} onValueChange={(v) => m.mutate(v)} disabled={m.isPending}>
      <SelectTrigger className="h-7 w-auto gap-1 text-xs" aria-label="Tipo da conversa">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="auto">Automático{automatico ? ` (${automatico})` : ""}</SelectItem>
        {PAPEIS_MANUAIS.map((p) => (
          <SelectItem key={p} value={p}>
            {ROTULO_DO_PAPEL[p]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
