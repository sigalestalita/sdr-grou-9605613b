import { Link, createFileRoute } from "@tanstack/react-router";
import { MultiSelectPessoas } from "@/components/crm/multi-select-pessoas";
import { useOpcoesAcumuladas } from "@/components/crm/use-opcoes-acumuladas";
import { chaveDaSelecao } from "@/lib/filtro-multiplo";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, BarChart3, Users } from "lucide-react";
import { SeletorPeriodoAnalise } from "@/components/comercial/seletor-periodo-analise";
import { getComercialAnalise } from "@/lib/comercial.functions";
import { moeda } from "@/lib/comercial/metas";
import type { Fatia } from "@/lib/comercial/analise";
import {
  subtituloDaSerie,
  tituloDaSerie,
  type PeriodoAnalise,
} from "@/lib/comercial/periodo-analise";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_app/comercial-analise")({
  component: AnalisePage,
  head: () => ({
    meta: [
      { title: "Análise comercial | Grou Compass" },
      {
        name: "description",
        content: "Evolução das vendas, conversão do funil, origem, perdas e ranking do time.",
      },
    ],
  }),
});

/* Uma cor por gráfico, porque toda série aqui é de magnitude. Identidade só
   aparece nas cores de estado (ganho e perda), que vêm sempre com rótulo. */
const HUE = "var(--chart-comercial, #4f7fe8)";
const HUE_PERDA = "var(--chart-perda, #d9636b)";

const moedaCurta = (v: number) =>
  v >= 1_000_000
    ? `${(v / 1_000_000).toFixed(1).replace(".", ",")}M`
    : v >= 1000
      ? `${Math.round(v / 1000)}k`
      : String(Math.round(v));

/**
 * Análise comercial. Cada bloco responde a uma pergunta que a gestora fez no
 * briefing: como estamos evoluindo, onde o funil trava, de onde vem a venda,
 * por que perdemos e como o time se compara.
 */
