import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Info,
  Lightbulb,
  Loader2,
  OctagonAlert,
} from "lucide-react";
import { cronogramaDeEmails } from "@/lib/email-cronograma.functions";
import { LIMITES, semanasDoMes, type Disparo } from "@/lib/email-marketing/cronograma";
import { FERIADOS_NACIONAIS } from "@/lib/cs/agenda-tarefas";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_app/email-marketing/cronograma")({
  component: CronogramaPage,
  head: () => ({ meta: [{ title: "Cronograma de e-mails | Grou Compass" }] }),
});

/*
 * Cronograma dos disparos de e-mail: calendário (cada item é um disparo),
 * quantas vezes cada base recebeu, quantos disparos cada contato recebeu,
 * semana a semana e dicas para não cansar a base.
 */

const SITUACAO: Record<string, { rotulo: string; tom: string }> = {
  enviada: {
    rotulo: "Enviado",
    tom: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200",
  },
  enviando: {
    rotulo: "Enviando",
    tom: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200",
  },
  pausada: {
    rotulo: "Pausado",
    tom: "border-orange-500/40 bg-orange-500/10 text-orange-800 dark:text-orange-200",
  },
  agendada: {
    rotulo: "Agendado",
    tom: "border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200",
  },
  planejada: {
    rotulo: "Planejado no gerador",
    tom: "border-dashed border-violet-500/50 bg-violet-500/5 text-violet-800 dark:text-violet-200",
  },
  automacao: {
    rotulo: "Automação",
    tom: "border-slate-400/50 bg-slate-500/10 text-slate-700 dark:text-slate-200",
  },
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
const n = (x: number) => x.toLocaleString("pt-BR");
const pct = (a: number, b: number) =>
  b > 0 ? `${(Math.round((a / b) * 1000) / 10).toLocaleString("pt-BR")}%` : "—";
const dm = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "—");

function LinkDoDisparo({
  d,
  children,
  className,
}: {
  d: Disparo;
  children: React.ReactNode;
  className: string;
}) {
  if (d.link.tipo === "plano")
    return (
      <Link
        to="/marketing/gerador/$id"
        params={{ id: d.link.id }}
        className={className}
        title={d.nome}
      >
        {children}
      </Link>
    );
  if (d.link.tipo === "automacao")
    return (
      <Link to="/automacoes" className={className} title={d.nome}>
        {children}
      </Link>
    );
  return (
    <Link
      to="/email-marketing/campanha/$id"
      params={{ id: d.link.id }}
      className={className}
      title={d.nome}
    >
      {children}
    </Link>
  );
}

function Numero({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{valor}</p>
      {detalhe && <p className="text-xs text-muted-foreground">{detalhe}</p>}
    </div>
  );
}

function Faixas({
  titulo,
  f,
}: {
  titulo: string;
  f: {
    contatos: number;
    faixas: Record<"um" | "dois" | "tres" | "quatroMais", number>;
    semAbrir: number;
  };
}) {
  const linhas = [
    { rotulo: "1 disparo", v: f.faixas.um, alerta: false },
    { rotulo: "2 disparos", v: f.faixas.dois, alerta: false },
    { rotulo: "3 disparos", v: f.faixas.tres, alerta: true },
    { rotulo: "4 ou mais", v: f.faixas.quatroMais, alerta: true },
  ];
  const max = Math.max(...linhas.map((l) => l.v), 1);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">
        {titulo}{" "}
        <span className="font-normal text-muted-foreground">· {n(f.contatos)} contatos</span>
      </p>
      {linhas.map((l) => (
        <div key={l.rotulo} className="flex items-center gap-3 text-sm">
          <span className="w-24 shrink-0 text-muted-foreground">{l.rotulo}</span>
          <div className="h-3 min-w-0 flex-1 rounded bg-muted">
            <div
              className={`h-3 rounded ${l.alerta ? "bg-amber-500" : "bg-primary/70"}`}
              style={{ width: `${(l.v / max) * 100}%` }}
            />
          </div>
          <span className="w-16 shrink-0 text-right tabular-nums">{n(l.v)}</span>
        </div>
      ))}
      {f.semAbrir > 0 && (
        <p className="text-xs text-muted-foreground">
          {n(f.semAbrir)} receberam 3+ disparos sem abrir nenhum.
        </p>
      )}
    </div>
  );
}

