import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { FileText, Loader2, Paperclip, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  listarAnexos,
  pedirEnvioDeAnexo,
  registrarAnexo,
  removerAnexo,
  type TipoDeAnexo,
} from "@/lib/negocio-anexos.functions";
import { Button } from "@/components/ui/button";

const ROTULO: Record<TipoDeAnexo, string> = {
  proposta: "Proposta",
  oc: "Ordem de compra",
  contrato: "Contrato",
  outro: "Outro",
};

function tamanhoLegivel(b: number | null) {
  if (!b) return "";
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

/** Anexos do negócio: PDF da proposta aceita, OC, contrato e outros arquivos. */
export function AnexosDoNegocio({ dealId }: { dealId: string }) {
  const qc = useQueryClient();
  const listar = useServerFn(listarAnexos);
  const pedir = useServerFn(pedirEnvioDeAnexo);
  const registrar = useServerFn(registrarAnexo);
  const remover = useServerFn(removerAnexo);
  const arquivo = useRef<HTMLInputElement>(null);
  const [tipo, setTipo] = useState<TipoDeAnexo>("proposta");
  const [observacao, setObservacao] = useState("");

  const q = useQuery({
    queryKey: ["anexos-negocio", dealId],
    queryFn: () => listar({ data: { dealId } }),
  });

  const enviar = useMutation({
    mutationFn: async (f: File) => {
      const { caminho, token } = await pedir({
        data: { dealId, nome: f.name, tamanho: f.size },
      });
      const up = await supabase.storage
        .from("negocio-anexos")
        .uploadToSignedUrl(caminho, token, f, { contentType: f.type || undefined });
      if (up.error) throw new Error(up.error.message);
      await registrar({
        data: {
          dealId,
          caminho,
          nome: f.name,
          tamanho: f.size,
          mime: f.type || undefined,
          tipo,
          observacao: observacao.trim() || undefined,
        },
      });
    },
    onSuccess: () => {
      toast.success("Arquivo anexado");
      setObservacao("");
      void qc.invalidateQueries({ queryKey: ["anexos-negocio", dealId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível anexar"),
  });

  const apagar = useMutation({
    mutationFn: (id: string) => remover({ data: { id } }),
    onSuccess: () => {
      toast.success("Anexo removido");
      void qc.invalidateQueries({ queryKey: ["anexos-negocio", dealId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível remover"),
  });

  const anexos = q.data ?? [];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={tipo}
          onChange={(e) => setTipo(e.target.value as TipoDeAnexo)}
          className="h-8 rounded-md border bg-background px-2 text-[13px]"
          aria-label="Tipo do arquivo"
        >
          {(Object.keys(ROTULO) as TipoDeAnexo[]).map((t) => (
            <option key={t} value={t}>
              {ROTULO[t]}
            </option>
          ))}
        </select>
        <input
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          placeholder="Observação (ex.: aceita pela Aline em 16/11)"
          className="h-8 min-w-[12rem] flex-1 rounded-md border bg-background px-2 text-[13px]"
          maxLength={500}
        />
        <input
          ref={arquivo}
          type="file"
          className="hidden"
          accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) enviar.mutate(f);
          }}
        />
        <Button
          size="sm"
          className="h-8"
          disabled={enviar.isPending}
          onClick={() => arquivo.current?.click()}
        >
          {enviar.isPending ? (
            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Paperclip className="mr-1 h-3.5 w-3.5" />
          )}
          Anexar arquivo
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        PDF da proposta aceita, OC, contrato ou outro arquivo do negócio (até 25 MB).
      </p>

      {q.isLoading ? (
        <p className="text-[12px] text-muted-foreground">Carregando…</p>
      ) : anexos.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">Nenhum arquivo anexado.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {anexos.map((a) => (
            <li key={a.id} className="flex items-start gap-2 px-3 py-2">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {a.url ? (
                    <a
                      href={a.url}
                      target="_blank"
                      rel="noreferrer"
                      className="truncate text-[13px] font-medium text-primary hover:underline"
                    >
                      {a.nome}
                    </a>
                  ) : (
                    <span className="truncate text-[13px] font-medium">{a.nome}</span>
                  )}
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground">
                    {ROTULO[a.tipo]}
                  </span>
                </div>
                {a.observacao ? (
                  <p className="text-[12px] text-muted-foreground">{a.observacao}</p>
                ) : null}
                <p className="text-[11px] text-muted-foreground">
                  {[
                    a.criadoPor,
                    new Date(a.criadoEm).toLocaleString("pt-BR", {
                      timeZone: "America/Sao_Paulo",
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    }),
                    tamanhoLegivel(a.tamanho),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <button
                type="button"
                aria-label={`Remover ${a.nome}`}
                title="Remover anexo"
                disabled={apagar.isPending}
                onClick={() => {
                  if (window.confirm(`Remover "${a.nome}"?`)) apagar.mutate(a.id);
                }}
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