function AnalisePage() {
  const fn = useServerFn(getComercialAnalise);
  const [periodo, setPeriodo] = useState<PeriodoAnalise>({ tipo: "meses", meses: 12 });
  const [pipeline, setPipeline] = useState("todos");
  // Vários executivos de uma vez; vazio = todo o time.
  const [executivos, setExecutivos] = useState<string[]>([]);

  const q = useQuery({
    queryKey: [
      "comercial-analise",
      periodo.tipo === "meses" ? `m${periodo.meses}` : `${periodo.de}:${periodo.ate}`,
      pipeline,
      chaveDaSelecao(executivos),
    ],
    queryFn: () =>
      fn({
        data: {
          ...(periodo.tipo === "meses"
            ? { meses: periodo.meses }
            : { de: periodo.de, ate: periodo.ate }),
          ...(pipeline !== "todos" ? { pipelineId: pipeline } : {}),
          ...(executivos.length > 0 ? { executivoIds: executivos } : {}),
        },
      }),
    staleTime: 5 * 60_000,
  });
  const d = q.data;
  // O servidor devolve só quem está no recorte; a lista guarda quem já apareceu.
  const opcoesExecutivos = useOpcoesAcumuladas(d?.executivos);

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 p-4 lg:p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <BarChart3 className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
            Análise comercial
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] text-muted-foreground">
            Como as vendas evoluem, onde o funil trava, de onde vem o que fecha e por que a gente
            perde.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {d?.isManager && (
            <MultiSelectPessoas
              className="w-44"
              aria-label="Executivo"
              todos="Todo o time"
              plural="executivos"
              buscar="Buscar executivo…"
              icone={<Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
              opcoes={opcoesExecutivos}
              value={executivos}
              onChange={setExecutivos}
            />
          )}
          <Select value={pipeline} onValueChange={setPipeline}>
            <SelectTrigger className="h-8 w-44 text-xs">
              <SelectValue placeholder="Funil" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os funis</SelectItem>
              {(d?.pipelines ?? []).map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <SeletorPeriodoAnalise value={periodo} onChange={setPeriodo} />
        </div>
      </header>

      {q.isLoading && <p className="text-[13px] text-muted-foreground">Carregando…</p>}
      {q.error && (
        <p className="text-[13px] text-destructive">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar"}
        </p>
      )}

      {d && (
        <>
          {!d.temColunasNovas && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-[12px] text-amber-700 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                A migration do módulo comercial ainda não foi aplicada, então a venda ganha está
                sendo contada pela data de fechamento antiga. Depois de aplicá-la, passa a valer a
                ordem de compra.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile
              label="Valor ganho"
              valor={moeda(d.resumo.valorGanho)}
              hint={`${d.resumo.quantidade} vendas`}
            />
            <Tile label="Ticket médio" valor={moeda(d.resumo.ticketMedio)} />
            <Tile
              label="Taxa de vitória"
              valor={d.resumo.taxaVitoria !== null ? `${d.resumo.taxaVitoria}%` : "—"}
              hint="do que foi decidido"
            />
            <Tile
              label="Em aberto"
              valor={String(d.resumo.abertos)}
              hint={
                d.personalizado
                  ? `${moeda(d.resumo.valorAberto)} · entraram no período`
                  : moeda(d.resumo.valorAberto)
              }
            />
          </div>

          {d.foraDeNovos &&
            (d.foraDeNovos.semTipo.ganhos + d.foraDeNovos.semTipo.abertos > 0 ||
              d.foraDeNovos.carteira.ganhos + d.foraDeNovos.carteira.abertos > 0) && (
              <p className="rounded-lg border bg-muted/40 px-3 py-2 text-[12px] text-muted-foreground">
                Em Novos Negócios só entra venda de cliente novo, pelo tipo de venda. Ficaram fora
                deste período:{" "}
                {d.foraDeNovos.semTipo.ganhos + d.foraDeNovos.semTipo.abertos > 0 && (
                  <>
                    <strong className="text-foreground">sem tipo de venda</strong> (negócios antigos
                    do RD) — {d.foraDeNovos.semTipo.ganhos} ganhos (
                    {moeda(d.foraDeNovos.semTipo.valorGanho)}) e {d.foraDeNovos.semTipo.abertos}{" "}
                    abertos ({moeda(d.foraDeNovos.semTipo.valorAberto)})
                  </>
                )}
                {d.foraDeNovos.semTipo.ganhos + d.foraDeNovos.semTipo.abertos > 0 &&
                  d.foraDeNovos.carteira.ganhos + d.foraDeNovos.carteira.abertos > 0 &&
                  "; "}
                {d.foraDeNovos.carteira.ganhos + d.foraDeNovos.carteira.abertos > 0 && (
                  <>
                    <strong className="text-foreground">de carteira</strong> (recompra, up-sell,
                    cross-sell) — {d.foraDeNovos.carteira.ganhos} ganhos (
                    {moeda(d.foraDeNovos.carteira.valorGanho)}) e {d.foraDeNovos.carteira.abertos}{" "}
                    abertos ({moeda(d.foraDeNovos.carteira.valorAberto)})
                  </>
                )}
                . Para ver tudo, escolha “Todos os funis”.
              </p>
            )}

          {/* ---------- evolução ---------- */}
          <Bloco
            titulo={tituloDaSerie(d.granularidade)}
            sub={subtituloDaSerie(d.granularidade, d.personalizado)}
          >
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={d.serieMensal} margin={{ top: 8, right: 8, bottom: 4, left: 8 }}>
                  <CartesianGrid strokeDasharray="2 4" vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="rotulo"
                    interval={d.serieMensal.length > 16 ? "equidistantPreserveStart" : 0}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <YAxis
                    tickFormatter={moedaCurta}
                    tickLine={false}
                    axisLine={false}
                    width={46}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                    contentStyle={{
                      background: "var(--popover)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      fontSize: 12,
                      color: "var(--foreground)",
                    }}
                    formatter={(v: number, nome: string) =>
                      nome === "valor" ? [moeda(v), "Valor ganho"] : [v, nome]
                    }
                  />
                  <Bar dataKey="valor" radius={[4, 4, 0, 0]} fill={HUE} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-1 flex gap-1 px-2 text-center text-[10px] text-muted-foreground">
              {d.serieMensal.map((p) => (
                <span key={p.chave} className="flex-1 tabular-nums" title={`${p.perdidos} perdas`}>
                  {p.quantidade || "—"}
                </span>
              ))}
            </div>
          </Bloco>

          {/* ---------- funil ---------- */}
          <Bloco
            titulo={`Negócios ganhos no período (${d.vendas.length})`}
            sub="Cada venda que entra no valor ganho, com os mesmos filtros de pessoa, funil e período."
          >
            {d.vendas.length === 0 ? (
              <Vazio>Nenhuma venda registrada no período.</Vazio>
            ) : (
              <div className="max-h-[420px] overflow-auto">
                <table className="w-full text-[12px]">
                  <thead className="sticky top-0 bg-card text-left text-muted-foreground">
                    <tr>
                      <th className="py-1.5 pr-3 font-medium">Ganho em</th>
                      <th className="py-1.5 pr-3 font-medium">Negócio</th>
                      <th className="hidden py-1.5 pr-3 font-medium md:table-cell">Empresa</th>
                      <th className="hidden py-1.5 pr-3 font-medium lg:table-cell">Funil</th>
                      <th className="hidden py-1.5 pr-3 font-medium sm:table-cell">Executivo</th>
                      <th className="py-1.5 text-right font-medium">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.vendas.map((v) => (
                      <tr key={v.id} className="border-t">
                        <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums">
                          {new Date(v.ganhoEm).toLocaleDateString("pt-BR", {
                            timeZone: "America/Sao_Paulo",
                          })}
                        </td>
                        <td className="py-1.5 pr-3">
                          <Link to="/negocio/$id" params={{ id: v.id }} className="hover:underline">
                            {v.nome}
                          </Link>
                        </td>
                        <td className="hidden py-1.5 pr-3 text-muted-foreground md:table-cell">
                          {v.empresa ?? "—"}
                        </td>
                        <td className="hidden py-1.5 pr-3 text-muted-foreground lg:table-cell">
                          {v.funil ?? "—"}
                        </td>
                        <td className="hidden py-1.5 pr-3 text-muted-foreground sm:table-cell">
                          {v.executivo ?? "—"}
                        </td>
                        <td className="whitespace-nowrap py-1.5 text-right tabular-nums">
                          {moeda(v.valor)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t font-semibold">
                      <td className="py-1.5 pr-3" colSpan={2}>
                        Total
                      </td>
                      <td className="hidden md:table-cell" />
                      <td className="hidden lg:table-cell" />
                      <td className="hidden sm:table-cell" />
                      <td className="whitespace-nowrap py-1.5 text-right tabular-nums">
                        {moeda(d.resumo.valorGanho)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Bloco>

          <Bloco
            titulo="Onde o funil trava"
            sub={
              d.personalizado
                ? "Negócios ainda abertos que entraram no período. A porcentagem é quanto passou da etapa anterior."
                : "Negócios abertos por etapa. A porcentagem é quanto passou da etapa anterior."
            }
          >
            {d.funil.length === 0 ? (
              <Vazio>Nenhum negócio aberto nesse recorte.</Vazio>
            ) : (
              <ul className="space-y-2">
                {d.funil.map((e) => {
                  const maior = Math.max(1, ...d.funil.map((x) => x.quantidade));
                  return (
                    <li key={e.stageId} className="flex items-center gap-2 text-[12px]">
                      <span className="w-48 shrink-0 truncate text-muted-foreground" title={e.nome}>
                        {e.nome}
                      </span>
                      <span className="h-3 flex-1 overflow-hidden rounded-sm bg-muted">
                        <span
                          className="block h-full rounded-sm"
                          style={{
                            width: `${Math.round((e.quantidade / maior) * 100)}%`,
                            background: HUE,
                          }}
                        />
                      </span>
                      <span className="w-10 text-right font-medium tabular-nums">
                        {e.quantidade}
                      </span>
                      <span className="w-20 text-right tabular-nums text-muted-foreground">
                        {moedaCurta(e.valor)}
                      </span>
                      <span
                        className={`w-14 text-right tabular-nums ${
                          e.conversao !== null && e.conversao < 40
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-muted-foreground"
                        }`}
                      >
                        {e.conversao !== null ? `${e.conversao}%` : "—"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Bloco>

          <div className="grid gap-4 lg:grid-cols-2">
            <Bloco titulo="De onde vem a venda" sub="Origem dos negócios ganhos, por valor.">
              <Barras fatias={d.origens} cor={HUE} />
            </Bloco>
            <Bloco titulo="Por que perdemos" sub="Motivo registrado nos negócios perdidos.">
              <Barras fatias={d.motivosPerda} cor={HUE_PERDA} porQuantidade />
            </Bloco>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Bloco titulo="O que vendemos" sub="Tipo de venda dos negócios ganhos, por valor.">
              <Barras fatias={d.tiposVenda} cor={HUE} />
            </Bloco>

            <Bloco titulo="Ranking do time" sub="Valor ganho no período, com a taxa de vitória.">
              {d.ranking.length === 0 ? (
                <Vazio>Nenhuma venda registrada no período.</Vazio>
              ) : (
                <ul className="space-y-2">
                  {d.ranking.map((p) => {
                    const maior = Math.max(1, ...d.ranking.map((x) => x.valor));
                    return (
                      <li key={p.id} className="flex items-center gap-2 text-[12px]">
                        <span className="w-32 shrink-0 truncate" title={p.nome}>
                          {p.nome}
                        </span>
                        <span className="h-3 flex-1 overflow-hidden rounded-sm bg-muted">
                          <span
                            className="block h-full rounded-sm"
                            style={{
                              width: `${Math.round((p.valor / maior) * 100)}%`,
                              background: HUE,
                            }}
                          />
                        </span>
                        <span className="w-16 text-right font-medium tabular-nums">
                          {moedaCurta(p.valor)}
                        </span>
                        <span className="w-16 text-right tabular-nums text-muted-foreground">
                          {p.quantidade} · {p.taxa !== null ? `${p.taxa}%` : "—"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Bloco>
          </div>
        </>
      )}
    </div>
  );
}

function Barras({
  fatias,
  cor,
  porQuantidade,
}: {
  fatias: Fatia[];
  cor: string;
  porQuantidade?: boolean;
}) {
  if (fatias.length === 0) return <Vazio>Sem dado no período.</Vazio>;
  const valorDe = (f: Fatia) => (porQuantidade ? f.quantidade : f.valor);
  const maior = Math.max(1, ...fatias.map(valorDe));
  return (
    <ul className="space-y-2">
      {fatias.map((f) => (
        <li key={f.nome} className="flex items-center gap-2 text-[12px]">
          <span className="w-40 shrink-0 truncate text-muted-foreground" title={f.nome}>
            {f.nome}
          </span>
          <span className="h-3 flex-1 overflow-hidden rounded-sm bg-muted">
            <span
              className="block h-full rounded-sm"
              style={{ width: `${Math.round((valorDe(f) / maior) * 100)}%`, background: cor }}
            />
          </span>
          <span className="w-20 text-right font-medium tabular-nums">
            {porQuantidade ? f.quantidade : moedaCurta(f.valor)}
          </span>
          {!porQuantidade && (
            <span className="w-8 text-right tabular-nums text-muted-foreground">
              {f.quantidade}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Bloco({
  titulo,
  sub,
  children,
}: {
  titulo: string;
  sub?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="surface-panel p-4">
      <h2 className="text-[13px] font-semibold">{titulo}</h2>
      {sub && <p className="mb-3 mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
      {children}
    </section>
  );
}

function Tile({ label, valor, hint }: { label: string; valor: string; hint?: string }) {
  return (
    <div className="surface-panel p-3">
      <p className="section-label">{label}</p>
      <p className="metric-value mt-1 text-xl tabular-nums">{valor}</p>
      {hint && <p className="text-[10px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Vazio({ children }: { children: React.ReactNode }) {
  return <p className="py-3 text-[12px] text-muted-foreground">{children}</p>;
}
