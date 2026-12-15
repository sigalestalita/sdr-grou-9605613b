import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Lock, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { papelENotaDoContato } from "@/lib/negocio-contatos.functions";
import { PAPEIS_NA_CONTA, type PapelNaConta } from "@/lib/negocio/papeis";

/**
 * Papel do contato na conta + nota interna do time (só o time vê). Usado na
 * ficha da empresa, na ficha do cliente e nos contatos do negócio.
 */
export function PapelENotaDoContato({
  contactId,
  papel: papelInicial,
  nota: notaInicial,
  notaEm,
  notaPorNome,
  somenteLeitura = false,
  semPapel = false,
}: {
  contactId: string;
  papel: string | null | undefined;
  nota: string | null | undefined;
  notaEm?: string | null;
  notaPorNome?: string | null;
  somenteLeitura?: boolean;
  /** Mostra só a nota (o papel já aparece em outro lugar da linha). */
  semPapel?: boolean;
}) {
  const salvarFn = useServerFn(papelENotaDoContato);
  const [papel, setPapel] = useState<string>(papelInicial ?? "");
  const [nota, setNota] = useState<string>(notaInicial ?? "");
  const [em, setEm] = useState<string | null>(notaEm ?? null);
  const [por, setPor] = useState<string | null>(notaPorNome ?? null);
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState("");
  const [salvando, setSalvando] = useState(false);

  const salvar = async (patch: { papel?: PapelNaConta | null; notaInterna?: string | null }) => {
    setSalvando(true);
    try {
      await salvarFn({ data: { contactId, ...patch } });
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar");
      return false;
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="mt-1 space-y-1">
      {!semPapel && (
        <select
          aria-label="Papel na conta"
          className="h-7 rounded border bg-background px-1 text-[11px]"
          value={papel}
          disabled={somenteLeitura || salvando}
          onChange={async (e) => {
            const antes = papel;
            const v = e.target.value;
            setPapel(v);
            const ok = await salvar({ papel: (v || null) as PapelNaConta | null });
            if (!ok) setPapel(antes);
          }}
        >
          <option value="">Papel na conta…</option>
          {PAPEIS_NA_CONTA.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
          {papel && !(PAPEIS_NA_CONTA as readonly string[]).includes(papel) && (
            <option value={papel}>{papel}</option>
          )}
        </select>
      )}

      {editando ? (
        <div className="space-y-1">
          <Textarea
            autoFocus
            rows={3}
            maxLength={2000}
            value={rascunho}
            onChange={(e) => setRascunho(e.target.value)}
            placeholder="Só o time vê. Ex.: quem decide de fato, como prefere ser abordado, histórico da relação…"
            className="text-xs"
          />
          <div className="flex gap-1">
            <Button
              size="sm"
              className="h-7 text-xs"
              disabled={salvando}
              onClick={async () => {
                const v = rascunho.trim();
                if (await salvar({ notaInterna: v || null })) {
                  setNota(v);
                  setEm(v ? new Date().toISOString() : null);
                  setPor(v ? "você" : null);
                  setEditando(false);
                }
              }}
            >
              Salvar nota
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => setEditando(false)}
            >
              Cancelar
            </Button>
          </div>
        </div>
      ) : nota ? (
        <div className="rounded border border-dashed bg-muted/40 px-2 py-1 text-[11px]">
          <p className="flex items-center gap-1 font-medium text-muted-foreground">
            <Lock className="h-3 w-3" /> Nota interna
            {(por || em) && (
              <span className="font-normal">
                · {por ?? ""}
                {em ? ` em ${new Date(em).toLocaleDateString("pt-BR")}` : ""}
              </span>
            )}
            {!somenteLeitura && (
              <button
                type="button"
                aria-label="Editar nota interna"
                className="ml-auto text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setRascunho(nota);
                  setEditando(true);
                }}
              >
                <Pencil className="h-3 w-3" />
              </button>
            )}
          </p>
          <p className="whitespace-pre-wrap">{nota}</p>
        </div>
      ) : (
        !somenteLeitura && (
          <button
            type="button"
            className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
            onClick={() => {
              setRascunho("");
              setEditando(true);
            }}
          >
            <Lock className="h-3 w-3" /> Nota interna
          </button>
        )
      )}
    </div>
  );
}
