import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  FileCheck2,
  Flame,
  Snowflake,
  Sparkles,
  User as UserIcon,
} from "lucide-react";
import { listComercialDeals } from "@/lib/comercial.functions";
import { interpretarFiltroDoPipeline } from "@/lib/comercial-filtros.functions";
import { moeda } from "@/lib/comercial/metas";
import {
  chipsDoEstado,
  filtrarNegocios,
  filtrosVazios,
  removerChip,
  temFiltroEstruturado,
  type FiltrosPipeline,
} from "@/lib/comercial/filtros-pipeline";
import {
  interpretacaoVazia,
  parsearFiltroNatural,
  type ContextoFiltro,
} from "@/lib/comercial/filtros-pipeline-nl";
import { ChipsDosFiltros, FiltrosDoPipeline } from "@/components/comercial/filtros-pipeline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EtapasVisiveis, useEtapasOcultas } from "@/components/kanban/etapas-ocultas";
import { NovoNegocioButton } from "@/components/comercial/novo-negocio";
import { useAuth } from "@/lib/use-auth";

export const Route = createFileRoute("/_app/comercial-pipeline")({
  component: PipelinePage,
  head: () => ({ meta: [{ title: "Pipeline comercial | Grou Compass" }] }),
});

type Deal = {
  id: string;
  nome: string | null;
  amount: number | null;
  stage_id: string | null;
  executivo_user_id: string | null;
  temperatura: string | null;
  reuniao_em: string | null;
  ordem_compra_em: string | null;
  proposta_aceita_em: string | null;
  fonte: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  proximo_passo?: string | null;
  proximo_passo_em?: string | null;
  congelado_ate?: string | null;
  congelado_motivo?: string | null;
  companies?: { id: string; nome: string | null } | null;
};

type Stage = {
  id: string;
  pipeline_id: string;
  nome: string;
  slug: string;
  ordem: number;
  probabilidade: number;
  kind: string;
};

const STAGE_TONE: Record<string, string> = {
  won: "text-emerald-600 dark:text-emerald-400",
  lost: "text-muted-foreground",
};

const TEMP_TONE: Record<string, string> = {
  quente: "text-red-500",
  morno: "text-amber-500",
  frio: "text-sky-500",
};

/**
 * Kanban do funil comercial. A gestora pediu kanban em todas as áreas, e no
 * comercial ele é por pipeline, porque cada funil (novos negócios, cross sell,
 * up sell, indicação) tem jornada própria.
 */
