import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  IndicadoresSdr,
  passoDeMes,
  rotuloDoMes,
  TabelaMetasSdr,
} from "@/components/sdr/metas-sdr";
import {
  periodoAtual,
  type MetaGravada,
  type TemperaturaConfig,
} from "@/lib/sdr/metas-qualificacao";
import {
  criarTemperaturaSdr,
  getPainelSdrMetas,
  removerExcecaoMetaSdr,
  salvarMetaSdr,
  salvarMetasDosIndicadores,
  salvarTemperaturaSdr,
  type PainelSdr,
} from "@/lib/sdr/metas-qualificacao.functions";

export const Route = createFileRoute("/_app/sdr-metas")({
  head: () => ({
    meta: [
      { title: "Metas SDR | Grou Compass" },
      {
        name: "description",
        content: "Agendas marcadas e qualificadas de cada SDR, e a lista de temperaturas.",
      },
    ],
  }),
  component: MetasSdrPage,
});

function MetasSdrPage() {
  const fn = useServerFn(getPainelSdrMetas);
  const [periodo, setPeriodo] = useState(periodoAtual);
  const q = useQuery({
    queryKey: ["sdr-metas", periodo],
    queryFn: () => fn({ data: { periodo } }),
  });
  const d = q.data;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 pb-16">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Metas SDR</h1>
          <p className="mt-1 max-w-xl text-[13px] text-muted-foreground">
            Agendas marcadas no mês em que a SDR marcou, e agendas qualificadas no mês da reunião.
            Qualificada é reunião realizada com temperatura que a gestão marcou. Consultoria não
            entra.
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="outline"
            aria-label="Mês anterior"
            onClick={() => setPeriodo((p) => passoDeMes(p, -1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-36 text-center text-[13px] font-medium capitalize">
            {rotuloDoMes(periodo)}
          </span>
          <Button
            size="icon"
            variant="outline"
            aria-label="Próximo mês"
            onClick={() => setPeriodo((p) => passoDeMes(p, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {q.isLoading && <p className="text-[13px] text-muted-foreground">Carregando…</p>}
      {q.error && (
        <p className="text-[13px] text-destructive">
          {q.error instanceof Error ? q.error.message : "Erro ao carregar"}
        </p>
      )}
      {d?.migrationPendente && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px]">
          A migration ainda não foi aplicada. O arquivo é{" "}
          <span className="font-medium">
            supabase/migrations/20261206180000_sdr_metas_qualificacao.sql
          </span>
          . O rollback está em supabase/rollbacks, com o mesmo nome.
        </p>
      )}
      {d && !d.migrationPendente && <TabelaMetasSdr periodo={d.periodo} linhas={d.linhas} />}
      {d && !d.migrationPendente && <IndicadoresSdr linhas={d.linhas} metas={d.metasIndicadores} />}
      {d?.podeEditar && !d.migrationPendente && <Configuracao painel={d} periodo={periodo} />}
    </div>
  );
}

function Configuracao({ painel, periodo }: { painel: PainelSdr; periodo: string }) {
  return (
    <div className="space-y-8 border-t pt-6">
      <section className="space-y-3">
        <div>
          <h2 className="text-[15px] font-semibold">Temperaturas</h2>
          <p className="text-[12px] text-muted-foreground">
            A lista que o executivo vê ao registrar a reunião. “Qualifica” entra na meta de 30.
          </p>
        </div>
        <ul className="space-y-2">
          {painel.temperaturas.map((t) => (
            <TemperaturaLinha key={t.slug} t={t} />
          ))}
        </ul>
        <NovaTemperatura />
      </section>

      <MetasDosIndicadoresForm painel={painel} />

      <section className="space-y-3">
        <div>
          <h2 className="text-[15px] font-semibold">Metas por SDR</h2>
          <p className="text-[12px] text-muted-foreground">
            O padrão vale todo mês. Salvar um mês grava os dois números daquele mês: campo vazio não
            herda o padrão, fica sem essa meta. “Usar o padrão” apaga a exceção. Quem não tem
            número, como a Mariana, não tem meta.
          </p>
        </div>
        <ul className="space-y-3">
          {painel.sdrs.map((s) => (
            <MetaDaSdr key={`${s.id}-${periodo}`} sdr={s} metas={painel.metas} periodo={periodo} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function TemperaturaLinha({ t }: { t: TemperaturaConfig }) {
  const salvarFn = useServerFn(salvarTemperaturaSdr);
  const qc = useQueryClient();
  const [rotulo, setRotulo] = useState(t.rotulo);
  const [qualifica, setQualifica] = useState(t.qualifica);
  const [ativa, setAtiva] = useState(t.ativa);
  const salvar = useMutation({
    mutationFn: () =>
      salvarFn({
        data: { slug: t.slug, rotulo, ordem: t.ordem, qualifica, ativa },
      }),
    onSuccess: () => {
      toast.success("Temperatura salva");
      qc.invalidateQueries({ queryKey: ["sdr-metas"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  return (
    <li className="flex flex-wrap items-center gap-2">
      <Input value={rotulo} onChange={(e) => setRotulo(e.target.value)} className="h-8 w-40" />
      <label className="flex items-center gap-1.5 text-[12px]">
        <input
          type="checkbox"
          checked={qualifica}
          onChange={(e) => setQualifica(e.target.checked)}
        />
        Qualifica
      </label>
      <label className="flex items-center gap-1.5 text-[12px]">
        <input type="checkbox" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} />
        Ativa
      </label>
      <Button
        size="sm"
        variant="outline"
        disabled={salvar.isPending || !rotulo.trim()}
        onClick={() => salvar.mutate()}
      >
        Salvar
      </Button>
    </li>
  );
}

function NovaTemperatura() {
  const criarFn = useServerFn(criarTemperaturaSdr);
  const qc = useQueryClient();
  const [rotulo, setRotulo] = useState("");
  const [qualifica, setQualifica] = useState(false);
  const criar = useMutation({
    mutationFn: () => criarFn({ data: { rotulo, qualifica } }),
    onSuccess: () => {
      toast.success("Temperatura criada");
      setRotulo("");
      qc.invalidateQueries({ queryKey: ["sdr-metas"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        value={rotulo}
        onChange={(e) => setRotulo(e.target.value)}
        placeholder="Nova temperatura"
        className="h-8 w-40"
      />
      <label className="flex items-center gap-1.5 text-[12px]">
        <input
          type="checkbox"
          checked={qualifica}
          onChange={(e) => setQualifica(e.target.checked)}
        />
        Qualifica
      </label>
      <Button size="sm" disabled={criar.isPending || !rotulo.trim()} onClick={() => criar.mutate()}>
        Adicionar
      </Button>
    </div>
  );
}

function campo(v: number | null | undefined) {
  return v == null ? "" : String(v);
}

function numero(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function MetaDaSdr({
  sdr,
  metas,
  periodo,
}: {
  sdr: { id: string; nome: string };
  metas: MetaGravada[];
  periodo: string;
}) {
  const salvarFn = useServerFn(salvarMetaSdr);
  const removerFn = useServerFn(removerExcecaoMetaSdr);
  const qc = useQueryClient();
  const padrao = metas.find((m) => m.userId === sdr.id && m.periodo == null);
  const excecao = metas.find((m) => m.userId === sdr.id && m.periodo === periodo);
  const [agendas, setAgendas] = useState(campo(padrao?.metaAgendas));
  const [qualificadas, setQualificadas] = useState(campo(padrao?.metaQualificadas));
  const [agendasMes, setAgendasMes] = useState(campo(excecao?.metaAgendas));
  const [qualificadasMes, setQualificadasMes] = useState(campo(excecao?.metaQualificadas));

  const invalida = () => qc.invalidateQueries({ queryKey: ["sdr-metas"] });
  const falhou = (e: unknown) => toast.error(e instanceof Error ? e.message : "Erro");

  const salvarPadrao = useMutation({
    mutationFn: () =>
      salvarFn({
        data: {
          userId: sdr.id,
          periodo: null,
          metaAgendas: numero(agendas),
          metaQualificadas: numero(qualificadas),
        },
      }),
    onSuccess: () => {
      toast.success("Padrão salvo");
      invalida();
    },
    onError: falhou,
  });
  const salvarMes = useMutation({
    mutationFn: () =>
      salvarFn({
        data: {
          userId: sdr.id,
          periodo,
          metaAgendas: numero(agendasMes),
          metaQualificadas: numero(qualificadasMes),
        },
      }),
    onSuccess: () => {
      toast.success(`Exceção de ${rotuloDoMes(periodo)} salva`);
      invalida();
    },
    onError: falhou,
  });
  const remover = useMutation({
    mutationFn: () => removerFn({ data: { userId: sdr.id, periodo } }),
    onSuccess: () => {
      toast.success("Este mês voltou ao padrão");
      setAgendasMes("");
      setQualificadasMes("");
      invalida();
    },
    onError: falhou,
  });

  return (
    <li className="rounded-lg border p-3">
      <p className="mb-2 text-[13px] font-medium">{sdr.nome}</p>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1">
          <p className="text-[11px] text-muted-foreground">Padrão, todo mês</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Input
              inputMode="numeric"
              value={agendas}
              onChange={(e) => setAgendas(e.target.value)}
              placeholder="Marcadas"
              aria-label={`Agendas marcadas de ${sdr.nome}`}
              className="h-8 w-24"
            />
            <Input
              inputMode="numeric"
              value={qualificadas}
              onChange={(e) => setQualificadas(e.target.value)}
              placeholder="Qualificadas"
              aria-label={`Qualificadas de ${sdr.nome}`}
              className="h-8 w-28"
            />
            <Button
              size="sm"
              variant="outline"
              disabled={salvarPadrao.isPending}
              onClick={() => salvarPadrao.mutate()}
            >
              Salvar padrão
            </Button>
          </div>
        </div>
        <div className="space-y-1">
          <p className="text-[11px] text-muted-foreground">
            Só em {rotuloDoMes(periodo)}
            {excecao ? " · exceção gravada" : ""}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Input
              inputMode="numeric"
              value={agendasMes}
              onChange={(e) => setAgendasMes(e.target.value)}
              placeholder="Marcadas"
              aria-label={`Agendas deste mês de ${sdr.nome}`}
              className="h-8 w-24"
            />
            <Input
              inputMode="numeric"
              value={qualificadasMes}
              onChange={(e) => setQualificadasMes(e.target.value)}
              placeholder="Qualificadas"
              aria-label={`Qualificadas deste mês de ${sdr.nome}`}
              className="h-8 w-28"
            />
            <Button
              size="sm"
              variant="outline"
              disabled={salvarMes.isPending}
              onClick={() => salvarMes.mutate()}
            >
              Salvar o mês
            </Button>
            {excecao && (
              <Button
                size="sm"
                variant="ghost"
                disabled={remover.isPending}
                onClick={() => remover.mutate()}
              >
                Usar o padrão
              </Button>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

/** Metas de tempo de resposta e de no-show, para todas as SDRs. */
function MetasDosIndicadoresForm({ painel }: { painel: PainelSdr }) {
  const salvarFn = useServerFn(salvarMetasDosIndicadores);
  const qc = useQueryClient();
  const [resposta, setResposta] = useState(String(painel.metasIndicadores.respostaMinutos));
  const [noShow, setNoShow] = useState(String(painel.metasIndicadores.noShowMaxPct));
  const salvar = useMutation({
    mutationFn: () =>
      salvarFn({
        data: { respostaMinutos: Number(resposta), noShowMaxPct: Number(noShow) },
      }),
    onSuccess: () => {
      toast.success("Metas salvas");
      qc.invalidateQueries({ queryKey: ["sdr-metas"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-[15px] font-semibold">Metas dos indicadores</h2>
        <p className="text-[12px] text-muted-foreground">
          Valem para todas as SDRs. Tempo em horário comercial (seg. a sex., 8h–18h).
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-[12px]">
          <span className="text-muted-foreground">Responder o lead em até (min)</span>
          <Input
            type="number"
            min={1}
            value={resposta}
            onChange={(e) => setResposta(e.target.value)}
            className="h-8 w-28"
          />
        </label>
        <label className="space-y-1 text-[12px]">
          <span className="text-muted-foreground">No-show abaixo de (%)</span>
          <Input
            type="number"
            min={1}
            max={100}
            value={noShow}
            onChange={(e) => setNoShow(e.target.value)}
            className="h-8 w-28"
          />
        </label>
        <Button
          size="sm"
          variant="outline"
          disabled={salvar.isPending || !Number(resposta) || !Number(noShow)}
          onClick={() => salvar.mutate()}
        >
          Salvar
        </Button>
      </div>
    </section>
  );
}
