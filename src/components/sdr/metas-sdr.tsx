import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getPainelSdrMetas, type IndicadoresDaSdr } from "@/lib/sdr/metas-qualificacao.functions";
import type { MetasDosIndicadores } from "@/lib/sdr/indicadores-sdr";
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

/** Minutos de horário comercial em texto: 12 min, 3h10, 1,5 dia útil (10h). */
function tempoUtil(min: number | null) {
  if (min == null) return "—";
  if (min < 60) return `${Math.round(min)} min`;
  if (min < 600) {
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
  }
  const dias = Math.round((min / 600) * 10) / 10;
  return `${dias.toLocaleString("pt-BR")} dia${dias === 1 ? "" : "s"} útil${dias === 1 ? "" : "eis"}`;
}

function pct(n: number, total: number) {
  return total ? Math.round((n / total) * 100) : null;
}

function Tom({ ok, children }: { ok: boolean | null; children: React.ReactNode }) {
  const cor =
    ok == null
      ? "text-foreground"
      : ok
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-rose-600 dark:text-rose-400";
  return <span className={`text-[20px] font-semibold tabular-nums ${cor}`}>{children}</span>;
}

/**
 * Indicadores da SDR além das agendas (pedido da Mariana Uebel, 21/12/2026):
 * primeiro contato e resposta na conversa (meta: até N min, horário comercial),
 * no-show (meta: abaixo de X%) e contatos realizados. Regras em
 * src/lib/sdr/indicadores-sdr.ts.
 */
export function IndicadoresSdr({
  linhas,
  metas,
}: {
  linhas: Array<LinhaDoPainel & { indicadores?: IndicadoresDaSdr }>;
  metas: MetasDosIndicadores;
}) {
  const com = linhas.filter((l) => l.indicadores);
  if (com.length === 0) return null;
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-[15px] font-semibold">Indicadores do mês</h2>
        <p className="max-w-2xl text-[12px] text-muted-foreground">
          Tempos em horário comercial (seg. a sex., 8h–18h): lead que chega às 22h começa a contar
          às 8h. Só conta o que a SDR fez: mensagem da IA, disparo automático e o histórico
          importado do celular ficam de fora. Consultoria não entra. Melhora na redação e
          comunicação é avaliação da gestão e não vira número aqui.
        </p>
      </div>
      {com.map((l) => {
        const ind = l.indicadores!;
        const pc = ind.primeiroContato;
        const pcPct = pct(pc.dentroDaMeta, pc.contatados);
        const ns = ind.noShow;
        const c = ind.contatos;
        return (
          <div key={l.userId} className="space-y-3 rounded-xl border bg-card p-4">
            <p className="text-[13px] font-semibold">{l.nome}</p>
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-lg border p-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Primeiro contato com lead novo
                </p>
                <p className="mt-1">
                  <Tom ok={null}>{pcPct == null ? "—" : `${pcPct}%`}</Tom>{" "}
                  <span className="text-[12px] text-muted-foreground">
                    em até {metas.respostaMinutos} min
                  </span>
                </p>
                <p className="mt-1 text-[12px] text-muted-foreground">
                  Mediana {tempoUtil(pc.medianaMin)} · {pc.contatados} de {pc.leads} leads novos já
                  contatados
                  {pc.semContato > 0 && (
                    <span className="text-rose-600 dark:text-rose-400">
                      {" "}
                      · {pc.semContato} sem contato
                    </span>
                  )}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Do lead entrar até a primeira ação dela (ligação, WhatsApp, e-mail ou LinkedIn).
                  Por lead.
                </p>
              </div>

              <div className="rounded-lg border p-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Resposta na conversa (WhatsApp)
                </p>
                {ind.respostaPorNumero.length === 0 ? (
                  <p className="mt-1 text-[12px] text-muted-foreground">Sem conversas no mês.</p>
                ) : (
                  <ul className="mt-1 space-y-1.5">
                    {ind.respostaPorNumero.map((r) => {
                      const p = pct(r.dentroDaMeta, r.respondidas);
                      return (
                        <li key={r.conta} className="text-[12px]">
                          <span className="font-medium">{r.conta}:</span>{" "}
                          <span>
                            {p == null ? "—" : `${p}% em até ${metas.respostaMinutos} min`}
                          </span>
                          <span className="text-muted-foreground">
                            {" "}
                            · mediana {tempoUtil(r.medianaMin)} · {r.respondidas} respostas
                            {r.semResposta > 0 ? ` · ${r.semResposta} sem resposta` : ""}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Cada vez que o lead escreve, o tempo até ela responder. Se a IA respondeu antes,
                  não conta.
                </p>
              </div>

              <div className="rounded-lg border p-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  No-show
                </p>
                <p className="mt-1">
                  <Tom ok={ns.pct == null ? null : ns.pct < metas.noShowMaxPct}>
                    {ns.pct == null ? "—" : `${ns.pct.toLocaleString("pt-BR")}%`}
                  </Tom>{" "}
                  <span className="text-[12px] text-muted-foreground">
                    meta: abaixo de {metas.noShowMaxPct}%
                  </span>
                </p>
                <p className="mt-1 text-[12px] text-muted-foreground">
                  {ns.noShow} no-show de {ns.aconteceram} reuniões do mês (realizadas + no-show;
                  cancelada não entra)
                </p>
              </div>
            </div>

            <div className="rounded-lg border p-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Contatos realizados no mês
              </p>
              <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
                <span>
                  <span className="font-semibold tabular-nums">{c.total}</span> no total
                </span>
                <span>
                  <span className="font-semibold tabular-nums">{c.ligacoes}</span> ligações
                </span>
                <span>
                  <span className="font-semibold tabular-nums">{c.whatsapp}</span> WhatsApp
                </span>
                <span>
                  <span className="font-semibold tabular-nums">{c.email}</span> e-mails
                </span>
                <span>
                  <span className="font-semibold tabular-nums">{c.linkedin}</span> LinkedIn
                </span>
                <span className="text-muted-foreground">
                  {c.leads} leads em {c.diasComContato} dia{c.diasComContato === 1 ? "" : "s"}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Toques registrados na cadência pela SDR. Etapas do mesmo lead e canal marcadas no
                mesmo minuto contam uma vez
                {c.emLote > 0 ? ` (${c.emLote} marcadas em lote ficaram de fora)` : ""}.
              </p>
            </div>
          </div>
        );
      })}
    </section>
  );
}
