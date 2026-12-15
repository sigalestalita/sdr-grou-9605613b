import { Link } from "@tanstack/react-router";
import { MultiSelectPessoas } from "@/components/crm/multi-select-pessoas";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import { ocultarNaSinaleira, painelDaSinaleira } from "@/lib/cs-sinaleira-painel.functions";
import {
  FAIXAS_DE_VENCIMENTO,
  faixaDeVencimento,
  passaNoPublico,
  resumoDaSinaleira,
  type PublicoDaSinaleira,
  type CorDaSinaleira,
  type FaixaDeVencimento,
  type LinhaDaSinaleira,
} from "@/lib/cs/sinaleira-painel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/*
 * Painel da Sinaleira de Créditos PDA dentro do Compass (o mesmo que existia
 * em sinaleira.grougp.com): números por cor, bases por vencimento dos
 * créditos, distribuição e a tabela de contas com filtros. Regras em
 * src/lib/cs/sinaleira-painel.ts; dados da semana mais recente que o robô
 * mandou (cs_signal_snapshots).
 */

const COR: Record<
  CorDaSinaleira,
  { rotulo: string; bolinha: string; texto: string; barra: string }
> = {
  verde: {
    rotulo: "Verde",
    bolinha: "bg-emerald-500",
    texto: "text-emerald-600 dark:text-emerald-400",
    barra: "bg-emerald-500",
  },
  amarelo: {
    rotulo: "Amarelo",
    bolinha: "bg-amber-400",
    texto: "text-amber-600 dark:text-amber-400",
    barra: "bg-amber-400",
  },
  vermelho: {
    rotulo: "Vermelho",
    bolinha: "bg-red-500",
    texto: "text-red-600 dark:text-red-400",
    barra: "bg-red-500",
  },
  preto: {
    rotulo: "Preto",
    bolinha: "bg-zinc-800 dark:bg-zinc-300",
    texto: "text-foreground",
    barra: "bg-zinc-700",
  },
  azul: {
    rotulo: "Azul (ilimitado)",
    bolinha: "bg-blue-600",
    texto: "text-blue-600 dark:text-blue-400",
    barra: "bg-blue-600",
  },
  sem_dado: {
    rotulo: "Sem dado",
    bolinha: "bg-muted-foreground/40",
    texto: "text-muted-foreground",
    barra: "bg-muted-foreground/40",
  },
};
const ORDEM: CorDaSinaleira[] = ["verde", "amarelo", "vermelho", "preto", "azul", "sem_dado"];

const n = (v: number | null, casas = 0) =>
  v === null
    ? "—"
    : v.toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: casas });
const dataBr = (iso: string | null) =>
  iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—";

/** Cor do número da faixa de vencimento: quanto mais perto, mais quente. */
function tomDaFaixa(id: FaixaDeVencimento) {
  if (id === "vencido" || id === "sem_data") return "text-muted-foreground";
  if (id === "menos1" || id === "m1" || id === "m2") return "text-red-600 dark:text-red-400";
  if (id === "m3" || id === "m4" || id === "m5") return "text-amber-600 dark:text-amber-400";
  return "text-emerald-600 dark:text-emerald-400";
}

type Ordem = { coluna: keyof LinhaDaSinaleira; desc: boolean };

