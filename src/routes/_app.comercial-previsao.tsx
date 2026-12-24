import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { TrendingUp } from "lucide-react";
import {
  getPrevisao,
  salvarAjustePrevisao,
  salvarMetaPrevisao,
  salvarProbabilidadeEtapa,
} from "@/lib/comercial/forecast.functions";
import type { TipoDaPrevisao } from "@/lib/comercial/forecast";
import { moeda } from "@/lib/comercial/metas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_app/comercial-previsao")({
  component: PrevisaoPage,
  head: () => ({
    meta: [
      { title: "Previsão de vendas | Grou Compass" },
      {
        name: "description",
        content:
          "Previsão mensal do comercial: pipeline ponderado pela chance de fechar, ganho do mês, ajuste da gestão e meta.",
      },
    ],
  }),
});

type Linha = {
  chave: string;
  bruto: number;
  ponderado: number;
  ganho: number;
  abertos: number;
  ganhos: number;
  ajuste: number;
  ajustadoPor: string | null;
  ajustadoPorNome: string | null;
  ajustadoEm: string | null;
  ajusteVarios: boolean;
  previsto: number;
  meta: number | null;
  fonteMeta: string;
  atingimento: number | null;
};

function rotuloMes(chave: string) {
  const [y, m] = chave.split("-").map(Number);
  return format(new Date(Date.UTC(y!, (m ?? 1) - 1, 1, 15)), "MMM/yyyy", { locale: ptBR });
}

function quando(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return format(d, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR });
}

/**
 * Previsão do comercial. Cada mês mostra o pipeline aberto (bruto e
 * ponderado pela etapa), o que já ganhou, o ajuste da gestão e a meta.
 * Executivo vê o próprio. Gestão, Administrativo e super admin veem todos
 * e editam ajuste, meta e a probabilidade da etapa.
 */
