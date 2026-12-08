import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bell,
  BriefcaseBusiness,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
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
import { tarefasDosNegocios } from "@/lib/tarefas.functions";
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
    | { to: "/negocio/$id"; params: { id: string } };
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
  const [lembretesAbertos, setLembretesAbertos] = useState(false);

  const { inicio, fim } = useMemo(() => {
    const i = new Date();
    i.setHours(0, 0, 0, 0);
    const f = new Date(i);
    f.setDate(f.getDate() + 15);
    return { inicio: i.toISOString(), fim: f.toISOString() };
  }, []);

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
    for (const n of base.data?.negocios ?? [])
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
    return lista.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }, [cs.data, fup.data, base.data, alvo]);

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
  const carregando = base.isLoading || cs.isLoading || fup.isLoading;
  const erro = base.error ?? cs.error ?? fup.error;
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
          <Link {...i.link} className="block truncate text-sm font-medium hover:underline">
            {i.titulo}
          </Link>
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
            Tarefas e próximos passos de clientes, follow-ups de leads e próximos passos de
            negócios, numa lista só.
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
          <Button size="sm" onClick={() => setNova(true)}>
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
