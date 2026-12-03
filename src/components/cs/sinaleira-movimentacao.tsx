import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  formatarDelta,
  formatarSemana,
  movimentacaoSemanal,
  rotuloCor,
  rotuloCorLongo,
  temMovimentoUtil,
  textoNumero,
  textoSaldo,
  type SemanaMovimento,
  type SnapshotSinaleira,
} from "@/lib/cs/sinaleira-movimentacao";

const COR_DOT: Record<string, string> = {
  azul: "bg-blue-600",
  verde: "bg-emerald-500",
  amarelo: "bg-amber-400",
  vermelho: "bg-red-500",
  preto: "bg-zinc-700",
  cinza: "bg-zinc-400",
  sem_dado: "bg-muted-foreground/30",
};

/** dd/MM. A data completa fica no título da célula e no tooltip. */
function semanaCurta(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}` : iso;
}

function classeDelta(n: number): string {
  if (n > 0) return "text-emerald-600 dark:text-emerald-400";
  if (n < 0) return "text-red-600 dark:text-red-400";
  return "text-muted-foreground";
}

function TextoDelta({ valor, saldo = false }: { valor: number | null; saldo?: boolean }) {
  if (valor == null) return null;
  const extra = saldo ? (valor > 0 ? " · recarga" : valor < 0 ? " · queda" : "") : "";
  return (
    <span className={saldo ? classeDelta(valor) : "text-muted-foreground"}>
      {" "}
      {formatarDelta(valor)}
      {extra}
    </span>
  );
}

/** Corpo do tooltip de cada bolinha. Também usado no teste, sem o Radix. */
export function DetalheDaSemana({ l }: { l: SemanaMovimento }) {
  return (
    <div className="space-y-0.5 text-left text-[11px] leading-snug">
      <p className="font-medium">{l.tab ?? `Semana de ${formatarSemana(l.weekStart)}`}</p>
      {l.tab ? (
        <p className="text-muted-foreground">Semana de {formatarSemana(l.weekStart)}</p>
      ) : null}
      <p>
        Cor: <span className="font-medium">{rotuloCorLongo(l.signal)}</span>
        {l.transicaoCor ? <span className="text-muted-foreground"> · {l.transicaoCor}</span> : null}
      </p>
      <p>
        Saldo atual: <span className="font-medium">{textoSaldo(l)}</span>
        <TextoDelta valor={l.deltaSaldo} saldo />
      </p>
      <p>
        Consumo 30d: <span className="font-medium">{textoNumero(l.consumo30d)}</span>
        <TextoDelta valor={l.deltaConsumo30d} />
      </p>
      <p>
        Créditos utilizados (total):{" "}
        <span className="font-medium">{textoNumero(l.utilizados)}</span>
        <TextoDelta valor={l.deltaUtilizados} />
      </p>
      <p>
        Meta mensal: <span className="font-medium">{textoNumero(l.metaMensal)}</span>
      </p>
      {l.motivo ? (
        <p>
          Motivo: <span className="font-medium">{l.motivo}</span>
        </p>
      ) : null}
    </div>
  );
}

function CelulaDeltaSaldo({ l }: { l: SemanaMovimento }) {
  if (l.deltaSaldo == null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={`font-medium ${classeDelta(l.deltaSaldo)}`}>
      {formatarDelta(l.deltaSaldo)}
      {l.recarga ? (
        <span className="block text-[9px] font-normal">recarga</span>
      ) : l.quedaSaldo ? (
        <span className="block text-[9px] font-normal">queda</span>
      ) : null}
    </span>
  );
}

/**
 * As 8 bolinhas da sinaleira com o saldo da semana e a mini-tabela de
 * movimentação. A tabela nasce aberta; um clique recolhe.
 */
export function SinaleiraComMovimento({
  snapshots,
  weeks,
  className,
}: {
  snapshots: readonly (SnapshotSinaleira | null | undefined)[] | null | undefined;
  weeks: readonly string[];
  className?: string;
}) {
  const linhas = movimentacaoSemanal(snapshots, weeks);
  const mostrar = temMovimentoUtil(linhas);
  const [aberta, setAberta] = useState(true);
  const recentePrimeiro = [...linhas].reverse();

  return (
    <div className={className}>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p className="section-label">Sinaleira PDA · 8 semanas</p>
        {mostrar ? (
          <button
            type="button"
            data-testid="sinaleira-movimentacao-toggle"
            aria-expanded={aberta}
            onClick={() => setAberta((v) => !v)}
            className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:bg-muted"
          >
            {aberta ? "Recolher" : "Movimentação"}
            <ChevronDown className={`h-3 w-3 transition-transform ${aberta ? "rotate-180" : ""}`} />
          </button>
        ) : null}
      </div>

      <TooltipProvider delayDuration={200}>
        <div className="flex items-center gap-1.5" data-testid="sinaleira-bolinhas">
          {linhas.map((l) => (
            <Tooltip key={l.weekStart}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-testid={`sinaleira-bolinha-${l.weekStart}`}
                  data-signal={l.signal}
                  aria-label={`${formatarSemana(l.weekStart)}: ${rotuloCorLongo(l.signal)}`}
                  className={`h-4 w-4 shrink-0 rounded-sm ${COR_DOT[l.signal] ?? COR_DOT.sem_dado} ${
                    l.mudouCor ? "ring-2 ring-amber-300/90 ring-offset-1 ring-offset-card" : ""
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                />
              </TooltipTrigger>
              <TooltipContent
                side="top"
                className="w-64 border bg-popover p-2.5 text-popover-foreground shadow-md"
              >
                <DetalheDaSemana l={l} />
              </TooltipContent>
            </Tooltip>
          ))}
        </div>
      </TooltipProvider>

      {mostrar && aberta ? (
        <div
          className="mt-2 overflow-x-auto rounded-md border"
          data-testid="sinaleira-movimentacao"
        >
          <table className="w-full border-collapse text-left text-[10px]">
            <caption className="sr-only">
              Movimentação de créditos das últimas semanas, da mais recente para a mais antiga
            </caption>
            <thead>
              <tr className="text-muted-foreground">
                {(
                  [
                    ["Semana", "text-left"],
                    ["Cor", "text-left"],
                    ["Saldo", "text-right"],
                    ["Δ Saldo", "text-right"],
                    ["Consumo 30d", "text-right"],
                    ["Total usado", "text-right"],
                  ] as const
                ).map(([nome, alinhamento]) => (
                  <th
                    key={nome}
                    className={`whitespace-normal px-0.5 py-1 align-bottom font-medium leading-tight ${alinhamento}`}
                  >
                    {nome}
                  </th>
                ))}
              </tr>
            </thead>
            {recentePrimeiro.map((l) => (
              <tbody
                key={l.weekStart}
                data-testid={`sinaleira-linha-${l.weekStart}`}
                data-week={l.weekStart}
                data-mudou-cor={l.mudouCor ? "1" : "0"}
                className={l.mudouCor ? "bg-amber-400/10" : undefined}
              >
                <tr className="border-t align-top">
                  <td
                    className="whitespace-nowrap px-0.5 py-1 tabular-nums"
                    title={`Semana de ${formatarSemana(l.weekStart)}`}
                  >
                    {semanaCurta(l.weekStart)}
                  </td>
                  <td className="px-0.5 py-1">
                    <span
                      className={`mr-1 inline-block h-2 w-2 rounded-sm align-middle ${COR_DOT[l.signal] ?? COR_DOT.sem_dado}`}
                    />
                    <span className="align-middle">{rotuloCor(l.signal)}</span>
                  </td>
                  <td
                    className={`px-0.5 py-1 text-right tabular-nums ${
                      l.ilimitado && l.saldoAtual == null
                        ? "font-medium text-blue-600 dark:text-blue-400"
                        : ""
                    }`}
                  >
                    {textoSaldo(l)}
                  </td>
                  <td className="px-0.5 py-1 text-right tabular-nums">
                    <CelulaDeltaSaldo l={l} />
                  </td>
                  <td className="px-0.5 py-1 text-right tabular-nums">
                    {textoNumero(l.consumo30d)}
                    {l.deltaConsumo30d != null ? (
                      <span className="block text-muted-foreground">
                        {formatarDelta(l.deltaConsumo30d)}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-0.5 py-1 text-right tabular-nums">
                    {textoNumero(l.utilizados)}
                    {l.deltaUtilizados != null ? (
                      <span className="block text-muted-foreground">
                        {formatarDelta(l.deltaUtilizados)}
                      </span>
                    ) : null}
                  </td>
                </tr>
                {l.motivo || l.transicaoCor ? (
                  <tr>
                    <td colSpan={6} className="px-0.5 pb-1.5 text-muted-foreground">
                      <span className="font-medium">Motivo / mudança: </span>
                      {l.transicaoCor ? (
                        <span className="mr-1 inline-flex rounded bg-amber-400/20 px-1 py-px font-medium text-amber-800 dark:text-amber-200">
                          {l.transicaoCor}
                        </span>
                      ) : null}
                      {l.motivo ? <span className="text-foreground">{l.motivo}</span> : null}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            ))}
          </table>
        </div>
      ) : null}
    </div>
  );
}
