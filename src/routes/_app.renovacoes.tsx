import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarClock } from "lucide-react";
import { listarRenovacoes } from "@/lib/cs-renovacoes.functions";
import {
  PERIODOS_DIAS,
  selecionarRenovacoes,
  type FiltroPessoa,
  type LinhaRenovacao,
  type OrdemRenovacao,
  type PeriodoRenovacao,
} from "@/lib/cs/renovacoes";
import { CS_SIGNAL_CLASS, CS_SIGNAL_LABEL, healthLabel } from "@/lib/cs-types";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_app/renovacoes")({
  component: RenovacoesPage,
  head: () => ({
    meta: [
      { title: "Renovações | Grou Compass" },
      {
        name: "description",
        content:
          "Renovações das empresas nos próximos 90 dias e as vencidas, com a saúde do cliente.",
      },
    ],
  }),
});

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const CHIPS: Array<{ id: PeriodoRenovacao; rotulo: string }> = [
  ...PERIODOS_DIAS.map((d) => ({ id: d as PeriodoRenovacao, rotulo: `${d} dias` })),
  { id: "vencidas", rotulo: "Vencidas" },
  { id: "sem_data", rotulo: "Sem data" },
];

function RenovacoesPage() {
  const fn = useServerFn(listarRenovacoes);
  const q = useQuery({
    queryKey: ["renovacoes"],
    queryFn: () => fn(),
    staleTime: 60_000,
  });
  const [periodo, setPeriodo] = useState<PeriodoRenovacao>(90);
  const [ordem, setOrdem] = useState<OrdemRenovacao>("data");
  const [cs, setCs] = useState<FiltroPessoa>("todos");
  const [responsavel, setResponsavel] = useState<FiltroPessoa>("todos");
  const [busca, setBusca] = useState("");

  const linhas = q.data?.linhas ?? [];
  const pessoas = (id: "csId" | "executivoId", nome: "csNome" | "executivoNome") => {
    const map = new Map<string, string>();
    for (const l of linhas) {
      const chave = l[id];
      if (chave) map.set(chave, l[nome] || "—");
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  };

  const qBusca = busca.trim().toLowerCase();
  const bateBusca = (l: LinhaRenovacao) => !qBusca || l.nome.toLowerCase().includes(qBusca);
  const doPeriodo = (p: PeriodoRenovacao) =>
    selecionarRenovacoes(linhas, { periodo: p, ordem, cs, responsavel }).filter(bateBusca);
  const visiveis = doPeriodo(periodo);

  const total = visiveis.reduce((s, l) => s + l.valor, 0);
  const emRisco = visiveis.filter((l) => l.faixa === "risco").length;

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 p-4 lg:p-8">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <CalendarClock className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
          Renovações
        </h1>
        <p className="mt-1 max-w-2xl text-[13px] text-muted-foreground">
          Empresas que renovam nos próximos 90 dias, ou que já venceram. A data é a expiração dos
          créditos na Sinaleira, a mesma coluna do painel. Sem essa data, a linha fica como sem
          data. Azul é licença ilimitada (Sicredi), do mesmo jeito que na Sinaleira. Consultoria não
          entra.
          {q.data?.semana
            ? ` Semana da Sinaleira: ${q.data.semana.split("-").reverse().join("/")}.`
            : " Ainda não há leitura da Sinaleira."}
          {q.data?.gestao
            ? " Você vê todas as empresas."
            : " Você vê a sua carteira: onde você é o CS ou o executivo, ou cobre quem está afastado."}
        </p>
      </header>

      {q.isLoading && <p className="text-[13px] text-muted-foreground">Carregando…</p>}
      {q.error && (
        <p className="text-[13px] text-destructive">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar"}
        </p>
      )}

      {q.data && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {CHIPS.map((c) => {
              const n = doPeriodo(c.id).length;
              return (
                <button
                  key={String(c.id)}
                  type="button"
                  onClick={() => setPeriodo(c.id)}
                  className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                    periodo === c.id
                      ? "border-primary bg-primary/10 font-medium text-primary"
                      : "border-border text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {c.rotulo} <span className="tabular-nums">{n}</span>
                </button>
              );
            })}
            <span className="mx-1 hidden h-4 w-px bg-border sm:inline" />
            <button
              type="button"
              onClick={() => setOrdem("data")}
              className={`rounded-full border px-3 py-1 text-xs ${
                ordem === "data"
                  ? "border-primary bg-primary/10 font-medium text-primary"
                  : "border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              Por data
            </button>
            <button
              type="button"
              onClick={() => setOrdem("risco")}
              className={`rounded-full border px-3 py-1 text-xs ${
                ordem === "risco"
                  ? "border-primary bg-primary/10 font-medium text-primary"
                  : "border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              Por risco
            </button>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <Resumo rotulo="Renovações" valor={String(visiveis.length)} />
            <Resumo rotulo="Valor" valor={moeda(total)} />
            <Resumo rotulo="Em risco" valor={String(emRisco)} />
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <Input
              placeholder="Buscar empresa..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="h-9"
            />
            <FiltroPessoaSelect
              valor={cs}
              aoMudar={setCs}
              todos="Todos os CS"
              sem="Sem CS"
              prefixo="CS"
              opcoes={pessoas("csId", "csNome")}
            />
            <FiltroPessoaSelect
              valor={responsavel}
              aoMudar={setResponsavel}
              todos="Todos os executivos"
              sem="Sem executivo"
              prefixo="Executivo"
              opcoes={pessoas("executivoId", "executivoNome")}
            />
          </div>

          {q.data.semData > 0 && periodo !== "sem_data" && (
            <p className="text-[12px] text-muted-foreground">
              {q.data.semData} {q.data.semData === 1 ? "empresa não tem" : "empresas não têm"}{" "}
              expiração de créditos na Sinaleira. Elas ficam em Sem data.
            </p>
          )}

          {visiveis.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">Nenhuma renovação neste filtro.</p>
          ) : (
            <ul className="surface-panel divide-y px-4">
              {visiveis.map((l) => (
                <Linha key={l.clientUid} l={l} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function Resumo({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="surface-panel px-4 py-3">
      <p className="text-[11px] text-muted-foreground">{rotulo}</p>
      <p className="text-lg font-semibold tabular-nums">{valor}</p>
    </div>
  );
}

function FiltroPessoaSelect({
  valor,
  aoMudar,
  todos,
  sem,
  prefixo,
  opcoes,
}: {
  valor: FiltroPessoa;
  aoMudar: (v: FiltroPessoa) => void;
  todos: string;
  sem: string;
  prefixo: string;
  opcoes: Array<[string, string]>;
}) {
  return (
    <Select value={valor} onValueChange={aoMudar}>
      <SelectTrigger className="h-9 text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="todos">{todos}</SelectItem>
        <SelectItem value="sem">{sem}</SelectItem>
        {opcoes.map(([id, nome]) => (
          <SelectItem key={id} value={id}>
            {prefixo}: {nome}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Linha({ l }: { l: LinhaRenovacao }) {
  const saude = healthLabel(l.saude);
  const dias = l.dias;
  const tom =
    dias == null
      ? ""
      : dias < 0
        ? "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400"
        : dias <= 30
          ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
          : "";
  const sinal = CS_SIGNAL_LABEL[l.sinal] ?? "Sem dado";
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
      <div className="min-w-0 flex-1 basis-56">
        <Link
          to="/empresas/$uid"
          params={{ uid: l.clientUid }}
          className="text-[13px] font-medium hover:underline"
        >
          {l.nome}
        </Link>
        <p className="truncate text-[11px] text-muted-foreground">
          {[
            l.csNome ? `CS ${l.csNome}` : "Sem CS",
            l.executivoNome ? `Executivo ${l.executivoNome}` : "Sem executivo",
          ].join(" · ")}
          {l.ultimoContato &&
            ` · último contato ${format(new Date(l.ultimoContato), "dd/MM/yy", { locale: ptBR })}`}
        </p>
      </div>
      <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span
          className={`h-2 w-2 rounded-full ${CS_SIGNAL_CLASS[l.sinal] ?? CS_SIGNAL_CLASS.sem_dado}`}
        />
        {sinal}
      </span>
      <span className={`text-[12px] font-medium ${saude.cls}`}>
        {saude.label} · {l.saude}
      </span>
      <span className="w-28 text-right text-[12px] tabular-nums text-muted-foreground">
        {l.valorFonte === "sem" ? "—" : moeda(l.valor)}
        {l.valorFonte === "negocio" && <span className="block text-[10px]">do negócio</span>}
      </span>
      <span className="w-24 text-right text-[12px] tabular-nums">
        {l.data ? format(new Date(`${l.data}T12:00:00`), "dd/MM/yyyy") : "sem data"}
      </span>
      <Badge variant="outline" className={`text-[10px] ${tom}`}>
        {dias == null
          ? "sem data"
          : dias < 0
            ? `venceu há ${Math.abs(dias)} d`
            : dias === 0
              ? "vence hoje"
              : `faltam ${dias} d`}
      </Badge>
      {l.negocioId && (
        <Link
          to="/negocio/$id"
          params={{ id: l.negocioId }}
          className="text-[11px] text-primary hover:underline"
        >
          Negócio
        </Link>
      )}
    </li>
  );
}
