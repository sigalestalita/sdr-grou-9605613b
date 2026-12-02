import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Hand, RefreshCw } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CICLOS,
  definirCicloDeVida,
  lerCicloDeVida,
  type Ciclo,
} from "@/lib/ciclo-de-vida.functions";

const NOME_DO_CICLO: Record<string, string> = {
  lead: "Lead",
  oportunidade: "Oportunidade",
  cliente: "Cliente",
  inativo: "Inativo",
};
const COR_DO_CICLO: Record<string, string> = {
  lead: "border-slate-300 text-slate-600 dark:text-slate-300",
  oportunidade: "border-amber-300 text-amber-700 dark:text-amber-300",
  cliente: "border-emerald-300 text-emerald-700 dark:text-emerald-300",
  inativo: "border-red-300 text-red-700 dark:text-red-300",
};

/**
 * Selo do ciclo de vida no cabeçalho da empresa. Clique para mudar à mão ou
 * voltar para o automático (calculado por negócios e licença).
 */
export function CicloDeVidaDaEmpresa({ companyId }: { companyId: string }) {
  const lerFn = useServerFn(lerCicloDeVida);
  const definirFn = useServerFn(definirCicloDeVida);
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [escolha, setEscolha] = useState<Ciclo | "auto">("auto");
  const [motivo, setMotivo] = useState("");
  const q = useQuery({
    queryKey: ["ciclo-de-vida", companyId],
    queryFn: () => lerFn({ data: { companyId } }),
  });
  const d = q.data;
  const salvar = useMutation({
    mutationFn: () =>
      definirFn({
        data: {
          companyId,
          ciclo: escolha === "auto" ? null : escolha,
          motivo: motivo || undefined,
        },
      }),
    onSuccess: (r) => {
      toast.success(`Ciclo de vida: ${NOME_DO_CICLO[r.ciclo ?? ""] ?? r.ciclo ?? "—"}`);
      setAberto(false);
      qc.invalidateQueries({ queryKey: ["ciclo-de-vida", companyId] });
      qc.invalidateQueries({ queryKey: ["tudo-da-empresa", companyId] });
      qc.invalidateQueries({ queryKey: ["resumo-da-conta", companyId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  if (!d) return null;
  const atual = d.atual ?? d.calculado ?? "lead";

  return (
    <Popover
      open={aberto}
      onOpenChange={(v) => {
        setAberto(v);
        if (v) {
          setEscolha((d.manual as Ciclo | null) ?? "auto");
          setMotivo(d.motivo ?? "");
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          title="Ciclo de vida da empresa: clique para alterar"
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors hover:bg-muted ${COR_DO_CICLO[atual] ?? ""}`}
        >
          {d.manual && <Hand className="h-3 w-3" />}
          {NOME_DO_CICLO[atual] ?? atual}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-3" align="start">
        <div>
          <p className="text-sm font-semibold">Ciclo de vida</p>
          <p className="text-[12px] text-muted-foreground">
            Pelo cálculo (negócios e licença) esta empresa é{" "}
            <strong>{NOME_DO_CICLO[d.calculado ?? ""] ?? d.calculado ?? "—"}</strong>.
            {d.manual && (
              <>
                {" "}
                Está fixada à mão como <strong>{NOME_DO_CICLO[d.manual] ?? d.manual}</strong>
                {d.por ? ` por ${d.por}` : ""}
                {d.em ? ` em ${new Date(d.em).toLocaleDateString("pt-BR")}` : ""}
                {d.motivo ? ` (${d.motivo})` : ""}.
              </>
            )}
          </p>
        </div>
        <div className="space-y-1">
          <label className="flex cursor-pointer items-center gap-2 text-[13px]">
            <input type="radio" checked={escolha === "auto"} onChange={() => setEscolha("auto")} />
            <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
            Automático ({NOME_DO_CICLO[d.calculado ?? ""] ?? "—"})
          </label>
          {CICLOS.map((c) => (
            <label key={c} className="flex cursor-pointer items-center gap-2 text-[13px]">
              <input type="radio" checked={escolha === c} onChange={() => setEscolha(c)} />
              <Hand className="h-3.5 w-3.5 text-muted-foreground" />
              {NOME_DO_CICLO[c]} (fixar à mão)
            </label>
          ))}
        </div>
        {escolha !== "auto" && (
          <Input
            className="h-8 text-[13px]"
            placeholder="Motivo (opcional), ex.: licença renovada fora do CRM"
            value={motivo}
            maxLength={500}
            onChange={(e) => setMotivo(e.target.value)}
          />
        )}
        <p className="text-[11px] text-muted-foreground">
          Valor fixado à mão não muda sozinho com negócios ou vencimento da licença. A troca fica no
          histórico da empresa.
        </p>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setAberto(false)}>
            Cancelar
          </Button>
          <Button
            size="sm"
            disabled={salvar.isPending || (escolha === "auto" && !d.manual)}
            onClick={() => salvar.mutate()}
          >
            Salvar
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
