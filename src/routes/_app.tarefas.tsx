import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bell,
  BriefcaseBusiness,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  List,
  Flag,
  HeartPulse,
  ListTodo,
  Loader2,
  Plus,
  UserRound,
  Users,
} from "lucide-react";
import { getCsFollowUpAgenda, type CsFollowUpItem } from "@/lib/cs-follow-ups.functions";
import { getFupAgenda } from "@/lib/fup-agenda.functions";
import {
  concluirTarefaAvulsa,
  listarTarefasAvulsas,
  tarefasDosNegocios,
  type TarefaAvulsa,
} from "@/lib/tarefas.functions";
import { NovaTarefaAvulsa } from "@/components/tarefas/nova-tarefa-avulsa";
import { concluirProximoPasso } from "@/lib/comercial-negocio.functions";
import { followUpNeedsEvidence } from "@/lib/cs-follow-up-types";
import { CsFollowUpActionModal } from "@/components/cs/cs-followup-action-modal";
import { AwaitingEvidencePill, CsTaskDialog } from "@/components/cs/cs-task-dialog";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_app/tarefas")({
  component: MinhasTarefas,
  head: () => ({ meta: [{ title: "Minhas tarefas | Grou Compass" }] }),
});

/*
 * Minhas tarefas: tudo o que é da pessoa, de todos os times, numa lista só
 * — tarefas e próximos passos do CS, follow-ups de leads (SDR) e próximos
 * passos dos negócios em que ela é a responsável. Lembretes calculados do CS
 * (jornada e "sem contato") ficam num grupo recolhido no fim: são os mesmos
 * do Kanban da semana do CS.
 */

type Origem =
  | "tarefa"
  | "reuniao"
  | "alerta"
  | "agendado"
  | "lead"
  | "lead_auto"
  | "negocio"
  | "avulsa"
  | "lembrete";
type Item = {
  key: string;
  origem: Origem;
  dueAt: string;
  titulo: string;
  quem: string;
  detalhe: string | null;
  link:
    | { to: "/empresas/$uid"; params: { uid: string } }
    | { to: "/lead/$id"; params: { id: string } }
    | { to: "/negocio/$id"; params: { id: string } }
    | null;
  /** Tarefa avulsa (de empresa, sem negócio): o visto conclui. */
  avulsa?: TarefaAvulsa;
  cs?: CsFollowUpItem;
  /** Próximo passo de negócio: o visto conclui e limpa. */
  negocioId?: string;
};

const ORIGEM: Record<Origem, { rotulo: string; Icone: typeof Bell; tom: string }> = {
  tarefa: {
    rotulo: "Tarefa",
    Icone: ListTodo,
    tom: "text-sky-700 bg-sky-500/10 dark:text-sky-300",
  },
  reuniao: {
    rotulo: "Próximo passo · cliente",
    Icone: Flag,
    tom: "text-sky-700 bg-sky-500/10 dark:text-sky-300",
  },
  alerta: {
    rotulo: "Alerta do cliente",
    Icone: Bell,
    tom: "text-red-700 bg-red-500/10 dark:text-red-300",
  },
  agendado: {
    rotulo: "Agendado · cliente",
    Icone: CalendarClock,
    tom: "text-sky-700 bg-sky-500/10 dark:text-sky-300",
  },
  lead: {
    rotulo: "Follow-up de lead",
    Icone: UserRound,
    tom: "text-violet-700 bg-violet-500/10 dark:text-violet-300",
  },
  lead_auto: {
    rotulo: "FUP automático",
    Icone: UserRound,
    tom: "text-violet-700 bg-violet-500/10 dark:text-violet-300",
  },
  negocio: {
    rotulo: "Próximo passo · negócio",
    Icone: BriefcaseBusiness,
    tom: "text-emerald-700 bg-emerald-500/10 dark:text-emerald-300",
  },
  avulsa: {
    rotulo: "Tarefa",
    Icone: ListTodo,
    tom: "text-slate-700 bg-slate-500/10 dark:text-slate-300",
  },
  lembrete: {
    rotulo: "Lembrete do CS",
    Icone: HeartPulse,
    tom: "text-amber-700 bg-amber-500/10 dark:text-amber-300",
  },
};

