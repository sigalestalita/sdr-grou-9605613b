import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Handshake } from "lucide-react";
import { listCsConsultorias } from "@/lib/cs.functions";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { FAIXAS_DA_CONSULTORIA, type FaixaDaConsultoria } from "@/lib/cs/consultorias";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_app/cs-consultorias")({
  component: ConsultoriasPage,
  head: () => ({
    meta: [
      { title: "Consultorias | Grou Compass" },
      {
        name: "description",
        content:
          "Consultorias por vencimento da conta: o que venceu, o que vence em 30 e 90 dias e o que está sem data.",
      },
    ],
  }),
});

const moeda = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

type Dados = Awaited<ReturnType<typeof listCsConsultorias>>;
type Linha = Dados["linhas"][number];

const COR_DOT: Record<string, string> = {
  azul: "bg-blue-600",
  verde: "bg-emerald-500",
  amarelo: "bg-amber-400",
  vermelho: "bg-red-500",
  preto: "bg-zinc-700",
  sem_dado: "bg-muted-foreground/30",
};
const ORIGEM: Record<string, string> = {
  manual: "ficha (manual)",
  sinaleira: "Sinaleira",
  ficha: "ficha",
};

type Filtro = "acao" | FaixaDaConsultoria | "todas";

/**
 * Consultorias. Não entram na carteira de atendimento nem na sinaleira de
 * cadência: o acompanhamento é pelo vencimento da conta (regra da data em
 * src/lib/cs/consultorias.ts). Padrão: o que precisa de ação (venceu nos
 * últimos 90 dias ou vence em até 30).
 */
