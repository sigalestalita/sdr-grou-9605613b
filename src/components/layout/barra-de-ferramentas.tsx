import type { ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export type AcaoDaBarra = {
  rotulo: string;
  onClick: () => void;
  icon?: ReactNode;
  disabled?: boolean;
};

/**
 * Uma linha só: busca, o que a tela quiser no meio, ações secundárias no
 * menu "⋮" e um único botão preenchido. Usar só com o visual novo ligado —
 * com ele desligado a tela continua com a barra de antes.
 */
export function BarraDeFerramentas({
  titulo,
  busca,
  children,
  acoes = [],
  primaria,
}: {
  titulo?: ReactNode;
  busca?: ReactNode;
  children?: ReactNode;
  acoes?: AcaoDaBarra[];
  primaria?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      {titulo}
      {busca}
      {children}
      {acoes.length > 0 && <MenuDeAcoes itens={acoes} />}
      {primaria}
    </div>
  );
}

export function MenuDeAcoes({ itens }: { itens: AcaoDaBarra[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8"
          aria-label="Mais ações"
          title="Mais ações"
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {itens.map((item) => (
          <DropdownMenuItem key={item.rotulo} disabled={item.disabled} onClick={item.onClick}>
            {item.icon}
            {item.rotulo}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function BotaoIcone({
  rotulo,
  onClick,
  children,
  disabled,
}: {
  rotulo: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label={rotulo}
            title={rotulo}
            disabled={disabled}
            onClick={onClick}
          >
            {children}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{rotulo}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
