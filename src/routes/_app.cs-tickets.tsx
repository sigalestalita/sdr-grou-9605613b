import { createFileRoute, Link } from "@tanstack/react-router";
import { MultiSelectPessoas } from "@/components/crm/multi-select-pessoas";
import { passaNaSelecao } from "@/lib/filtro-multiplo";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Bot,
  Building2,
  Clock,
  Columns3,
  List,
  Loader2,
  MessageCircle,
  Search,
  Settings2,
  Ticket,
} from "lucide-react";
import {
  atualizarTicket,
  painelDeTickets,
  PRIORIDADES,
  STATUS_TICKET,
} from "@/lib/cs-tickets.functions";
import { duracao, SLA_PRIMEIRA_RESPOSTA_H } from "@/lib/cs/tickets-andamento";
import { IaDoSuporte } from "@/components/cs/ia-do-suporte";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export const Route = createFileRoute("/_app/cs-tickets")({
  component: TicketsPage,
  head: () => ({ meta: [{ title: "Tickets do CS | Grou Compass" }] }),
});

/*
 * Painel de tickets do CS.
 *
 * O ticket nasce da conversa (IA ou botão "Abrir ticket") ou à mão, e já vem
 * com dono: o CS da conta. Depois anda sozinho pelos canais ligados a ele
 * (src/lib/cs/tickets-andamento*.ts): a primeira resposta do time no WhatsApp
 * ou por e-mail põe "Em andamento"; o cliente escrever tira de "Aguardando
 * cliente"; a IA confere se o pedido foi resolvido e fecha com a solução.
 * Kanban e lista são o mesmo conjunto; mexer à mão continua valendo.
 */

type Dados = Awaited<ReturnType<typeof painelDeTickets>>;
type T = Dados["tickets"][number];

const COLUNAS = [
  { valor: "aberto", rotulo: "Aberto", ajuda: "Sem resposta do time ainda" },
  { valor: "em_andamento", rotulo: "Em andamento", ajuda: "O time respondeu e está resolvendo" },
  {
    valor: "aguardando_cliente",
    rotulo: "Aguardando cliente",
    ajuda: "A bola está com o cliente; volta sozinho quando ele escrever",
  },
  { valor: "resolvido", rotulo: "Resolvido", ajuda: "No período escolhido" },
] as const;
const NOME_STATUS: Record<string, string> = Object.fromEntries(
  STATUS_TICKET.map((s) => [s.valor, s.rotulo]),
);
const TOM_PRIORIDADE: Record<string, string> = {
  urgente: "border-destructive/50 bg-destructive/10 text-destructive",
  alta: "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  normal: "",
  baixa: "text-muted-foreground",
};
const ha = (iso: string) => duracao((Date.now() - Date.parse(iso)) / 3600_000);
const dataHora = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const pct = (x: number | null) =>
  x === null ? "—" : `${Math.round(x * 100).toLocaleString("pt-BR")}%`;

function lerVisao(): "kanban" | "lista" {
  try {
    return window.localStorage.getItem("compass:tickets-visao") === "lista" ? "lista" : "kanban";
  } catch {
    return "kanban";
  }
}

function Resposta({ t }: { t: T }) {
  if (t.primeiraRespostaEm)
    return (
      <span className="text-muted-foreground">
        1ª resposta em{" "}
        {duracao((Date.parse(t.primeiraRespostaEm) - Date.parse(t.criadoEm)) / 3600_000)}
      </span>
    );
  if (t.status === "resolvido" || t.status === "cancelado") return null;
  const h = (Date.now() - Date.parse(t.criadoEm)) / 3600_000;
  return (
    <span
      className={h > SLA_PRIMEIRA_RESPOSTA_H ? "font-medium text-destructive" : "text-amber-600"}
    >
      sem resposta há {duracao(h)}
    </span>
  );
}

function Selos({ t }: { t: T }) {
  return (
    <>
      {t.prioridade !== "normal" && (
        <Badge variant="outline" className={`text-[10px] ${TOM_PRIORIDADE[t.prioridade] ?? ""}`}>
          {t.prioridade}
        </Badge>
      )}
      {t.diasParado !== null && (
        <Badge
          variant="outline"
          className="border-amber-500/50 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-300"
          title="Sem movimento há 72 horas ou mais"
        >
          parado {t.diasParado} d
        </Badge>
      )}
      {t.abertoPelaIa && (
        <Badge variant="outline" className="gap-1 text-[10px]" title="Aberto pela IA">
          <Bot className="h-3 w-3" /> IA
        </Badge>
      )}
      {t.resolvidoPelaIa && (
        <Badge variant="outline" className="gap-1 text-[10px]" title="Resolução conferida pela IA">
          <Bot className="h-3 w-3" /> resolvido pela IA
        </Badge>
      )}
    </>
  );
}