function ConsultoriasPage() {
  const fn = useServerFn(listCsConsultorias);
  const q = useQuery({
    queryKey: ["cs-consultorias-v2"],
    queryFn: () => fn(),
    staleTime: 60_000,
  });
  const [filtro, setFiltro] = useState<Filtro>("acao");
  const [busca, setBusca] = useState("");
  const [cs, setCs] = useState("todos");
  const [executivo, setExecutivo] = useState("todos");

  const linhas = q.data?.linhas ?? [];
  const pessoas = (campo: "cs" | "executivo") =>
    [...new Set(linhas.map((l) => l[campo]).filter(Boolean) as string[])].sort((a, b) =>
      a.localeCompare(b, "pt-BR"),
    );
  const base = linhas.filter(
    (l) =>
      (cs === "todos" || (cs === "sem" ? !l.cs : l.cs === cs)) &&
      (executivo === "todos" || (executivo === "sem" ? !l.executivo : l.executivo === executivo)) &&
      (!busca.trim() || l.nome.toLowerCase().includes(busca.trim().toLowerCase())),
  );
  const conta = (f: Filtro) =>
    base.filter((l) =>
      f === "todas"
        ? true
        : f === "acao"
          ? l.faixa === "vencida" || l.faixa === "ate30"
          : l.faixa === f,
    ).length;
  const visiveis = base.filter((l) =>
    filtro === "todas"
      ? true
      : filtro === "acao"
        ? l.faixa === "vencida" || l.faixa === "ate30"
        : l.faixa === filtro,
  );
  const grupos = FAIXAS_DA_CONSULTORIA.map((f) => ({
    ...f,
    linhas: visiveis.filter((l) => l.faixa === f.id),
  })).filter((g) => g.linhas.length > 0);

  const CHIPS: Array<{ id: Filtro; rotulo: string }> = [
    { id: "acao", rotulo: "Precisam de ação" },
    { id: "vencida", rotulo: "Venceram (90 dias)" },
    { id: "ate30", rotulo: "Até 30 dias" },
    { id: "ate90", rotulo: "31 a 90 dias" },
    { id: "depois", rotulo: "Depois de 90 dias" },
    { id: "vencida_antiga", rotulo: "Vencidas há mais de 90 dias" },
    { id: "sem_data", rotulo: "Sem data" },
    { id: "todas", rotulo: "Todas" },
  ];

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 p-4 lg:p-8">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <Handshake className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
          Consultorias
        </h1>
        <p className="mt-1 max-w-2xl text-[13px] text-muted-foreground">
          Acompanhamento pelo vencimento da conta. A data vem da ficha (quando editada à mão) ou da
          Sinaleira mais recente: expiração dos créditos ou, em conta de créditos avulsos, expiração
          da conta.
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
          <div className="flex flex-wrap gap-2">
            {CHIPS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setFiltro(c.id)}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  filtro === c.id
                    ? "border-primary bg-primary/10 font-medium text-primary"
                    : "border-border text-muted-foreground hover:bg-muted"
                }`}
              >
                {c.rotulo} <span className="tabular-nums">{conta(c.id)}</span>
              </button>
            ))}
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <Input
              placeholder="Buscar consultoria..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="h-9"
            />
            <Select value={cs} onValueChange={setCs}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os CS</SelectItem>
                <SelectItem value="sem">Sem CS</SelectItem>
                {pessoas("cs").map((p) => (
                  <SelectItem key={p} value={p}>
                    CS: {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={executivo} onValueChange={setExecutivo}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os executivos</SelectItem>
                <SelectItem value="sem">Sem executivo</SelectItem>
                {pessoas("executivo").map((p) => (
                  <SelectItem key={p} value={p}>
                    Executivo: {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {grupos.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">Nenhuma consultoria neste filtro.</p>
          ) : (
            grupos.map((g) => (
              <section key={g.id} className="surface-panel p-4">
                <div className="mb-1 flex items-baseline gap-2">
                  <h2 className="text-[13px] font-semibold">{g.rotulo}</h2>
                  <span className="text-[11px] text-muted-foreground">{g.linhas.length}</span>
                </div>
                <p className="mb-2 text-[11px] text-muted-foreground">{g.sub}</p>
                <ul className="divide-y">
                  {g.linhas.map((l) => (
                    <LinhaDaConsultoria key={l.clientUid} l={l} />
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}

function LinhaDaConsultoria({ l }: { l: Linha }) {
  const tom =
    l.dias === null
      ? "text-[10px]"
      : l.dias < 0
        ? "border-red-500/40 bg-red-500/10 text-[10px] text-red-600 dark:text-red-400"
        : l.dias <= 30
          ? "border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-600 dark:text-amber-400"
          : "text-[10px]";
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
      <div className="min-w-0 flex-1 basis-60">
        <Link
          to="/empresas/$uid"
          params={{ uid: l.clientUid }}
          className="text-[13px] font-medium hover:underline"
        >
          {l.nome}
        </Link>
        <p className="truncate text-[11px] text-muted-foreground">
          {[l.cs ? `CS ${l.cs}` : "Sem CS", l.executivo ? `Executivo ${l.executivo}` : null]
            .filter(Boolean)
            .join(" · ")}
          {l.ultimoContato &&
            ` · último contato ${format(new Date(l.ultimoContato), "dd/MM/yy", { locale: ptBR })}`}
        </p>
      </div>
      <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className={`h-2 w-2 rounded-full ${COR_DOT[l.cor] ?? COR_DOT.sem_dado}`} />
        {l.saldo !== null ? `saldo ${l.saldo}` : "sem leitura"}
      </span>
      {l.aporte > 0 && (
        <span className="text-[12px] tabular-nums text-muted-foreground">{moeda(l.aporte)}</span>
      )}
      <span className="w-28 text-right">
        <span className="block text-[12px] tabular-nums">
          {l.vencimento ? format(new Date(`${l.vencimento}T12:00:00`), "dd/MM/yyyy") : "—"}
        </span>
        {l.origem && (
          <span className="block text-[10px] text-muted-foreground">{ORIGEM[l.origem]}</span>
        )}
      </span>
      <Badge variant="outline" className={tom}>
        {l.dias === null
          ? "sem data"
          : l.dias < 0
            ? `venceu há ${Math.abs(l.dias)} d`
            : l.dias === 0
              ? "vence hoje"
              : `faltam ${l.dias} d`}
      </Badge>
    </li>
  );
}
