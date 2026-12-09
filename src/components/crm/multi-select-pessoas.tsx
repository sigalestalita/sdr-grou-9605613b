import { useMemo, useState, type ReactNode } from "react";
import { ChevronsUpDown, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { alternar, rotuloDaSelecao } from "@/lib/filtro-multiplo";

export type OpcaoDoFiltro = { id: string; nome: string };

type Props = {
  /** As pessoas (ou funis) da lista. */
  opcoes: readonly OpcaoDoFiltro[];
  /** Opções fixas no topo, como "Só os meus" e "Sem responsável". Combinam com as pessoas. */
  especiais?: readonly OpcaoDoFiltro[];
  /** O que está marcado. Vazio = todos. */
  value: readonly string[];
  onChange: (ids: string[]) => void;
  /** Texto de "todos", ex.: "Todos os executivos". */
  todos: string;
  /** Plural para o botão com vários marcados, ex.: "executivos" → "2 executivos". */
  plural: string;
  /** Nome de quem está marcado mas não veio na lista (ex.: saiu da empresa). */
  nomeDe?: (id: string) => string | undefined;
  icone?: ReactNode;
  className?: string;
  buscar?: string;
  disabled?: boolean;
  "aria-label"?: string;
};

/**
 * Filtro com várias escolhas (caixas de marcar). Nada marcado é "todos".
 * Serve para executivo, CS, SDR e funil; quem filtra é a tela.
 */
export function MultiSelectPessoas({
  opcoes,
  especiais = [],
  value,
  onChange,
  todos,
  plural,
  nomeDe,
  icone,
  className,
  buscar = "Buscar…",
  disabled,
  "aria-label": ariaLabel,
}: Props) {
  const [aberto, setAberto] = useState(false);

  const nomes = useMemo(() => {
    const m = new Map<string, string>();
    for (const o of [...especiais, ...opcoes]) m.set(o.id, o.nome);
    return m;
  }, [especiais, opcoes]);
  const nome = (id: string) => nomes.get(id) ?? nomeDe?.(id);

  // Quem está marcado mas não veio na lista continua visível para desmarcar.
  const fora = value.filter((id) => !nomes.has(id)).map((id) => ({ id, nome: nomeDe?.(id) ?? id }));
  const lista = [...opcoes, ...fora];

  const rotulo = rotuloDaSelecao(value, { todos, plural, nomeDe: nome });

  const item = (o: OpcaoDoFiltro) => {
    const marcado = value.includes(o.id);
    return (
      <CommandItem
        key={o.id}
        value={`${o.nome}::${o.id}`}
        onSelect={() => onChange(alternar(value, o.id))}
        aria-checked={marcado}
      >
        <Checkbox checked={marcado} tabIndex={-1} aria-hidden className="pointer-events-none" />
        <span className="flex-1 truncate">{o.nome}</span>
      </CommandItem>
    );
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={ariaLabel ?? todos}
          title={value.length > 1 ? value.map((id) => nome(id) ?? id).join(", ") : undefined}
          className={cn(
            "flex h-8 items-center justify-between gap-1 rounded-md border border-input bg-background px-2 text-left text-xs shadow-sm disabled:cursor-not-allowed disabled:opacity-50",
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-1">
            {icone}
            <span className="truncate">{rotulo}</span>
          </span>
          <span className="flex shrink-0 items-center gap-0.5">
            {value.length > 0 && (
              <span
                role="button"
                tabIndex={0}
                aria-label="Limpar seleção"
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onChange([]);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.stopPropagation();
                    e.preventDefault();
                    onChange([]);
                  }
                }}
                className="rounded p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </span>
            )}
            <ChevronsUpDown className="h-3.5 w-3.5 opacity-50" />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <Command>
          <CommandInput placeholder={buscar} className="h-8 text-xs" />
          <CommandList className="max-h-72">
            <CommandEmpty>Ninguém encontrado.</CommandEmpty>
            <CommandGroup>
              <CommandItem
                value={`${todos}::__todos`}
                onSelect={() => onChange([])}
                aria-checked={value.length === 0}
              >
                <Checkbox
                  checked={value.length === 0}
                  tabIndex={-1}
                  aria-hidden
                  className="pointer-events-none"
                />
                <span className="flex-1 truncate">{todos}</span>
              </CommandItem>
              {especiais.map(item)}
            </CommandGroup>
            {lista.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>{lista.map(item)}</CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
