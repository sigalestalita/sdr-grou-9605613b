import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getPainelSdrMetas } from "@/lib/sdr/metas-qualificacao.functions";
import { pctDaMeta, textoDaMeta, type LinhaDoPainel } from "@/lib/sdr/metas-qualificacao";

/** "dezembro de 2026", a partir de YYYY-MM-01. */
export function rotuloDoMes(periodo: string) {
  const [y, m] = periodo.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, 1)).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function passoDeMes(periodo: string, delta: number) {
  const [y, m] = periodo.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${d.getUTCFullYear()}-${mm}-01`;
}

function Barra({
  rotulo,
  realizado,
  meta,
}: {
  rotulo: string;
  realizado: number;
  meta: number | null;
}) {
  const pct = pctDaMeta(realizado, meta);
  return (
    <div className="min-w-[140px] flex-1">
      <div className="flex items-baseline justify-between gap-2 text-[12px]">
        <span className="text-muted-foreground">{rotulo}</span>
        <span className="font-semibold tabular-nums">{textoDaMeta(realizado, meta)}</span>
      </div>
      {pct != null && (
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

function temperaturasDaLinha(l: LinhaDoPainel) {
  if (l.porTemperatura.length === 0) return "—";
  return l.porTemperatura.map((t) => `${t.rotulo} ${t.n}`).join(" · ");
}

/** Duas metas da pessoa no mês, no Início. Some se ela não tiver meta. */
export function FaixaMetasSdr({ userId }: { userId?: string }) {
  const fn = useServerFn(getPainelSdrMetas);
  const q = useQuery({
    queryKey: ["sdr-metas", "faixa"],
    queryFn: () => fn({ data: {} }),
    staleTime: 60_000,
  });
  const d = q.data;
  if (!d || d.migrationPendente) return null;
  const id = userId ?? d.eu;
  const linha = d.linhas.find((l) => l.userId === id);
  if (!linha || (linha.metaAgendas == null && linha.metaQualificadas == null)) return null;

  return (
    <Link
      to="/sdr-metas"
      className="flex flex-wrap items-center gap-4 rounded-xl border bg-card px-4 py-3 hover:border-primary/40"
    >
      <div className="min-w-[8rem]">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Metas de {rotuloDoMes(d.periodo)}
        </p>
        <p className="text-[13px] font-medium">{linha.nome}</p>
      </div>
      <Barra rotulo="Agendas marcadas" realizado={linha.marcadas} meta={linha.metaAgendas} />
      <Barra rotulo="Qualificadas" realizado={linha.qualificadas} meta={linha.metaQualificadas} />
      {(linha.remarcadas ?? 0) > 0 && (
        <p
          className="text-[11px] text-muted-foreground"
          title="Remarcar não soma em agendas marcadas: a agenda conta uma vez, no mês da primeira marcação."
        >
          {linha.remarcadas} remarcada{linha.remarcadas === 1 ? "" : "s"} no mês
        </p>
      )}
    </Link>
  );
}

export function TabelaMetasSdr({ periodo, linhas }: { periodo: string; linhas: LinhaDoPainel[] }) {
  if (linhas.length === 0) {
    return (
      <p className="text-[13px] text-muted-foreground">
        Nenhuma meta nem reunião de empresa em {rotuloDoMes(periodo)}.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="py-1.5 pr-3 font-medium">Pessoa</th>
            <th className="py-1.5 pr-3 font-medium">Agendas marcadas</th>
            <th className="py-1.5 pr-3 font-medium">Qualificadas</th>
            <th
              className="py-1.5 pr-3 font-medium"
              title="Remarcações no mês. Não somam em agendas marcadas."
            >
              Remarcações
            </th>
            <th className="py-1.5 font-medium">Por temperatura</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.userId} className="border-t">
              <td className="py-2 pr-3 font-medium">{l.nome}</td>
              <td className="py-2 pr-3">
                <Barra rotulo="" realizado={l.marcadas} meta={l.metaAgendas} />
              </td>
              <td className="py-2 pr-3">
                <Barra rotulo="" realizado={l.qualificadas} meta={l.metaQualificadas} />
              </td>
              <td className="py-2 pr-3 tabular-nums">{l.remarcadas ?? 0}</td>
              <td className="py-2 text-[12px] text-muted-foreground">{temperaturasDaLinha(l)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Tabela do mês corrente, para o bloco de gestão no Início. */
export function TabelaMetasNoInicio() {
  const fn = useServerFn(getPainelSdrMetas);
  const q = useQuery({
    queryKey: ["sdr-metas", "inicio"],
    queryFn: () => fn({ data: {} }),
    staleTime: 60_000,
  });
  const d = q.data;
  if (!d || d.migrationPendente || d.linhas.length === 0) return null;
  return (
    <div className="mt-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <p className="section-label">Metas do mês · {rotuloDoMes(d.periodo)}</p>
        <Link to="/sdr-metas" className="text-[12px] text-primary hover:underline">
          Abrir metas
        </Link>
      </div>
      <TabelaMetasSdr periodo={d.periodo} linhas={d.linhas} />
    </div>
  );
}
