import { AbrirTicketDaConversa } from "@/components/cs/abrir-ticket-da-conversa";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  assignConversation,
  assumeConversation,
  listConversations,
  promoverConversaALead,
  setConversationStatus,
} from "@/lib/whatsapp.functions";
import { ConversationView } from "@/components/whatsapp/conversation-view";
import { useCaixaAoVivo } from "@/lib/whatsapp/caixa-ao-vivo.realtime";
import { LeadSidePanel } from "@/components/whatsapp/lead-side-panel";
import { useAuth } from "@/lib/use-auth";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BellRing, ExternalLink } from "lucide-react";
import { LEAD_TYPE_LABEL, LEAD_TYPE_COLOR, type LeadType } from "@/lib/lead-type";
import { toast } from "sonner";
import { useOwnerLabel } from "@/lib/use-owner-label";
import {
  COR_DE_QUEM_ATENDE,
  EXPLICACAO_DE_QUEM_ATENDE,
  ROTULO_DE_QUEM_ATENDE,
  quemAtende,
} from "@/lib/whatsapp/quem-atende";

import { podeVerFiltroHumanoWhatsapp } from "@/lib/uso";
import { FiltroPapel, MarcarPapel, SeloPapel } from "@/components/whatsapp/papel-da-conversa-ui";
import {
  passaNoFiltroDePapel,
  papelManualValido,
  type FiltroDePapel,
  type Papel,
} from "@/lib/whatsapp/papel-da-conversa";
const LISIANE_USER_ID = "96c713e5-af8f-48fd-b536-59c2e1879f73";

export const Route = createFileRoute("/_app/whatsapp/")({
  // c = conversa a abrir; conta = número dela (link vindo de fora, como o ticket do CS).
  validateSearch: z.object({
    c: z.string().uuid().optional(),
    conta: z.string().uuid().optional(),
  }),
  component: WhatsappInbox,
});

