import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  aoSairDoCampo,
  aplicarDigitacao,
  formatarMoedaBr,
  parseMoedaBr,
  type VazioMoeda,
} from "@/lib/moeda-br";

/**
 * Campo de dinheiro com prefixo R$. A digitação fica livre (vírgula ou ponto,
 * colar "R$ 14.466,90", apagar tudo, editar no meio). O texto só é formatado
 * em pt-BR com 2 casas ao sair do campo, e o número entregue sai dos centavos
 * inteiros (sem sobra de ponto flutuante).
 */
export function CurrencyInput({
  value,
  onValueChange,
  onCommit,
  vazio = "nulo",
  disabled,
  className,
  align = "left",
  placeholder = "0,00",
  title,
  id,
  name,
  autoFocus,
  "aria-label": ariaLabel,
}: {
  value: number | null;
  onValueChange?: (value: number | null) => void;
  /** Disparado no blur, com o número já arredondado. */
  onCommit?: (value: number | null) => void;
  /** Campo vazio no blur vira 0 ou continua sem valor. */
  vazio?: VazioMoeda;
  disabled?: boolean;
  className?: string;
  align?: "left" | "right";
  placeholder?: string;
  title?: string;
  id?: string;
  name?: string;
  autoFocus?: boolean;
  "aria-label"?: string;
}) {
  const [texto, setTexto] = useState(() => (value == null ? "" : formatarMoedaBr(value)));
  const [focado, setFocado] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cursorRef = useRef<number | null>(null);
  const externo = useRef(value);

  useEffect(() => {
    if (Object.is(externo.current, value)) return;
    externo.current = value;
    if (!focado) setTexto(value == null ? "" : formatarMoedaBr(value));
  }, [value, focado]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!focado || !el || cursorRef.current == null) return;
    const c = cursorRef.current;
    cursorRef.current = null;
    el.setSelectionRange(c, c);
  }, [focado, texto]);

  const propagar = (bruto: string) => {
    const n = parseMoedaBr(bruto);
    onValueChange?.(n == null ? (vazio === "zero" ? 0 : null) : n);
  };

  return (
    <div className={cn("relative h-9", className)}>
      <span
        aria-hidden
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground"
      >
        R$
      </span>
      <Input
        ref={inputRef}
        id={id}
        name={name}
        title={title}
        disabled={disabled}
        autoFocus={autoFocus}
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        aria-label={ariaLabel ?? title}
        className={cn("h-full pl-8 tabular-nums", align === "right" && "text-right", className)}
        value={texto}
        onFocus={() => setFocado(true)}
        onChange={(e) => {
          const el = e.currentTarget;
          const aplicado = aplicarDigitacao(el.value, el.selectionStart ?? el.value.length);
          cursorRef.current = aplicado.cursor;
          // Mesmo texto (letra ignorada): o React não re-renderiza, então o
          // valor cru do DOM precisa ser corrigido na hora.
          if (aplicado.texto === texto) {
            el.value = aplicado.texto;
            el.setSelectionRange(aplicado.cursor, aplicado.cursor);
            cursorRef.current = null;
          } else {
            setTexto(aplicado.texto);
          }
          propagar(aplicado.texto);
        }}
        onBlur={() => {
          const saida = aoSairDoCampo(texto, vazio);
          setFocado(false);
          setTexto(saida.texto);
          onValueChange?.(saida.valor);
          onCommit?.(saida.valor);
        }}
      />
    </div>
  );
}