function CronogramaPage() {
  const ver = useServerFn(cronogramaDeEmails);
  const { data, isLoading, error } = useQuery({
    queryKey: ["email-mkt", "cronograma"],
    queryFn: () => ver(),
    staleTime: 5 * 60_000,
  });
  const [mes, setMes] = useState<string | null>(null);
  const mesAtual = mes ?? (data?.hoje ?? new Date().toISOString()).slice(0, 7);
  const semanas = useMemo(() => semanasDoMes(mesAtual), [mesAtual]);
  const porDia = useMemo(() => {
    const m = new Map<string, Disparo[]>();
    for (const d of data?.disparos ?? []) m.set(d.dia, [...(m.get(d.dia) ?? []), d]);
    return m;
  }, [data]);
  const mudarMes = (delta: number) => {
    const d = new Date(`${mesAtual}-15T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + delta);
    setMes(d.toISOString().slice(0, 7));
  };

  if (isLoading)
    return (
      <p className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Montando o cronograma…
      </p>
    );
  if (error) return <p className="p-6 text-sm text-destructive">{error.message}</p>;
  if (!data) return null;
  const r = data.resumo30;
  const proximos = data.disparos.filter(
    (d) => (d.situacao === "agendada" || d.situacao === "planejada") && d.dia >= data.hoje,
  );
  const noMes = data.disparos.filter((d) => d.dia.startsWith(mesAtual)).length;

  return (
    <main className="mx-auto max-w-7xl space-y-8 p-4 sm:p-6">
      <section className="space-y-3">
        <h2 className="font-semibold">Últimos 30 dias</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Numero rotulo="Disparos feitos" valor={n(r.disparos)} />
          <Numero
            rotulo="Contatos impactados"
            valor={n(r.contatos)}
            detalhe={`${n(r.enviados)} e-mails`}
          />
          <Numero
            rotulo="Disparos por contato"
            valor={
              r.contatos
                ? (r.enviados / r.contatos).toLocaleString("pt-BR", { maximumFractionDigits: 1 })
                : "—"
            }
            detalhe="média"
          />
          <Numero rotulo="Abertura" valor={pct(r.aberturas, r.enviados)} />
          <Numero rotulo="Clique" valor={pct(r.cliques, r.enviados)} />
          <Numero
            rotulo="Descadastro"
            valor={pct(r.descadastros, r.enviados)}
            detalhe={r.falhas ? `${pct(r.falhas, r.enviados + r.falhas)} de falhas` : undefined}
          />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <Lightbulb className="h-4 w-4" /> Dicas para não cansar a base
        </h2>
        {data.dicas.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nada fora do ritmo agora. Referência: até {LIMITES.porSemanaPorContato} disparos por
            contato por semana e 3 a 4 dias entre disparos para a mesma base.
          </p>
        ) : (
          <ul className="grid gap-2 lg:grid-cols-2">
            {data.dicas.map((d, i) => {
              const Icone =
                d.nivel === "alerta" ? OctagonAlert : d.nivel === "atencao" ? AlertTriangle : Info;
              return (
                <li
                  key={i}
                  className={`flex gap-3 rounded-lg border p-3 text-sm ${
                    d.nivel === "alerta"
                      ? "border-red-500/40 bg-red-500/5"
                      : d.nivel === "atencao"
                        ? "border-amber-500/40 bg-amber-500/5"
                        : ""
                  }`}
                >
                  <Icone
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      d.nivel === "alerta"
                        ? "text-red-600"
                        : d.nivel === "atencao"
                          ? "text-amber-600"
                          : "text-muted-foreground"
                    }`}
                  />
                  <span>
                    <span className="font-medium">{d.titulo}</span>
                    <span className="block text-muted-foreground">{d.texto}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">
            Calendário de disparos
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              {n(noMes)} {noMes === 1 ? "disparo" : "disparos"} no mês
            </span>
          </h2>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Mês anterior"
              onClick={() => mudarMes(-1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="w-36 text-center text-sm font-medium capitalize">
              {MESES[Number(mesAtual.slice(5, 7)) - 1]} de {mesAtual.slice(0, 4)}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Próximo mês"
              onClick={() => mudarMes(1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            {mes && (
              <Button variant="ghost" size="sm" onClick={() => setMes(null)}>
                Hoje
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {Object.entries(SITUACAO).map(([k, s]) => (
            <span key={k} className={`rounded border px-2 py-0.5 ${s.tom}`}>
              {s.rotulo}
            </span>
          ))}
        </div>
        <div className="overflow-x-auto">
          <div className="grid min-w-[720px] grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border text-xs">
            {["dom", "seg", "ter", "qua", "qui", "sex", "sáb"].map((d) => (
              <div key={d} className="bg-muted px-2 py-1 text-center text-muted-foreground">
                {d}
              </div>
            ))}
            {semanas.flat().map((dia) => {
              const doMes = dia.startsWith(mesAtual);
              const lista = porDia.get(dia) ?? [];
              const feriado = FERIADOS_NACIONAIS.find((f) => f.data === dia)?.nome;
              const dow = new Date(`${dia}T12:00:00Z`).getUTCDay();
              return (
                <div
                  key={dia}
                  title={feriado}
                  className={`min-h-[6.5rem] min-w-0 p-1.5 ${
                    !doMes
                      ? "bg-muted/40 text-muted-foreground/60"
                      : dow === 0 || dow === 6 || feriado
                        ? "bg-muted/60"
                        : "bg-background"
                  } ${dia === data.hoje ? "ring-2 ring-inset ring-primary" : ""}`}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <span className="tabular-nums">{Number(dia.slice(8, 10))}</span>
                    {lista.length >= LIMITES.campanhasNoDia && doMes && (
                      <span className="rounded bg-amber-500/15 px-1 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                        {lista.length} disparos
                      </span>
                    )}
                    {feriado && doMes && (
                      <span className="text-[10px] text-amber-600">feriado</span>
                    )}
                  </div>
                  {doMes &&
                    lista.map((d) => (
                      <LinkDoDisparo
                        key={d.id}
                        d={d}
                        className={`mb-0.5 block truncate rounded border px-1 py-0.5 text-[11px] ${SITUACAO[d.situacao]?.tom ?? ""}`}
                      >
                        {d.hora ? `${d.hora} ` : ""}
                        {d.nome}
                      </LinkDoDisparo>
                    ))}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Quantas vezes cada base recebeu (30 dias)</h2>
        {data.bases.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhum disparo com base nos últimos 30 dias.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3 font-medium">Base</th>
                  <th className="py-2 pr-3 text-right font-medium">Disparos</th>
                  <th className="py-2 pr-3 font-medium">Último</th>
                  <th className="py-2 pr-3 font-medium">Próximo</th>
                  <th className="py-2 pr-3 text-right font-medium">Previstos</th>
                  <th className="py-2 text-right font-medium">Menor intervalo</th>
                </tr>
              </thead>
              <tbody>
                {data.bases.map((b) => (
                  <tr key={b.id} className="border-t">
                    <td className="max-w-[22rem] truncate py-2 pr-3" title={b.nome}>
                      {b.nome}
                    </td>
                    <td
                      className={`py-2 pr-3 text-right tabular-nums ${b.disparos >= 4 ? "font-semibold text-amber-600" : ""}`}
                    >
                      {b.disparos}
                    </td>
                    <td className="py-2 pr-3 tabular-nums">{dm(b.ultimo)}</td>
                    <td className="py-2 pr-3 tabular-nums">{dm(b.proximo)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{b.previstos || "—"}</td>
                    <td
                      className={`py-2 text-right tabular-nums ${
                        b.menorIntervalo !== null && b.menorIntervalo < 3
                          ? "font-semibold text-amber-600"
                          : ""
                      }`}
                    >
                      {b.menorIntervalo === null
                        ? "—"
                        : `${b.menorIntervalo} ${b.menorIntervalo === 1 ? "dia" : "dias"}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Disparos recebidos por contato</h2>
        <div className="grid gap-8 lg:grid-cols-2">
          <Faixas titulo="Últimos 7 dias" f={data.frequencia7} />
          <Faixas titulo="Últimos 30 dias" f={data.frequencia30} />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Próximos disparos</h2>
        {proximos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nada agendado nem planejado no gerador.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3 font-medium">Quando</th>
                  <th className="py-2 pr-3 font-medium">Disparo</th>
                  <th className="py-2 pr-3 font-medium">Base</th>
                  <th className="py-2 pr-3 text-right font-medium">Público</th>
                  <th className="py-2 text-right font-medium">Já recebeu nos últimos 7 dias</th>
                </tr>
              </thead>
              <tbody>
                {proximos.map((d) => (
                  <tr key={d.id} className="border-t">
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">
                      {dm(d.dia)} {d.hora}
                    </td>
                    <td className="max-w-[20rem] py-2 pr-3">
                      <LinkDoDisparo d={d} className="block truncate hover:underline">
                        {d.nome}
                      </LinkDoDisparo>
                      <span
                        className={`mt-0.5 inline-block rounded border px-1.5 text-[10px] ${SITUACAO[d.situacao]?.tom ?? ""}`}
                      >
                        {SITUACAO[d.situacao]?.rotulo ?? d.situacao}
                      </span>
                    </td>
                    <td
                      className="max-w-[16rem] truncate py-2 pr-3 text-muted-foreground"
                      title={d.base?.nome}
                    >
                      {d.base?.nome ?? "—"}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {d.publico === null ? "—" : n(d.publico)}
                    </td>
                    <td
                      className={`py-2 text-right tabular-nums ${
                        d.publico &&
                        d.recentes !== null &&
                        d.recentes / d.publico >= LIMITES.recenteAtencao
                          ? "font-semibold text-amber-600"
                          : ""
                      }`}
                    >
                      {d.publico && d.recentes !== null
                        ? `${n(d.recentes)} (${pct(d.recentes, d.publico)})`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted-foreground">
              Público e repetição calculados para os próximos 21 dias (até 10 disparos).
            </p>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Semana a semana</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-3 font-medium">Semana</th>
                <th className="py-2 pr-3 text-right font-medium">Disparos</th>
                <th className="py-2 pr-3 text-right font-medium">Contatos</th>
                <th className="py-2 pr-3 text-right font-medium">Abertura</th>
                <th className="py-2 pr-3 text-right font-medium">Clique</th>
                <th className="py-2 text-right font-medium">Descadastro</th>
              </tr>
            </thead>
            <tbody>
              {data.semanas.map((s) => (
                <tr key={s.inicio} className="border-t">
                  <td className="py-2 pr-3 tabular-nums">
                    {dm(s.inicio)} a {dm(s.fim)}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">{s.disparos}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{n(s.contatos)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {pct(s.aberturas, s.enviados)}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {pct(s.cliques, s.enviados)}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {pct(s.descadastros, s.enviados)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