function PipelinePage() {
  const fn = useServerFn(listComercialDeals);
  const fnFiltro = useServerFn(interpretarFiltroDoPipeline);
  const [pipelineId, setPipelineId] = useState<string | undefined>(undefined);
  const [executivo, setExecutivo] = useState<string>("todos");
  const [filtros, setFiltros] = useState<FiltrosPipeline>(filtrosVazios);
  // O funil sem as colunas de fechado esconde justamente a venda: quem procura
  // um negócio ganho no kanban não achava nada.
  const [mostrarFechados, setMostrarFechados] = useState(false);
  // Congelado = o cliente decide mais adiante: fora do funil até a data.
  const [mostrarCongelados, setMostrarCongelados] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: [
      "comercial-pipeline",
      pipelineId,
      executivo,
      mostrarFechados,
      filtros.criadoDe,
      filtros.criadoAte,
    ],
    queryFn: () =>
      fn({
        data: {
          ...(pipelineId ? { pipelineId } : {}),
          ...(executivo !== "todos" ? { executivoId: executivo } : {}),
          ...(mostrarFechados ? { somenteAbertos: false } : {}),
          ...(filtros.criadoDe ? { criadoDe: filtros.criadoDe } : {}),
          ...(filtros.criadoAte ? { criadoAte: filtros.criadoAte } : {}),
        },
      }),
    staleTime: 30_000,
  });

  const todasAsEtapas = ((data?.stages ?? []) as Stage[])
    .filter((s) => mostrarFechados || s.kind === "open")
    .sort((a, b) => a.ordem - b.ordem);
  const quadro = `comercial:${(data?.stages?.[0] as Stage | undefined)?.pipeline_id ?? pipelineId ?? "padrao"}`;
  const { ocultas: etapasOcultas } = useEtapasOcultas(quadro);
  const stages = todasAsEtapas.filter((s) => !etapasOcultas.has(s.id));
  const todosDeals = useMemo(() => (data?.deals ?? []) as Deal[], [data?.deals]);
  const congelados = todosDeals.filter((d) => !!d.congelado_ate);
  const deals = mostrarCongelados ? todosDeals : todosDeals.filter((d) => !d.congelado_ate);
  const visiveis = filtrarNegocios(deals, filtros);
  const somaVisivel = visiveis.reduce((a, d) => a + Number(d.amount ?? 0), 0);
  const comFiltro = temFiltroEstruturado(filtros);
  const nomeDe = new Map(
    (data?.profiles ?? []).map(
      (p: { id: string; full_name: string | null; email: string | null }) => [
        p.id,
        p.full_name || p.email || p.id,
      ],
    ),
  );
  // Responsável = executivo da reunião ou, sem ele, o dono do negócio (o
  // servidor já devolve assim). A lista guarda quem já apareceu, para não
  // encolher quando se filtra um executivo.
  const { user } = useAuth();
  const [vistos, setVistos] = useState<string[]>([]);
  useEffect(() => {
    const novos = ((data?.deals ?? []) as Deal[])
      .map((d) => d.executivo_user_id)
      .filter(Boolean) as string[];
    setVistos((v) => (novos.every((id) => v.includes(id)) ? v : [...new Set([...v, ...novos])]));
  }, [data?.deals]);
  const executivos = vistos
    .filter((id) => id !== user?.id)
    .sort((a, b) => String(nomeDe.get(a) ?? a).localeCompare(String(nomeDe.get(b) ?? b)));
  const executivoForaDaLista =
    executivo !== "todos" &&
    executivo !== "sem" &&
    executivo !== user?.id &&
    !executivos.includes(executivo);

  const pessoas = useMemo(
    () =>
      (
        (data?.profiles ?? []) as Array<{
          id: string;
          full_name: string | null;
          email: string | null;
        }>
      ).map((p) => ({ id: p.id, nome: p.full_name || p.email || p.id })),
    [data?.profiles],
  );
  const etapasContexto = useMemo(
    () =>
      ((data?.stages ?? []) as Stage[])
        .slice()
        .sort((a, b) => a.ordem - b.ordem)
        .map((s) => ({ id: s.id, nome: s.nome, kind: s.kind })),
    [data?.stages],
  );
  const fontes = useMemo(() => {
    const s = new Set<string>();
    for (const d of todosDeals) {
      const f = d.fonte?.trim();
      if (f) s.add(f);
    }
    return [...s].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [todosDeals]);
  const temperaturasExtras = useMemo(() => {
    const conhecidas = new Set(["quente", "morno", "frio"]);
    const s = new Set<string>();
    for (const d of todosDeals) {
      const t = d.temperatura?.trim();
      if (t && !conhecidas.has(t)) s.add(t);
    }
    return [...s].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [todosDeals]);
  const contextoFiltro: ContextoFiltro = {
    executivos: pessoas,
    etapas: etapasContexto,
    fontes,
    meuId: user?.id ?? null,
  };
  const chips = chipsDoEstado({
    filtros,
    executivoId: executivo,
    mostrarFechados,
    etapas: etapasContexto,
    nomeExecutivo: (id) => nomeDe.get(id) ?? pessoas.find((p) => p.id === id)?.nome ?? id,
  });

  function aplicarEstado(next: {
    filtros: FiltrosPipeline;
    executivoId: string;
    mostrarFechados: boolean;
  }) {
    setFiltros(next.filtros);
    setExecutivo(next.executivoId);
    setMostrarFechados(next.mostrarFechados);
  }

  function limparFiltros() {
    aplicarEstado({ filtros: filtrosVazios(), executivoId: "todos", mostrarFechados: false });
  }

  async function lerFrase(frase: string) {
    let lido;
    try {
      lido = await fnFiltro({
        data: {
          frase,
          executivos: pessoas,
          etapas: etapasContexto,
          fontes,
          meuId: user?.id ?? null,
        },
      });
    } catch {
      lido = { ...parsearFiltroNatural(frase, contextoFiltro), origem: "local" as const };
    }
    if (interpretacaoVazia(lido)) {
      return {
        ok: false,
        nota: "Não encontrei filtros nessa frase. Tente “quentes acima de 10 mil criados este mês”.",
      };
    }
    setFiltros(lido.filtros);
    if (lido.cabecalho.executivoId) setExecutivo(lido.cabecalho.executivoId);
    if (typeof lido.cabecalho.mostrarFechados === "boolean") {
      setMostrarFechados(lido.cabecalho.mostrarFechados);
    }
    const prefixo = lido.origem === "ia" ? "IA" : "Leitura local";
    return { ok: true, nota: lido.explicacao ? `${prefixo} · ${lido.explicacao}` : prefixo };
  }

  const stagesVisiveis = stages.filter(
    (s) => filtros.etapas.length === 0 || filtros.etapas.includes(s.id),
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border px-4 py-3 lg:px-6">
        <div>
          <h1 className="text-lg font-semibold">Pipeline comercial</h1>
          <p className="text-[12px] text-muted-foreground">
            {comFiltro ? (
              <>
                {visiveis.length} de {deals.length}{" "}
                {mostrarFechados ? "negócios" : "negócios abertos"} · {moeda(somaVisivel)}
              </>
            ) : (
              <>
                {deals.length} {mostrarFechados ? "negócios" : "negócios abertos"}
                {pipelineId === "todos" ? " nos funis comerciais" : " neste funil"}
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <NovoNegocioButton />
          <Select
            value={pipelineId ?? data?.pipelineId ?? ""}
            onValueChange={(v) => setPipelineId(v)}
          >
            <SelectTrigger className="h-8 w-52 text-xs">
              <SelectValue placeholder="Funil" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os funis comerciais</SelectItem>
              {(data?.pipelines ?? []).map((p: { id: string; nome: string }) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={executivo} onValueChange={setExecutivo}>
            <SelectTrigger className="h-8 w-44 text-xs">
              <UserIcon className="mr-1 h-3.5 w-3.5 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os executivos</SelectItem>
              {user?.id && <SelectItem value={user.id}>Só os meus</SelectItem>}
              <SelectItem value="sem">Sem responsável</SelectItem>
              {executivos.map((id) => (
                <SelectItem key={id} value={id}>
                  {nomeDe.get(id) ?? id}
                </SelectItem>
              ))}
              {executivoForaDaLista && (
                <SelectItem value={executivo}>{nomeDe.get(executivo) ?? executivo}</SelectItem>
              )}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant={mostrarFechados ? "default" : "outline"}
            className="h-8 text-xs"
            onClick={() => setMostrarFechados((v) => !v)}
          >
            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
            {mostrarFechados ? "Ocultar fechados" : "Mostrar fechados"}
          </Button>
          {congelados.length > 0 && (
            <Button
              size="sm"
              variant={mostrarCongelados ? "default" : "outline"}
              className="h-8 text-xs"
              onClick={() => setMostrarCongelados((v) => !v)}
            >
              <Snowflake className="mr-1 h-3.5 w-3.5" />
              {mostrarCongelados ? "Ocultar congelados" : `Congelados (${congelados.length})`}
            </Button>
          )}
          <FiltrosDoPipeline
            filtros={filtros}
            onFiltros={setFiltros}
            onMostrarFechados={setMostrarFechados}
            etapas={etapasContexto}
            fontes={fontes}
            temperaturasExtras={temperaturasExtras}
            quantidade={chips.length}
            resumo={`${visiveis.length} ${visiveis.length === 1 ? "negócio" : "negócios"} · ${moeda(somaVisivel)}`}
            onFrase={lerFrase}
            onLimpar={limparFiltros}
          />
          <EtapasVisiveis
            quadro={quadro}
            etapas={todasAsEtapas.map((s) => ({ id: s.id, nome: s.nome }))}
            contagem={(id) => visiveis.filter((d) => d.stage_id === id).length}
          />
        </div>
      </header>

      <ChipsDosFiltros
        chips={chips}
        onRemover={(id) =>
          aplicarEstado(removerChip({ filtros, executivoId: executivo, mostrarFechados }, id))
        }
        onLimpar={limparFiltros}
      />

      {isLoading ? (
        <p className="p-6 text-[13px] text-muted-foreground">Carregando…</p>
      ) : stages.length === 0 ? (
        <p className="p-6 text-[13px] text-muted-foreground">
          Esse funil ainda não tem etapas configuradas.
        </p>
      ) : stagesVisiveis.length === 0 ? (
        <p className="p-6 text-[13px] text-muted-foreground">
          Nenhuma etapa visível com esses filtros.{" "}
          <button type="button" className="text-primary hover:underline" onClick={limparFiltros}>
            Limpar filtros
          </button>
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-4 lg:p-6">
          {stagesVisiveis.map((s) => {
            const daEtapa = visiveis.filter((d) => d.stage_id === s.id);
            const total = daEtapa.reduce((a, d) => a + Number(d.amount ?? 0), 0);
            return (
              <div key={s.id} className="flex w-[260px] shrink-0 flex-col">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <p
                    className={`truncate text-[12px] font-semibold ${STAGE_TONE[s.kind] ?? ""}`}
                    title={s.nome}
                  >
                    {s.nome}
                  </p>
                  {/* Em ganho e perda a probabilidade não diz nada: já aconteceu. */}
                  {s.kind === "open" && (
                    <Badge variant="outline" className="text-[9px]">
                      {s.probabilidade}%
                    </Badge>
                  )}
                </div>
                <p className="mb-2 text-[11px] text-muted-foreground">
                  {daEtapa.length} · {moeda(total)}
                </p>
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                  {daEtapa.length === 0 && (
                    <p className="rounded-md border border-dashed border-border p-3 text-center text-[11px] text-muted-foreground">
                      vazio
                    </p>
                  )}
                  {daEtapa.map((d) => (
                    <Link
                      key={d.id}
                      to="/negocio/$id"
                      params={{ id: d.id }}
                      className="surface-panel block space-y-1 p-2.5 transition-colors hover:border-primary/50"
                    >
                      <p className="truncate text-[12px] font-medium" title={d.nome ?? ""}>
                        {d.nome || "Sem nome"}
                      </p>
                      {d.companies?.nome && (
                        <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                          <Building2 className="h-3 w-3 shrink-0" />
                          {d.companies.nome}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-muted-foreground">
                        {Number(d.amount ?? 0) > 0 && (
                          <span className="font-semibold text-foreground">
                            {moeda(Number(d.amount))}
                          </span>
                        )}
                        {d.temperatura && (
                          <span
                            className={`inline-flex items-center gap-0.5 ${TEMP_TONE[d.temperatura] ?? ""}`}
                          >
                            <Flame className="h-3 w-3" />
                            {d.temperatura}
                          </span>
                        )}
                        {d.reuniao_em && (
                          <span className="inline-flex items-center gap-0.5">
                            <CalendarDays className="h-3 w-3" />
                            {format(new Date(d.reuniao_em), "dd/MM", { locale: ptBR })}
                          </span>
                        )}
                        {/* O card que veio da carteira precisa se identificar:
                            o executivo não pediu por ele, ele chegou. */}
                        {d.fonte === "Sinalização do CS" && (
                          <span className="inline-flex items-center gap-0.5 text-violet-600 dark:text-violet-400">
                            <Sparkles className="h-3 w-3" />
                            do CS
                          </span>
                        )}
                        {d.congelado_ate && (
                          <span
                            className="inline-flex items-center gap-0.5 text-sky-600 dark:text-sky-400"
                            title={d.congelado_motivo ?? undefined}
                          >
                            <Snowflake className="h-3 w-3" />
                            congelado até{" "}
                            {format(new Date(`${d.congelado_ate}T12:00:00`), "dd/MM/yy")}
                          </span>
                        )}
                        {d.ordem_compra_em && (
                          <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                            <FileCheck2 className="h-3 w-3" />
                            OC
                          </span>
                        )}
                      </div>
                      {d.executivo_user_id && (
                        <p className="truncate text-[10px] text-muted-foreground">
                          {nomeDe.get(d.executivo_user_id)}
                        </p>
                      )}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <footer className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground lg:px-6">
        Clique no card para trabalhar o negócio. Venda só entra como ganha com a ordem de compra
        registrada.{" "}
        <Link to="/comercial" className="text-primary hover:underline">
          Ver funil e metas
        </Link>
      </footer>
    </div>
  );
}
