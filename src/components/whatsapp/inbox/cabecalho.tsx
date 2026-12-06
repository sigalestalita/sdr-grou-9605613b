import { Link } from "@tanstack/react-router";
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ExternalLink,
  MoreHorizontal,
  PanelRight,
  RotateCcw,
  UserRoundCheck,
} from "lucide-react";
import type { ReactNode } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { LEAD_TYPE_LABEL, type LeadType } from "@/lib/lead-type";
import { EXPLICACAO_DE_QUEM_ATENDE } from "@/lib/whatsapp/quem-atende";
import {
  iniciais,
  rotuloDeQuem,
  segundaLinha,
  statusEmPortugues,
  type AreaDaCaixa,
  type ConversaDaLista,
} from "./modelo";

export type PessoaDaInbox = { id: string; nome: string };

export function CabecalhoDaConversa({
  conversa,
  area,
  meuId,
  assumindo,
  transferindo,
  pessoas,
  painelAberto,
  onAssumir,
  onTransferir,
  onEncerrar,
  onPainel,
  onVoltar,
  onVirarLead,
  acoesExtras,
  ancoraIa,
}: {
  conversa: ConversaDaLista;
  area: AreaDaCaixa;
  meuId: string | null;
  assumindo: boolean;
  transferindo: boolean;
  pessoas: PessoaDaInbox[];
  painelAberto: boolean;
  onAssumir: () => void;
  onTransferir: (userId: string | null) => void;
  onEncerrar: () => void;
  onPainel: () => void;
  onVoltar?: () => void;
  onVirarLead?: () => void;
  acoesExtras?: ReactNode;
  /** O menu de IA da conversa é encaixado aqui. */
  ancoraIa?: (el: HTMLDivElement | null) => void;
}) {
  const assumidaPorMim = !!meuId && conversa.assumidaPor === meuId;
  const foiAssumida = !!conversa.assumedAt;
  const encerrada = conversa.status === "closed";
  const quem = rotuloDeQuem(conversa.quem, area);
  const tipo =
    conversa.tipo && conversa.tipo in LEAD_TYPE_LABEL
      ? LEAD_TYPE_LABEL[conversa.tipo as LeadType]
      : conversa.tipo;
  const detalhes = [statusEmPortugues(conversa.status), quem, tipo, conversa.porte]
    .filter(Boolean)
    .join(" · ");
  const janelaVisivel =
    conversa.janelaEstado === "fechando" ||
    conversa.janelaEstado === "fechada" ||
    conversa.aguardandoResposta;

  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-border bg-background px-3 py-2.5">
      {onVoltar && (
        <BotaoIcone label="Voltar para a lista" onClick={onVoltar} className="lg:hidden">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
        </BotaoIcone>
      )}
      <Avatar className="size-9">
        <AvatarFallback className="bg-muted text-xs font-medium text-muted-foreground">
          {iniciais(conversa.nome)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{conversa.nome}</p>
        <p className="truncate text-xs text-muted-foreground">
          {segundaLinha(conversa) || "Sem empresa"}
          {detalhes ? ` · ${detalhes}` : ""}
        </p>
        {janelaVisivel && conversa.janelaRotulo && (
          <p className="truncate text-[11px] text-muted-foreground" title={conversa.janelaRotulo}>
            {conversa.aguardandoResposta ? "Aguardando resposta · " : ""}
            {conversa.janelaRotulo}
          </p>
        )}
      </div>

      <div className="ml-auto flex shrink-0 items-center">
        {conversa.leadId ? (
          <BotaoIcone label="Abrir lead" asChild>
            <Link to="/lead/$id" params={{ id: conversa.leadId }}>
              <ExternalLink className="h-4 w-4" strokeWidth={1.75} />
            </Link>
          </BotaoIcone>
        ) : null}

        <BotaoIcone
          label={
            assumidaPorMim
              ? "Assumida por mim"
              : foiAssumida
                ? "Reassumir conversa"
                : "Assumir conversa"
          }
          onClick={onAssumir}
          disabled={assumindo || assumidaPorMim}
        >
          {assumidaPorMim ? (
            <Check className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <UserRoundCheck className="h-4 w-4" strokeWidth={1.75} />
          )}
        </BotaoIcone>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground"
              disabled={transferindo}
              aria-label="Transferir"
            >
              <ArrowLeftRight className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-72 w-56 overflow-y-auto">
            <DropdownMenuLabel>Transferir</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => onTransferir(null)}>Fila geral</DropdownMenuItem>
            <DropdownMenuSeparator />
            {pessoas.map((p) => (
              <DropdownMenuItem
                key={p.id}
                onClick={() => onTransferir(p.id)}
                className={cn(p.id === conversa.atribuidaA && "font-medium")}
              >
                {p.nome}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <BotaoIcone
          label={encerrada ? "Reabrir conversa" : "Encerrar conversa"}
          onClick={onEncerrar}
        >
          {encerrada ? (
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <Archive className="h-4 w-4" strokeWidth={1.75} />
          )}
        </BotaoIcone>

        <div ref={ancoraIa} className="contents" />

        <BotaoIcone
          label={conversa.leadId ? "Painel do lead" : "Esta conversa não tem lead"}
          onClick={onPainel}
          disabled={!conversa.leadId}
          pressed={painelAberto}
        >
          <PanelRight className="h-4 w-4" strokeWidth={1.75} />
        </BotaoIcone>

        {acoesExtras}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground"
              aria-label="Mais ações"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="font-normal">
              <span className="block text-xs font-medium">{quem}</span>
              <span className="mt-1 block text-[11px] font-normal text-muted-foreground">
                {EXPLICACAO_DE_QUEM_ATENDE[conversa.quem]}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {!conversa.leadId && onVirarLead && (
              <DropdownMenuItem onClick={onVirarLead}>Virar lead</DropdownMenuItem>
            )}
            {conversa.leadId && (
              <DropdownMenuItem asChild>
                <Link to="/lead/$id" params={{ id: conversa.leadId }}>
                  Abrir ficha do lead
                </Link>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

function BotaoIcone({
  label,
  children,
  onClick,
  disabled,
  pressed,
  className,
  asChild,
}: {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  pressed?: boolean;
  className?: string;
  asChild?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          asChild={asChild}
          className={cn(
            "h-8 w-8 text-muted-foreground",
            pressed && "bg-accent text-foreground",
            className,
          )}
          aria-label={label}
          aria-pressed={pressed}
          disabled={disabled}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
