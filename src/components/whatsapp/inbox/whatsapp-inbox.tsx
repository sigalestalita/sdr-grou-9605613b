import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { LeadSidePanel } from "@/components/whatsapp/lead-side-panel";
import { ConversationView } from "@/components/whatsapp/conversation-view";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { passaNoFiltroDePapel, type FiltroDePapel } from "@/lib/whatsapp/papel-da-conversa";
import { MarcarPapel } from "@/components/whatsapp/papel-da-conversa-ui";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/lib/use-auth";
import { useCaixaAoVivo } from "@/lib/whatsapp/caixa-ao-vivo.realtime";
import {
  assignConversation,
  assumeConversation,
  listConversations,
  promoverConversaALead,
  setConversationStatus,
} from "@/lib/whatsapp.functions";
import type { QuemAtende } from "@/lib/whatsapp/quem-atende";
import { CabecalhoDaConversa, type PessoaDaInbox } from "./cabecalho";
import { ListaDeConversas } from "./lista";
import {
  casaBusca,
  contagemPorQuem,
  contagens,
  montarConversa,
  naCaixa,
  ordenarConversas,
  type AbaDaLista,
  type AreaDaCaixa,
  type CaixaId,
  type ConversaBruta,
  type ConversaDaLista,
  type JanelaBruta,
  type Ordenacao,
} from "./modelo";
import { NovaConversaDialog } from "./nova-conversa";
import { TrilhoFiltros, type ContaResumo } from "./trilho";

const CHAVE_TRILHO = "compass:wa-v2-trilho";

export type DemonstracaoDaInbox = {
  userId: string;
  conversas: ConversaDaLista[];
  contas: ContaResumo[];
  pessoas: PessoaDaInbox[];
  padraoTodos?: boolean;
};

export type ConfigDaInbox = {
  titulo: string;
  /** Caixa marcada ao abrir. A área (SDR/CS) é o filtro fixo, aplicado na consulta. */
  caixaInicial?: CaixaId;
  acoesExtras?: (conversa: ConversaDaLista) => ReactNode;
};

type RespostaLista = {
  conversations: ConversaBruta[];
  profiles: { id: string; full_name: string | null; email: string | null }[];
  windows: Record<string, JanelaBruta>;
  contas: ContaResumo[];
  padraoTodos: boolean;
};

/**
 * Caixa compartilhada. SDR e CS (e uma área futura) mudam `area`, o título
 * e as ações do cabeçalho. Os dados continuam em listConversations.
 */