function TicketsPage() {
  const painelFn = useServerFn(painelDeTickets);
  const atualizarFn = useServerFn(atualizarTicket);
  const qc = useQueryClient();
  const [dias, setDias] = useState(30);
  // Vários responsáveis de uma vez ("meus", "sem" e pessoas combinam); vazio = todos.
  const [quem, setQuem] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [visao, setVisao] = useState<"kanban" | "lista">("kanban");
  const [aberto, setAberto] = useState<string | null>(null);
  const [resolver, setResolver] = useState<{ id: string; texto: string } | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [configIa, setConfigIa] = useState(false);
  useEffect(() => setVisao(lerVisao()), []);
  const trocarVisao = (v: "kanban" | "lista") => {
    setVisao(v);
    try {
      window.localStorage.setItem("compass:tickets-visao", v);
    } catch {
      /* só nesta tela */
    }
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ["cs-tickets", "painel", dias],
    queryFn: () => painelFn({ data: { dias } }),
    refetchInterval: 60_000,
  });
  const mudar = useMutation({
    mutationFn: (p: {
      id: string;
      status?: string;
      prioridade?: string;
      responsavelId?: string | null;
      resolucao?: string | null;
    }) =>
      atualizarFn({
        data: {
          id: p.id,
          ...(p.status ? { status: p.status as never } : {}),
          ...(p.prioridade ? { prioridade: p.prioridade as never } : {}),
          ...(p.responsavelId !== undefined ? { responsavelId: p.responsavelId } : {}),
          ...(p.resolucao !== undefined ? { resolucao: p.resolucao } : {}),
        },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cs-tickets"] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  const moverPara = (id: string, status: string) => {
    const t = data?.tickets.find((x) => x.id === id);
    if (!t || t.status === status) return;
    if (status === "resolvido") setResolver({ id, texto: t.resolucao ?? "" });
    else mudar.mutate({ id, status });
  };

  const desde = Date.now() - dias * 86400_000;
  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (data?.tickets ?? []).filter((t) => {
      if (
        !passaNaSelecao(
          t.responsavelId,
          quem.map((id) => (id === "meus" ? (data?.eu ?? id) : id)),
          "sem",
        )
      )
        return false;
      if (q && !`${t.titulo} ${t.empresa} #${t.numero}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, quem, busca]);
  const daColuna = (status: string) =>
    filtrados
      .filter((t) =>
        status === "resolvido"
          ? t.status === "resolvido" && t.resolvidoEm && Date.parse(t.resolvidoEm) >= desde
          : t.status === status,
      )
      .sort((a, b) =>
        status === "resolvido"
          ? (b.resolvidoEm ?? "").localeCompare(a.resolvidoEm ?? "")
          : a.criadoEm.localeCompare(b.criadoEm),
      );
  const ticket = data?.tickets.find((t) => t.id === aberto) ?? null;
  const g = data?.metricas.geral;

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 lg:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            <Ticket className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
            Tickets do CS
          </h1>
          <p className="mt-1 max-w-3xl text-[13px] text-muted-foreground">
            Pedidos de suporte dos clientes. Nascem da conversa de WhatsApp (pela IA ou pelo botão
            "Abrir ticket") ou à mão na ficha, já com o CS da conta como responsável, e andam
            sozinhos: a primeira resposta no WhatsApp ou por e-mail põe "Em andamento", e a IA
            confere quando o pedido foi resolvido.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setConfigIa(true)}>
          <Settings2 className="mr-1.5 h-4 w-4" /> IA do suporte
        </Button>
      </header>

      {error ? (
        <p className="text-sm text-destructive">{error.message}</p>
      ) : isLoading || !data || !g ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando tickets…
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { rotulo: "Em aberto", valor: String(g.emAberto) },
              {
                rotulo: "Sem resposta",
                valor: String(g.semResposta),
                alerta: g.semResposta > 0,
              },
              { rotulo: "Parados 72 h+", valor: String(g.parados), alerta: g.parados > 0 },
              {
                rotulo: `Resolvidos (${dias} d)`,
                valor: `${g.resolvidosNoPeriodo} de ${g.abertosNoPeriodo}`,
              },
              {
                rotulo: "1ª resposta (mediana)",
                valor: duracao(g.medianaPrimeiraResposta),
                detalhe: `${pct(g.dentroDoSla)} em até ${SLA_PRIMEIRA_RESPOSTA_H} h`,
              },
              { rotulo: "Resolução (mediana)", valor: duracao(g.medianaResolucao) },
            ].map((k) => (
              <div key={k.rotulo} className="surface-panel rounded-lg px-4 py-3">
                <p className="text-xs text-muted-foreground">{k.rotulo}</p>
                <p
                  className={`mt-0.5 text-xl font-semibold tabular-nums ${k.alerta ? "text-destructive" : ""}`}
                >
                  {k.valor}
                </p>
                {k.detalhe && <p className="text-[11px] text-muted-foreground">{k.detalhe}</p>}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Empresa, assunto ou nº"
                className="h-8 w-56 pl-8 text-xs"
              />
            </div>
            <MultiSelectPessoas
              className="w-44"
              aria-label="Responsável"
              todos="Todo o time"
              plural="responsáveis"
              buscar="Buscar responsável…"
              especiais={[
                { id: "meus", nome: "Meus tickets" },
                { id: "sem", nome: "Sem responsável" },
              ]}
              opcoes={data.metricas.porResponsavel
                .filter((r) => r.responsavelId)
                .map((r) => ({ id: r.responsavelId!, nome: r.nome }))}
              value={quem}
              onChange={setQuem}
            />
            <select
              value={dias}
              onChange={(e) => setDias(Number(e.target.value))}
              className="h-8 rounded-md border bg-background px-2 text-xs"
              aria-label="Período"
            >
              <option value={7}>Últimos 7 dias</option>
              <option value={30}>Últimos 30 dias</option>
              <option value={90}>Últimos 90 dias</option>
            </select>
            <div className="ml-auto flex rounded-md border p-0.5">
              <Button
                size="sm"
                variant={visao === "kanban" ? "secondary" : "ghost"}
                className="h-7 px-2 text-xs"
                onClick={() => trocarVisao("kanban")}
              >
                <Columns3 className="mr-1 h-3.5 w-3.5" /> Kanban
              </Button>
              <Button
                size="sm"
                variant={visao === "lista" ? "secondary" : "ghost"}
                className="h-7 px-2 text-xs"
                onClick={() => trocarVisao("lista")}
              >
                <List className="mr-1 h-3.5 w-3.5" /> Lista
              </Button>
            </div>
          </div>

          {visao === "kanban" ? (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {COLUNAS.map((c) => {
                const lista = daColuna(c.valor);
                return (
                  <section
                    key={c.valor}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData("text/plain") || arrastando;
                      if (id) moverPara(id, c.valor);
                      setArrastando(null);
                    }}
                    className={`flex min-h-[220px] flex-col rounded-xl border bg-muted/30 p-2 ${arrastando ? "border-dashed" : ""}`}
                  >
                    <h2
                      className="flex items-center justify-between px-1 pb-2 text-sm font-semibold"
                      title={c.ajuda}
                    >
                      {c.rotulo}
                      <span className="text-xs font-normal text-muted-foreground">
                        {lista.length}
                      </span>
                    </h2>
                    <div className="space-y-2">
                      {lista.map((t) => (
                        <article
                          key={t.id}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData("text/plain", t.id);
                            setArrastando(t.id);
                          }}
                          onDragEnd={() => setArrastando(null)}
                          onClick={() => setAberto(t.id)}
                          className="cursor-pointer space-y-1.5 rounded-lg border bg-card p-2.5 text-[12px] shadow-sm hover:border-primary/50"
                        >
                          <p className="font-medium leading-snug">
                            <span className="text-muted-foreground">#{t.numero}</span> {t.titulo}
                          </p>
                          <p className="truncate text-muted-foreground">{t.empresa}</p>
                          <div className="flex flex-wrap items-center gap-1">
                            <Selos t={t} />
                          </div>
                          <p className="flex flex-wrap justify-between gap-x-2 text-[11px]">
                            <span className="text-muted-foreground">
                              {t.responsavel ?? "Sem responsável"} · há {ha(t.criadoEm)}
                            </span>
                            <Resposta t={t} />
                          </p>
                        </article>
                      ))}
                      {lista.length === 0 && (
                        <p className="px-1 text-[11px] text-muted-foreground">Nenhum.</p>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Ticket</th>
                    <th className="px-3 py-2 font-medium">Cliente</th>
                    <th className="px-3 py-2 font-medium">Situação</th>
                    <th className="px-3 py-2 font-medium">Responsável</th>
                    <th className="px-3 py-2 font-medium">Aberto</th>
                    <th className="px-3 py-2 font-medium">1ª resposta</th>
                    <th className="px-3 py-2 font-medium">Resolvido</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => setAberto(t.id)}
                      className="cursor-pointer border-t hover:bg-muted/30"
                    >
                      <td className="max-w-[22rem] px-3 py-2">
                        <span className="block truncate font-medium">
                          <span className="text-muted-foreground">#{t.numero}</span> {t.titulo}
                        </span>
                        <span className="flex flex-wrap gap-1 pt-0.5">
                          <Selos t={t} />
                        </span>
                      </td>
                      <td className="max-w-[14rem] truncate px-3 py-2 text-muted-foreground">
                        {t.empresa}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {NOME_STATUS[t.status] ?? t.status}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                        {t.responsavel ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                        {dataHora(t.criadoEm)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs">
                        <Resposta t={t} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                        {t.resolvidoEm && t.status === "resolvido"
                          ? `${dataHora(t.resolvidoEm)} · ${duracao((Date.parse(t.resolvidoEm) - Date.parse(t.criadoEm)) / 3600_000)}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                  {filtrados.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                        Nenhum ticket nesse filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          <section className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="space-y-2">
              <h2 className="text-sm font-semibold">Por CS ({dias} dias)</h2>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Responsável</th>
                      <th className="px-3 py-2 text-right font-medium">Em aberto</th>
                      <th className="px-3 py-2 text-right font-medium">Sem resposta</th>
                      <th className="px-3 py-2 text-right font-medium">Parados</th>
                      <th className="px-3 py-2 text-right font-medium">Resolvidos</th>
                      <th className="px-3 py-2 text-right font-medium">1ª resposta</th>
                      <th className="px-3 py-2 text-right font-medium">Resolução</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.metricas.porResponsavel.map((r) => (
                      <tr key={r.responsavelId ?? "sem"} className="border-t">
                        <td className="px-3 py-2">{r.nome}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.emAberto}</td>
                        <td
                          className={`px-3 py-2 text-right tabular-nums ${r.semResposta ? "font-semibold text-destructive" : ""}`}
                        >
                          {r.semResposta}
                        </td>
                        <td
                          className={`px-3 py-2 text-right tabular-nums ${r.parados ? "font-semibold text-amber-600" : ""}`}
                        >
                          {r.parados}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {r.resolvidosNoPeriodo} de {r.abertosNoPeriodo}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {duracao(r.medianaPrimeiraResposta)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {duracao(r.medianaResolucao)}
                        </td>
                      </tr>
                    ))}
                    {data.metricas.porResponsavel.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-3 py-4 text-center text-muted-foreground">
                          Nenhum ticket no período.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Tempos são medianas, em horas corridas, dos tickets abertos no período. Meta de
                primeira resposta: até {SLA_PRIMEIRA_RESPOSTA_H} h.
                {g.abertosNoPeriodo > 0 &&
                  ` ${g.pelaIa} de ${g.abertosNoPeriodo} tickets foram abertos pela IA.`}
              </p>
            </div>
            <div className="space-y-2">
              <h2 className="text-sm font-semibold">Clientes com mais tickets</h2>
              <ul className="rounded-lg border px-3">
                {data.metricas.clientes.map((c) => (
                  <li
                    key={c.nome}
                    className="flex justify-between gap-2 border-b py-2 text-sm last:border-b-0"
                  >
                    <span className="truncate">{c.nome}</span>
                    <span className="tabular-nums text-muted-foreground">{c.n}</span>
                  </li>
                ))}
                {data.metricas.clientes.length === 0 && (
                  <li className="py-3 text-sm text-muted-foreground">Nenhum no período.</li>
                )}
              </ul>
            </div>
          </section>
        </>
      )}

      <Sheet open={!!ticket} onOpenChange={(o) => !o && setAberto(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {ticket && (
            <>
              <SheetHeader>
                <SheetTitle className="text-left">
                  <span className="text-muted-foreground">#{ticket.numero}</span> {ticket.titulo}
                </SheetTitle>
              </SheetHeader>
              <div className="mt-4 space-y-5 text-sm">
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link to="/empresas/$uid" params={{ uid: ticket.clientUid }}>
                      <Building2 className="mr-1.5 h-4 w-4" /> {ticket.empresa}
                    </Link>
                  </Button>
                  {ticket.conversationId && (
                    <Button asChild variant="outline" size="sm">
                      <Link
                        to="/whatsapp"
                        search={{
                          c: ticket.conversationId,
                          ...(ticket.contaDaConversa ? { conta: ticket.contaDaConversa } : {}),
                        }}
                      >
                        <MessageCircle className="mr-1.5 h-4 w-4" /> Abrir conversa
                      </Link>
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  <Selos t={ticket} />
                </div>
                {ticket.descricao && (
                  <p className="whitespace-pre-line rounded-md bg-muted/40 p-3 text-[13px]">
                    {ticket.descricao}
                  </p>
                )}
                <ol className="space-y-1.5 border-l pl-4 text-[13px]">
                  <li>
                    <Clock className="mr-1 inline h-3.5 w-3.5 text-muted-foreground" />
                    Aberto {dataHora(ticket.criadoEm)}
                    {ticket.abertoPelaIa ? " pela IA" : ""} · canal {ticket.canal}
                  </li>
                  <li>
                    {ticket.primeiraRespostaEm ? (
                      <>
                        Primeira resposta {dataHora(ticket.primeiraRespostaEm)} (
                        {duracao(
                          (Date.parse(ticket.primeiraRespostaEm) - Date.parse(ticket.criadoEm)) /
                            3600_000,
                        )}
                        )
                      </>
                    ) : (
                      <Resposta t={ticket} />
                    )}
                  </li>
                  {ticket.resolvidoEm && ["resolvido", "cancelado"].includes(ticket.status) && (
                    <li>
                      {ticket.status === "resolvido" ? "Resolvido" : "Cancelado"}{" "}
                      {dataHora(ticket.resolvidoEm)}
                      {ticket.resolucao && (
                        <span className="mt-1 block text-muted-foreground">{ticket.resolucao}</span>
                      )}
                    </li>
                  )}
                </ol>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="space-y-1 text-xs text-muted-foreground">
                    Situação
                    <select
                      value={ticket.status}
                      onChange={(e) => moverPara(ticket.id, e.target.value)}
                      className="h-8 w-full rounded-md border bg-background px-2 text-xs text-foreground"
                    >
                      {STATUS_TICKET.map((s) => (
                        <option key={s.valor} value={s.valor}>
                          {s.rotulo}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    Prioridade
                    <select
                      value={ticket.prioridade}
                      onChange={(e) => mudar.mutate({ id: ticket.id, prioridade: e.target.value })}
                      className="h-8 w-full rounded-md border bg-background px-2 text-xs text-foreground"
                    >
                      {PRIORIDADES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    Responsável
                    <select
                      value={ticket.responsavelId ?? ""}
                      onChange={(e) =>
                        mudar.mutate({ id: ticket.id, responsavelId: e.target.value || null })
                      }
                      className="h-8 w-full rounded-md border bg-background px-2 text-xs text-foreground"
                    >
                      <option value="">Sem responsável</option>
                      {data?.pessoas.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {!["resolvido", "cancelado"].includes(ticket.status) && (
                  <Button
                    size="sm"
                    onClick={() => setResolver({ id: ticket.id, texto: ticket.resolucao ?? "" })}
                  >
                    Marcar como resolvido
                  </Button>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={!!resolver} onOpenChange={(o) => !o && setResolver(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Como foi resolvido?</DialogTitle>
          </DialogHeader>
          <Textarea
            value={resolver?.texto ?? ""}
            onChange={(e) => setResolver((r) => (r ? { ...r, texto: e.target.value } : r))}
            placeholder="O que foi feito ou respondido ao cliente"
            rows={4}
            maxLength={4000}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setResolver(null)}>
              Cancelar
            </Button>
            <Button
              disabled={!resolver?.texto.trim() || mudar.isPending}
              onClick={() => {
                if (!resolver) return;
                mudar.mutate(
                  { id: resolver.id, status: "resolvido", resolucao: resolver.texto },
                  { onSuccess: () => setResolver(null) },
                );
              }}
            >
              Resolver
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={configIa} onOpenChange={setConfigIa}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>IA do suporte</DialogTitle>
          </DialogHeader>
          <IaDoSuporte />
        </DialogContent>
      </Dialog>
    </div>
  );
}