function WhatsappInbox() {
  const roleLabel = useOwnerLabel();
  const { user } = useAuth();
  const fn = useServerFn(listConversations);
  const promoverFn = useServerFn(promoverConversaALead);
  const setStatusFn = useServerFn(setConversationStatus);
  const assignFn = useServerFn(assignConversation);
  const assumeFn = useServerFn(assumeConversation);
  const qc = useQueryClient();
  useCaixaAoVivo("sdr");
  const routeSearch = Route.useSearch();
  const navigate = useNavigate({ from: "/whatsapp/" });
  const [status, setStatus] = useState<"all" | "open" | "pending" | "closed">("all");
  const [assigned, setAssigned] = useState<"all" | "me" | "unassigned">("all");
  // "meu" é sentinela: o servidor entende a ausência de filtro como
  // "o número da própria pessoa". O Radix não aceita item de valor vazio.
  const [conta, setConta] = useState<string>(routeSearch.conta ?? "meu");
  const [unread, setUnread] = useState(false);
  // Atendimento humano de uma pessoa (aguardando por ela / passou por ela).
  const [humano, setHumano] = useState<"todas" | "aguardando" | "passou" | "ambos">("todas");
  const [pessoa, setPessoa] = useState<string>(LISIANE_USER_ID);
  const verFiltroHumano = podeVerFiltroHumanoWhatsapp(user?.email);
  const [search, setSearch] = useState("");
  // Tipo da conversa (Prospect, Cliente, Lead...). O padrão esconde só as pessoais.
  const [papelFiltro, setPapelFiltro] = useState<FiltroDePapel>("trabalho");
  const [selected, setSelected] = useState<string | null>(routeSearch.c ?? null);

  useEffect(() => {
    if (routeSearch.c && routeSearch.c !== selected) setSelected(routeSearch.c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeSearch.c]);

  const { data, isLoading } = useQuery({
    queryKey: [
      "wa-conversations",
      status,
      assigned,
      unread,
      search,
      conta,
      humano,
      pessoa,
      routeSearch.c,
    ],
    queryFn: () =>
      fn({
        data: {
          status,
          assigned,
          unread,
          search: search || undefined,
          accountId: conta === "meu" ? undefined : conta,
          incluir: routeSearch.c,
          ...(humano !== "todas" && verFiltroHumano ? { humano, pessoaId: pessoa } : {}),
        },
      }),
    refetchInterval: 15000,
  });

  const conversations = data?.conversations ?? [];
  /*
   * Link para uma conversa que não está no número aberto (ex.: o ticket do CS
   * aponta a conversa do número da analista): abre "Todos os números" em vez
   * de mostrar outra conversa.
   */
  useEffect(() => {
    if (!data || !routeSearch.c || conta !== "meu") return;
    if (!conversations.some((c) => c.id === routeSearch.c)) setConta("todos");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, routeSearch.c]);
  const profiles = data?.profiles ?? [];
  const papelDe = (c: unknown) => (c as { papel?: Papel | null }).papel ?? null;
  const naLista = conversations.filter(
    (c) => passaNoFiltroDePapel(papelDe(c), papelFiltro) || c.id === selected,
  );
  const selectedConv = conversations.find((c) => c.id === selected) ?? null;

  const promover = useMutation({
    mutationFn: (p: { conversationId: string; nome: string; empresa: string | null }) =>
      promoverFn({ data: p }),
    onSuccess: () => {
      toast.success("Lead criado e ligado a esta conversa.");
      qc.invalidateQueries({ queryKey: ["wa-conversations"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao criar o lead"),
  });
  const waitingForLisiane = conversations.filter(
    (c) => c.status === "pending" && c.assigned_user_id === LISIANE_USER_ID,
  );
  const isLisiane = user?.id === LISIANE_USER_ID;

  const transfer = useMutation({
    mutationFn: async (nextUserId: string | null) => {
      if (!selectedConv) return;
      await assignFn({ data: { conversationId: selectedConv.id, userId: nextUserId } });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wa-conversations"] });
      toast.success("Atendimento atualizado.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao transferir conversa"),
  });

  const assume = useMutation({
    mutationFn: async () => {
      if (!selectedConv) return;
      await assumeFn({ data: { conversationId: selectedConv.id } });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wa-conversations"] });
      qc.invalidateQueries({ queryKey: ["wa-messages", selectedConv?.id] });
      toast.success("Conversa assumida.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao assumir conversa"),
  });

  const changeConversationStatus = async (nextStatus: "open" | "closed") => {
    if (!selectedConv) return;
    try {
      await setStatusFn({ data: { conversationId: selectedConv.id, status: nextStatus } });
      qc.invalidateQueries({ queryKey: ["wa-conversations"] });
      qc.invalidateQueries({ queryKey: ["wa-messages", selectedConv.id] });
      toast.success(nextStatus === "closed" ? "Conversa encerrada." : "Conversa reaberta.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao atualizar status da conversa");
    }
  };

  const conversationOwnerId =
    selectedConv?.assigned_user_id ??
    (selectedConv?.leads as { assigned_to?: string | null } | null)?.assigned_to ??
    null;
  const wasAssumed = Boolean(selectedConv?.assumed_at && selectedConv?.assumed_by_user_id);
  const assumedByMe = selectedConv?.assumed_by_user_id === user?.id;

  return (
    <div className="h-full flex">
      <aside className="w-[360px] shrink-0 border-r border-white/5 flex flex-col">
        <div className="p-3 space-y-2 border-b border-white/5">
          {isLisiane && waitingForLisiane.length > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <BellRing className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium text-amber-100">
                  Você tem {waitingForLisiane.length} contato(s) aguardando resposta.
                </p>
                <p className="text-amber-200/80">
                  Conversas transferidas pela IA para você aparecem como pendentes.
                </p>
              </div>
            </div>
          )}
          <Input
            placeholder="Buscar lead, empresa, mensagem…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="flex gap-2">
            <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos status</SelectItem>
                <SelectItem value="open">Abertas</SelectItem>
                <SelectItem value="pending">Pendentes</SelectItem>
                <SelectItem value="closed">Fechadas</SelectItem>
              </SelectContent>
            </Select>
            <Select value={assigned} onValueChange={(v) => setAssigned(v as typeof assigned)}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos {roleLabel}s</SelectItem>
                <SelectItem value="me">Minhas</SelectItem>
                <SelectItem value="unassigned">Sem atribuição</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {/* Um número por SDR: sem isto a caixa vira a mistura das conversas
              de todo mundo. Abre no próprio número de quem entrou. */}
          {(data?.contas?.length ?? 0) > 1 && (
            <Select value={conta} onValueChange={setConta}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder={data?.padraoTodos ? "Todos os números" : "Meu número"} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="meu">
                  {data?.padraoTodos ? "Todos os números" : "Meu número"}
                </SelectItem>
                {!data?.padraoTodos && <SelectItem value="todos">Todos os números</SelectItem>}
                {(data?.contas ?? []).map((c: { id: string; nome: string; minha: boolean }) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nome}
                    {c.minha ? " · meu" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {verFiltroHumano && (
            <div className="flex gap-2">
              <Select value={humano} onValueChange={(v) => setHumano(v as typeof humano)}>
                <SelectTrigger className="h-8 text-xs" aria-label="Atendimento humano">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Atendimento: todas</SelectItem>
                  <SelectItem value="aguardando">Aguardando a pessoa</SelectItem>
                  <SelectItem value="passou">Passou por ela (humana)</SelectItem>
                  <SelectItem value="ambos">Aguardando ou passou</SelectItem>
                </SelectContent>
              </Select>
              {humano !== "todas" && (
                <Select value={pessoa} onValueChange={setPessoa}>
                  <SelectTrigger className="h-8 text-xs" aria-label="Pessoa">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[...profiles]
                      .sort((a, b) =>
                        (a.full_name ?? a.email ?? "").localeCompare(b.full_name ?? b.email ?? ""),
                      )
                      .map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.full_name ?? p.email}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}
          {verFiltroHumano && humano !== "todas" && !isLoading && (
            <p className="text-xs font-medium">
              {conversations.length} conversa{conversations.length === 1 ? "" : "s"}
              {humano === "aguardando"
                ? " aguardando"
                : humano === "passou"
                  ? " que passaram por"
                  : " aguardando ou que passaram por"}{" "}
              {profiles.find((p) => p.id === pessoa)?.full_name?.split(" ")[0] ?? "a pessoa"}
              <span className="block text-[11px] font-normal text-muted-foreground">
                Respeita os outros filtros (status, número, não lidas).
              </span>
            </p>
          )}
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <input type="checkbox" checked={unread} onChange={(e) => setUnread(e.target.checked)} />
            Somente não lidas
          </label>
          <FiltroPapel
            conversas={conversations.map((c) => ({ papel: papelDe(c) }))}
            valor={papelFiltro}
            onChange={setPapelFiltro}
          />
          <div className="text-right">
            <Link
              to="/whatsapp-v2"
              search={{ area: "sdr" }}
              className="text-[11px] text-muted-foreground hover:text-foreground"
            >
              Experimentar a caixa nova
            </Link>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {isLoading && <p className="p-4 text-xs text-muted-foreground">Carregando…</p>}
          {!isLoading && conversations.length > 0 && naLista.length === 0 && (
            <p className="p-6 text-xs text-muted-foreground text-center">
              Nenhuma conversa deste tipo com os filtros atuais.
            </p>
          )}
          {!isLoading && conversations.length === 0 && (
            <p className="p-6 text-xs text-muted-foreground text-center">
              Nenhuma conversa. Inicie uma a partir do card de um lead.
            </p>
          )}
          {naLista.map((c) => {
            const lead = c.leads as {
              id: string;
              name: string | null;
              company_name: string | null;
              lead_type: string | null;
              company_size: string | null;
              assigned_to: string | null;
            } | null;
            const ownerId = c.assigned_user_id ?? lead?.assigned_to ?? null;
            const owner = ownerId ? profiles.find((p) => p.id === ownerId) : null;
            const ownerLabel = owner?.full_name ?? owner?.email ?? null;
            const isSel = c.id === selected;
            const isWaitingForLisiane = c.status === "pending" && ownerId === LISIANE_USER_ID;
            return (
              <button
                key={c.id}
                onClick={() => {
                  setSelected(c.id);
                  navigate({ search: { c: c.id }, replace: true });
                }}
                className={`w-full text-left px-3 py-3 border-b border-white/5 hover:bg-white/5 transition-colors ${
                  isWaitingForLisiane ? "bg-amber-500/5" : ""
                } ${isSel ? "bg-white/5" : ""}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium truncate">
                    {(c as { nome_exibicao?: string }).nome_exibicao ?? lead?.name ?? "Sem nome"}
                  </p>
                  <div className="flex items-center gap-1">
                    {isWaitingForLisiane && (
                      <Badge
                        variant="outline"
                        className="h-5 px-1.5 text-[10px] border-amber-500/40 text-amber-300"
                      >
                        Aguardando Lisiane
                      </Badge>
                    )}
                    {c.unread_count > 0 && (
                      <Badge variant="default" className="h-5 px-1.5 text-[10px]">
                        {c.unread_count}
                      </Badge>
                    )}
                  </div>
                </div>
                {lead?.company_name && (
                  <p className="text-xs text-muted-foreground truncate">{lead.company_name}</p>
                )}
                <div className="flex flex-wrap gap-1 mt-1.5">
                  <SeloPapel
                    papel={papelDe(c)}
                    manual={papelManualValido((c as { papel_manual?: string | null }).papel_manual)}
                  />
                  {(() => {
                    const estado = quemAtende({
                      status: c.status,
                      assumedAt: (c as { assumed_at?: string | null }).assumed_at,
                      temMensagemHumana: (c as { tem_mensagem_humana?: boolean })
                        .tem_mensagem_humana,
                      semIa: (c as { sem_ia?: boolean }).sem_ia,
                      soSuporte: (c as { so_suporte?: boolean }).so_suporte,
                    });
                    if (estado === "encerrada") return null;
                    return (
                      <Badge
                        variant="outline"
                        className={`h-4 px-1.5 text-[10px] ${COR_DE_QUEM_ATENDE[estado]}`}
                        title={EXPLICACAO_DE_QUEM_ATENDE[estado]}
                      >
                        {ROTULO_DE_QUEM_ATENDE[estado]}
                      </Badge>
                    );
                  })()}
                  {lead?.lead_type && (
                    <Badge
                      variant="outline"
                      className="text-[10px] h-4 px-1.5"
                      style={{
                        borderColor: LEAD_TYPE_COLOR[lead.lead_type as LeadType],
                        color: LEAD_TYPE_COLOR[lead.lead_type as LeadType],
                      }}
                    >
                      {LEAD_TYPE_LABEL[lead.lead_type as LeadType] ?? lead.lead_type}
                    </Badge>
                  )}
                  {lead?.company_size && (
                    <Badge
                      variant="outline"
                      className="text-[10px] h-4 px-1.5 text-muted-foreground"
                    >
                      {lead.company_size}
                    </Badge>
                  )}
                  {ownerLabel && (
                    <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                      {ownerLabel}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground truncate mt-1">
                  {c.last_preview ?? "—"}
                </p>
                <div className="flex items-center justify-between mt-1 gap-1">
                  <span className="text-[10px] text-muted-foreground">
                    {c.last_message_at
                      ? new Date(c.last_message_at).toLocaleString("pt-BR", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })
                      : "—"}
                  </span>
                  <div className="flex items-center gap-1">
                    <WindowChip w={data?.windows?.[c.id]} />
                    <Badge variant="outline" className="text-[10px]">
                      {c.status}
                    </Badge>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      <main className="flex-1 min-w-0 flex">
        {!selectedConv && (
          <div className="flex-1 grid place-items-center text-sm text-muted-foreground">
            Selecione uma conversa
          </div>
        )}
        {selectedConv && (
          <>
            <div className="flex-1 min-w-0 flex flex-col">
              <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium truncate">
                      {(selectedConv as { nome_exibicao?: string }).nome_exibicao ??
                        (selectedConv.leads as { name?: string | null } | null)?.name ??
                        "Sem nome"}
                    </p>
                    {(() => {
                      const estado = quemAtende({
                        status: selectedConv.status,
                        assumedAt: (selectedConv as { assumed_at?: string | null }).assumed_at,
                        temMensagemHumana: (selectedConv as { tem_mensagem_humana?: boolean })
                          .tem_mensagem_humana,
                        semIa: (selectedConv as { sem_ia?: boolean }).sem_ia,
                        soSuporte: (selectedConv as { so_suporte?: boolean }).so_suporte,
                      });
                      return (
                        <Badge
                          variant="outline"
                          className={`h-5 shrink-0 px-1.5 text-[10px] ${COR_DE_QUEM_ATENDE[estado]}`}
                          title={EXPLICACAO_DE_QUEM_ATENDE[estado]}
                        >
                          {ROTULO_DE_QUEM_ATENDE[estado]}
                        </Badge>
                      );
                    })()}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">
                    {(selectedConv.leads as { company_name?: string | null } | null)
                      ?.company_name ?? ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <MarcarPapel
                    conversationId={selectedConv.id}
                    papel={papelDe(selectedConv)}
                    manual={(selectedConv as { papel_manual?: string | null }).papel_manual}
                  />
                  <Button
                    size="sm"
                    variant={assumedByMe ? "default" : "secondary"}
                    onClick={() => assume.mutate()}
                    disabled={assume.isPending || !selectedConv || assumedByMe}
                  >
                    {assumedByMe
                      ? "Assumida por mim"
                      : wasAssumed
                        ? "Reassumir conversa"
                        : "Assumir conversa"}
                  </Button>
                  <Select
                    value={String(conversationOwnerId ?? "__none")}
                    onValueChange={(v) => transfer.mutate(v === "__none" ? null : v)}
                    disabled={transfer.isPending}
                  >
                    <SelectTrigger className="h-8 w-[210px] text-xs">
                      <SelectValue placeholder="Fila geral" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">Fila geral</SelectItem>
                      {profiles.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.full_name ?? p.email ?? p.id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {/* Cliente (ficha do CS) no número pessoal: o pedido pode virar ticket aqui. */}
                  {(selectedConv as { client_uid?: string | null }).client_uid && (
                    <AbrirTicketDaConversa
                      conversationId={selectedConv.id}
                      clientUid={(selectedConv as { client_uid: string }).client_uid}
                      sugestao={selectedConv.last_preview}
                    />
                  )}
                  <Button
                    size="sm"
                    variant={selectedConv.status === "closed" ? "default" : "outline"}
                    onClick={() =>
                      changeConversationStatus(selectedConv.status === "closed" ? "open" : "closed")
                    }
                  >
                    {selectedConv.status === "closed" ? "Reabrir conversa" : "Encerrar conversa"}
                  </Button>
                  {(selectedConv.leads as unknown as { id?: string } | null)?.id ? (
                    <Link
                      to="/lead/$id"
                      params={{ id: (selectedConv.leads as unknown as { id: string }).id }}
                      className="text-xs text-primary hover:underline flex items-center gap-1"
                    >
                      Abrir lead <ExternalLink className="h-3 w-3" />
                    </Link>
                  ) : (
                    /* Conversa espelhada: nasceu sem lead de propósito. Vira
                       lead quando a SDR reconhece que aquele contato é um. */
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={promover.isPending}
                      onClick={() => {
                        const nome = prompt("Nome do lead")?.trim();
                        if (!nome) return;
                        const empresa = prompt("Empresa (opcional)")?.trim() || null;
                        promover.mutate({
                          conversationId: selectedConv.id,
                          nome,
                          empresa,
                        });
                      }}
                    >
                      {promover.isPending ? "Criando…" : "Virar lead"}
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex-1 min-h-0">
                <ConversationView conversationId={selectedConv.id} />
              </div>
            </div>
            {(selectedConv.leads as unknown as { id?: string } | null)?.id && (
              <aside className="hidden lg:flex w-[320px] shrink-0 border-l border-white/5 flex-col">
                <LeadSidePanel leadId={(selectedConv.leads as unknown as { id: string }).id} />
              </aside>
            )}
          </>
        )}
      </main>
    </div>
  );
}
/**
 * Selo da janela de 24h na lista: chama atenção para as conversas em que o
 * lead falou por último e o prazo de resposta livre está acabando.
 */
function WindowChip({
  w,
}: {
  w?: { state: string; label: string; msLeft: number; aguardandoResposta: boolean };
}) {
  if (!w) return null;
  if (w.state === "aberta" && !w.aguardandoResposta) return null;

  if (w.state === "fechada" || w.state === "sem_contato") {
    if (!w.aguardandoResposta) return null;
    return (
      <Badge variant="outline" className="border-red-500/40 text-[10px] text-red-500">
        só template
      </Badge>
    );
  }

  const tone =
    w.state === "fechando"
      ? "border-amber-500/50 text-amber-600 dark:text-amber-400"
      : "border-emerald-500/40 text-emerald-600 dark:text-emerald-400";
  return (
    <Badge variant="outline" className={`text-[10px] ${tone}`} title={w.label}>
      {w.aguardandoResposta ? "responder · " : ""}
      {w.label.replace("Janela fecha em ", "").replace("Janela aberta · ", "")}
    </Badge>
  );
}
