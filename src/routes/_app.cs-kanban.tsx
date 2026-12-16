import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { MultiSelectPessoas } from "@/components/crm/multi-select-pessoas";
import { abrirOuNovaAba } from "@/lib/abrir-aba";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { getCsCadence, type CsCadenceRow } from "@/lib/cs-cadence.functions";
import {
  fixarSemanaCs,
  listCadenceTasks,
  registrarContatoDoCard,
  upsertCadenceTask,
} from "@/lib/cs-cadence-kanban.functions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ModelosDoCard } from "@/components/cs/modelos-do-card";
import { ATENDIMENTOS_POR_DIA, montarSemana, primeiroDiaComVagaNova } from "@/lib/cs/semana-cs";
import { lerAgendaTarefas } from "@/lib/cs-agenda-tarefas.functions";
import {
  capacidadeDaPessoa,
  diasDisponiveisNaSemana,
  motivoIndisponivel,
  somarDias,
} from "@/lib/cs/agenda-tarefas";
import { atrasoDoCard } from "@/lib/cs/atraso-do-card";
import { CADENCE_URGENCY_LABEL, URGENCY_TONE, WEEKDAY_LABEL } from "@/lib/cs/cadence";
import { CS_SIGNAL_LABEL, CS_STAGE_LABEL, mondayOf, type CsSignal } from "@/lib/cs-types";
import { useAuth } from "@/lib/use-auth";
import {
  AlternarVistaDoQuadro,
  TabelaDoQuadro,
  useVistaDoQuadro,
} from "@/components/quadros/vista-do-quadro";
import { useCurrentRole } from "@/lib/use-role";
import {
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  MessageSquarePlus,
  ScrollText,
  Users,
} from "lucide-react";

