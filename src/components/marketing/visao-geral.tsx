import { useMemo } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CalendarClock,
  Check,
  Circle,
  ListChecks,
  Loader2,
  Mail,
  MessageCircle,
  Sprout,
} from "lucide-react";
import { agendarDisparos, disparosDoPlano } from "@/lib/marketing-gerador.functions";
import { fluxoDoPlano, mesesDoCalendario, type PassoDoFluxo } from "@/lib/marketing/agenda";
import type { Plano } from "@/lib/marketing/modelo";
import { FERIADOS_NACIONAIS } from "@/lib/cs/agenda-tarefas";
import { Button } from "@/components/ui/button";

/*
 * Primeira aba do plano: a campanha numa tela só, para a redatora e a gestão.
 * Etapas (do briefing aos resultados), resumo, fluxograma da régua,
 * calendário dos envios e o agendamento dos disparos pela régua.
 */

type Canal = PassoDoFluxo["canal"];
const CANAL: Record<Canal, { nome: string; Icone: typeof Mail; cor: string }> = {
  email: {
    nome: "E-mail",
    Icone: Mail,
    cor: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  whatsapp: {
    nome: "WhatsApp",
    Icone: MessageCircle,
    cor: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  tarefa: {
    nome: "Tarefa",
    Icone: ListChecks,
    cor: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  nutricao: {
    nome: "Nutrição",
    Icone: Sprout,
    cor: "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  },
};
const STATUS_DISPARO: Record<string, string> = {
  rascunho: "Rascunho",
  agendada: "Agendada",
  enviando: "Enviando",
  enviada: "Enviada",
  pausada: "Pausada",
  cancelada: "Cancelada",
  draft: "Rascunho",
  scheduled: "Agendada",
  sending: "Enviando",
  completed: "Enviada",
  failed: "Falhou",
};
const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const dm = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
const quando = (s: string | null) =>
  s
    ? new Date(s).toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";

function Selo({ canal }: { canal: Canal }) {
  const { Icone, nome, cor } = CANAL[canal];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${cor}`}
    >
      <Icone className="h-3 w-3" />
      {nome}
    </span>
  );
}

export function VisaoGeralDoPlano({
  id,
  plano,
  nome,
  inicio,
  fim,
  status,
  gestor,
  dirty,
  briefing,
  revisao,
  contagens,
  pessoas,
  abrirPeca,
  irPara,
}: {
  id: string;
  plano: Plano;
  nome: string;
  inicio: string | null;
  fim: string | null;
  status: string;
  gestor: boolean;
  dirty: boolean;
  briefing: string;
  revisao: { resumo: string; aprovaram: boolean } | null;
  contagens: Record<string, number> | undefined;
  pessoas: Array<{ id: string; nome: string | null }>;
  abrirPeca: (chave: string) => void;
  irPara: (aba: string) => void;
}) {
  const verDisparos = useServerFn(disparosDoPlano);
  const agendarFn = useServerFn(agendarDisparos);
  const qc = useQueryClient();
  const publicado = status === "publicado";
  const disparos = useQuery({
    queryKey: ["mkt-disparos", id],
    queryFn: () => verDisparos({ data: { id } }),
    enabled: publicado,
  });
  const agendar = useMutation({
    mutationFn: () => agendarFn({ data: { id } }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ["mkt-disparos", id] });
      await qc.invalidateQueries({ queryKey: ["email-mkt"] });
      toast.success(
        r.agendados.length
          ? `${r.agendados.length} ${r.agendados.length === 1 ? "disparo agendado" : "disparos agendados"} pela régua.`
          : "Nada novo para agendar.",
      );
    },
    onError: (e) => toast.error(e.message),
  });
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const fluxo = useMemo(() => fluxoDoPlano(plano, pessoas), [plano, pessoas]);
  const meses = useMemo(
    () => mesesDoCalendario(plano, inicio, fim, FERIADOS_NACIONAIS, hoje),
    [plano, inicio, fim, hoje],
  );
  const lista = disparos.data?.disparos ?? [];
  const pendentes = lista.filter((d) => d.acao === "agendar" || d.acao === "reagendar");
  const todosAgendados =
    publicado &&
    lista.length > 0 &&
    lista.every(
      (d) => d.acao === "ok" || (!!d.status && !["rascunho", "draft"].includes(d.status)),
    );
  const conta = (c: string) => plano.regua.filter((p) => p.canal === c).length;

  const etapas: Array<{ nome: string; feito: boolean; detalhe: string; aba?: string }> = [
    {
      nome: "Briefing",
      feito: !!briefing.trim(),
      detalhe: briefing.trim() ? "Demanda registrada" : "Cole a demanda e gere o plano",
      aba: "briefing",
    },
    {
      nome: "Peças escritas",
      feito:
        plano.regua.length > 0 &&
        plano.regua.every((p) => p.canal === "tarefa" || p.corpo || p.modelo),
      detalhe: `${plano.regua.length} ${plano.regua.length === 1 ? "peça" : "peças"}`,
      aba: "regua",
    },
    {
      nome: "Link de aprovação",
      feito: !!revisao?.aprovaram,
      detalhe: revisao?.resumo ?? "Nenhum revisor",
    },
    {
      nome: "Aprovação da gestão",
      feito: ["aprovado", "publicado"].includes(status),
      detalhe: ["aprovado", "publicado"].includes(status) ? "Aprovado" : "Aguardando",
    },
    {
      nome: "Publicação",
      feito: publicado,
      detalhe: publicado ? "Campanhas criadas em rascunho" : "Depois da aprovação",
    },
    {
      nome: "Disparos agendados",
      feito: todosAgendados,
      detalhe: !publicado
        ? "Depois da publicação"
        : pendentes.length
          ? `${pendentes.length} a agendar`
          : "Conforme a régua",
    },
    {
      nome: "Resultados",
      feito: !!fim && fim < hoje && publicado,
      detalhe: fim && fim < hoje ? "Campanha encerrada" : "Ao longo e no fim da campanha",
      aba: "resultados",
    },
  ];
  const atual = etapas.findIndex((e) => !e.feito);

  return (
    <div className="space-y-8">
      <ol className="grid gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {etapas.map((e, i) => (
          <li key={e.nome}>
            <button
              type="button"
              disabled={!e.aba}
              onClick={() => e.aba && irPara(e.aba)}
              className={`h-full w-full rounded-lg border p-3 text-left text-sm transition-colors enabled:hover:border-primary/60 ${
                i === atual ? "border-primary bg-primary/5" : ""
              }`}
            >
              <span className="flex items-center gap-1.5 font-medium">
                {e.feito ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Circle
                    className={`h-4 w-4 ${i === atual ? "text-primary" : "text-muted-foreground"}`}
                  />
                )}
                {e.nome}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">{e.detalhe}</span>
            </button>
          </li>
        ))}
      </ol>

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <h2 className="font-semibold">Resumo</h2>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs uppercase text-muted-foreground">Campanha</dt>
              <dd className="font-medium">{nome}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase text-muted-foreground">Objetivo</dt>
              <dd className="whitespace-pre-line">{plano.objetivo || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase text-muted-foreground">Mensagem central</dt>
              <dd className="whitespace-pre-line">{plano.mensagem_central || "—"}</dd>
            </div>
            <div className="flex flex-wrap gap-x-8 gap-y-3">
              <div>
                <dt className="text-xs uppercase text-muted-foreground">Período</dt>
                <dd>{inicio || fim ? `${dm(inicio) || "?"} a ${dm(fim) || "?"}` : "A definir"}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase text-muted-foreground">Remetente</dt>
                <dd>
                  {plano.remetente_nome} &lt;{plano.remetente_email}&gt;
                </dd>
              </div>
            </div>
            <div>
              <dt className="mb-1 text-xs uppercase text-muted-foreground">Canais</dt>
              <dd className="flex flex-wrap gap-2">
                {conta("email") > 0 && <span>{conta("email")} e-mails</span>}
                {conta("whatsapp") > 0 && <span>· {conta("whatsapp")} WhatsApp</span>}
                {conta("tarefa") > 0 && <span>· {conta("tarefa")} tarefas</span>}
                {plano.nutricao && (
                  <span>· nutrição com {plano.nutricao.emails.length} e-mails</span>
                )}
                {plano.regua.length === 0 && (
                  <span className="text-muted-foreground">Nenhuma peça</span>
                )}
              </dd>
            </div>
          </dl>
        </div>
        <div className="space-y-4">
          <h2 className="font-semibold">Públicos</h2>
          <ul className="space-y-2 text-sm">
            {plano.publicos.map((p) => (
              <li key={p.chave} className="flex items-baseline justify-between gap-3 border-b pb-2">
                <span className="min-w-0">
                  <span className="font-medium">{p.nome}</span>
                  {p.justificativa && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {p.justificativa}
                    </span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {contagens?.[p.chave] !== undefined
                    ? `${contagens[p.chave].toLocaleString("pt-BR")} contatos`
                    : "…"}
                </span>
              </li>
            ))}
            {plano.publicos.length === 0 && (
              <li className="text-muted-foreground">Nenhum público. Crie na aba Públicos.</li>
            )}
          </ul>
          <h2 className="pt-2 font-semibold">Metas</h2>
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            {Object.entries(plano.metas).map(([k, v]) => (
              <div key={k} className="rounded-md border px-3 py-2">
                <dt className="text-xs capitalize text-muted-foreground">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Fluxograma da régua</h2>
        {fluxo.length === 0 ? (
          <p className="text-sm text-muted-foreground">Gere o plano ou adicione peças na Régua.</p>
        ) : (
          <ol className="space-y-0">
            {fluxo.map((p, i) => (
              <li
                key={`${p.chave}-${i}`}
                className="relative"
                style={{ paddingLeft: `${p.nivel * 2}rem` }}
              >
                {p.nivel > 0 && (
                  <span
                    aria-hidden
                    className="absolute top-0 h-1/2 border-b-2 border-l-2 border-border"
                    style={{ left: `${p.nivel * 2 - 1.25}rem`, width: "1rem" }}
                  />
                )}
                <button
                  type="button"
                  onClick={() => (p.canal === "nutricao" ? irPara("nutricao") : abrirPeca(p.chave))}
                  className="my-1 flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-card px-3 py-2 text-left text-sm hover:border-primary/60"
                >
                  <Selo canal={p.canal} />
                  <span className="font-mono text-xs text-muted-foreground">{p.chave}</span>
                  {p.data && (
                    <span className="tabular-nums text-xs text-muted-foreground">
                      {dm(p.data)} {p.hora}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate font-medium">{p.titulo}</span>
                  <span className="text-xs text-muted-foreground">→ {p.para}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Calendário</h2>
        <div className="grid gap-6 xl:grid-cols-2">
          {meses.map((m) => (
            <div key={m.mes} className="min-w-0">
              <p className="mb-2 text-sm font-medium capitalize">
                {MESES[Number(m.mes.slice(5, 7)) - 1]} de {m.mes.slice(0, 4)}
              </p>
              <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border text-xs">
                {["dom", "seg", "ter", "qua", "qui", "sex", "sáb"].map((d) => (
                  <div key={d} className="bg-muted px-1 py-1 text-center text-muted-foreground">
                    {d}
                  </div>
                ))}
                {m.semanas.flat().map((d) => (
                  <div
                    key={d.data}
                    title={d.feriado ?? undefined}
                    className={`min-h-[4.5rem] min-w-0 p-1 ${
                      !d.doMes
                        ? "bg-muted/40 text-muted-foreground/50"
                        : d.fimDeSemana || d.feriado
                          ? "bg-muted/60"
                          : d.dentroDoPeriodo && (inicio || fim)
                            ? "bg-primary/5"
                            : "bg-background"
                    } ${d.data === hoje ? "ring-1 ring-inset ring-primary" : ""}`}
                  >
                    <span className="block text-[11px] tabular-nums">
                      {Number(d.data.slice(8, 10))}
                      {d.feriado && d.doMes && <span className="ml-1 text-amber-600">feriado</span>}
                    </span>
                    {d.doMes &&
                      d.pecas.map((p) => {
                        const { Icone, cor } = CANAL[p.canal];
                        return (
                          <button
                            type="button"
                            key={p.chave}
                            onClick={() => abrirPeca(p.chave)}
                            title={p.assunto || p.titulo || p.objetivo_da_peca}
                            className={`mt-0.5 flex w-full items-center gap-1 truncate rounded border px-1 py-0.5 text-left text-[10px] ${cor}`}
                          >
                            <Icone className="h-2.5 w-2.5 shrink-0" />
                            <span className="truncate">
                              {p.hora} {p.chave}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <CalendarClock className="h-4 w-4" />
            Disparos
          </h2>
          {gestor && publicado && (
            <Button
              disabled={agendar.isPending || dirty || pendentes.length === 0}
              onClick={() => agendar.mutate()}
            >
              {agendar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Agendar disparos pela régua
            </Button>
          )}
        </div>
        {!publicado ? (
          <p className="text-sm text-muted-foreground">
            Depois de aprovado e publicado, os e-mails e mensagens de WhatsApp são agendados aqui no
            dia e hora de cada peça. Tarefas e nutrição saem pelas automações criadas na publicação.
          </p>
        ) : disparos.isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : disparos.error ? (
          <p className="text-sm text-destructive">{disparos.error.message}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3 font-medium">Peça</th>
                  <th className="py-2 pr-3 font-medium">Na régua</th>
                  <th className="py-2 pr-3 font-medium">Situação</th>
                  <th className="py-2 font-medium">Ao agendar</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((d) => (
                  <tr key={d.chave} className="border-t">
                    <td className="py-2 pr-3">
                      <span className="flex items-center gap-2">
                        <Selo canal={d.canal} />
                        <span className="font-mono text-xs">{d.chave}</span>
                      </span>
                    </td>
                    <td className="py-2 pr-3 tabular-nums">{quando(d.quando)}</td>
                    <td className="py-2 pr-3">
                      {d.status ? (STATUS_DISPARO[d.status] ?? d.status) : "—"}
                      {d.agendada_para && ["agendada", "scheduled"].includes(d.status ?? "") && (
                        <span className="block text-xs text-muted-foreground">
                          {quando(d.agendada_para)}
                        </span>
                      )}
                    </td>
                    <td
                      className={`py-2 text-xs ${
                        d.acao === "pular"
                          ? "text-muted-foreground"
                          : d.acao === "ok"
                            ? "text-emerald-600"
                            : ""
                      }`}
                    >
                      {d.motivo}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!gestor && pendentes.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">A gestão agenda os disparos.</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