export function PainelDaSinaleira() {
  const fn = useServerFn(painelDaSinaleira);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["cs-sinaleira-painel"],
    queryFn: () => fn(),
    staleTime: 5 * 60_000,
  });
  const [cor, setCor] = useState<CorDaSinaleira | "">("");
  // Consultoria não é acompanhada pela sinaleira: por padrão só empresas.
  const [publico, setPublico] = useState<PublicoDaSinaleira>("empresa");
  // Vários CS e responsáveis de uma vez; vazio = todos.
  const [cs, setCs] = useState<string[]>([]);
  const [resp, setResp] = useState<string[]>([]);
  const [faixa, setFaixa] = useState<FaixaDeVencimento | "">("");
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<Ordem>({ coluna: "conta", desc: false });
  const [explicar, setExplicar] = useState(false);
  const [limite, setLimite] = useState(200);
  // Contas tiradas da visualização (lista do time, com quem tirou).
  const [verOcultas, setVerOcultas] = useState(false);
  const qc = useQueryClient();
  const ocultarFn = useServerFn(ocultarNaSinaleira);
  const [mexendo, setMexendo] = useState<string | null>(null);
  const ocultas = useMemo(
    () => new Map((data?.ocultas ?? []).map((o) => [o.clientUid, o])),
    [data],
  );
  const alternarOculta = async (clientUid: string, conta: string, ocultar: boolean) => {
    setMexendo(clientUid);
    try {
      const r = await ocultarFn({ data: { clientUid, ocultar } });
      qc.setQueryData(["cs-sinaleira-painel"], (old: typeof data) =>
        old ? { ...old, ocultas: r.ocultas } : old,
      );
      toast.success(
        ocultar
          ? `${conta} saiu da sinaleira (veja em "Ocultas")`
          : `${conta} voltou para a sinaleira`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar");
    } finally {
      setMexendo(null);
    }
  };

  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const todas = useMemo(
    () => (data?.linhas ?? []).filter((l) => ocultas.has(l.clientUid) === verOcultas),
    [data, ocultas, verOcultas],
  );
  const contagem = useMemo(() => {
    const consultoria = todas.filter((l) => l.consultoria).length;
    return { empresa: todas.length - consultoria, consultoria, todas: todas.length };
  }, [todas]);
  const linhas = useMemo(() => todas.filter((l) => passaNoPublico(l, publico)), [todas, publico]);
  const resumo = useMemo(() => resumoDaSinaleira(linhas, hoje), [linhas, hoje]);
  const opcoes = (k: "cs" | "responsavel") =>
    [...new Set(linhas.map((l) => l[k]).filter((v): v is string => !!v))].sort((a, b) =>
      a.localeCompare(b, "pt-BR"),
    );
  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const lista = linhas.filter(
      (l) =>
        (!cor || l.cor === cor) &&
        (cs.length === 0 || (!!l.cs && cs.includes(l.cs))) &&
        (resp.length === 0 || (!!l.responsavel && resp.includes(l.responsavel))) &&
        (!faixa || faixaDeVencimento(l.expCreditos, hoje) === faixa) &&
        (!q || `${l.conta} ${l.login ?? ""}`.toLowerCase().includes(q)),
    );
    const { coluna, desc } = ordem;
    return [...lista].sort((a, b) => {
      const va = a[coluna];
      const vb = b[coluna];
      if (va === vb) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      const r =
        typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb), "pt-BR");
      return desc ? -r : r;
    });
  }, [linhas, cor, cs, resp, faixa, busca, ordem, hoje]);
  const ordenar = (coluna: keyof LinhaDaSinaleira) =>
    setOrdem((o) => ({ coluna, desc: o.coluna === coluna ? !o.desc : false }));

  if (isLoading)
    return (
      <p className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando a sinaleira…
      </p>
    );
  if (error) return <p className="p-6 text-sm text-destructive">{error.message}</p>;
  if (!data?.semana)
    return (
      <p className="p-6 text-sm text-muted-foreground">
        Ainda não chegou nenhuma sinaleira do robô.
      </p>
    );

  const Th = ({
    c,
    children,
    dir,
  }: {
    c: keyof LinhaDaSinaleira;
    children: string;
    dir?: boolean;
  }) => (
    <th className={`whitespace-nowrap px-2 py-2 font-medium ${dir ? "text-right" : "text-left"}`}>
      <button type="button" onClick={() => ordenar(c)} className="hover:text-foreground">
        {children}
        {ordem.coluna === c ? (ordem.desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Sinaleira de Créditos PDA</h2>
          <p className="text-[13px] text-muted-foreground">
            Atualizada automaticamente toda segunda-feira. Semana exibida: {dataBr(data.semana)}
            {data.rodada?.aba ? ` · aba ${data.rodada.aba}` : ""}.
          </p>
          {data.rodada?.planilha && /^https?:\/\//.test(data.rodada.planilha) && (
            <a
              href={data.rodada.planilha}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[13px] text-primary underline"
            >
              Ver planilha com os dados brutos <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="radiogroup"
            aria-label="Mostrar empresas ou consultorias"
            className="inline-flex rounded-lg border p-0.5 text-[13px]"
          >
            {(
              [
                ["empresa", "Empresas"],
                ["consultoria", "Consultorias"],
                ["todas", "Todas"],
              ] as const
            ).map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={publico === id}
                onClick={() => setPublico(id)}
                className={`rounded-md px-2.5 py-1 ${
                  publico === id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {rotulo} <span className="tabular-nums opacity-70">{n(contagem[id])}</span>
              </button>
            ))}
          </div>
          <Button
            variant={verOcultas ? "default" : "outline"}
            size="sm"
            onClick={() => setVerOcultas((v) => !v)}
            title="Contas tiradas da visualização pelo time"
          >
            <EyeOff className="mr-1.5 h-3.5 w-3.5" />
            {verOcultas ? "Voltar à sinaleira" : `Ocultas ${n(ocultas.size)}`}
          </Button>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        </div>
      </header>

      <section className="rounded-xl border">
        <button
          type="button"
          onClick={() => setExplicar((v) => !v)}
          className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium"
          aria-expanded={explicar}
        >
          {explicar ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          Como funciona a sinaleira
        </button>
        {explicar && (
          <div className="grid gap-4 border-t px-4 py-3 text-[13px] text-muted-foreground md:grid-cols-2">
            <div>
              <p className="mb-1">
                Comparamos o <strong className="text-foreground">ritmo necessário</strong> de
                consumo para zerar o saldo até o fim do contrato com o{" "}
                <strong className="text-foreground">consumo real do último mês</strong>.
              </p>
              <p>Meta mensal = saldo atual ÷ meses restantes de licença</p>
              <p>Comparativo = consumo do último mês ÷ meta mensal</p>
            </div>
            <ul className="space-y-0.5">
              <li>
                🟢 Verde: consumo acima da meta (acelerando, provavelmente vai recarregar), ou saldo
                zerado com a conta ainda válida
              </li>
              <li>🟡 Amarelo: consumo perto da meta (ritmo exato)</li>
              <li>🔴 Vermelho: consumo abaixo da meta (vai sobrar saldo)</li>
              <li>⚫ Preto: conta ou créditos expirados (ou conta desabilitada)</li>
              <li>🔵 Azul: licença ilimitada (Sicredi)</li>
              <li>⚪ Sem dado: conta sem base ou sem dados na rodada</li>
            </ul>
          </div>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <button
          type="button"
          onClick={() => setCor("")}
          className={`rounded-xl border p-3 text-left ${cor === "" ? "ring-1 ring-primary" : "hover:bg-muted/40"}`}
        >
          <p className="text-xs text-muted-foreground">Total de contas</p>
          <p className="text-2xl font-semibold tabular-nums">{n(resumo.total)}</p>
        </button>
        {ORDEM.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCor(cor === c ? "" : c)}
            className={`rounded-xl border p-3 text-left ${cor === c ? "ring-1 ring-primary" : "hover:bg-muted/40"}`}
          >
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={`h-2.5 w-2.5 rounded-full ${COR[c].bolinha}`} />
              {COR[c].rotulo}
            </p>
            <p className={`text-2xl font-semibold tabular-nums ${COR[c].texto}`}>
              {n(resumo.porCor[c])}
            </p>
          </button>
        ))}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Bases × vencimento dos créditos</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {FAIXAS_DE_VENCIMENTO.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFaixa(faixa === f.id ? "" : f.id)}
              className={`rounded-lg border px-3 py-2 text-left ${faixa === f.id ? "ring-1 ring-primary" : "hover:bg-muted/40"}`}
            >
              <p className="text-[11px] text-muted-foreground">{f.rotulo}</p>
              <p className={`text-lg font-semibold tabular-nums ${tomDaFaixa(f.id)}`}>
                {n(resumo.porFaixa[f.id])}
              </p>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Distribuição por sinaleira</h3>
        <div className="flex h-4 w-full overflow-hidden rounded-full bg-muted">
          {ORDEM.filter((c) => resumo.porCor[c] > 0).map((c) => (
            <div
              key={c}
              className={COR[c].barra}
              style={{ width: `${(resumo.porCor[c] / Math.max(resumo.total, 1)) * 100}%` }}
              title={`${COR[c].rotulo}: ${resumo.porCor[c]}`}
            />
          ))}
        </div>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {ORDEM.filter((c) => resumo.porCor[c] > 0).map((c) => (
            <span key={c} className="inline-flex items-center gap-1">
              <span className={`h-2 w-2 rounded-full ${COR[c].bolinha}`} />
              {COR[c].rotulo} {Math.round((resumo.porCor[c] / Math.max(resumo.total, 1)) * 100)}%
            </span>
          ))}
        </p>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Conta ou login PDA"
              className="h-8 w-56 pl-8 text-xs"
            />
          </div>
          <select
            value={cor}
            onChange={(e) => setCor(e.target.value as CorDaSinaleira | "")}
            className="h-8 rounded-md border bg-background px-2 text-xs"
            aria-label="Sinaleira"
          >
            <option value="">Todas as sinaleiras</option>
            {ORDEM.map((c) => (
              <option key={c} value={c}>
                {COR[c].rotulo}
              </option>
            ))}
          </select>
          <MultiSelectPessoas
            className="w-40"
            aria-label="CS"
            todos="Todos os CS"
            plural="CS"
            buscar="Buscar CS…"
            opcoes={opcoes("cs").map((v) => ({ id: v, nome: v }))}
            value={cs}
            onChange={setCs}
          />
          <MultiSelectPessoas
            className="w-44"
            aria-label="Responsável"
            todos="Todos os responsáveis"
            plural="responsáveis"
            buscar="Buscar responsável…"
            opcoes={opcoes("responsavel").map((v) => ({ id: v, nome: v }))}
            value={resp}
            onChange={setResp}
          />
          <select
            value={faixa}
            onChange={(e) => setFaixa(e.target.value as FaixaDeVencimento | "")}
            className="h-8 rounded-md border bg-background px-2 text-xs"
            aria-label="Vencimento"
          >
            <option value="">Todos os vencimentos</option>
            {FAIXAS_DE_VENCIMENTO.map((f) => (
              <option key={f.id} value={f.id}>
                {f.rotulo}
              </option>
            ))}
          </select>
          <span className="ml-auto text-xs text-muted-foreground">
            Mostrando {n(Math.min(filtradas.length, limite))} de {n(filtradas.length)} contas
          </span>
        </div>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-[12px]">
            <thead className="bg-muted/40 text-muted-foreground">
              <tr>
                <Th c="cor">Sinaleira</Th>
                <Th c="conta">Conta / base</Th>
                <Th c="login">Login PDA</Th>
                <Th c="cs">CS</Th>
                <Th c="responsavel">Responsável</Th>
                <Th c="saldo" dir>
                  Saldo
                </Th>
                <Th c="utilizados" dir>
                  Utilizados
                </Th>
                <Th c="ultimoMes" dir>
                  Últ. mês
                </Th>
                <Th c="mesesRestantes" dir>
                  Meses rest.
                </Th>
                <Th c="meta" dir>
                  Meta
                </Th>
                <Th c="comparativo" dir>
                  Comparativo
                </Th>
                <Th c="expCreditos">Exp. créditos</Th>
                <Th c="expConta">Exp. conta</Th>
                <Th c="tipo">Tipo</Th>
                <th className="px-2 py-2">
                  <span className="sr-only">Ocultar</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtradas.slice(0, limite).map((l) => (
                <tr
                  key={l.clientUid}
                  className="border-t hover:bg-muted/30"
                  title={l.motivo ?? undefined}
                >
                  <td className="px-2 py-1.5">
                    <span className="inline-flex items-center gap-1.5">
                      <span className={`h-2.5 w-2.5 rounded-full ${COR[l.cor].bolinha}`} />
                      <span className="sr-only">{COR[l.cor].rotulo}</span>
                    </span>
                  </td>
                  <td className="max-w-[16rem] truncate px-2 py-1.5">
                    <Link
                      to="/empresas/$uid"
                      params={{ uid: l.clientUid }}
                      className="font-medium hover:underline"
                    >
                      {l.conta}
                    </Link>
                  </td>
                  <td className="max-w-[10rem] truncate px-2 py-1.5 text-muted-foreground">
                    {l.login ?? "—"}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5">{l.cs ?? "—"}</td>
                  <td className="whitespace-nowrap px-2 py-1.5">{l.responsavel ?? "—"}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{n(l.saldo)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{n(l.utilizados)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{n(l.ultimoMes)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{n(l.mesesRestantes)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{n(l.meta, 1)}</td>
                  <td className={`px-2 py-1.5 text-right tabular-nums ${COR[l.cor].texto}`}>
                    {n(l.comparativo, 1)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                    {dataBr(l.expCreditos)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                    {dataBr(l.expConta)}
                  </td>
                  <td className="px-2 py-1.5 text-muted-foreground">{l.tipo ?? "—"}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right">
                    {verOcultas && ocultas.get(l.clientUid)?.por && (
                      <span className="mr-1 text-[11px] text-muted-foreground">
                        por {ocultas.get(l.clientUid)?.por}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={mexendo === l.clientUid}
                      onClick={() => alternarOculta(l.clientUid, l.conta, !verOcultas)}
                      title={verOcultas ? "Mostrar de novo na sinaleira" : "Tirar da sinaleira"}
                      aria-label={
                        verOcultas ? `Mostrar ${l.conta} de novo` : `Tirar ${l.conta} da sinaleira`
                      }
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                    >
                      {verOcultas ? (
                        <Eye className="h-3.5 w-3.5" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </td>
                </tr>
              ))}
              {filtradas.length === 0 && (
                <tr>
                  <td colSpan={15} className="px-3 py-6 text-center text-muted-foreground">
                    {verOcultas ? "Nenhuma conta oculta." : "Nenhuma conta nesse filtro."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {filtradas.length > limite && (
          <Button variant="outline" size="sm" onClick={() => setLimite((v) => v + 300)}>
            Mostrar mais contas
          </Button>
        )}
      </section>
    </div>
  );
}
