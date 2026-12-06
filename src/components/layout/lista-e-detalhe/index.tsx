import type { ReactNode } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { cn } from "@/lib/utils";
import { modoDaLista } from "./modo";

const PONTOS = {
  neutro: "bg-muted-foreground",
  ok: "bg-[var(--success)]",
  atencao: "bg-[var(--warning)]",
  alerta: "bg-destructive",
  info: "bg-[var(--info)]",
} as const;

export type TomDoPonto = keyof typeof PONTOS;

/** Bolinha de estado com o nome ao lado, para o leitor de tela. */
export function PontoDeEstado({ tom, rotulo }: { tom: TomDoPonto; rotulo: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", PONTOS[tom])} />
      {rotulo}
    </span>
  );
}

export function ListaCabecalho({
  titulo,
  extra,
  children,
}: {
  titulo: ReactNode;
  extra?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 border-b border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="page-title">{titulo}</h1>
        {extra}
      </div>
      {children}
    </div>
  );
}

export function ListaItem({
  titulo,
  subtitulo,
  meta,
  ponto,
  selecionado,
  onClick,
}: {
  titulo: string;
  subtitulo?: string;
  meta?: string;
  ponto?: ReactNode;
  selecionado?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-selected={selecionado || undefined}
      className={cn(
        "flex w-full flex-col gap-0.5 rounded-md border border-transparent p-3 text-left",
        selecionado ? "border-border bg-accent" : "hover:bg-muted/40",
      )}
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="truncate text-[13px] font-semibold">{titulo}</span>
        {meta && <span className="shrink-0 text-[11px] text-muted-foreground">{meta}</span>}
      </span>
      {subtitulo && <span className="truncate text-[12px] text-muted-foreground">{subtitulo}</span>}
      {ponto}
    </button>
  );
}

export function DetalheBarra({ children }: { children?: ReactNode }) {
  return <div className="flex h-10 items-center gap-1 border-b border-border px-2">{children}</div>;
}

/**
 * Lista à esquerda e detalhe à direita, separados por uma linha de 1px.
 * No celular, um de cada vez: a lista, ou o detalhe quando há seleção.
 */
export function ListaEDetalhe({
  lista,
  detalhe,
  temSelecao,
  mobile,
}: {
  lista: ReactNode;
  detalhe: ReactNode;
  temSelecao: boolean;
  /** Força o modo celular nos testes. Sem isto, usa a largura da janela. */
  mobile?: boolean;
}) {
  const detectado = useIsMobile();
  const estreito = mobile ?? detectado;
  const modo = modoDaLista(estreito, temSelecao);
  if (modo === "lista" || modo === "detalhe") {
    return (
      <div className="min-h-0 flex-1 overflow-auto">{modo === "detalhe" ? detalhe : lista}</div>
    );
  }
  return (
    <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
      <ResizablePanel defaultSize="34%" minSize="22%">
        <div className="h-full overflow-auto border-r border-border">{lista}</div>
      </ResizablePanel>
      <ResizableHandle />
      <ResizablePanel defaultSize="66%" minSize="30%">
        <div className="h-full overflow-auto">{detalhe}</div>
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