function PrevisaoPage() {
  const ler = useServerFn(getPrevisao);
  const salvarAjuste = useServerFn(salvarAjustePrevisao);
  const salvarMeta = useServerFn(salvarMetaPrevisao);
  const salvarEtapa = useServerFn(salvarProbabilidadeEtapa);
  const qc = useQueryClient();
  const [executivo, setExecutivo] = useState("todos");
  const [time, setTime] = useState("todos");
  const [tipo, setTipo] = useState<TipoDaPrevisao>("empresa");
  const [mesPessoas, setMesPessoas] = useState<string | null>(null);
  const [metaEmpresa, setMetaEmpresa] = useState("");

  const q = useQuery({
    queryKey: ["previsao", executivo, time, tipo],
    queryFn: () =>
      ler({
        data: {
          tipo,
          ...(executivo !== "todos" ? { executivoId: executivo } : {}),
          ...(time !== "todos" && executivo === "todos" ? { time } : {}),
        },
      }),
  });

  const recarrega = () => qc.invalidateQueries({ queryKey: ["previsao"] });
  const falha = (e: unknown) => toast.error(e instanceof Error ? e.message : "Erro");

  const mutAjuste = useMutation({
    mutationFn: (data: { periodo: string; executivoId: string | null; valor: number }) =>
      salvarAjuste({ data }),
    onSuccess: () => {
      toast.success("Ajuste salvo");
      recarrega();
    },
    onError: falha,
  });
  const mutMeta = useMutation({
    mutationFn: (
      data:
        | { tipo: "empresa"; valor: number }
        | { tipo: "pessoa"; userId: string; periodo: string; valor: number },
    ) => salvarMeta({ data }),
    onSuccess: () => {
      toast.success("Meta salva");
      setMetaEmpresa("");
      recarrega();
    },
    onError: falha,
  });
  const mutEtapa = useMutation({
    mutationFn: (data: { stageId: string; probabilidade: number }) => salvarEtapa({ data }),
    onSuccess: () => {
      toast.success("Probabilidade salva");
      recarrega();
    },
    onError: falha,
  });

  if (q.isLoading) return <p className="p-8 text-[13px] text-muted-foreground">Carregando…</p>;
  if (q.error) {
    return (
      <p className="p-8 text-[13px] text-destructive">
        {q.error instanceof Error ? q.error.message : "Erro"}
      </p>
    );
  }
  const data = q.data;
  if (!data) return null;

  const recorteId = data.recorte.tipo === "pessoa" ? data.recorte.id : null;
  const pessoa = recorteId
    ? (data.executivos.find((e) => e.id === recorteId)?.nome ??
      (recorteId === data.eu ? data.meuNome : "esta pessoa"))
    : null;
  const mesDaTabela =
    mesPessoas && data.meses.some((m) => m.chave === mesPessoas)
      ? mesPessoas
      : (data.meses.find((m) => m.chave === data.mesAtual)?.chave ?? data.meses[0]?.chave);
  const ajusteDoMesGeral = data.recorte.tipo !== "time";
  const metaDaPessoaEditavel = data.podeAjustar && data.recorte.tipo === "pessoa";

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 p-4 lg:p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <TrendingUp className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
            Previsão de vendas
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] text-muted-foreground">
            {pessoa
              ? `Negócios de ${pessoa}. `
              : data.recorte.tipo === "time"
                ? "Negócios do time escolhido. "
                : "Negócios abertos, por mês de fechamento previsto. "}
            O previsto é o que já ganhou, mais o pipeline vezes a chance da etapa, mais o ajuste.
            {data.tipo === "empresa"
              ? " Mostrando empresas; consultoria fica de fora."
              : data.tipo === "consultoria"
                ? " Mostrando só consultorias."
                : " Mostrando empresas e consultorias (o mesmo total do RD)."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div
            role="radiogroup"
            aria-label="Tipo de cliente"
            className="flex h-8 items-center rounded-md border p-0.5 text-xs"
          >
            {(
              [
                ["empresa", "Empresas"],
                ["consultoria", "Consultorias"],
                ["tudo", "Tudo"],
              ] as const
            ).map(([v, rotulo]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={tipo === v}
                onClick={() => setTipo(v)}
                className={`h-full rounded px-2.5 ${
                  tipo === v ? "bg-foreground text-background" : "text-muted-foreground"
                }`}
              >
                {rotulo}
              </button>
            ))}
          </div>
          {data.verTudo && (
            <>
              <Select
                value={executivo}
                onValueChange={(v) => {
                  setExecutivo(v);
                  if (v !== "todos") setTime("todos");
                }}
              >
                <SelectTrigger className="h-8 w-52 text-xs">
                  <SelectValue placeholder="Executivo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos os executivos</SelectItem>
                  {data.executivos.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {data.times.length > 1 && (
                <Select
                  value={time}
                  onValueChange={(v) => {
                    setTime(v);
                    if (v !== "todos") setExecutivo("todos");
                  }}
                >
                  <SelectTrigger className="h-8 w-48 text-xs">
                    <SelectValue placeholder="Time" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os times</SelectItem>
                    {data.times.map((t) => (
                      <SelectItem key={t.slug} value={t.slug}>
                        {t.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </>
          )}
        </div>
      </header>

      {data.podeAjustar && data.recorte.tipo === "todos" && (
        <div className="surface-panel flex flex-wrap items-end justify-between gap-3 p-3">
          <div>
            <p className="section-label">Meta mensal da empresa</p>
            <p className="mt-1 text-[12px] text-muted-foreground">
              A mesma meta da tela de Metas. Vale para os meses de {data.mesAtual.slice(0, 4)}; os
              outros anos são definidos em Metas. Hoje:{" "}
              {data.metaEmpresa > 0 ? moeda(data.metaEmpresa) : "não definida"}.
            </p>
          </div>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const valor = Number(metaEmpresa);
              if (!Number.isFinite(valor) || valor < 0) return;
              mutMeta.mutate({ tipo: "empresa", valor });
            }}
          >
            <Input
              type="number"
              min={0}
              value={metaEmpresa}
              onChange={(e) => setMetaEmpresa(e.target.value)}
              placeholder={String(data.metaEmpresa || "")}
              className="h-8 w-36 text-xs"
              aria-label="Meta mensal da empresa"
            />
            <Button type="submit" size="sm" disabled={mutMeta.isPending || metaEmpresa === ""}>
              Salvar meta
            </Button>
          </form>
        </div>
      )}

      {!data.podeAjustar && (
        <p className="text-[12px] text-muted-foreground">
          Somente leitura. Ajuste e meta são da gestão, do Administrativo e do super admin.
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[760px] text-left text-[13px]">
          <thead className="border-b bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Mês</th>
              <th className="px-3 py-2 text-right font-medium">Pipeline</th>
              <th className="px-3 py-2 text-right font-medium">Ponderado</th>
              <th className="px-3 py-2 text-right font-medium">Ganho</th>
              <th className="px-3 py-2 text-right font-medium">Ajuste</th>
              <th className="px-3 py-2 text-right font-medium">Previsto</th>
              <th className="px-3 py-2 text-right font-medium">Meta</th>
              <th className="px-3 py-2 text-right font-medium">Atingimento</th>
            </tr>
          </thead>
          <tbody>
            {data.meses.map((m) => (
              <tr key={m.chave} className="border-b last:border-0 align-top">
                <td className="px-3 py-2.5 capitalize">
                  <span className={m.chave === data.mesAtual ? "font-semibold" : ""}>
                    {rotuloMes(m.chave)}
                  </span>
                  <span className="block text-[10px] text-muted-foreground">
                    {m.abertos} aberto{m.abertos === 1 ? "" : "s"} · {m.ganhos} ganho
                    {m.ganhos === 1 ? "" : "s"}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{moeda(m.bruto)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{moeda(m.ponderado)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {moeda(m.ganho)}
                  {data.tipo !== "tudo" && data.geralPorMes[m.chave] ? (
                    <span
                      className="block text-[10px] text-muted-foreground"
                      title="Empresas + consultorias, o mesmo total do RD"
                    >
                      Geral {moeda(data.geralPorMes[m.chave].ganho)}
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2.5 text-right">
                  {data.podeAjustar && ajusteDoMesGeral ? (
                    <CampoValor
                      key={`${m.chave}-ajuste-${m.ajuste}`}
                      valor={m.ajuste}
                      ariaLabel={`Ajuste de ${rotuloMes(m.chave)}`}
                      onSave={(valor) =>
                        mutAjuste.mutate({
                          periodo: `${m.chave}-01`,
                          executivoId: recorteId,
                          valor,
                        })
                      }
                    />
                  ) : (
                    <span className="tabular-nums">{moeda(m.ajuste)}</span>
                  )}
                  <QuemAjustou linha={m} />
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums font-medium">
                  {moeda(m.previsto)}
                </td>
                <td className="px-3 py-2.5 text-right">
                  {metaDaPessoaEditavel && recorteId ? (
                    <CampoValor
                      key={`${m.chave}-meta-${m.meta ?? 0}`}
                      valor={m.meta ?? 0}
                      ariaLabel={`Meta de ${rotuloMes(m.chave)}`}
                      onSave={(valor) =>
                        mutMeta.mutate({
                          tipo: "pessoa",
                          userId: recorteId,
                          periodo: `${m.chave}-01`,
                          valor,
                        })
                      }
                    />
                  ) : (
                    <span className="tabular-nums">
                      {m.meta != null ? moeda(m.meta) : "sem meta"}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <Atingimento pct={m.atingimento} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] text-muted-foreground">
        {data.fonteMetaGeral === "empresa"
          ? "A meta desta visão é a meta mensal da empresa."
          : data.fonteMetaGeral === "pessoas"
            ? "Sem meta da empresa neste número: a coluna usa a soma das metas das pessoas."
            : data.fonteMetaGeral === "time"
              ? "A meta do time é a soma das metas de cada pessoa. O ajuste da linha é a soma dos ajustes delas."
              : "A meta é a desta pessoa no mês. Quem tem mais de uma (empresas, consultorias, Sicredi) aparece com a soma."}{" "}
        A data de fechamento previsto fica no negócio.
      </p>

      {data.semPrevisao.abertos > 0 && (
        <section className="surface-panel space-y-2 p-3">
          <p className="section-label">Sem previsão de fechamento</p>
          <p className="text-[13px]">
            {data.semPrevisao.abertos} negócio{data.semPrevisao.abertos === 1 ? "" : "s"} ·{" "}
            {moeda(data.semPrevisao.bruto)} no pipeline · {moeda(data.semPrevisao.ponderado)}{" "}
            ponderado. Não entram em mês nenhum até ter a data.
          </p>
          <ul className="space-y-1 text-[13px]">
            {data.semPrevisaoMaiores.map((n) => (
              <li key={n.id} className="flex flex-wrap items-baseline justify-between gap-2">
                <Link to="/negocio/$id" params={{ id: n.id }} className="hover:underline">
                  {n.nome}
                </Link>
                <span className="text-[12px] text-muted-foreground tabular-nums">
                  {n.responsavelNome ? `${n.responsavelNome} · ` : ""}
                  {moeda(n.amount)} · {n.probabilidade}%
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.foraDaJanela.abertos > 0 && (
        <p className="text-[12px] text-muted-foreground">
          {data.foraDaJanela.abertos} negócio{data.foraDaJanela.abertos === 1 ? "" : "s"} (
          {moeda(data.foraDaJanela.bruto)}) com previsão fora destes meses.
        </p>
      )}
      {data.ganhosSemData.ganhos > 0 && (
        <p className="text-[12px] text-muted-foreground">
          {data.ganhosSemData.ganhos} venda{data.ganhosSemData.ganhos === 1 ? "" : "s"} ganha
          {data.ganhosSemData.ganhos === 1 ? "" : "s"} ({moeda(data.ganhosSemData.ganho)}) sem data
          de ordem de compra nem de fechamento.
        </p>
      )}

      {data.pessoas.length > 0 && mesDaTabela && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="section-label">Por executivo</p>
            <Select value={mesDaTabela} onValueChange={setMesPessoas}>
              <SelectTrigger className="h-8 w-36 text-xs capitalize">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {data.meses.map((m) => (
                  <SelectItem key={m.chave} value={m.chave} className="capitalize">
                    {rotuloMes(m.chave)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[720px] text-left text-[13px]">
              <thead className="border-b bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Pessoa</th>
                  <th className="px-3 py-2 text-right font-medium">Pipeline</th>
                  <th className="px-3 py-2 text-right font-medium">Ponderado</th>
                  <th className="px-3 py-2 text-right font-medium">Ganho</th>
                  <th className="px-3 py-2 text-right font-medium">Ajuste</th>
                  <th className="px-3 py-2 text-right font-medium">Previsto</th>
                  <th className="px-3 py-2 text-right font-medium">Meta</th>
                  <th className="px-3 py-2 text-right font-medium">Atingimento</th>
                </tr>
              </thead>
              <tbody>
                {data.pessoas.map((p) => {
                  const m = p.meses.find((x) => x.chave === mesDaTabela);
                  if (!m) return null;
                  const vazio =
                    m.bruto === 0 &&
                    m.ponderado === 0 &&
                    m.ganho === 0 &&
                    m.ajuste === 0 &&
                    !m.meta;
                  if (vazio) return null;
                  return (
                    <tr key={p.id || "sem"} className="border-b last:border-0 align-top">
                      <td className="px-3 py-2.5">{p.nome}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{moeda(m.bruto)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{moeda(m.ponderado)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{moeda(m.ganho)}</td>
                      <td className="px-3 py-2.5 text-right">
                        {data.podeAjustar && p.id ? (
                          <CampoValor
                            key={`${p.id}-${mesDaTabela}-${m.ajuste}`}
                            valor={m.ajuste}
                            ariaLabel={`Ajuste de ${p.nome}`}
                            onSave={(valor) =>
                              mutAjuste.mutate({
                                periodo: `${mesDaTabela}-01`,
                                executivoId: p.id,
                                valor,
                              })
                            }
                          />
                        ) : (
                          <span className="tabular-nums">{moeda(m.ajuste)}</span>
                        )}
                        <QuemAjustou linha={m} />
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-medium">
                        {moeda(m.previsto)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {m.meta != null ? moeda(m.meta) : "sem meta"}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Atingimento pct={m.atingimento} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {data.podeAjustar && data.etapas.length > 0 && (
        <details className="surface-panel p-3">
          <summary className="cursor-pointer text-[13px] font-medium">
            Probabilidade por etapa
          </summary>
          <p className="mt-2 text-[12px] text-muted-foreground">
            É o peso do pipeline. O funil já nasce com esses números; mudar aqui muda o que a
            previsão usa. Etapa ganha ou perdida não entra.
          </p>
          <ul className="mt-3 space-y-2">
            {data.etapas.map((e) => (
              <li
                key={e.id}
                className="flex flex-wrap items-center justify-between gap-2 text-[13px]"
              >
                <span>
                  <span className="text-muted-foreground">{e.pipeline}</span> · {e.nome}
                </span>
                <span className="flex items-center gap-1">
                  <EtapaPct
                    key={`${e.id}-${e.probabilidade}`}
                    valor={e.probabilidade}
                    onSave={(probabilidade) => mutEtapa.mutate({ stageId: e.id, probabilidade })}
                  />
                  <span className="text-[12px] text-muted-foreground">%</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Atingimento({ pct }: { pct: number | null }) {
  if (pct == null) return <span className="text-[12px] text-muted-foreground">—</span>;
  return (
    <span>
      <span className="tabular-nums font-medium">{pct}%</span>
      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
        <span
          className="block h-full bg-primary"
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </span>
    </span>
  );
}

function QuemAjustou({
  linha,
}: {
  linha: Pick<Linha, "ajustadoPorNome" | "ajustadoEm" | "ajusteVarios" | "ajuste">;
}) {
  if (!linha.ajuste && !linha.ajustadoEm) return null;
  if (linha.ajusteVarios) {
    return (
      <span className="mt-0.5 block text-[10px] text-muted-foreground">
        soma de quem foi ajustado
        {linha.ajustadoEm ? ` · último ${quando(linha.ajustadoEm)}` : ""}
      </span>
    );
  }
  if (!linha.ajustadoPorNome && !linha.ajustadoEm) return null;
  return (
    <span className="mt-0.5 block text-[10px] text-muted-foreground">
      {linha.ajustadoPorNome ?? "alguém"}
      {linha.ajustadoEm ? ` · ${quando(linha.ajustadoEm)}` : ""}
    </span>
  );
}

function CampoValor({
  valor,
  onSave,
  ariaLabel,
}: {
  valor: number;
  onSave: (valor: number) => void;
  ariaLabel: string;
}) {
  const [texto, setTexto] = useState(String(valor));
  return (
    <Input
      type="number"
      aria-label={ariaLabel}
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => {
        const n = Number(texto.replace(",", "."));
        if (!Number.isFinite(n) || n === valor) {
          setTexto(String(valor));
          return;
        }
        onSave(n);
      }}
      className="ml-auto h-8 w-28 text-right text-xs tabular-nums"
    />
  );
}

function EtapaPct({ valor, onSave }: { valor: number; onSave: (n: number) => void }) {
  const [texto, setTexto] = useState(String(valor));
  return (
    <Input
      type="number"
      min={0}
      max={100}
      aria-label="Probabilidade da etapa"
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => {
        const n = Math.round(Number(texto));
        if (!Number.isFinite(n) || n < 0 || n > 100 || n === valor) {
          setTexto(String(valor));
          return;
        }
        onSave(n);
      }}
      className="h-8 w-16 text-right text-xs tabular-nums"
    />
  );
}