const ORIGEM_CS: Record<CsFollowUpItem["kind"], Origem> = {
  tarefa: "tarefa",
  reuniao: "reuniao",
  alerta: "alerta",
  timeline: "agendado",
  jornada: "lembrete",
  sem_contato: "lembrete",
};

const diaLocal = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
/** Segunda-feira da semana de `d` (0h). */
function segundaDe(d: Date) {
  const s = new Date(d);
  s.setHours(0, 0, 0, 0);
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}
const dataCurta = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });

function MinhasTarefas() {
  const qc = useQueryClient();
  const negociosFn = useServerFn(tarefasDosNegocios);
  const csFn = useServerFn(getCsFollowUpAgenda);
  const fupFn = useServerFn(getFupAgenda);
  const concluirFn = useServerFn(concluirProximoPasso);
  const concluirPasso = useMutation({
    mutationFn: (dealId: string) => concluirFn({ data: { dealId } }),
    onSuccess: () => {
      toast.success("Próximo passo concluído.");
      qc.invalidateQueries({ queryKey: ["tarefas"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao concluir"),
  });
  const [pessoa, setPessoa] = useState<string | null>(null);
  const [acao, setAcao] = useState<{
    item: CsFollowUpItem;
    mode: "resultado" | "reagendar";
    asManager?: boolean;
  } | null>(null);
  const [nova, setNova] = useState(false);
  const [novaAvulsa, setNovaAvulsa] = useState<{ dia?: Date } | null>(null);
  const [editarAvulsa, setEditarAvulsa] = useState<TarefaAvulsa | null>(null);
  const [lembretesAbertos, setLembretesAbertos] = useState(false);
  // Lista (atrasadas, hoje, próximos dias) ou cronograma da semana.
  const [modo, setModo] = useState<"lista" | "cronograma">(() => {
    try {
      return localStorage.getItem("compass:tarefas-modo") === "cronograma" ? "cronograma" : "lista";
    } catch {
      return "lista";
    }
  });
  const trocarModo = (m: "lista" | "cronograma") => {
    setModo(m);
    try {
      localStorage.setItem("compass:tarefas-modo", m);
    } catch {
      /* sem armazenamento: só não lembra */
    }
  };
  const [offsetSemana, setOffsetSemana] = useState(0);

  const { inicio, fim, segunda } = useMemo(() => {
    if (modo === "cronograma") {
      const seg = segundaDe(new Date());
      seg.setDate(seg.getDate() + offsetSemana * 7);
      const f = new Date(seg);
      f.setDate(f.getDate() + 7);
      return { inicio: seg.toISOString(), fim: f.toISOString(), segunda: seg };
    }
    const i = new Date();
    i.setHours(0, 0, 0, 0);
    const f = new Date(i);
    f.setDate(f.getDate() + 15);
    return { inicio: i.toISOString(), fim: f.toISOString(), segunda: segundaDe(i) };
  }, [modo, offsetSemana]);

  const base = useQuery({
    queryKey: ["tarefas", "negocios", pessoa],
    queryFn: () => negociosFn({ data: { pessoa } }),
  });
  const alvo = base.data?.pessoa ?? null;
  const cs = useQuery({
    queryKey: ["cs-follow-ups", "tarefas", alvo, inicio],
    queryFn: () => csFn({ data: { from: inicio, to: fim, ownerId: alvo } }),
    enabled: !!alvo,
  });
  const fup = useQuery({
    queryKey: ["tarefas", "fup", alvo, inicio],
    queryFn: () => fupFn({ data: { from: inicio, to: fim, assignedTo: alvo } }),
    enabled: !!alvo,
  });
  const avulsasFn = useServerFn(listarTarefasAvulsas);
  const avulsas = useQuery({
    queryKey: ["tarefas", "avulsas", alvo, fim],
    queryFn: () => avulsasFn({ data: { pessoa: alvo, ate: fim } }),
    enabled: !!alvo,
  });
  const concluirAvulsaFn = useServerFn(concluirTarefaAvulsa);
  const concluirAvulsa = useMutation({
    mutationFn: (id: string) => concluirAvulsaFn({ data: { id, status: "feita" } }),
    onSuccess: () => {
      toast.success("Tarefa concluída.");
      qc.invalidateQueries({ queryKey: ["tarefas"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao concluir"),
  });

  const itens = useMemo<Item[]>(() => {
    const lista: Item[] = [];
    for (const c of [...(cs.data?.overdue ?? []), ...(cs.data?.scheduled ?? [])]) {
      if (c.done || c.ownerId !== alvo) continue;
      lista.push({
        key: `cs:${c.key}`,
        origem: ORIGEM_CS[c.kind],
        dueAt: c.dueAt,
        titulo: c.title,
        quem: c.clientName,
        detalhe: c.subtitle,
        link: { to: "/empresas/$uid", params: { uid: c.clientUid } },
        cs: c,
      });
    }
    for (const f of [...(fup.data?.overdue ?? []), ...(fup.data?.scheduled ?? [])]) {
      if (f.done || f.assignedTo !== alvo) continue;
      lista.push({
        key: `fup:${f.key}`,
        origem: f.kind === "auto" ? "lead_auto" : "lead",
        dueAt: f.dueAt,
        titulo: f.title,
        quem: f.company ? `${f.leadName} · ${f.company}` : f.leadName,
        detalhe: f.subtitle,
        link: { to: "/lead/$id", params: { id: f.leadId } },
      });
    }
    // Mesma janela do resto da lista (atrasados ficam): próximo passo para
    // daqui a meses não entra (Taís via fevereiro em Tarefas, 14/12/2026).
    for (const n of base.data?.negocios ?? []) {
      if (new Date(n.em).getTime() >= new Date(fim).getTime()) continue;
      lista.push({
        key: `negocio:${n.id}`,
        origem: "negocio",
        dueAt: n.em,
        titulo: n.passo,
        quem: n.empresa ? `${n.nome} · ${n.empresa}` : n.nome,
        detalhe: null,
        link: { to: "/negocio/$id", params: { id: n.id } },
        negocioId: n.id,
      });
    }
    for (const t of avulsas.data ?? [])
      lista.push({
        key: `avulsa:${t.id}`,
        origem: "avulsa",
        dueAt: t.venceEm,
        titulo: t.titulo,
        quem: [t.empresa, t.contato].filter(Boolean).join(" · ") || "Sem empresa",
        detalhe: t.notas,
        link: t.empresaUid ? { to: "/empresas/$uid", params: { uid: t.empresaUid } } : null,
        avulsa: t,
      });
    return lista.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }, [cs.data, fup.data, base.data, avulsas.data, alvo, fim]);

  const hoje = diaLocal(new Date());
  const amanha = diaLocal(new Date(Date.now() + 86400000));
  const semana = diaLocal(new Date(Date.now() + 7 * 86400000));
  const agora = Date.now();
  const tarefas = itens.filter((i) => i.origem !== "lembrete");
  const lembretes = itens.filter(
    (i) => i.origem === "lembrete" && new Date(i.dueAt).getTime() <= agora + 86400000,
  );
  const grupos = [
    {
      nome: "Atrasadas",
      alerta: true,
      lista: tarefas.filter((i) => diaLocal(new Date(i.dueAt)) < hoje),
    },
    {
      nome: "Hoje",
      alerta: false,
      lista: tarefas.filter((i) => diaLocal(new Date(i.dueAt)) === hoje),
    },
    {
      nome: "Amanhã",
      alerta: false,
      lista: tarefas.filter((i) => diaLocal(new Date(i.dueAt)) === amanha),
    },
    {
      nome: "Próximos 7 dias",
      alerta: false,
      lista: tarefas.filter((i) => {
        const d = diaLocal(new Date(i.dueAt));
        return d > amanha && d <= semana;
      }),
    },
    {
      nome: "Mais adiante",
      alerta: false,
      lista: tarefas.filter((i) => diaLocal(new Date(i.dueAt)) > semana),
    },
  ];
  const carregando = base.isLoading || cs.isLoading || fup.isLoading || avulsas.isLoading;
  const erro = base.error ?? cs.error ?? fup.error ?? avulsas.error;
  const evidencias = cs.data?.evidenceChannels ?? [];
  const gestor = Boolean(base.data?.isManager);
  const outraPessoa = !!alvo && alvo !== base.data?.eu;
  const nomeDe = (id: string | null) => base.data?.pessoas.find((p) => p.id === id)?.nome ?? "";
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["cs-follow-ups"] });
    qc.invalidateQueries({ queryKey: ["tarefas"] });
    qc.invalidateQueries({ queryKey: ["cs-board"] });
  };

  const Linha = ({ i, atrasada }: { i: Item; atrasada?: boolean }) => {
    const o = ORIGEM[i.origem];
    const precisaEvidencia = i.cs ? followUpNeedsEvidence(i.cs, evidencias) : false;
    return (
      <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b py-2.5 last:border-b-0">
        <span
          className={`w-20 shrink-0 text-xs tabular-nums ${atrasada ? "font-medium text-destructive" : "text-muted-foreground"}`}
        >
          {atrasada ? dataCurta(i.dueAt) : hora(i.dueAt)}
        </span>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${o.tom}`}
        >
          <o.Icone className="h-3 w-3" />
          {o.rotulo}
        </span>
        <span className="min-w-0 flex-1">
          {i.link ? (
            <Link {...i.link} className="block truncate text-sm font-medium hover:underline">
              {i.titulo}
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => i.avulsa && setEditarAvulsa(i.avulsa)}
              className="block truncate text-left text-sm font-medium hover:underline"
            >
              {i.titulo}
            </button>
          )}
          <span className="block truncate text-xs text-muted-foreground">
            {i.quem}
            {i.detalhe ? ` · ${i.detalhe}` : ""}
          </span>
        </span>
        {i.origem === "negocio" && i.negocioId && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            disabled={concluirPasso.isPending}
            onClick={() => concluirPasso.mutate(i.negocioId!)}
          >
            <Check className="mr-1 h-3 w-3" /> Feito
          </Button>
        )}
        {i.avulsa && (
          <span className="flex shrink-0 gap-1">
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={concluirAvulsa.isPending}
              onClick={() => concluirAvulsa.mutate(i.avulsa!.id)}
            >
              <Check className="mr-1 h-3 w-3" /> Feito
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => setEditarAvulsa(i.avulsa!)}
            >
              <CalendarClock className="mr-1 h-3 w-3" /> Editar
            </Button>
          </span>
        )}
        {i.cs && (
          <span className="flex shrink-0 gap-1">
            {precisaEvidencia ? (
              <AwaitingEvidencePill type={i.cs.taskType ?? "email"} />
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => setAcao({ item: i.cs!, mode: "resultado" })}
              >
                <Check className="mr-1 h-3 w-3" /> Feito
              </Button>
            )}
            {precisaEvidencia && gestor && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                onClick={() => setAcao({ item: i.cs!, mode: "resultado", asManager: true })}
              >
                Gestão
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => setAcao({ item: i.cs!, mode: "reagendar" })}
            >
              <CalendarClock className="mr-1 h-3 w-3" /> Reagendar
            </Button>
          </span>
        )}
      </li>
    );
  };

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <ListTodo className="h-5 w-5" />
            {outraPessoa ? `Tarefas de ${nomeDe(alvo)}` : "Minhas tarefas"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Tarefas avulsas e de clientes, follow-ups de leads e próximos passos de negócios, numa
            lista só ou no cronograma da semana.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {gestor && (
            <select
              value={pessoa ?? ""}
              onChange={(e) => setPessoa(e.target.value || null)}
              className="h-9 rounded-md border bg-background px-2 text-sm"
              aria-label="De quem"
            >
              <option value="">Minhas tarefas</option>
              {base.data?.pessoas
                .filter((p) => p.id !== base.data?.eu)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
            </select>
          )}
          <div className="inline-flex rounded-md border p-0.5">
            <Button
              size="sm"
              variant={modo === "lista" ? "secondary" : "ghost"}
              className="h-8"
              onClick={() => trocarModo("lista")}
            >
              <List className="mr-1 h-4 w-4" /> Lista
            </Button>
            <Button
              size="sm"
              variant={modo === "cronograma" ? "secondary" : "ghost"}
              className="h-8"
              onClick={() => trocarModo("cronograma")}
            >
              <CalendarDays className="mr-1 h-4 w-4" /> Cronograma
            </Button>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setNova(true)}
            title="Tarefa de cliente do CS, com evidência"
          >
            Tarefa de CS
          </Button>
          <Button size="sm" onClick={() => setNovaAvulsa({})}>
            <Plus className="mr-1 h-4 w-4" /> Nova tarefa
          </Button>
        </div>
      </header>

      {erro ? (
        <p className="text-sm text-destructive">{erro.message}</p>
      ) : carregando ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Juntando as tarefas…
        </p>
      ) : modo === "cronograma" ? (
        <Cronograma
          segunda={segunda}
          semana={offsetSemana}
          setSemana={setOffsetSemana}
          itens={tarefas}
          atrasadas={
            offsetSemana === 0
              ? grupos[0].lista.filter((i) => new Date(i.dueAt).getTime() < segunda.getTime())
              : []
          }
          linha={(i, atrasada) => <Linha key={i.key} i={i} atrasada={atrasada} />}
          onNovaNoDia={(d) => setNovaAvulsa({ dia: d })}
        />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            {[
              { rotulo: "Atrasadas", v: grupos[0].lista.length, alerta: true },
              { rotulo: "Hoje", v: grupos[1].lista.length, alerta: false },
              {
                rotulo: "Próximos 7 dias",
                v: grupos[2].lista.length + grupos[3].lista.length,
                alerta: false,
              },
            ].map((k) => (
              <div key={k.rotulo} className="rounded-lg border bg-card px-4 py-3">
                <p className="text-xs text-muted-foreground">{k.rotulo}</p>
                <p
                  className={`text-2xl font-semibold tabular-nums ${k.alerta && k.v ? "text-destructive" : ""}`}
                >
                  {k.v}
                </p>
              </div>
            ))}
          </div>

          {tarefas.length === 0 && (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              Nada pendente nos próximos 15 dias.
            </p>
          )}

          {grupos
            .filter((g) => g.lista.length > 0)
            .map((g) => (
              <section key={g.nome} className="space-y-1">
                <h2
                  className={`flex items-center gap-2 text-sm font-semibold ${g.alerta ? "text-destructive" : ""}`}
                >
                  {g.alerta && <AlertTriangle className="h-4 w-4" />}
                  {g.nome}{" "}
                  <span className="font-normal text-muted-foreground">· {g.lista.length}</span>
                </h2>
                <ul className="rounded-lg border bg-card px-3">
                  {g.lista.map((i) => (
                    <Linha key={i.key} i={i} atrasada={g.alerta} />
                  ))}
                </ul>
              </section>
            ))}

          {lembretes.length > 0 && (
            <section className="space-y-1">
              <button
                type="button"
                onClick={() => setLembretesAbertos((v) => !v)}
                className="flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
                aria-expanded={lembretesAbertos}
              >
                {lembretesAbertos ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
                <Users className="h-4 w-4" />
                Lembretes do CS (jornada e contato) · {lembretes.length}
              </button>
              {lembretesAbertos && (
                <>
                  <p className="text-xs text-muted-foreground">
                    Calculados pelas regras da jornada; são os mesmos do{" "}
                    <Link to="/cs-cadencia" className="underline">
                      Kanban da semana
                    </Link>
                    .
                  </p>
                  <ul className="rounded-lg border bg-card px-3">
                    {lembretes.map((i) => (
                      <Linha key={i.key} i={i} atrasada={diaLocal(new Date(i.dueAt)) < hoje} />
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
        </>
      )}

      {acao && (
        <CsFollowUpActionModal
          item={acao.item}
          mode={acao.mode}
          asManager={acao.asManager}
          evidenceChannels={evidencias}
          onClose={() => setAcao(null)}
          onDone={atualizar}
        />
      )}
      {(novaAvulsa || editarAvulsa) && (
        <NovaTarefaAvulsa
          aberta
          dia={novaAvulsa?.dia}
          tarefa={editarAvulsa}
          onClose={() => {
            setNovaAvulsa(null);
            setEditarAvulsa(null);
          }}
          onSalva={atualizar}
        />
      )}
      {nova && (
        <CsTaskDialog
          evidenceChannels={evidencias}
          onClose={() => setNova(false)}
          onSaved={atualizar}
        />
      )}
    </main>
  );
}

/**
 * Cronograma da semana: um dia por coluna, cada item na hora em que vence.
 * As atrasadas ficam numa faixa em cima (só na semana atual).
 */
function Cronograma({
  segunda,
  semana,
  setSemana,
  itens,
  atrasadas,
  linha,
  onNovaNoDia,
}: {
  segunda: Date;
  semana: number;
  setSemana: (n: number) => void;
  itens: Item[];
  atrasadas: Item[];
  linha: (i: Item, atrasada?: boolean) => ReactNode;
  onNovaNoDia: (d: Date) => void;
}) {
  const dias = Array.from({ length: 7 }, (_, k) => {
    const d = new Date(segunda);
    d.setDate(d.getDate() + k);
    return d;
  });
  const hoje = diaLocal(new Date());
  const domingo = dias[6];
  const titulo = `${segunda.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })} a ${domingo.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" })}`;
  const doDia = (d: Date) => itens.filter((i) => diaLocal(new Date(i.dueAt)) === diaLocal(d));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="outline"
            className="h-8 w-8"
            onClick={() => setSemana(semana - 1)}
            title="Semana anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => setSemana(0)}
            disabled={semana === 0}
          >
            Esta semana
          </Button>
          <Button
            size="icon"
            variant="outline"
            className="h-8 w-8"
            onClick={() => setSemana(semana + 1)}
            title="Próxima semana"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <span className="ml-2 text-sm font-medium capitalize">{titulo}</span>
        </div>
        <span className="text-xs text-muted-foreground">
          {
            itens.filter((i) => dias.some((d) => diaLocal(d) === diaLocal(new Date(i.dueAt))))
              .length
          }{" "}
          na semana
        </span>
      </div>

      {atrasadas.length > 0 && (
        <section className="space-y-1">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-destructive">
            <AlertTriangle className="h-4 w-4" /> Atrasadas · {atrasadas.length}
          </h2>
          <ul className="rounded-lg border border-destructive/30 bg-card px-3">
            {atrasadas.map((i) => linha(i, true))}
          </ul>
        </section>
      )}

      <div className="grid gap-2 md:grid-cols-7">
        {dias.map((d) => {
          const lista = doDia(d);
          const ehHoje = diaLocal(d) === hoje;
          const fimDeSemana = d.getDay() === 0 || d.getDay() === 6;
          return (
            <div
              key={d.toISOString()}
              className={`flex min-h-[140px] flex-col rounded-lg border bg-card ${ehHoje ? "border-primary ring-1 ring-primary/30" : ""} ${fimDeSemana ? "bg-muted/30" : ""}`}
            >
              <div className="flex items-center justify-between border-b px-2 py-1.5">
                <span
                  className={`text-xs font-semibold capitalize ${ehHoje ? "text-primary" : ""}`}
                >
                  {d.toLocaleDateString("pt-BR", { weekday: "short" })}{" "}
                  <span className="font-normal text-muted-foreground">
                    {d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onNovaNoDia(d)}
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  title="Nova tarefa neste dia"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <ul className="flex-1 space-y-1 p-1.5">
                {lista.length === 0 ? (
                  <li className="px-1 py-2 text-[11px] text-muted-foreground">Livre</li>
                ) : (
                  lista.map((i) => <CartaoDoDia key={i.key} i={i} />)
                )}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Clique num item para abrir; o “+” de cada dia cria uma tarefa naquele dia. Para marcar como
        feito, use a Lista.
      </p>
    </div>
  );
}

function CartaoDoDia({ i }: { i: Item }) {
  const o = ORIGEM[i.origem];
  const conteudo = (
    <>
      <span className="flex items-center gap-1 text-[10.5px] text-muted-foreground">
        <span className={`inline-flex items-center rounded px-1 ${o.tom}`}>
          <o.Icone className="h-2.5 w-2.5" />
        </span>
        <span className="tabular-nums">{hora(i.dueAt)}</span>
      </span>
      <span className="line-clamp-2 text-[12px] font-medium leading-tight">{i.titulo}</span>
      <span className="block truncate text-[10.5px] text-muted-foreground">{i.quem}</span>
    </>
  );
  return (
    <li
      className="rounded-md border bg-background px-1.5 py-1 hover:border-primary/50"
      title={`${o.rotulo} · ${i.titulo}`}
    >
      {i.link ? (
        <Link {...i.link} className="block">
          {conteudo}
        </Link>
      ) : (
        <div>{conteudo}</div>
      )}
    </li>
  );
}
