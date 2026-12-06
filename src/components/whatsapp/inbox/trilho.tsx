import {
  Archive,
  Clock,
  Inbox,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Smartphone,
  UserRound,
  UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { QuemAtende } from "@/lib/whatsapp/quem-atende";
import { EXPLICACAO_DE_QUEM_ATENDE } from "@/lib/whatsapp/quem-atende";
import {
  CAIXAS,
  COR_DO_PONTO,
  PONTOS_DE_QUEM,
  rotuloDeQuem,
  type AreaDaCaixa,
  type CaixaId,
} from "./modelo";

export type ContaResumo = { id: string; nome: string; minha: boolean };

const ICONE_DA_CAIXA: Record<CaixaId, typeof Inbox> = {
  todas: Inbox,
  minhas: UserRound,
  aguardando: Clock,
  sem_atribuicao: UserX,
  encerradas: Archive,
};

export function TrilhoFiltros({
  recolhido,
  onRecolher,
  caixa,
  onCaixa,
  contagem,
  atendente,
  onAtendente,
  pontos,
  area,
  contas,
  conta,
  onConta,
  padraoTodos,
  onNova,
}: {
  recolhido: boolean;
  onRecolher?: () => void;
  caixa: CaixaId;
  onCaixa: (caixa: CaixaId) => void;
  contagem: Record<CaixaId, number>;
  atendente: QuemAtende | null;
  onAtendente: (quem: QuemAtende | null) => void;
  pontos: Partial<Record<QuemAtende, number>>;
  area: AreaDaCaixa;
  contas: ContaResumo[];
  conta: string;
  onConta: (conta: string) => void;
  padraoTodos: boolean;
  onNova: () => void;
}) {
  const numeros: { id: string; nome: string }[] = [
    { id: "meu", nome: padraoTodos ? "Todos os números" : "Meu número" },
    ...(!padraoTodos ? [{ id: "todos", nome: "Todos os números" }] : []),
    ...contas.map((c) => ({ id: c.id, nome: c.minha ? `${c.nome} · meu` : c.nome })),
  ];

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className={cn("p-2", recolhido ? "px-2" : "px-3 pt-3")}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              onClick={onNova}
              size={recolhido ? "icon" : "default"}
              className={cn(recolhido ? "h-9 w-9" : "h-9 w-full")}
              aria-label="Nova conversa"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              {!recolhido && "Nova conversa"}
            </Button>
          </TooltipTrigger>
          {recolhido && <TooltipContent side="right">Nova conversa</TooltipContent>}
        </Tooltip>
      </div>

      <Separator />

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {!recolhido && <Rotulo>Caixas</Rotulo>}
        <ul className="space-y-0.5">
          {CAIXAS.map((item) => {
            const Icone = ICONE_DA_CAIXA[item.id];
            const ativo = caixa === item.id;
            const n = contagem[item.id];
            return (
              <li key={item.id}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={() => onCaixa(item.id)}
                      aria-label={item.rotulo}
                      aria-pressed={ativo}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-md text-left text-[13px] transition-colors",
                        recolhido ? "h-9 justify-center" : "h-8 px-2",
                        ativo
                          ? "bg-accent font-medium text-foreground"
                          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                      )}
                    >
                      <span className="relative">
                        <Icone className="h-4 w-4" strokeWidth={1.75} />
                        {recolhido && n > 0 && (
                          <span className="absolute -right-1.5 -top-1.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-0.5 text-[8px] font-medium text-primary-foreground">
                            {n > 9 ? "9+" : n}
                          </span>
                        )}
                      </span>
                      {!recolhido && (
                        <>
                          <span className="min-w-0 flex-1 truncate">{item.rotulo}</span>
                          <span className="tabular-nums text-[11px] text-muted-foreground">
                            {n}
                          </span>
                        </>
                      )}
                    </button>
                  </TooltipTrigger>
                  {recolhido && (
                    <TooltipContent side="right">
                      {item.rotulo}
                      {n > 0 ? ` · ${n}` : ""}
                    </TooltipContent>
                  )}
                </Tooltip>
              </li>
            );
          })}
        </ul>

        <Separator className="my-2" />
        {!recolhido && <Rotulo>Números</Rotulo>}
        {recolhido ? (
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Número"
                    className="flex h-9 w-full items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  >
                    <Smartphone className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent side="right">Número</TooltipContent>
            </Tooltip>
            <DropdownMenuContent side="right" align="start">
              {numeros.map((n) => (
                <DropdownMenuItem key={n.id} onClick={() => onConta(n.id)}>
                  {n.nome}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <ul className="space-y-0.5">
            {numeros.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => onConta(n.id)}
                  className={cn(
                    "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px]",
                    conta === n.id
                      ? "bg-accent font-medium text-foreground"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  <Smartphone className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{n.nome}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <Separator className="my-2" />
        {!recolhido && <Rotulo>Quem atende</Rotulo>}
        <ul className={cn("space-y-0.5", recolhido && "flex flex-col items-center")}>
          {PONTOS_DE_QUEM.map((quem) => {
            const n = pontos[quem] ?? 0;
            if (n === 0 && quem !== "ia" && quem !== "humano") return null;
            const ativo = atendente === quem;
            const rotulo = rotuloDeQuem(quem, area);
            return (
              <li key={quem} className={recolhido ? "w-full" : undefined}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={rotulo}
                      aria-pressed={ativo}
                      onClick={() => onAtendente(ativo ? null : quem)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-md text-left text-[13px]",
                        recolhido ? "h-8 justify-center" : "h-8 px-2",
                        ativo
                          ? "bg-accent text-foreground"
                          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                      )}
                    >
                      <span className={cn("size-1.5 shrink-0 rounded-full", COR_DO_PONTO[quem])} />
                      {!recolhido && (
                        <>
                          <span className="min-w-0 flex-1 truncate">{rotulo}</span>
                          <span className="tabular-nums text-[11px]">{n}</span>
                        </>
                      )}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right" className="max-w-56">
                    <p className="font-medium">{rotulo}</p>
                    <p className="mt-0.5 text-[11px] opacity-80">
                      {EXPLICACAO_DE_QUEM_ATENDE[quem]}
                    </p>
                  </TooltipContent>
                </Tooltip>
              </li>
            );
          })}
        </ul>
      </div>

      {onRecolher && (
        <>
          <Separator />
          <div className="p-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size={recolhido ? "icon" : "sm"}
                  className={cn(
                    "text-muted-foreground",
                    recolhido ? "h-8 w-full" : "h-8 w-full justify-start",
                  )}
                  onClick={onRecolher}
                  aria-label={recolhido ? "Abrir filtros" : "Recolher filtros"}
                >
                  {recolhido ? (
                    <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
                  )}
                  {!recolhido && "Recolher"}
                </Button>
              </TooltipTrigger>
              {recolhido && <TooltipContent side="right">Abrir filtros</TooltipContent>}
            </Tooltip>
          </div>
        </>
      )}
    </div>
  );
}

function Rotulo({ children }: { children: string }) {
  return (
    <p className="px-2 pb-1 pt-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
      {children}
    </p>
  );
}
