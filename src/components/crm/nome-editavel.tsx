import { useEffect, useRef, useState } from "react";
import { Check, Pencil, X } from "lucide-react";

/**
 * Nome com lápis ao lado: clica, edita, Enter (ou ✓) salva, Esc cancela.
 * Serve para o título do negócio e o nome das propostas.
 */
export function NomeEditavel({
  valor,
  onSalvar,
  className = "",
  max = 200,
  vazioPermitido = false,
  dica = "Editar nome",
  salvando = false,
}: {
  valor: string;
  onSalvar: (novo: string) => void | Promise<unknown>;
  className?: string;
  max?: number;
  /** Vazio volta ao nome automático (proposta). */
  vazioPermitido?: boolean;
  dica?: string;
  salvando?: boolean;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(valor);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!editando) setTexto(valor);
  }, [valor, editando]);
  useEffect(() => {
    if (editando) ref.current?.select();
  }, [editando]);

  const salvar = async () => {
    const t = texto.trim();
    if (!t && !vazioPermitido) return;
    if (t === valor.trim()) return setEditando(false);
    await onSalvar(t);
    setEditando(false);
  };

  if (!editando)
    return (
      <span className={`group inline-flex min-w-0 items-center gap-1.5 ${className}`}>
        <span className="min-w-0">{valor}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setEditando(true);
          }}
          className="shrink-0 rounded p-0.5 text-muted-foreground opacity-40 transition hover:bg-muted hover:text-foreground group-hover:opacity-100"
          title={dica}
          aria-label={dica}
        >
          <Pencil className="h-[0.75em] w-[0.75em]" />
        </button>
      </span>
    );

  return (
    <span className={`inline-flex w-full min-w-0 items-center gap-1 ${className}`}>
      <input
        ref={ref}
        value={texto}
        maxLength={max}
        disabled={salvando}
        onChange={(e) => setTexto(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void salvar();
          if (e.key === "Escape") {
            setTexto(valor);
            setEditando(false);
          }
        }}
        placeholder={vazioPermitido ? "Vazio = nome automático" : undefined}
        className="min-w-0 flex-1 rounded-md border bg-background px-2 py-0.5 font-[inherit] outline-none focus:ring-2 focus:ring-primary/30"
      />
      <button
        type="button"
        onClick={() => void salvar()}
        disabled={salvando || (!texto.trim() && !vazioPermitido)}
        className="shrink-0 rounded p-1 text-primary hover:bg-primary/10 disabled:opacity-40"
        title="Salvar (Enter)"
      >
        <Check className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => {
          setTexto(valor);
          setEditando(false);
        }}
        className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted"
        title="Cancelar (Esc)"
      >
        <X className="h-4 w-4" />
      </button>
    </span>
  );
}