export function WhatsappInbox({
  area,
  config,
  trocaDeArea,
  onMudarArea,
  conta,
  onConta,
  selecionada,
  onSelecionar,
  demonstracao,
  renderMiolo,
  renderPainel,
  trilhoInicial,
}: {
  area: AreaDaCaixa;
  config: ConfigDaInbox;
  trocaDeArea?: boolean;
  onMudarArea?: (area: AreaDaCaixa) => void;
  conta: string;
  onConta: (conta: string) => void;
  selecionada: string | null;
  onSelecionar: (id: string | null) => void;
  demonstracao?: DemonstracaoDaInbox;
  /** No lugar da conversa de verdade — a prévia usa isto, com as mesmas bolhas. */
  renderMiolo?: (conversa: ConversaDaLista) => ReactNode;
  renderPainel?: (conversa: ConversaDaLista) => ReactNode;
  /** true = recolhido. Sem valor, lembra a última escolha (padrão recolhido). */
  trilhoInicial?: boolean;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const listar = useServerFn(listConversations);
  const assumirFn = useServerFn(assumeConversation);
  const transferirFn = useServerFn(assignConversation);
  const statusFn = useServerFn(setConversationStatus);
  const promoverFn = useServerFn(promoverConversaALead);
  const estreito = useAbaixoDeLg();

  const [caixa, setCaixa] = useState<CaixaId>(config.caixaInicial ?? "todas");
  const [aba, setAba] = useState<AbaDaLista>("todas");
  const [busca, setBusca] = useState("");
  const [ordenacao, setOrdenacao] = useState<Ordenacao>("recentes");
  const [atendente, setAtendente] = useState<QuemAtende | null>(null);
  const [papelFiltro, setPapelFiltro] = useState<FiltroDePapel>("trabalho");
  const [recolhido, setRecolhido] = useState(trilhoInicial ?? true);
  const [trilhoAberto, setTrilhoAberto] = useState(false);
  const [painel, setPainel] = useState(false);
  const [novaAberta, setNovaAberta] = useState(false);
  const [virarAberto, setVirarAberto] = useState(false);
  const [ancoraIa, setAncoraIa] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (trilhoInicial !== undefined) return;
    if (typeof localStorage === "undefined") return;
    if (localStorage.getItem(CHAVE_TRILHO) === "0") setRecolhido(false);
  }, [trilhoInicial]);

  const { data, isLoading } = useQuery({
    queryKey: ["wa-conversations", "v2", area, conta],
    enabled: !demonstracao,
    refetchInterval: demonstracao ? false : 15_000,
    queryFn: () =>
      listar({
        data: {
          area,
          status: "all",
          assigned: "all",
          accountId: conta === "meu" ? undefined : conta,
        },
      }),
  });
  const resposta = (data ?? null) as RespostaLista | null;

  // A mesma escuta da caixa atual: sobe a conversa na hora e revalida em seguida.
  useCaixaAoVivo(area === "cs" ? "cs" : "sdr");

  useEffect(() => {
    if (demonstracao || !resposta || !selecionada || conta !== "meu") return;
    if (!resposta.conversations.some((c) => c.id === selecionada)) onConta("todos");
  }, [conta, demonstracao, onConta, resposta, selecionada]);

  const userId = demonstracao?.userId ?? user?.id ?? null;
  const conversas =
    demonstracao?.conversas ??
    (resposta?.conversations ?? []).map((c) =>
      montarConversa(c, resposta?.windows?.[c.id] ?? null),
    );
  const pessoas: PessoaDaInbox[] =
    demonstracao?.pessoas ??
    (resposta?.profiles ?? []).map((p) => ({
      id: p.id,
      nome: p.full_name || p.email || "Sem nome",
    }));
  const contas = demonstracao?.contas ?? resposta?.contas ?? [];
  const padraoTodos = demonstracao?.padraoTodos ?? resposta?.padraoTodos ?? false;

  const buscadas = conversas.filter((c) => casaBusca(c, busca));
  const contagem = contagens(buscadas, userId);
  const pontos = contagemPorQuem(buscadas);
  const naCaixaAtual = buscadas.filter(
    (c) => naCaixa(c, caixa, userId) && (!atendente || c.quem === atendente),
  );
  const naVista = naCaixaAtual.filter(
    (c) => passaNoFiltroDePapel(c.papel, papelFiltro) || c.id === selecionada,
  );
  const qtdNaoLidas = naVista.filter((c) => c.naoLidas > 0).length;
  const visiveis = ordenarConversas(
    aba === "nao_lidas" ? naVista.filter((c) => c.naoLidas > 0) : naVista,
    ordenacao,
  );
  const atual = conversas.find((c) => c.id === selecionada) ?? null;

  function previa() {
    if (!demonstracao) return false;
    toast.message("Na caixa de verdade isto mexe na conversa do Compass.");
    return true;
  }

  function alternarTrilho() {
    setRecolhido((v) => {
      const aberto = v;
      try {
        localStorage.setItem(CHAVE_TRILHO, aberto ? "0" : "1");
      } catch {
        /* navegador sem storage: o estado da sessão basta */
      }
      return !v;
    });
  }

  const assumir = useMutation({
    mutationFn: async () => {
      if (!atual) return;
      await assumirFn({ data: { conversationId: atual.id } });
    },
    onSuccess: () => {
      toast.success("Conversa assumida.");
      qc.invalidateQueries({ queryKey: ["wa-conversations"] });
      if (atual) qc.invalidateQueries({ queryKey: ["wa-messages", atual.id] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao assumir"),
  });

  const transferir = useMutation({
    mutationFn: async (userIdAlvo: string | null) => {
      if (!atual) return;
      await transferirFn({ data: { conversationId: atual.id, userId: userIdAlvo } });
    },
    onSuccess: () => {
      toast.success("Atendimento atualizado.");
      qc.invalidateQueries({ queryKey: ["wa-conversations"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao transferir"),
  });

  const encerrar = useMutation({
    mutationFn: async () => {
      if (!atual) return;
      const next = atual.status === "closed" ? "open" : "closed";
      await statusFn({ data: { conversationId: atual.id, status: next } });
      return next;
    },
    onSuccess: (next) => {
      toast.success(next === "closed" ? "Conversa encerrada." : "Conversa reaberta.");
      qc.invalidateQueries({ queryKey: ["wa-conversations"] });
      if (atual) qc.invalidateQueries({ queryKey: ["wa-messages", atual.id] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao atualizar a conversa"),
  });

  function escolher(id: string) {
    onSelecionar(id);
    if (estreito) setTrilhoAberto(false);
  }

  const trilho = (
    <TrilhoFiltros
      recolhido={estreito ? false : recolhido}
      onRecolher={estreito ? undefined : alternarTrilho}
      caixa={caixa}
      onCaixa={setCaixa}
      contagem={contagem}
      atendente={atendente}
      onAtendente={setAtendente}
      pontos={pontos}
      area={area}
      contas={contas}
      conta={conta}
      onConta={onConta}
      padraoTodos={padraoTodos}
      onNova={() => {
        if (previa()) return;
        setNovaAberta(true);
        setTrilhoAberto(false);
      }}
    />
  );

  const lista = (
    <ListaDeConversas
      titulo={config.titulo}
      area={area}
      trocaDeArea={trocaDeArea}
      onMudarArea={onMudarArea}
      aba={aba}
      onAba={setAba}
      naoLidas={qtdNaoLidas}
      busca={busca}
      onBusca={setBusca}
      ordenacao={ordenacao}
      onOrdenacao={setOrdenacao}
      conversas={visiveis}
      selecionada={selecionada}
      onSelecionar={escolher}
      carregando={!demonstracao && isLoading}
      onAbrirFiltros={estreito ? () => setTrilhoAberto(true) : undefined}
      mostrarCaixaAtual={!demonstracao}
      paraContar={naCaixaAtual}
      papelFiltro={papelFiltro}
      onPapelFiltro={setPapelFiltro}
    />
  );

  const conversa = atual ? (
    <div className="flex h-full min-h-0 flex-col">
      <CabecalhoDaConversa
        conversa={atual}
        area={area}
        meuId={userId}
        assumindo={assumir.isPending}
        transferindo={transferir.isPending}
        pessoas={pessoas}
        painelAberto={painel}
        onAssumir={() => {
          if (previa()) return;
          assumir.mutate();
        }}
        onTransferir={(id) => {
          if (previa()) return;
          transferir.mutate(id);
        }}
        onEncerrar={() => {
          if (previa()) return;
          encerrar.mutate();
        }}
        onPainel={() => atual.leadId && setPainel((v) => !v)}
        onVoltar={estreito ? () => onSelecionar(null) : undefined}
        onVirarLead={
          atual.leadId
            ? undefined
            : () => {
                if (previa()) return;
                setVirarAberto(true);
              }
        }
        acoesExtras={
          <>
            {!demonstracao && (
              <MarcarPapel
                conversationId={atual.id}
                papel={atual.papel}
                manual={atual.papelManual ? atual.papel : null}
              />
            )}
            {config.acoesExtras?.(atual)}
          </>
        }
        ancoraIa={renderMiolo ? undefined : setAncoraIa}
      />
      <div className="min-h-0 flex-1">
        {renderMiolo ? (
          renderMiolo(atual)
        ) : (
          <ConversationView conversationId={atual.id} variante="minimal" ancoraIa={ancoraIa} />
        )}
      </div>
    </div>
  ) : (
    <div className="grid h-full place-items-center px-6 text-center text-sm text-muted-foreground">
      {selecionada && !isLoading ? "Essa conversa não está nesta lista." : "Selecione uma conversa"}
    </div>
  );

  const painelNode =
    atual?.leadId && (renderPainel ? renderPainel(atual) : <LeadSidePanel leadId={atual.leadId} />);

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-full min-h-0 bg-background">
        {!estreito && (
          <aside
            className={`shrink-0 border-r border-border ${recolhido ? "w-[4.25rem]" : "w-60"}`}
          >
            {trilho}
          </aside>
        )}

        {estreito ? (
          <div className="min-w-0 flex-1">{selecionada ? conversa : lista}</div>
        ) : (
          <>
            {/* Largura fixa: a divisória não se arrasta. */}
            <div className="h-full min-h-0 w-[340px] shrink-0 border-r border-border xl:w-[380px]">
              {lista}
            </div>
            <div className="h-full min-h-0 min-w-0 flex-1">{conversa}</div>
          </>
        )}

        {!estreito && painel && atual?.leadId && (
          <aside className="hidden w-80 shrink-0 flex-col border-l border-border lg:flex">
            {painelNode}
          </aside>
        )}
      </div>

      <Sheet open={estreito && trilhoAberto} onOpenChange={setTrilhoAberto}>
        <SheetContent side="left" className="w-72 gap-0 p-0 sm:max-w-xs">
          <SheetHeader className="sr-only">
            <SheetTitle>Filtros</SheetTitle>
            <SheetDescription>Caixas, números e quem atende.</SheetDescription>
          </SheetHeader>
          {trilho}
        </SheetContent>
      </Sheet>

      <Sheet open={estreito && painel && !!atual?.leadId} onOpenChange={(o) => setPainel(o)}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md">
          <SheetHeader className="sr-only">
            <SheetTitle>Lead</SheetTitle>
            <SheetDescription>Dados do lead desta conversa.</SheetDescription>
          </SheetHeader>
          <div className="h-full overflow-y-auto pt-8">{painelNode}</div>
        </SheetContent>
      </Sheet>

      {!demonstracao && (
        <NovaConversaDialog
          aberto={novaAberta}
          onAberto={setNovaAberta}
          onCriada={(id) => {
            onSelecionar(id);
            qc.invalidateQueries({ queryKey: ["wa-conversations"] });
          }}
        />
      )}

      {atual && (
        <VirarLeadDialog
          aberto={virarAberto}
          onAberto={setVirarAberto}
          nomeSugerido={atual.nome === "Sem nome" ? "" : atual.nome}
          empresaSugerida={atual.empresa ?? ""}
          onConfirmar={async (nome, empresa) => {
            try {
              await promoverFn({
                data: { conversationId: atual.id, nome, empresa: empresa || null },
              });
              toast.success("Lead criado e ligado a esta conversa.");
              setVirarAberto(false);
              qc.invalidateQueries({ queryKey: ["wa-conversations"] });
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Falha ao criar o lead");
            }
          }}
        />
      )}
    </TooltipProvider>
  );
}

function VirarLeadDialog({
  aberto,
  onAberto,
  nomeSugerido,
  empresaSugerida,
  onConfirmar,
}: {
  aberto: boolean;
  onAberto: (aberto: boolean) => void;
  nomeSugerido: string;
  empresaSugerida: string;
  onConfirmar: (nome: string, empresa: string) => Promise<void>;
}) {
  const [nome, setNome] = useState(nomeSugerido);
  const [empresa, setEmpresa] = useState(empresaSugerida);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (aberto) {
      setNome(nomeSugerido);
      setEmpresa(empresaSugerida);
    }
  }, [aberto, empresaSugerida, nomeSugerido]);

  return (
    <Dialog open={aberto} onOpenChange={onAberto}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Virar lead</DialogTitle>
          <DialogDescription>
            A conversa do número pessoal nasce sem lead. Aqui ela entra no funil.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Nome"
            aria-label="Nome do lead"
          />
          <Input
            value={empresa}
            onChange={(e) => setEmpresa(e.target.value)}
            placeholder="Empresa (opcional)"
            aria-label="Empresa"
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onAberto(false)}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={enviando || nome.trim().length < 2}
            onClick={() => {
              setEnviando(true);
              void onConfirmar(nome.trim(), empresa.trim()).finally(() => setEnviando(false));
            }}
          >
            {enviando ? "Criando…" : "Criar lead"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function useAbaixoDeLg() {
  const [abaixo, setAbaixo] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const aplicar = () => setAbaixo(mq.matches);
    aplicar();
    mq.addEventListener("change", aplicar);
    return () => mq.removeEventListener("change", aplicar);
  }, []);
  return abaixo;
}
