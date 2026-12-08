import { Link } from "@tanstack/react-router";
import { ArrowDownWideNarrow, MessageCircle, Search, SlidersHorizontal } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { EXPLICACAO_DE_QUEM_ATENDE } from "@/lib/whatsapp/quem-atende";
import {
  COR_DO_PONTO,
  dataDaUltima,
  iniciais,
  rotuloDeQuem,
  segundaLinha,
  textoDaPrevia,
  type AbaDaLista,
  type AreaDaCaixa,
  type ConversaDaLista,
  type Ordenacao,
} from "./modelo";
import { CheckCheck } from "lucide-react";
import { FiltroPapel, SeloPapel } from "@/components/whatsapp/papel-da-conversa-ui";
import type { FiltroDePapel, Papel } from "@/lib/whatsapp/papel-da-conversa";

export function ListaDeConversas({
  titulo,
  area,
  trocaDeArea,
  onMudarArea,
  aba,
  onAba,
  naoLidas,
  busca,
  onBusca,
  ordenacao,
  onOrdenacao,
  conversas,
  selecionada,
  onSelecionar,
  carregando,
  onAbrirFiltros,
  mostrarCaixaAtual,
  paraContar,
  papelFiltro,
  onPapelFiltro,
}: {
  titulo: string;
  area: AreaDaCaixa;
  trocaDeArea?: boolean;
  onMudarArea?: (area: AreaDaCaixa) => void;
  aba: AbaDaLista;
  onAba: (aba: AbaDaLista) => void;
  naoLidas: number;
  busca: string;
  onBusca: (q: string) => void;
  ordenacao: Ordenacao;
  onOrdenacao: (o: Ordenacao) => void;
  conversas: ConversaDaLista[];
  selecionada: string | null;
  onSelecionar: (id: string) => void;
  carregando: boolean;
  onAbrirFiltros?: () => void;
  mostrarCaixaAtual?: boolean;
  /** Lista antes do filtro de tipo, para as contagens dos chips. */
  paraContar?: Array<{ papel?: Papel | null }>;
  papelFiltro?: FiltroDePapel;
  onPapelFiltro?: (v: FiltroDePapel) => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="space-y-3 px-4 pb-3 pt-4">
        <div className="flex items-center gap-2">
          {onAbrirFiltros && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground lg:hidden"
              onClick={onAbrirFiltros}
              aria-label="Abrir filtros"
            >
              <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          )}
          <h1 className="min-w-0 flex-1 truncate text-xl font-bold tracking-tight">{titulo}</h1>
          {trocaDeArea && (
            <div className="flex rounded-md bg-muted p-0.5" role="tablist" aria-label="Área">
              {(["sdr", "cs"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  role="tab"
                  aria-selected={area === a}
                  onClick={() => onMudarArea?.(a)}
                  className={cn(
                    "rounded px-2 py-0.5 text-[11px]",
                    area === a
                      ? "bg-background font-medium text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {a === "sdr" ? "SDR" : "CS"}
                </button>
              ))}
            </div>
          )}
        </div>

        <Tabs value={aba} onValueChange={(v) => onAba(v as AbaDaLista)}>
          <TabsList className="h-8">
            <TabsTrigger value="todas" className="h-6 px-2.5 text-xs">
              Todas
            </TabsTrigger>
            <TabsTrigger value="nao_lidas" className="h-6 px-2.5 text-xs">
              Não lidas ({naoLidas})
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {papelFiltro && onPapelFiltro && paraContar && paraContar.some((c) => c.papel) && (
          <FiltroPapel conversas={paraContar} valor={papelFiltro} onChange={onPapelFiltro} />
        )}
      </div>

      <Separator />

      <div className="flex items-center gap-1.5 px-3 py-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            strokeWidth={1.75}
          />
          <Input
            value={busca}
            onChange={(e) => onBusca(e.target.value)}
            placeholder="Nome, empresa ou telefone"
            className="h-8 pl-8 text-[13px]"
            aria-label="Buscar conversa"
          />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground"
              aria-label="Ordenar"
            >
              <ArrowDownWideNarrow className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Ordenar</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={ordenacao}
              onValueChange={(v) => onOrdenacao(v as Ordenacao)}
            >
              <DropdownMenuRadioItem value="recentes">Mais recentes</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="nao_lidas">Não lidas primeiro</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="antigas">Mais antigas</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Rolagem nativa: a ScrollArea quebrava o corte do texto (a prévia vazava). */}
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <div className="space-y-px px-2 pb-3">
          {carregando &&
            Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex gap-3 p-3">
                <Skeleton className="size-10 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                  <Skeleton className="h-3 w-5/6" />
                </div>
              </div>
            ))}
          {!carregando && conversas.length === 0 && (
            <div className="grid place-items-center px-6 py-16 text-center">
              <MessageCircle className="h-8 w-8 text-muted-foreground/50" strokeWidth={1.5} />
              <p className="mt-3 text-sm text-muted-foreground">Nenhuma conversa</p>
            </div>
          )}
          {conversas.map((c) => (
            <Linha
              key={c.id}
              conversa={c}
              area={area}
              selecionada={c.id === selecionada}
              onSelecionar={() => onSelecionar(c.id)}
            />
          ))}
        </div>
      </div>

      {mostrarCaixaAtual && (
        <div className="border-t border-border px-4 py-2 text-right">
          <Link
            to={area === "cs" ? "/cs-whatsapp" : "/whatsapp"}
            className="text-[11px] text-muted-foreground hover:text-foreground"
          >
            Voltar para a caixa atual
          </Link>
        </div>
      )}
    </div>
  );
}

