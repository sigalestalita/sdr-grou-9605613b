import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { listarRodadasDaSinaleira } from "@/lib/cs-sinaleira-runs.functions";
import { PainelDaSinaleira } from "@/components/cs/painel-sinaleira";
import {
  CORES_DA_RODADA,
  STATUS_LABEL,
  rodadaEmAndamento,
  textoDaPendencia,
  textoDoSync,
  type CorDaRodada,
  type SinaleiraRun,
  type StatusDaRodada,
} from "@/lib/cs/sinaleira-runs";

export const Route = createFileRoute("/_app/cs-sinaleira")({
  validateSearch: (s: Record<string, unknown>): { aba?: "rodadas" } =>
    s.aba === "rodadas" ? { aba: "rodadas" } : {},
  component: SinaleiraPage,
  head: () => ({
    meta: [
      { title: "Sinaleira PDA | Grou Compass" },
      {
        name: "description",
        content:
          "Acompanhamento das rodadas da Sinaleira PDA: progresso ao vivo, cores, pendências e planilha publicada.",
      },
      { property: "og:title", content: "Sinaleira PDA | Grou Compass" },
      {
        property: "og:description",
        content: "Progresso e histórico das rodadas da Sinaleira PDA no Compass.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const POLL_MS = 12_000;

const STATUS_CLASS: Record<StatusDaRodada, string> = {
  coletando: "border-transparent bg-blue-600 text-white",
  planejando: "border-transparent bg-violet-600 text-white",
  publicando: "border-transparent bg-amber-500 text-white",
  sincronizando: "border-transparent bg-sky-600 text-white",
  concluida: "border-transparent bg-emerald-600 text-white",
  erro: "border-transparent bg-red-600 text-white",
};

const COR_UI: Record<CorDaRodada, { label: string; cls: string }> = {
  azul: { label: "Azul — Ilimitado", cls: "bg-blue-600" },
  verde: { label: "Verde", cls: "bg-emerald-500" },
  amarelo: { label: "Amarelo", cls: "bg-amber-400" },
  vermelho: { label: "Vermelho", cls: "bg-red-500" },
  preto: { label: "Preto", cls: "bg-zinc-700" },
  nd: { label: "N/D", cls: "bg-muted-foreground/40" },
};

function dia(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function quando(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function duracao(run: SinaleiraRun, agora = Date.now()): string {
  const ini = new Date(run.started_at).getTime();
  if (Number.isNaN(ini)) return "—";
  const fim = rodadaEmAndamento(run.status)
    ? agora
    : new Date(run.finished_at ?? run.updated_at).getTime();
  const min = Math.max(0, Math.round((fim - ini) / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto ? `${h} h ${resto} min` : `${h} h`;
}

function cobertura(run: SinaleiraRun): string {
  const bases =
    run.bases_total > 0
      ? `${run.bases_coletadas}/${run.bases_total} bases`
      : `${run.bases_coletadas} bases`;
  return `${bases} · ${run.contas_total.toLocaleString("pt-BR")} contas`;
}

function resumoCores(run: SinaleiraRun): string {
  const partes = CORES_DA_RODADA.filter((k) => (run.cores[k] ?? 0) > 0).map(
    (k) => `${run.cores[k]} ${COR_UI[k].label.split(" ")[0].toLowerCase()}`,
  );
  return partes.length ? partes.join(" · ") : "—";
}

function StatusBadge({ status }: { status: string }) {
  const key = (STATUS_LABEL as Record<string, string>)[status] ? (status as StatusDaRodada) : null;
  return (
    <Badge className={key ? STATUS_CLASS[key] : "border-transparent bg-muted text-foreground"}>
      {key ? STATUS_LABEL[key] : status}
    </Badge>
  );
}

function LinkDaPlanilha({ run }: { run: SinaleiraRun }) {
  if (!run.sheet_url || !/^https?:\/\//i.test(run.sheet_url)) {
    return <span className="text-muted-foreground">{run.sheet_tab_name || "—"}</span>;
  }
  return (
    <a
      href={run.sheet_url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
    >
      {run.sheet_tab_name || "Abrir planilha"}
      <ExternalLink className="h-3 w-3" />
    </a>
  );
}

/*
 * Sinaleira PDA (menu CS): aba "Sinaleira" é o painel de créditos que antes
 * ficava em sinaleira.grougp.com (components/cs/painel-sinaleira.tsx); aba
 * "Rodadas do robô" é o acompanhamento de cada rodada.
 */
function SinaleiraPage() {
  const { aba } = Route.useSearch();
  const navigate = Route.useNavigate();
  const atual = aba ?? "sinaleira";
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 lg:p-6">
      <nav className="flex gap-1 border-b">
        {(
          [
            ["sinaleira", "Sinaleira"],
            ["rodadas", "Rodadas do robô"],
          ] as const
        ).map(([v, rotulo]) => (
          <button
            key={v}
            type="button"
            onClick={() => navigate({ search: v === "rodadas" ? { aba: "rodadas" } : {} })}
            className={`-mb-px border-b-2 px-3 py-2 text-[13px] font-medium ${
              atual === v
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {rotulo}
          </button>
        ))}
      </nav>
      {atual === "sinaleira" ? <PainelDaSinaleira /> : <RodadasDaSinaleira />}
    </div>
  );
}

function RodadasDaSinaleira() {
  const listFn = useServerFn(listarRodadasDaSinaleira);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["sinaleira-runs"],
    queryFn: () => listFn(),
    refetchInterval: (query) => {
      const latest = query.state.data?.runs?.[0];
      return latest && rodadaEmAndamento(latest.status) ? POLL_MS : false;
    },
  });

  const runs = data?.runs ?? [];
  const latest = runs[0] ?? null;
  const ativa = latest != null && rodadaEmAndamento(latest.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Rodadas do robô</h1>
          <p className="text-xs text-muted-foreground">
            Progresso de cada rodada do robô, o resumo publicado e o histórico. Azul é ilimitado
            (Sicredi).
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          Atualizar
        </Button>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-sm text-muted-foreground">Carregando rodadas…</div>
      ) : error ? (
        <Card className="p-4 text-sm text-red-600">
          {error instanceof Error ? error.message : "Não foi possível carregar as rodadas."}
        </Card>
      ) : !latest ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Nenhuma rodada registrada ainda. O robô da Sinaleira PDA avisa o Compass a cada etapa.
        </Card>
      ) : (
        <>
          {ativa && (
            <Card className="space-y-3 border-blue-500/40 bg-blue-500/5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StatusBadge status={latest.status} />
                  <span className="text-sm font-medium">
                    Rodada de {dia(latest.data_rodada)} em andamento
                  </span>
                </div>
                <span className="text-xs text-muted-foreground">
                  Atualiza sozinha a cada 12 segundos · {latest.progresso_pct}%
                </span>
              </div>
              <Progress value={latest.progresso_pct} />
              <p className="text-sm text-muted-foreground">
                {latest.etapa_atual || "Aguardando a próxima etapa."} · {cobertura(latest)}
              </p>
            </Card>
          )}

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Card className="p-4">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                Última rodada
              </p>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-2xl font-semibold">{dia(latest.data_rodada)}</span>
                <StatusBadge status={latest.status} />
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {latest.etapa_atual || STATUS_LABEL[latest.status]} · {duracao(latest)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Cobertura</p>
              <div className="mt-2 text-2xl font-semibold">
                {latest.bases_total > 0
                  ? `${latest.bases_coletadas}/${latest.bases_total}`
                  : latest.bases_coletadas}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                bases · {latest.contas_total.toLocaleString("pt-BR")} contas
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                Sincronização Compass
              </p>
              <div className="mt-2 text-sm font-medium">
                {textoDoSync(latest.sync_compass_status)}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {latest.finished_at
                  ? `Encerrada ${quando(latest.finished_at)}`
                  : `Início ${quando(latest.started_at)}`}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Planilha</p>
              <div className="mt-2 text-sm font-medium">
                <LinkDaPlanilha run={latest} />
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {latest.pendencias.length.toLocaleString("pt-BR")} pendência
                {latest.pendencias.length === 1 ? "" : "s"}
              </p>
            </Card>
          </div>

          <Card className="p-4">
            <h2 className="mb-3 text-sm font-semibold">Cores da rodada</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {CORES_DA_RODADA.map((k) => (
                <div key={k} className="rounded-md border border-border px-3 py-2">
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span className={`h-2 w-2 rounded-full ${COR_UI[k].cls}`} />
                    {COR_UI[k].label}
                  </div>
                  <div className="mt-1 text-lg font-semibold">
                    {(latest.cores[k] ?? 0).toLocaleString("pt-BR")}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {(latest.pendencias.length > 0 || (latest.status === "erro" && latest.error_message)) && (
            <Card className="p-4">
              <h2 className="mb-2 text-sm font-semibold">Pendências</h2>
              {latest.status === "erro" && latest.error_message && (
                <p className="mb-2 text-sm text-red-600">{latest.error_message}</p>
              )}
              {latest.pendencias.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhuma pendência listada.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {latest.pendencias.slice(0, 12).map((p, i) => (
                    <li key={i} className="text-muted-foreground">
                      {textoDaPendencia(p)}
                    </li>
                  ))}
                  {latest.pendencias.length > 12 && (
                    <li className="text-xs text-muted-foreground">
                      e mais {latest.pendencias.length - 12}
                    </li>
                  )}
                </ul>
              )}
            </Card>
          )}

          <Card className="overflow-hidden">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold">Histórico</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="px-4 py-2 font-medium">Data</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 font-medium">Cobertura</th>
                    <th className="px-4 py-2 font-medium">Cores</th>
                    <th className="px-4 py-2 font-medium">Compass</th>
                    <th className="px-4 py-2 font-medium">Duração</th>
                    <th className="px-4 py-2 font-medium">Planilha</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr key={run.run_id} className="border-b border-border last:border-0">
                      <td className="whitespace-nowrap px-4 py-2 font-medium">
                        {dia(run.data_rodada)}
                      </td>
                      <td className="px-4 py-2">
                        <StatusBadge status={run.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">
                        {cobertura(run)}
                      </td>
                      <td className="px-4 py-2 text-muted-foreground">{resumoCores(run)}</td>
                      <td className="max-w-[16rem] truncate px-4 py-2 text-muted-foreground">
                        {textoDoSync(run.sync_compass_status)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">
                        {duracao(run)}
                      </td>
                      <td className="px-4 py-2">
                        <LinkDaPlanilha run={run} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