export const Route = createFileRoute("/_app/cs-kanban")({
  component: CsKanbanPage,
  head: () => ({
    meta: [
      { title: "Kanban de Cadência CS | Grou Compass" },
      {
        name: "description",
        content:
          "Kanban semanal por analista de CS: o que fazer com cada cliente em cada dia, com check de conclusão por ação.",
      },
      { property: "og:title", content: "Kanban de Cadência CS | Grou Compass" },
      {
        property: "og:description",
        content:
          "Organize a cadência da carteira de CS por dia da semana e marque cada ação como concluída.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const SIGNAL_DOT: Record<string, string> = {
  azul: "bg-blue-600",
  verde: "bg-emerald-500",
  amarelo: "bg-amber-400",
  vermelho: "bg-red-500",
  preto: "bg-zinc-700",
  sem_dado: "bg-muted-foreground/30",
};

/** Cores no filtro do quadro, na ordem de urgência. */
const CORES_DO_FILTRO: Array<{ cor: string; rotulo: string }> = [
  { cor: "vermelho", rotulo: "Vermelho" },
  { cor: "amarelo", rotulo: "Amarelo" },
  { cor: "verde", rotulo: "Verde" },
  { cor: "azul", rotulo: "Azul" },
  { cor: "preto", rotulo: "Preto" },
  { cor: "sem_dado", rotulo: "Sem dado" },
];

function shiftWeek(weekStart: string, delta: number) {
  const d = new Date(`${weekStart}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta * 7);
  return d.toISOString().slice(0, 10);
}

function dayLabel(weekStart: string, weekday: number) {
  const d = new Date(`${weekStart}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + (weekday - 1));
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
}

type TaskCard = {
  row: CsCadenceRow;
  weekday: number;
  done: boolean;
  notes: string | null;
};

const CANAIS_DO_REGISTRO = [
  { id: "ligacao", rotulo: "Ligação" },
  { id: "whatsapp", rotulo: "WhatsApp" },
  { id: "email", rotulo: "E-mail" },
  { id: "reuniao", rotulo: "Reunião" },
  { id: "presencial", rotulo: "Presencial" },
  { id: "observacao", rotulo: "Só observação (não conclui)" },
] as const;
type CanalDoRegistro = (typeof CANAIS_DO_REGISTRO)[number]["id"];

function CadenceKanbanCard({
  card,
  weekStart,
  onOpen,
  onToggle,
  onMove,
  onRegistrar,
  onModelos,
  busy,
  diasCheios,
}: {
  card: TaskCard;
  weekStart: string;
  onOpen: (e?: React.MouseEvent) => void;
  onToggle: (done: boolean) => void;
  onMove: (weekday: number) => void;
  onRegistrar: () => void;
  onModelos: () => void;
  busy: boolean;
  /** Dias que já têm os 8 atendimentos deste analista. */
  diasCheios: Set<number>;
}) {
  const { row, done } = card;
  const p = row.plan;
  // O relógio da cadência marca a semana inteira na segunda. O selo segue o dia da coluna.
  const atraso = atrasoDoCard({ weekStart, weekday: card.weekday, done });
  return (
    <Card className={`min-w-0 overflow-hidden p-3 ${done ? "opacity-60" : ""}`}>
      <div className="flex min-w-0 items-start gap-2">
        <Checkbox
          checked={done}
          disabled={busy}
          onCheckedChange={(v) => onToggle(Boolean(v))}
          aria-label={`Marcar ação de ${row.clientName} como concluída`}
          className="mt-0.5"
        />
        <div className="min-w-0 flex-1 overflow-hidden">
          <button
            title={row.clientName}
            onClick={(e) => onOpen(e)}
            onAuxClick={(e) => e.button === 1 && onOpen(e)}
            className={`line-clamp-2 w-full break-words text-left text-sm font-semibold leading-snug hover:underline ${done ? "line-through" : ""}`}
          >
            {row.clientName}
          </button>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
            <span
              className={`inline-flex h-2 w-2 shrink-0 rounded-full ${SIGNAL_DOT[p.color] ?? SIGNAL_DOT.sem_dado}`}
            />
            <span className="max-w-full break-words">{CS_SIGNAL_LABEL[p.color] ?? p.color}</span>
            <span className="max-w-full break-words">
              · {CS_STAGE_LABEL[row.stage as keyof typeof CS_STAGE_LABEL] ?? row.stage}
            </span>
            <span className="max-w-full break-words">· {row.ownerName}</span>
          </div>
          <p className="mt-2 break-words text-xs">{p.action}</p>
          {card.notes ? (
            <p className="mt-1.5 line-clamp-3 break-words rounded bg-muted/60 px-2 py-1 text-[11px] text-muted-foreground">
              {card.notes}
            </p>
          ) : null}
          <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
            <Badge
              variant="outline"
              className={`max-w-full whitespace-normal break-words ${URGENCY_TONE[p.urgency]}`}
            >
              {CADENCE_URGENCY_LABEL[p.urgency]}
            </Badge>
            {atraso > 0 ? (
              <Badge
                variant="outline"
                className="max-w-full whitespace-normal break-words border-red-500/50 text-red-500"
              >
                Atrasado {atraso}d
              </Badge>
            ) : null}
            {p.escalate ? (
              <Badge variant="outline" className="max-w-full whitespace-normal break-words">
                Escalar: {p.escalate}
              </Badge>
            ) : null}
            {row.masterclass ? (
              <Badge
                variant="outline"
                className="max-w-full whitespace-normal break-words border-primary/40 text-primary"
                title={`${row.masterclass.moduleName} — ${row.masterclass.motivo}`}
              >
                MC {row.masterclass.moduleName}
              </Badge>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            {!done && (
              <button
                type="button"
                onClick={onModelos}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                <ScrollText className="h-3.5 w-3.5" />
                Modelos do playbook
              </button>
            )}
            <button
              type="button"
              onClick={onRegistrar}
              disabled={busy}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline disabled:opacity-50"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              {done ? "Anotar observação" : "Registrar contato"}
            </button>
          </div>
          <div className="mt-2 flex min-w-0 flex-wrap gap-1">
            {[1, 2, 3, 4, 5].map((d) => (
              <button
                key={d}
                disabled={busy || d === card.weekday || diasCheios.has(d)}
                title={
                  diasCheios.has(d) && d !== card.weekday
                    ? `${WEEKDAY_LABEL[d]} já tem ${ATENDIMENTOS_POR_DIA} atendimentos`
                    : undefined
                }
                onClick={() => onMove(d)}
                className={`rounded border px-1.5 py-0.5 text-[10px] transition-colors ${
                  d === card.weekday
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted"
                }`}
              >
                {WEEKDAY_LABEL[d]?.slice(0, 3)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}

function CsKanbanPage() {
  const { user } = useAuth();
  const role = useCurrentRole();
  const qc = useQueryClient();
  const fetchCadence = useServerFn(getCsCadence);
  const fetchTasks = useServerFn(listCadenceTasks);
  const saveTask = useServerFn(upsertCadenceTask);
  const fixarFn = useServerFn(fixarSemanaCs);
  const registrarFn = useServerFn(registrarContatoDoCard);
  const [registrando, setRegistrando] = useState<TaskCard | null>(null);
  const [comModelos, setComModelos] = useState<TaskCard | null>(null);
  const [canal, setCanal] = useState<CanalDoRegistro>("ligacao");
  const [texto, setTexto] = useState("");
  const registrar = useMutation({
    mutationFn: (c: TaskCard) =>
      registrarFn({
        data: {
          clientUid: c.row.clientUid,
          weekStart,
          canal,
          texto: texto.trim() || undefined,
          weekday: c.weekday,
          ownerId: c.row.ownerId,
          title: c.row.plan.action,
          urgency: c.row.plan.urgency,
          color: c.row.plan.color,
        },
      }),
    onSuccess: (r) => {
      toast.success(
        r.concluiu ? "Contato registrado na ficha e card concluído" : "Observação anotada",
      );
      setRegistrando(null);
      qc.invalidateQueries({ queryKey: ["cs-cadence-tasks", weekStart] });
      qc.invalidateQueries({ queryKey: ["cs-cadence"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [weekStart, setWeekStart] = useState<string>(() => mondayOf());
  // Consultoria não entra no Kanban semanal (acompanhada só pela renovação, na
  // aba Consultorias): o quadro é sempre a carteira de empresas.
  const tipo = "all" as const;
  // Um ou vários analistas; vazio = minha carteira; "todos" (só gestão) = o time.
  const [ownerIds, setOwnerIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [hideDone, setHideDone] = useState(false);
  // Cores da sinaleira escolhidas no filtro; vazio = todas.
  const [cores, setCores] = useState<string[]>([]);
  const navigate = useNavigate();
  const [vista, setVista] = useVistaDoQuadro("cs-semana");
  const setOpenUid = (uid: string | null, e?: React.MouseEvent) => {
    if (uid)
      abrirOuNovaAba(e, `/empresas/${uid}`, () =>
        navigate({ to: "/empresas/$uid", params: { uid } }),
      );
  };

  const cadenceQ = useQuery({
    queryKey: ["cs-cadence", tipo],
    queryFn: () => fetchCadence({ data: { tipo, weeks: 12 } }),
    // Sair e voltar em menos de 1 min reaproveita o que já está na tela; o que
    // a pessoa muda (check, contato) invalida a consulta na hora.
    staleTime: 60_000,
  });
  const tasksQ = useQuery({
    queryKey: ["cs-cadence-tasks", weekStart],
    queryFn: () => fetchTasks({ data: { weekStart } }),
  });
  // Agenda de tarefas (Configurações CS): dias, capacidade, feriados e ausências.
  const agendaFn = useServerFn(lerAgendaTarefas);
  const agendaQ = useQuery({
    queryKey: ["cs-agenda-tarefas"],
    queryFn: () => agendaFn(),
    staleTime: 5 * 60_000,
  });

  const mutation = useMutation({
    mutationFn: (input: {
      clientUid: string;
      weekStart: string;
      weekday?: number;
      ownerId?: string | null;
      title?: string;
      urgency?: string;
      color?: string;
      done?: boolean;
      notes?: string | null;
    }) => saveTask({ data: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cs-cadence-tasks", weekStart] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const myOwnerId = user?.id ?? "";
  // "todos" só para a gestão: mostra a carteira do time inteiro num quadro só.
  const verTodos = ownerIds.includes("todos");
  const effectiveOwners = useMemo(
    () => (verTodos ? [] : ownerIds.length > 0 ? ownerIds : [myOwnerId]),
    [verTodos, ownerIds, myOwnerId],
  );
  const effectiveOwner = effectiveOwners.length === 1 ? effectiveOwners[0] : "";
  const escolherAnalistas = (proximo: string[]) => {
    // "Todos os analistas" não se mistura com nomes: o último clique decide.
    const marcouTodos = proximo.includes("todos") && !ownerIds.includes("todos");
    setOwnerIds(
      marcouTodos ? ["todos"] : proximo.filter((id) => id !== "todos" || proximo.length === 1),
    );
  };

  /*
   * A semana de cada analista: exatamente 8 atendimentos por dia
   * (regra em src/lib/cs/semana-cs.ts). A busca e "ocultar concluídos" só
   * filtram a vista; a agenda é sempre a mesma.
   */
  const semana = useMemo(() => {
    const rows = cadenceQ.data?.rows ?? [];
    const tasks = tasksQ.data ?? [];
    return montarSemana(
      rows,
      tasks.map((t) => ({
        clientUid: t.clientUid,
        weekday: t.weekday,
        done: t.done,
        ownerId: t.ownerId,
      })),
      ATENDIMENTOS_POR_DIA,
      primeiroDiaComVagaNova(weekStart),
      agendaQ.data
        ? {
            diasDoDono: (dono) =>
              diasDisponiveisNaSemana(weekStart, dono, agendaQ.data.config, agendaQ.data.ausencias),
            porDiaDoDono: (dono) => capacidadeDaPessoa(agendaQ.data.config, dono),
          }
        : {},
    );
  }, [cadenceQ.data, tasksQ.data, weekStart, agendaQ.data]);

  // Grava a agenda montada (semana atual ou futura) para ela não mudar de lugar.
  const fixadas = useRef<string>("");
  useEffect(() => {
    // Espera a agenda carregar; se ela falhar, segue como antes (seg–sex, 8 por dia).
    if (!cadenceQ.data || !tasksQ.data || agendaQ.isPending) return;
    if (weekStart < mondayOf()) return;
    const jaSalvos = new Set(tasksQ.data.map((t) => t.clientUid));
    const pendentes = semana.filter((i) => !i.salvo);
    // Card que já existia e mudou de dia (feriado, folga, férias): só move.
    const mover = pendentes
      .filter((i) => jaSalvos.has(i.clientUid))
      .map((i) => ({ clientUid: i.clientUid, weekday: i.weekday }));
    const novos = pendentes.filter((i) => !jaSalvos.has(i.clientUid));
    if (novos.length === 0 && mover.length === 0) return;
    const chave = `${weekStart}:${novos.length}:${novos[0]?.clientUid}:${mover.length}`;
    if (fixadas.current === chave) return;
    fixadas.current = chave;
    const porUid = new Map((cadenceQ.data.rows ?? []).map((r) => [r.clientUid, r]));
    fixarFn({
      data: {
        weekStart,
        mover,
        itens: novos.map((i) => {
          const r = porUid.get(i.clientUid);
          return {
            clientUid: i.clientUid,
            weekday: i.weekday,
            ownerId: i.ownerId,
            title: (r?.plan.action ?? "Atendimento de cadência").slice(0, 500),
            urgency: r?.plan.urgency ?? "normal",
            color: r?.plan.color ?? "sem_dado",
            cap: agendaQ.data
              ? capacidadeDaPessoa(agendaQ.data.config, i.ownerId)
              : ATENDIMENTOS_POR_DIA,
          };
        }),
      },
    })
      .then(() => qc.invalidateQueries({ queryKey: ["cs-cadence-tasks", weekStart] }))
      .catch(() => {
        fixadas.current = "";
      });
  }, [semana, weekStart, cadenceQ.data, tasksQ.data, agendaQ.isPending, agendaQ.data, fixarFn, qc]);

  const cardsSemCor = useMemo(() => {
    const porUid = new Map((cadenceQ.data?.rows ?? []).map((r) => [r.clientUid, r]));
    const notaPorUid = new Map((tasksQ.data ?? []).map((t) => [t.clientUid, t.notes]));
    const q = search.trim().toLowerCase();
    const out: TaskCard[] = [];
    for (const item of semana) {
      const row = porUid.get(item.clientUid);
      if (!row) continue;
      if (
        !verTodos &&
        effectiveOwners.some(Boolean) &&
        !(item.ownerId && effectiveOwners.includes(item.ownerId))
      )
        continue;
      if (
        q &&
        !row.clientName.toLowerCase().includes(q) &&
        !row.clientUid.toLowerCase().includes(q)
      )
        continue;
      if (hideDone && item.done) continue;
      out.push({
        row,
        weekday: item.weekday,
        done: item.done,
        notes: notaPorUid.get(item.clientUid) ?? null,
      });
    }
    return out;
  }, [cadenceQ.data, tasksQ.data, semana, effectiveOwners, verTodos, search, hideDone]);
  // Quantos cards de cada cor, já com os outros filtros (para os botões do filtro).
  const porCor = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of cardsSemCor) {
      const cor = c.row.plan.color ?? "sem_dado";
      m.set(cor, (m.get(cor) ?? 0) + 1);
    }
    return m;
  }, [cardsSemCor]);
  const cards = useMemo(
    () =>
      cores.length
        ? cardsSemCor.filter((c) => cores.includes(c.row.plan.color ?? "sem_dado"))
        : cardsSemCor,
    [cardsSemCor, cores],
  );

  // Ocupação por analista e dia (sem filtros), para travar mover para dia cheio.
  const ocupacao = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of semana)
      m.set(`${i.ownerId}:${i.weekday}`, (m.get(`${i.ownerId}:${i.weekday}`) ?? 0) + 1);
    return m;
  }, [semana]);
  const diasCheiosDe = (ownerId: string | null) => {
    const ag = agendaQ.data;
    const cap = ag ? capacidadeDaPessoa(ag.config, ownerId) : ATENDIMENTOS_POR_DIA;
    const livres = ag
      ? diasDisponiveisNaSemana(weekStart, ownerId, ag.config, ag.ausencias)
      : [1, 2, 3, 4, 5];
    // Dia cheio ou indisponível (feriado, folga, férias) não recebe card movido.
    return new Set(
      [1, 2, 3, 4, 5].filter(
        (d) => !livres.includes(d) || (ocupacao.get(`${ownerId}:${d}`) ?? 0) >= cap,
      ),
    );
  };
  /** Feriado do dia (vale para todos) ou ausência de quem está sendo visto. */
  const avisoDoDia = (d: number) => {
    const ag = agendaQ.data;
    if (!ag) return null;
    return motivoIndisponivel(
      somarDias(weekStart, d - 1),
      verTodos ? null : effectiveOwner || null,
      { ...ag.config, dias: [0, 1, 2, 3, 4, 5, 6], por_pessoa: {} },
      ag.ausencias,
    );
  };

  const byDay = useMemo(() => {
    const map: Record<number, TaskCard[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    for (const c of cards) (map[c.weekday] ?? map[5]).push(c);
    for (const d of [1, 2, 3, 4, 5]) map[d]?.sort((a, b) => Number(a.done) - Number(b.done));
    return map;
  }, [cards]);

  const doneCount = cards.filter((c) => c.done).length;
  const owners = cadenceQ.data?.owners ?? [];
  const ownerName = verTodos
    ? "Todos os analistas"
    : effectiveOwners.length > 1
      ? effectiveOwners.map((id) => owners.find((o) => o.id === id)?.name ?? id).join(", ")
      : (owners.find((o) => o.id === effectiveOwner)?.name ?? "Minha carteira");

  function toggle(card: TaskCard, done: boolean) {
    mutation.mutate({
      clientUid: card.row.clientUid,
      weekStart,
      weekday: card.weekday,
      ownerId: card.row.ownerId,
      title: card.row.plan.action,
      urgency: card.row.plan.urgency,
      color: card.row.plan.color,
      done,
    });
  }

  function move(card: TaskCard, weekday: number) {
    mutation.mutate({
      clientUid: card.row.clientUid,
      weekStart,
      weekday,
      ownerId: card.row.ownerId,
      title: card.row.plan.action,
      urgency: card.row.plan.urgency,
      color: card.row.plan.color,
    });
  }

  const loading = cadenceQ.isLoading || tasksQ.isLoading;

  return (
    <div className="min-w-0 space-y-5 p-4 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Kanban de Cadência CS</h1>
          <p className="text-sm text-muted-foreground">
            {ATENDIMENTOS_POR_DIA} atendimentos por dia para cada analista, na ordem de prioridade
            da cadência do Playbook — com check por ação.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AlternarVistaDoQuadro valor={vista} onChange={setVista} />
          <Button
            size="icon"
            variant="outline"
            onClick={() => setWeekStart((w) => shiftWeek(w, -1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Badge variant="outline" className="h-9 px-3 text-sm">
            Semana de {dayLabel(weekStart, 1)}
          </Badge>
          <Button
            size="icon"
            variant="outline"
            onClick={() => setWeekStart((w) => shiftWeek(w, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setWeekStart(mondayOf())}>
            Semana atual
          </Button>
        </div>
      </header>

      <Card className="p-3">
        <div className="grid gap-2 md:grid-cols-5">
          <Input
            placeholder="Buscar cliente..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <MultiSelectPessoas
            className="h-9 text-sm"
            aria-label="Analista"
            todos="Minha carteira"
            plural="analistas"
            buscar="Buscar analista…"
            especiais={
              role.canAccessAll ? [{ id: "todos", nome: "Todos os analistas" }] : undefined
            }
            opcoes={owners.map((o) => ({ id: o.id, nome: o.name }))}
            value={ownerIds}
            onChange={escolherAnalistas}
          />
          <Button variant={hideDone ? "default" : "outline"} onClick={() => setHideDone((v) => !v)}>
            {hideDone ? "Ocultando concluídos" : "Mostrando concluídos"}
          </Button>
          <div className="flex items-center gap-3 rounded-md border border-border px-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5" />
              {ownerName}
            </span>
            <span className="inline-flex items-center gap-1">
              <ListChecks className="h-3.5 w-3.5" />
              {cards.length} ações
            </span>
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {doneCount} feitas
            </span>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Cor na sinaleira:</span>
          {CORES_DO_FILTRO.filter((c) => (porCor.get(c.cor) ?? 0) > 0 || cores.includes(c.cor)).map(
            (c) => {
              const ativa = cores.includes(c.cor);
              return (
                <button
                  key={c.cor}
                  type="button"
                  aria-pressed={ativa}
                  onClick={() =>
                    setCores((v) => (ativa ? v.filter((x) => x !== c.cor) : [...v, c.cor]))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                    ativa
                      ? "border-primary bg-primary/10 font-medium text-foreground"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${SIGNAL_DOT[c.cor]}`} />
                  {c.rotulo}
                  <span className="tabular-nums opacity-70">{porCor.get(c.cor) ?? 0}</span>
                </button>
              );
            },
          )}
          {cores.length > 0 && (
            <button
              type="button"
              onClick={() => setCores([])}
              className="text-xs text-primary hover:underline"
            >
              Limpar
            </button>
          )}
        </div>
      </Card>

      {loading ? (
        <Card className="p-6 text-sm text-muted-foreground">Montando o kanban da semana...</Card>
      ) : cards.length === 0 ? (
        <Card className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <CalendarClock className="h-4 w-4" />
          Nenhuma ação de cadência nesta carteira/semana.
        </Card>
      ) : vista === "lista" ? (
        <TabelaDoQuadro
          linhas={cards.map((c) => ({
            id: `${c.row.clientUid}-${c.weekday}`,
            card: c,
          }))}
          vazio="Nenhuma ação neste filtro."
          onAbrir={(linha) => setOpenUid(linha.card.row.clientUid)}
          colunas={[
            { id: "cliente", titulo: "Cliente", valor: (l) => l.card.row.clientName },
            { id: "dia", titulo: "Dia", valor: (l) => WEEKDAY_LABEL[l.card.weekday] ?? "" },
            { id: "acao", titulo: "Ação", valor: (l) => l.card.row.plan.action },
            {
              id: "feito",
              titulo: "Feito",
              valor: (l) => (l.card.done ? "sim" : "não"),
            },
          ]}
        />
      ) : (
        <div className="grid min-w-0 gap-3 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((d) => (
            <div key={d} className="min-w-0 space-y-2">
              <div className="flex min-w-0 items-center justify-between gap-2 overflow-hidden rounded-lg border border-border bg-muted/30 px-3 py-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {WEEKDAY_LABEL[d]}
                  </div>
                  <div className="text-xs text-muted-foreground">{dayLabel(weekStart, d)}</div>
                  {avisoDoDia(d) && (
                    <div className="break-words text-[10px] font-medium text-amber-600 dark:text-amber-400">
                      {avisoDoDia(d)}
                    </div>
                  )}
                </div>
                <div className="shrink-0 text-sm font-bold">
                  {(byDay[d] ?? []).filter((c) => c.done).length}/{byDay[d]?.length ?? 0}
                </div>
              </div>
              {(byDay[d] ?? []).map((c) => (
                <CadenceKanbanCard
                  key={c.row.clientUid}
                  card={c}
                  weekStart={weekStart}
                  busy={mutation.isPending}
                  onOpen={(e) => setOpenUid(c.row.clientUid, e)}
                  onToggle={(done) => toggle(c, done)}
                  onMove={(wd) => move(c, wd)}
                  onModelos={() => setComModelos(c)}
                  onRegistrar={() => {
                    setCanal(c.done ? "observacao" : "ligacao");
                    setTexto(c.notes ?? "");
                    setRegistrando(c);
                  }}
                  diasCheios={diasCheiosDe(c.row.ownerId)}
                />
              ))}
              {(byDay[d]?.length ?? 0) === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-3 text-[11px] text-muted-foreground">
                  Sem ações
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <ModelosDoCard
        row={comModelos?.row ?? null}
        weekStart={weekStart}
        weekday={comModelos?.weekday ?? 1}
        aberto={!!comModelos}
        onFechar={() => setComModelos(null)}
      />

      <Dialog open={!!registrando} onOpenChange={(o) => !o && setRegistrando(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{registrando?.row.clientName}</DialogTitle>
            <DialogDescription>
              Contato por um canal vai para a ficha do cliente e conclui o card. Só observação fica
              anotada, sem concluir.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {CANAIS_DO_REGISTRO.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCanal(c.id)}
                  className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                    canal === c.id
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {c.rotulo}
                </button>
              ))}
            </div>
            <Textarea
              rows={4}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="O que foi conversado, próximo passo..."
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRegistrando(null)}>
              Cancelar
            </Button>
            <Button
              disabled={
                registrar.isPending || (canal === "observacao" && !texto.trim()) || !registrando
              }
              onClick={() => registrando && registrar.mutate(registrando)}
            >
              {canal === "observacao" ? "Anotar" : "Registrar e concluir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