function Linha({
  conversa,
  area,
  selecionada,
  onSelecionar,
}: {
  conversa: ConversaDaLista;
  area: AreaDaCaixa;
  selecionada: boolean;
  onSelecionar: () => void;
}) {
  const naoLida = conversa.naoLidas > 0;
  const previa = textoDaPrevia(conversa);
  const extra = segundaLinha(conversa);
  const quem = rotuloDeQuem(conversa.quem, area);
  const mostrarPonto = conversa.quem !== "encerrada";

  return (
    <button
      type="button"
      onClick={onSelecionar}
      className={cn(
        "flex w-full min-w-0 items-start gap-3 rounded-md px-3 py-2.5 text-left transition-colors",
        selecionada ? "bg-accent" : "hover:bg-muted/50",
      )}
    >
      <Avatar className="mt-0.5 size-9 shrink-0">
        <AvatarFallback className="bg-muted text-[11px] font-medium text-muted-foreground">
          {iniciais(conversa.nome)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        {/* Nome e hora */}
        <div className="flex min-w-0 items-baseline gap-2">
          <p
            className={cn(
              "min-w-0 flex-1 truncate text-[13px]",
              naoLida ? "font-semibold text-foreground" : "font-medium text-foreground/85",
            )}
          >
            {conversa.nome}
          </p>
          <span
            className={cn(
              "shrink-0 text-[11px] tabular-nums",
              naoLida ? "font-medium text-primary" : "text-muted-foreground",
            )}
          >
            {dataDaUltima(conversa.ultimaEm)}
          </span>
        </div>

        {/* Última mensagem e não lidas */}
        <div className="mt-0.5 flex min-w-0 items-center gap-2">
          <p
            className={cn(
              "flex min-w-0 flex-1 items-center gap-1 text-[12px]",
              naoLida ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {previa.nossa && (
              <CheckCheck
                className="h-3.5 w-3.5 shrink-0 text-sky-500"
                strokeWidth={2}
                aria-label="Enviada por você"
              />
            )}
            <span className="min-w-0 truncate">{previa.texto}</span>
          </p>
          {naoLida && (
            <span className="grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold tabular-nums text-primary-foreground">
              {conversa.naoLidas > 99 ? "99+" : conversa.naoLidas}
            </span>
          )}
        </div>

        {/* Empresa, tipo e quem está com a conversa */}
        <div className="mt-1 flex min-w-0 items-center gap-1.5">
          <SeloPapel papel={conversa.papel} manual={conversa.papelManual} />
          <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">{extra}</span>
          {mostrarPonto && (
            <span
              className={cn("size-1.5 shrink-0 rounded-full", COR_DO_PONTO[conversa.quem])}
              title={`${quem}. ${EXPLICACAO_DE_QUEM_ATENDE[conversa.quem]}`}
              aria-label={quem}
            />
          )}
        </div>
      </div>
    </button>
  );
}
