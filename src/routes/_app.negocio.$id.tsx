import { AvisoDataPassada } from "@/components/comercial/aviso-data-passada";
import { createFileRoute, Link, useNavigate, useParams } from "@tanstack/react-router";
import { NomeEditavel } from "@/components/crm/nome-editavel";
import { Voltar, useVoltar } from "@/components/voltar";
import { ReunioesDoNegocio } from "@/components/reunioes-analisadas";
import { EmailsDoNegocio } from "@/components/comercial/emails-do-negocio";
import {
  AgendaDoNegocio,
  PassadaDeBastaoDoNegocio,
} from "@/components/comercial/agenda-do-negocio";
import { MarcoAgendaNoHistorico } from "@/components/comercial/marco-agenda";
import { comemorarVenda } from "@/components/comemoracao/comemoracao";
import { listarExecutivosDeNegocio } from "@/lib/espinha.functions";
import { Fragment, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  FileText,
  Mail,
  MessageCircle,
  Phone,
  RotateCcw,
  StickyNote,
  Users,
  Snowflake,
  XCircle,
} from "lucide-react";
import {
  funisDoNegocio,
  trocarFunilDoNegocio,
  fecharNegocio,
  getNegocio,
  atualizarHistoricoRdDoNegocio,
  concluirProximoPasso,
  moverEtapa,
  registrarAtividade,
  salvarNegocio,
  reabrirNegocio,
  desfazerVenda,
  TIPOS_ATIVIDADE,
} from "@/lib/comercial-negocio.functions";
import { centavosDeNumero } from "@/lib/moeda-br";
import { hojeSP } from "@/lib/datas-sp";
import { getFaturamentoNegocio } from "@/lib/faturamento.functions";
import {
  cnpjValido,
  documentoValido,
  conferirGanho,
  formatarCnpj,
  primeiroVencimento,
  proximaEmissao,
  resumoPolitica,
} from "@/lib/faturamento/politica";
import { PoliticaFaturamentoCard } from "@/components/faturamento/politica-card";
import { ContaAzulDoNegocio } from "@/components/faturamento/conta-azul";
import { BotaoMesclar, FaixaArquivado } from "@/components/mescla/mesclar-dialog";
import { BasesPda, RateioCnpjs, useJornada } from "@/components/faturamento/jornada";
import { salvarRateio, ultimoGanhoDaEmpresa } from "@/lib/jornada-faturamento.functions";
import { FaturamentoDoNegocio } from "@/components/faturamento/faturamento-do-negocio";
import { ItensNegocio } from "@/components/catalogo/itens-negocio";
import { getItensNegocio } from "@/lib/catalogo.functions";
import { totalItens } from "@/lib/catalogo/itens";
import { moedaComCentavos } from "@/lib/moeda-br";
import { ContratoDoNegocio } from "@/components/faturamento/contrato-e-turma";
import { PropostasDoNegocio } from "@/components/propostas/propostas-do-negocio";
import { AnexosDoNegocio } from "@/components/negocio/anexos-do-negocio";
import { FichaCadastralCard } from "@/components/fichas/ficha-cadastral";
import { CongelarDialog, FaixaCongelado } from "@/components/comercial/congelar-negocio";
import { MencionarPessoas } from "@/components/app-shell/mencionar-pessoas";
import { ContatosDoNegocio } from "@/components/comercial/contatos-do-negocio";
import { valorVazio } from "@/lib/ficha/campos-vazios";
import {
  AlternarVistaDaFicha,
  Cartao,
  ColunaDeCartoes,
  ModoDaFichaProvider,
  Recolhivel,
} from "@/components/ui/cartoes";
import { Button } from "@/components/ui/button";
import { MenuDeAcoes } from "@/components/layout/barra-de-ferramentas";
import { useVisualLigado } from "@/lib/use-visual";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/_app/negocio/$id")({
  validateSearch: (s: Record<string, unknown>): { proposta?: "nova" } =>
    s.proposta === "nova" ? { proposta: "nova" } : {},
  component: NegocioPage,
  head: () => ({ meta: [{ title: "Negócio | Grou Compass" }] }),
});

const ICONE: Record<string, typeof Phone> = {
  ligacao: Phone,
  email: Mail,
  reuniao: Users,
  whatsapp: MessageCircle,
  proposta: FileText,
  nota: StickyNote,
  etapa: CheckCircle2,
};

const TEMPERATURAS = [
  { v: "quente", l: "Quente" },
  { v: "morno", l: "Morno" },
  { v: "frio", l: "Frio" },
] as const;

/** Para o input datetime-local, que não aceita ISO com fuso. */
function paraLocal(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Ficha do negócio: é aqui que o executivo trabalha. Registra o que fez,
 * combina o próximo passo, move de etapa e fecha. Cada registro também vira o
 * histórico de follow-up que a gestão acompanha.
 */
function NegocioPage() {
  const minimal = useVisualLigado();
  const { id } = useParams({ from: "/_app/negocio/$id" });
  const { proposta: abrirProposta } = Route.useSearch();
  const navegar = useNavigate();
  // "Nova proposta" de outra tela: fechar o gerador volta para lá.
  const voltarDaNovaProposta = useVoltar(() =>
    navegar({ to: "/negocio/$id", params: { id }, search: {}, replace: true }),
  );
  const qc = useQueryClient();
  const fn = useServerFn(getNegocio);
  const atividadeFn = useServerFn(registrarAtividade);
  const concluirPassoFn = useServerFn(concluirProximoPasso);
  const moverFn = useServerFn(moverEtapa);
  const salvarFn = useServerFn(salvarNegocio);
  const fecharFn = useServerFn(fecharNegocio);

  const { data, isLoading, error } = useQuery({
    queryKey: ["negocio", id],
    queryFn: () => fn({ data: { id } }),
  });
  // Histórico do RD (do negócio e do card de SDR que gerou a agenda): ao abrir.
  const historicoRdFn = useServerFn(atualizarHistoricoRdDoNegocio);
  useEffect(() => {
    let vivo = true;
    historicoRdFn({ data: { dealId: id } })
      .then((r) => {
        if (vivo && r.gravadas > 0) qc.invalidateQueries({ queryKey: ["negocio", id] });
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const [mostrarReuniao, setMostrarReuniao] = useState(false);
  const [tipo, setTipo] = useState<(typeof TIPOS_ATIVIDADE)[number]["valor"]>("ligacao");
  const [descricao, setDescricao] = useState("");
  const [proximoPasso, setProximoPasso] = useState("");
  const [proximoEm, setProximoEm] = useState("");
  const [mencionados, setMencionados] = useState<string[]>([]);
  const [fechando, setFechando] = useState<null | "ganho" | "perdido">(null);
  const [congelando, setCongelando] = useState(false);

  const recarrega = () => {
    qc.invalidateQueries({ queryKey: ["negocio", id] });
    qc.invalidateQueries({ queryKey: ["comercial"] });
    qc.invalidateQueries({ queryKey: ["comercial-pipeline"] });
    qc.invalidateQueries({ queryKey: ["comercial-fila"] });
    qc.invalidateQueries({ queryKey: ["previsao"] });
  };

  const concluirPasso = useMutation({
    mutationFn: () => concluirPassoFn({ data: { dealId: id } }),
    onSuccess: () => {
      toast.success("Próximo passo concluído.");
      recarrega();
      qc.invalidateQueries({ queryKey: ["tarefas"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao concluir"),
  });

  const registrar = useMutation({
    mutationFn: () =>
      atividadeFn({
        data: {
          dealId: id,
          tipo,
          descricao: descricao.trim() || undefined,
          ...(mencionados.length ? { mencionados } : {}),
          ...(proximoPasso.trim() || proximoEm
            ? {
                proximoPasso: proximoPasso.trim() || null,
                proximoPassoEm: proximoEm ? new Date(proximoEm).toISOString() : null,
              }
            : {}),
        },
      }),
    onSuccess: () => {
      toast.success("Registrado");
      setDescricao("");
      setProximoPasso("");
      setProximoEm("");
      setMencionados([]);
      recarrega();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const mover = useMutation({
    mutationFn: (stageId: string) => moverFn({ data: { dealId: id, stageId } }),
    onSuccess: () => {
      toast.success("Etapa atualizada");
      recarrega();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  // Trocar de funil (ex.: entrou em Novos Negócios e é recompra).
  const funisFn = useServerFn(funisDoNegocio);
  const trocarFunilFn = useServerFn(trocarFunilDoNegocio);
  const funis = useQuery({
    queryKey: ["negocio", "funis"],
    queryFn: () => funisFn(),
    staleTime: 10 * 60_000,
  });
  const trocarFunil = useMutation({
    mutationFn: (pipelineId: string) => trocarFunilFn({ data: { dealId: id, pipelineId } }),
    onSuccess: () => {
      toast.success("Funil alterado");
      recarrega();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const itensNegocioFn = useServerFn(getItensNegocio);
  const itensNegocio = useQuery({
    queryKey: ["itens-negocio", id],
    queryFn: () => itensNegocioFn({ data: { dealId: id } }),
    refetchOnWindowFocus: false,
  });

  const reabrirFn = useServerFn(reabrirNegocio);
  const reabrir = useMutation({
    mutationFn: () => reabrirFn({ data: { dealId: id } }),
    onSuccess: () => {
      toast.success("Negócio reaberto: voltou para o funil.");
      recarrega();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível reabrir"),
  });

  const desfazerFn = useServerFn(desfazerVenda);
  const desfazer = useMutation({
    mutationFn: (motivo: string) => desfazerFn({ data: { dealId: id, motivo } }),
    onSuccess: () => {
      toast.success("Venda desfeita: o negócio voltou ao funil e o faturamento foi avisado.");
      recarrega();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível desfazer"),
  });

  const executivosFn = useServerFn(listarExecutivosDeNegocio);
  const executivos = useQuery({
    queryKey: ["executivos-de-negocio"],
    queryFn: () => executivosFn(),
    staleTime: 10 * 60 * 1000,
  });

  const salvarCampo = useMutation({
    mutationFn: (campos: Record<string, unknown>) => salvarFn({ data: { id, ...campos } as never }),
    onSuccess: () => {
      toast.success("Salvo");
      recarrega();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  if (isLoading) return <p className="p-8 text-[13px] text-muted-foreground">Carregando…</p>;
  if (error)
    return (
      <p className="p-8 text-[13px] text-destructive">
        {error instanceof Error ? error.message : "Erro"}
      </p>
    );
  if (!data) return null;

  const n = data.negocio as Record<string, unknown>;
  const empresa = (n.companies as { nome?: string; segmento?: string } | null) ?? null;
  const aberto = n.status === "open";
  const etapaAtual = (data.etapas as Array<{ id: string; nome: string }>).find(
    (e) => e.id === n.stage_id,
  );

  return (
    <ModoDaFichaProvider>
      <div className="mx-auto max-w-[1000px] space-y-5 p-4 lg:p-8">
        <Voltar
          to="/comercial-pipeline"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" /> Voltar
        </Voltar>

        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold">
              <NomeEditavel
                valor={String(n.nome ?? "Negócio")}
                dica="Editar o nome do negócio"
                salvando={salvarCampo.isPending}
                onSalvar={(nome) => salvarCampo.mutateAsync({ nome })}
              />
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
              {empresa?.nome &&
                (n.company_id ? (
                  <Link
                    to="/empresas/$uid"
                    params={{ uid: String(n.company_id) }}
                    className="inline-flex items-center gap-1 hover:text-primary hover:underline"
                    title="Abrir a ficha da empresa"
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    {empresa.nome}
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5" />
                    {empresa.nome}
                  </span>
                ))}
              <span>· executivo: {data.executivoNome ?? "sem executivo"}</span>
              {data.sdrNome && <span>· trouxe: {data.sdrNome}</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <BotaoMesclar entidade="negocio" registro={{ id, nome: String(n.nome ?? "Negócio") }} />
            <AlternarVistaDaFicha />
            {!aberto && (
              <Badge
                variant="outline"
                className={
                  n.status === "won"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400"
                }
              >
                {n.status === "won" ? "Venda ganha" : "Perdido"}
              </Badge>
            )}
            {n.status === "lost" && (
              <Button
                size="sm"
                variant="outline"
                disabled={reabrir.isPending}
                onClick={() => {
                  if (
                    confirm(
                      "Reabrir este negócio? Ele volta para a etapa em que estava antes da perda, e o motivo da perda fica no histórico.",
                    )
                  )
                    reabrir.mutate();
                }}
                title="Converter a perda: o negócio volta ao funil"
              >
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reabrir negócio
              </Button>
            )}
            {n.status === "won" && !n.adm_checked_at && !n.faturado_em && (
              <Button
                size="sm"
                variant="outline"
                disabled={desfazer.isPending}
                onClick={() => {
                  const motivo = prompt(
                    "Desfazer esta venda? O negócio volta para a etapa de antes do ganho, os dados da venda saem e o faturamento recebe um e-mail avisando.\n\nMotivo (ex.: registrada por engano, cliente desistiu):",
                  );
                  if (motivo === null) return;
                  if (motivo.trim().length < 3) return toast.error("Diga o motivo para desfazer.");
                  desfazer.mutate(motivo.trim());
                }}
                title="Venda registrada por engano ou cliente desistiu: volta ao funil"
              >
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> Desfazer venda
              </Button>
            )}
            {aberto &&
              (minimal ? (
                <>
                  <MenuDeAcoes
                    itens={[
                      {
                        rotulo: "Marcar perda",
                        onClick: () => setFechando("perdido"),
                        icon: <XCircle className="h-3.5 w-3.5" />,
                      },
                      ...(!n.congelado_ate
                        ? [
                            {
                              rotulo: "Congelar",
                              onClick: () => setCongelando(true),
                              icon: <Snowflake className="h-3.5 w-3.5" />,
                            },
                          ]
                        : []),
                    ]}
                  />
                  <Button size="sm" onClick={() => setFechando("ganho")}>
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Registrar venda
                  </Button>
                </>
              ) : (
                <>
                  <Button size="sm" onClick={() => setFechando("ganho")}>
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Registrar venda
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setFechando("perdido")}>
                    <XCircle className="mr-1 h-3.5 w-3.5" /> Marcar perda
                  </Button>
                  {!n.congelado_ate && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setCongelando(true)}
                      title="Cliente decide depois do nosso ciclo: tira do funil ativo até uma data, sem dar perda"
                    >
                      <Snowflake className="mr-1 h-3.5 w-3.5" /> Congelar
                    </Button>
                  )}
                </>
              ))}
          </div>
        </header>

        <FaixaArquivado entidade="negocio" id={id} />

        {aberto && n.congelado_ate ? (
          <FaixaCongelado
            dealId={id}
            ate={String(n.congelado_ate)}
            motivo={(n.congelado_motivo as string | null) ?? null}
            onDone={recarrega}
          />
        ) : null}

        <ContatosDoNegocio dealId={id} />

        {/* etapas do funil, clicáveis */}
        {aberto && (
          <Recolhivel id="negocio:Etapa do funil" titulo="Etapa do funil" essencial>
            <section className="surface-panel p-4">
              <p className="section-label mb-2">Etapa do funil</p>
              <div className="flex flex-wrap gap-1.5">
                {(
                  data.etapas as Array<{
                    id: string;
                    nome: string;
                    kind: string;
                    probabilidade: number;
                  }>
                )
                  .filter((e) => e.kind === "open")
                  .map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      disabled={mover.isPending}
                      onClick={() => e.id !== n.stage_id && mover.mutate(e.id)}
                      className={`rounded-full border px-3 py-1 text-[12px] transition-colors disabled:opacity-50 ${
                        e.id === n.stage_id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border hover:border-primary/50"
                      }`}
                      title={`${e.probabilidade}% de probabilidade`}
                    >
                      {e.nome}
                    </button>
                  ))}
              </div>
            </section>
          </Recolhivel>
        )}

        {/* briefing da SDR (convite da reunião), fixo no topo */}
        <PassadaDeBastaoDoNegocio dealId={id} />

        <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="space-y-4">
            {/* registrar atividade (depois do fechamento, vira conversa com o ADM/CS) */}
            {
              <Recolhivel
                id="negocio:Registrar o que foi feito"
                titulo="Registrar o que foi feito"
                essencial
              >
                <section className="surface-panel p-4">
                  <p className="section-label mb-2">Registrar o que foi feito</p>
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {TIPOS_ATIVIDADE.map((t) => {
                      const Icone = ICONE[t.valor] ?? StickyNote;
                      return (
                        <button
                          key={t.valor}
                          type="button"
                          onClick={() => setTipo(t.valor)}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] transition-colors ${
                            tipo === t.valor
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <Icone className="h-3 w-3" />
                          {t.rotulo}
                        </button>
                      );
                    })}
                  </div>
                  <Textarea
                    rows={3}
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                    placeholder="O que aconteceu nesse contato"
                  />
                  <div className="mt-2">
                    <MencionarPessoas valor={mencionados} onChange={setMencionados} />
                  </div>
                  {aberto && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                      <div className="space-y-1">
                        <Label className="text-[11px]">Próximo passo</Label>
                        <Input
                          value={proximoPasso}
                          onChange={(e) => setProximoPasso(e.target.value)}
                          placeholder="Enviar proposta revisada"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px]">Quando</Label>
                        <Input
                          type="datetime-local"
                          value={proximoEm}
                          onChange={(e) => setProximoEm(e.target.value)}
                        />
                        <AvisoDataPassada valor={proximoEm} onCorrigir={setProximoEm} />
                      </div>
                    </div>
                  )}
                  <div className="mt-3 flex items-center gap-2">
                    <Button
                      size="sm"
                      disabled={registrar.isPending || (!descricao.trim() && !proximoPasso.trim())}
                      onClick={() => registrar.mutate()}
                    >
                      {registrar.isPending ? "Registrando…" : "Registrar"}
                    </Button>
                    {aberto && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          const d = new Date();
                          d.setDate(d.getDate() + 3);
                          d.setHours(9, 0, 0, 0);
                          setProximoEm(paraLocal(d));
                        }}
                      >
                        Próximo passo em 3 dias
                      </Button>
                    )}
                  </div>
                </section>
              </Recolhivel>
            }

            <ReunioesDoNegocio dealId={id} />

            <EmailsDoNegocio dealId={id} />

            {/* histórico */}
            <Recolhivel id="negocio:Histórico" titulo="Histórico" essencial>
              <section className="surface-panel p-4">
                <p className="section-label mb-3">Histórico</p>
                {data.atividades.length === 0 && !data.marcoAgenda ? (
                  <p className="py-2 text-[13px] text-muted-foreground">
                    Nada registrado ainda neste negócio.
                  </p>
                ) : (
                  <ol className="relative space-y-0 border-l border-border pl-5">
                    {data.atividades.map((a, i) => {
                      const marco = data.marcoAgenda;
                      // A anotação da SDR ao marcar a agenda vira o marco de origem.
                      if (marco && marco.notaId === a.id)
                        return <MarcoAgendaNoHistorico key={a.id} m={marco} texto={a.descricao} />;
                      // Sem anotação: o marco entra na posição da data em que a agenda foi marcada.
                      const marcoAntes =
                        marco &&
                        !marco.notaId &&
                        a.occurredAt < marco.marcadaEm &&
                        (i === 0 || data.atividades[i - 1].occurredAt >= marco.marcadaEm);
                      const Icone = ICONE[a.tipo] ?? StickyNote;
                      const linha = (
                        <li key={a.id} className="relative pb-4 last:pb-0">
                          <span className="absolute -left-[27px] top-0.5 grid h-4 w-4 place-items-center rounded-full bg-background ring-4 ring-background">
                            <Icone className="h-3 w-3 text-muted-foreground" />
                          </span>
                          <p className="text-[12px] font-medium">
                            {a.tipo === "etapa"
                              ? `Mudou de etapa${a.deEtapa ? ` · ${a.deEtapa}` : ""} → ${a.paraEtapa ?? "—"}`
                              : (TIPOS_ATIVIDADE.find((t) => t.valor === a.tipo)?.rotulo ??
                                (a.tipo === "mescla" ? "Mescla" : a.tipo))}
                          </p>
                          {a.descricao && (
                            <p className="mt-0.5 whitespace-pre-wrap text-[12px] leading-relaxed text-muted-foreground">
                              {a.descricao}
                            </p>
                          )}
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {format(new Date(a.occurredAt), "dd/MM/yyyy 'às' HH:mm", {
                              locale: ptBR,
                            })}
                            {a.autor ? ` · ${a.autor}` : ""}
                          </p>
                        </li>
                      );
                      return marcoAntes && marco ? (
                        <Fragment key={a.id}>
                          <MarcoAgendaNoHistorico m={marco} texto={null} />
                          {linha}
                        </Fragment>
                      ) : (
                        linha
                      );
                    })}
                    {data.marcoAgenda &&
                      !data.marcoAgenda.notaId &&
                      !data.atividades.some((a) => a.occurredAt < data.marcoAgenda!.marcadaEm) && (
                        <MarcoAgendaNoHistorico m={data.marcoAgenda} texto={null} />
                      )}
                  </ol>
                )}
              </section>
            </Recolhivel>
          </div>

          <ColunaDeCartoes>
            <Recolhivel id="negocio:Dados do negócio" titulo="Dados do negócio" essencial>
              <section className="surface-panel space-y-3 p-4">
                <p className="section-label">Dados do negócio</p>

                <div className="space-y-1">
                  <Label className="text-[11px]">Executivo responsável</Label>
                  <select
                    className="h-9 w-full rounded-md border bg-background px-2 text-[13px]"
                    value={data.responsavelId ?? ""}
                    disabled={salvarCampo.isPending}
                    onChange={(e) =>
                      e.target.value && salvarCampo.mutate({ executivo_user_id: e.target.value })
                    }
                  >
                    {!data.responsavelId && <option value="">— sem executivo —</option>}
                    {data.responsavelId &&
                      !(executivos.data ?? []).some((p) => p.id === data.responsavelId) && (
                        <option value={data.responsavelId}>{data.executivoNome ?? "Atual"}</option>
                      )}
                    {(executivos.data ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-muted-foreground">
                    O negócio entra na carteira, na agenda e nas metas de quem está aqui.
                  </p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px]">Funil</Label>
                  <select
                    className="h-9 w-full rounded-md border bg-background px-2 text-[13px]"
                    value={String(n.pipeline_id ?? "")}
                    disabled={trocarFunil.isPending || !funis.data}
                    onChange={(e) => {
                      const destino = (funis.data ?? []).find((f) => f.id === e.target.value);
                      if (
                        destino &&
                        destino.id !== n.pipeline_id &&
                        window.confirm(
                          `Mudar este negócio para o funil "${destino.nome}"? A etapa vai para a equivalente no novo funil e o tipo de venda acompanha.`,
                        )
                      )
                        trocarFunil.mutate(destino.id);
                    }}
                  >
                    {!(funis.data ?? []).some((f) => f.id === n.pipeline_id) && (
                      <option value={String(n.pipeline_id ?? "")}>Funil atual</option>
                    )}
                    {(funis.data ?? []).map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nome}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-muted-foreground">
                    Novo negócio, recompra, cross sell ou indicação. Vale também para venda já
                    fechada.
                  </p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px]">Valor</Label>
                  {(itensNegocio.data?.itens.length ?? 0) > 0 ? (
                    <div className="space-y-1">
                      <p className="text-[13px] tabular-nums">
                        {moedaComCentavos(Number(n.amount ?? 0))}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        O valor vem dos itens.{" "}
                        <button
                          type="button"
                          className="underline"
                          onClick={() =>
                            document
                              .getElementById("itens-da-proposta")
                              ?.scrollIntoView({ behavior: "smooth", block: "center" })
                          }
                        >
                          Editar itens
                        </button>
                        {itensNegocio.data &&
                        centavosDeNumero(totalItens(itensNegocio.data.itens)) !==
                          centavosDeNumero(Number(n.amount ?? 0))
                          ? ` A soma dos itens é ${moedaComCentavos(totalItens(itensNegocio.data.itens))}; salvar os itens atualiza o valor.`
                          : ""}
                      </p>
                    </div>
                  ) : (
                    <CurrencyInput
                      key={String(n.amount ?? 0)}
                      value={Number(n.amount ?? 0)}
                      vazio="zero"
                      title="Valor do negócio"
                      disabled={itensNegocio.isLoading}
                      onCommit={(v) => {
                        const nro = v ?? 0;
                        if (centavosDeNumero(nro) !== centavosDeNumero(Number(n.amount ?? 0))) {
                          salvarCampo.mutate({ amount: nro });
                        }
                      }}
                    />
                  )}
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px]">Temperatura</Label>
                  <div className="flex gap-1.5">
                    {TEMPERATURAS.map((t) => (
                      <button
                        key={t.v}
                        type="button"
                        onClick={() => salvarCampo.mutate({ temperatura: t.v })}
                        className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                          n.temperatura === t.v
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {t.l}
                      </button>
                    ))}
                  </div>
                </div>

                {aberto && "previsao_fechamento" in n && (
                  <div className="space-y-1">
                    <Label className="text-[11px]">Previsão de fechamento</Label>
                    <Input
                      type="date"
                      key={String(n.previsao_fechamento ?? "")}
                      defaultValue={
                        n.previsao_fechamento ? String(n.previsao_fechamento).slice(0, 10) : ""
                      }
                      onBlur={(e) => {
                        const v = e.target.value || null;
                        const atual = n.previsao_fechamento
                          ? String(n.previsao_fechamento).slice(0, 10)
                          : null;
                        if (v !== atual) salvarCampo.mutate({ previsao_fechamento: v });
                      }}
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Mês em que este negócio deve fechar. Entra na previsão de vendas.
                    </p>
                  </div>
                )}

                {n.reuniao_em || mostrarReuniao ? (
                  <div className="space-y-1">
                    <Label className="text-[11px]">Reunião marcada</Label>
                    <Input
                      type="datetime-local"
                      key={String(n.reuniao_em ?? "")}
                      defaultValue={n.reuniao_em ? paraLocal(new Date(String(n.reuniao_em))) : ""}
                      onBlur={(e) => {
                        const v = e.target.value ? new Date(e.target.value).toISOString() : null;
                        const atual = n.reuniao_em
                          ? new Date(String(n.reuniao_em)).toISOString()
                          : null;
                        if (v !== atual) salvarCampo.mutate({ reuniao_em: v });
                      }}
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Aparece no seu Início e na agenda comercial.
                    </p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setMostrarReuniao(true)}
                    className="text-left text-[12px] text-muted-foreground hover:text-foreground"
                  >
                    + adicionar reunião marcada
                  </button>
                )}

                <AgendaDoNegocio dealId={id} onMudou={recarrega} />

                <dl className="space-y-1 text-[11px] text-muted-foreground">
                  {etapaAtual && (
                    <div className="flex justify-between gap-2">
                      <dt>Etapa</dt>
                      <dd className="text-foreground">{etapaAtual.nome}</dd>
                    </div>
                  )}
                  {n.produtos_texto ? (
                    <div className="flex justify-between gap-2">
                      <dt>Produtos</dt>
                      <dd className="text-right text-foreground">{String(n.produtos_texto)}</dd>
                    </div>
                  ) : null}
                  {n.fonte ? (
                    <div className="flex justify-between gap-2">
                      <dt>Origem</dt>
                      <dd className="text-right text-foreground">
                        {String(n.fonte)}
                        {(n.provenance as { fonte?: string; fonte_de?: string } | null)?.fonte ===
                          "derivada" && (
                          <span
                            className="block text-[10px] text-muted-foreground"
                            title="O negócio não tinha origem; o Compass deduziu. Edite o negócio para trocar."
                          >
                            automática ·{" "}
                            {(n.provenance as { fonte_de?: string }).fonte_de ?? "deduzida"}
                          </span>
                        )}
                      </dd>
                    </div>
                  ) : null}
                  {n.ordem_compra_numero ? (
                    <div className="flex justify-between gap-2">
                      <dt>Ordem de compra</dt>
                      <dd className="text-foreground">{String(n.ordem_compra_numero)}</dd>
                    </div>
                  ) : null}
                </dl>
              </section>
            </Recolhivel>

            {/* depois de faturado, o valor é o da nota: itens só para consulta */}
            <Cartao id="negocio-itens" titulo="Itens da proposta" essencial>
              <ItensNegocio dealId={id} editavel={!n.faturado_em} />
            </Cartao>

            <Cartao id="propostas" titulo="Propostas" essencial>
              <PropostasDoNegocio
                dealId={id}
                abrirGerar={abrirProposta === "nova"}
                aoFecharNova={voltarDaNovaProposta}
              />
            </Cartao>

            <Cartao id="anexos" titulo="Anexos" essencial>
              <AnexosDoNegocio dealId={id} />
            </Cartao>

            {n.status === "won" && <FaturamentoDoNegocio dealId={id} />}

            {n.company_id ? (
              <Cartao id="politica-faturamento" titulo="Política de faturamento">
                <PoliticaFaturamentoCard companyId={String(n.company_id)} />
              </Cartao>
            ) : null}
            {n.status === "won" ? <ContaAzulDoNegocio dealId={String(n.id)} /> : null}
            {n.status === "won" ? (
              <RateioCnpjs dealId={String(n.id)} valorVendido={Number(n.amount ?? 0)} />
            ) : null}
            {n.company_id ? <BasesPda dealId={String(n.id)} /> : null}

            {n.company_id ? (
              <Cartao id="ficha-cadastral" titulo="Ficha cadastral">
                <FichaCadastralCard companyId={String(n.company_id)} />
              </Cartao>
            ) : null}

            <Cartao id="contrato" titulo="Contrato">
              <ContratoDoNegocio dealId={id} valor={Number(n.amount ?? 0)} fichaUrl={null} />
            </Cartao>

            {n.proximo_passo_em ? (
              <Recolhivel id="negocio:Próximo passo" titulo="Próximo passo" essencial>
                <section className="surface-panel flex items-start gap-3 p-4">
                  <button
                    type="button"
                    title="Marcar como feito"
                    aria-label="Marcar o próximo passo como feito"
                    disabled={concluirPasso.isPending}
                    onClick={() => concluirPasso.mutate()}
                    className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 border-muted-foreground/40 text-transparent transition-colors hover:border-emerald-600 hover:text-emerald-600 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="section-label mb-1">Próximo passo</p>
                    {!valorVazio(n.proximo_passo) && (
                      <p className="text-[13px]">{String(n.proximo_passo)}</p>
                    )}
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                      <CalendarClock className="h-3 w-3" />
                      {format(new Date(String(n.proximo_passo_em)), "dd/MM 'às' HH:mm", {
                        locale: ptBR,
                      })}
                    </p>
                  </div>
                </section>
              </Recolhivel>
            ) : null}
          </ColunaDeCartoes>
        </div>

        {congelando && (
          <CongelarDialog dealId={id} onClose={() => setCongelando(false)} onDone={recarrega} />
        )}

        {fechando && (
          <FecharDialog
            modo={fechando}
            valorAtual={Number(n.amount ?? 0)}
            onClose={() => setFechando(null)}
            onDone={recarrega}
            fechar={fecharFn}
            dealId={id}
          />
        )}
      </div>
    </ModoDaFichaProvider>
  );
}

function FecharDialog({
  modo,
  valorAtual,
  dealId,
  onClose,
  onDone,
  fechar,
}: {
  modo: "ganho" | "perdido";
  valorAtual: number;
  dealId: string;
  onClose: () => void;
  onDone: () => void;
  fechar: ReturnType<typeof useServerFn<typeof fecharNegocio>>;
}) {
  const [ocSituacao, setOcSituacao] = useState<"numero" | "nao_tem" | "anexo">("numero");
  const [oc, setOc] = useState("");
  const [ocAnexo, setOcAnexo] = useState("");
  const [ocEm, setOcEm] = useState(paraLocal(new Date()));
  const [valor, setValor] = useState(valorAtual || 0);
  // Cortesia: venda sem cobrança (R$ 0), sem nota; não passa pelas regras de faturamento.
  const [cortesia, setCortesia] = useState(false);
  const [briefing, setBriefing] = useState("");
  const [motivo, setMotivo] = useState("");
  const [cnpj, setCnpj] = useState<string | null>(null);
  const [emissao, setEmissao] = useState("");
  const [forma, setForma] = useState("");
  const [prazo, setPrazo] = useState("");
  const [parcelas, setParcelas] = useState("1");
  const [contatoId, setContatoId] = useState("");
  // Mais e-mails para nota e boleto (outro contato ou digitado).
  const [emailsExtras, setEmailsExtras] = useState<string[]>([]);
  const [novoEmail, setNovoEmail] = useState("");
  const addEmail = () => {
    const e = novoEmail
      .trim()
      .toLowerCase()
      .replace(/^.*<([^>]+)>.*$/, "$1");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
      toast.error("E-mail inválido");
      return;
    }
    setEmailsExtras((xs) => (xs.includes(e) ? xs : [...xs, e].slice(0, 10)));
    setNovoEmail("");
  };
  // CNPJs da rede (conta-mãe e filiais): sugestões e faturamento dividido.
  const { data: jornada } = useJornada(dealId);
  const rede = (jornada?.familia ?? []).filter((e) => e.cnpj);
  const rateioFn = useServerFn(salvarRateio);
  const [dividir, setDividir] = useState(false);
  const [partes, setPartes] = useState<Array<{ cnpj: string; valor: number | null }>>([]);
  const somaPartes = partes.reduce((s, p) => s + (p.valor ?? 0), 0);
  const partesOk =
    !dividir ||
    (partes.filter((p) => p.cnpj.trim()).length >= 2 &&
      partes.every((p) => !p.cnpj.trim() || (cnpjValido(p.cnpj) && (p.valor ?? 0) > 0)) &&
      Math.abs(somaPartes - (valor || 0)) < 0.01);

  // Política do cliente + contatos da empresa: o que o ADM vai precisar.
  const fatFn = useServerFn(getFaturamentoNegocio);
  const { data: fat } = useQuery({
    queryKey: ["faturamento", "negocio", dealId],
    queryFn: () => fatFn({ data: { dealId } }),
    enabled: modo === "ganho",
  });
  // Já cliente: o ganho vem com o último faturamento da empresa (o executivo só confere).
  const ultimoFn = useServerFn(ultimoGanhoDaEmpresa);
  const { data: ultimo } = useQuery({
    queryKey: ["faturamento", "ultimo-ganho", dealId],
    queryFn: () => ultimoFn({ data: { dealId } }),
    enabled: modo === "ganho",
  });
  const [preenchido, setPreenchido] = useState(false);
  useEffect(() => {
    if (!ultimo || preenchido) return;
    setPreenchido(true);
    if (ultimo.cnpj) setCnpj((c) => c ?? formatarCnpj(ultimo.cnpj));
    if (ultimo.forma) setForma((f) => f || ultimo.forma || "");
    if (ultimo.prazo) setPrazo((p) => p || ultimo.prazo || "");
    if (ultimo.parcelas) setParcelas((p) => (p === "1" ? String(ultimo.parcelas) : p));
    if (ultimo.contatoId) setContatoId((c) => c || ultimo.contatoId || "");
  }, [ultimo, preenchido]);
  const politica = fat?.politica ?? null;
  const cnpjEfetivo = cnpj ?? (fat?.empresa?.cnpj ? formatarCnpj(fat.empresa.cnpj) : "");
  // Faturamento dividido: o CNPJ principal do negócio é o da primeira parte.
  const cnpjPrincipal = dividir
    ? (partes.find((p) => p.cnpj.trim())?.cnpj ?? cnpjEfetivo)
    : cnpjEfetivo;
  const emissaoSugerida = politica
    ? proximaEmissao(hojeSP(), politica.janela_emissao_inicio, politica.janela_emissao_fim)
    : "";

  const pendencias = politica
    ? conferirGanho(
        {
          ocSituacao,
          ocNumero: oc,
          ocAnexoUrl: ocAnexo,
          cnpjFaturamento: cnpjPrincipal || null,
          emissaoPrevistaEm: emissao || null,
          parcelas: Number(parcelas) || 1,
          valor: valor || 0,
          contatoFaturamento:
            !!contatoId || emailsExtras.length > 0 || (politica.emails_nf ?? []).length > 0,
          clienteNovo: false,
          cortesia,
        },
        politica,
      )
    : [];
  const bloqueado = pendencias.some((p) => p.bloqueia);

  const MOTIVOS = [
    "Sem orçamento",
    "Escolheu concorrente",
    "Timing inadequado",
    "Sem fit com a solução",
    "Sem retorno",
  ];

  const acao = useMutation({
    mutationFn: () =>
      modo === "ganho"
        ? fechar({
            data: {
              resultado: "ganho",
              dealId,
              ordemCompraEm: new Date(ocEm).toISOString(),
              ocSituacao,
              ordemCompraNumero: ocSituacao === "numero" ? oc.trim() : undefined,
              ocAnexoUrl: ocSituacao === "anexo" ? ocAnexo.trim() : undefined,
              amount: valor || 0,
              observacaoAdm: briefing.trim() || undefined,
              cnpjFaturamento: cnpjPrincipal || undefined,
              emissaoPrevistaEm: emissao || undefined,
              formaPagamento: forma.trim() || undefined,
              prazoPagamento: prazo.trim() || undefined,
              parcelas: Number(parcelas) || undefined,
              contatoFaturamentoId: contatoId || undefined,
              emailsFaturamento: emailsExtras.length ? emailsExtras : undefined,
              cortesia,
            },
          })
        : fechar({ data: { resultado: "perdido", dealId, motivo: motivo.trim() } }),
    onSuccess: async (r) => {
      if (modo === "ganho" && dividir) {
        try {
          await rateioFn({
            data: {
              dealId,
              linhas: partes
                .filter((p) => p.cnpj.trim())
                .map((p) => ({ cnpj: p.cnpj, valor: p.valor ?? 0 })),
            },
          });
        } catch (e) {
          toast.error(
            `Venda registrada, mas o faturamento por CNPJ não salvou: ${e instanceof Error ? e.message : "erro"}. Ajuste em "Faturamento por CNPJ".`,
          );
        }
      }
      if (modo === "ganho" && r && "comemoracao" in r && r.comemoracao)
        comemorarVenda(r.comemoracao);
      else toast.success(modo === "ganho" ? "Venda registrada" : "Perda registrada");
      onDone();
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const selectCls = "h-9 w-full rounded-md border bg-background px-2 text-[13px]";
  const regras = politica ? resumoPolitica(politica) : [];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className={`max-h-[90vh] overflow-y-auto ${modo === "ganho" ? "sm:max-w-2xl" : "sm:max-w-md"}`}
      >
        <DialogHeader>
          <DialogTitle>{modo === "ganho" ? "Registrar venda" : "Marcar perda"}</DialogTitle>
          <DialogDescription>
            {modo === "ganho"
              ? "A venda conta pela data da ordem de compra. Os dados abaixo vão direto para o ADM faturar — sem e-mail."
              : "O motivo alimenta a análise de perdas do time."}
          </DialogDescription>
        </DialogHeader>

        {modo === "ganho" ? (
          <div className="space-y-4">
            {ultimo && (
              <p className="rounded-md border bg-muted/40 p-2 text-[12px] text-muted-foreground">
                Já cliente: CNPJ, pagamento e contato vieram do último ganho desta empresa (
                {ultimo.em.slice(0, 10).split("-").reverse().join("/")}). Confira antes de salvar.
              </p>
            )}
            {(regras.length > 0 || politica?.observacoes) && (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-[12px]">
                <p className="mb-1 font-medium">Regras deste cliente</p>
                <ul className="flex flex-wrap gap-1">
                  {regras.map((r) => (
                    <li key={r} className="rounded-full border px-2 py-0.5 text-[11px]">
                      {r}
                    </li>
                  ))}
                </ul>
                {politica?.observacoes && (
                  <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
                    {politica.observacoes}
                  </p>
                )}
              </div>
            )}

            <label className="flex items-start gap-2 rounded-md border border-dashed px-3 py-2 text-[13px]">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={cortesia}
                onChange={(e) => {
                  setCortesia(e.target.checked);
                  if (e.target.checked) setValor(0);
                }}
              />
              <span>
                Cortesia (sem cobrança)
                <span className="block text-[11px] text-muted-foreground">
                  Registra a venda com R$ 0, marcada como cortesia. O ADM recebe o aviso de não
                  emitir nota; ordem de compra, CNPJ e pagamento deixam de ser obrigatórios.
                </span>
              </span>
            </label>

            <div className="space-y-1.5">
              <Label>Ordem de compra</Label>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["numero", "Tem número"],
                    ["anexo", "Veio em anexo"],
                    ["nao_tem", "Cliente não emite"],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setOcSituacao(v)}
                    className={`rounded-full border px-2.5 py-1 text-[12px] ${
                      ocSituacao === v
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {ocSituacao === "numero" && (
                  <Input
                    value={oc}
                    onChange={(e) => setOc(e.target.value)}
                    placeholder="Número da OC (ex.: 4500123456)"
                  />
                )}
                {ocSituacao === "anexo" && (
                  <Input
                    value={ocAnexo}
                    onChange={(e) => setOcAnexo(e.target.value)}
                    placeholder="Link do arquivo da OC (Drive)"
                  />
                )}
                <div className="space-y-1 sm:col-start-2">
                  <Label className="text-[11px]">Data da venda (ordem de compra / aceite)</Label>
                  <Input
                    type="datetime-local"
                    value={ocEm}
                    onChange={(e) => setOcEm(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Valor bruto fechado</Label>
                <CurrencyInput
                  value={valor}
                  vazio="zero"
                  title="Valor bruto fechado"
                  onValueChange={(v) => setValor(v ?? 0)}
                />
              </div>
              <div className="space-y-1">
                <Label>CNPJ ou CPF de faturamento</Label>
                <Input
                  value={cnpjEfetivo}
                  onChange={(e) => setCnpj(e.target.value)}
                  onBlur={() => cnpj && setCnpj(formatarCnpj(cnpj))}
                  placeholder="CNPJ ou CPF (venda para pessoa física)"
                  list={`cnpjs-rede-${dealId}`}
                  disabled={dividir}
                />
                <datalist id={`cnpjs-rede-${dealId}`}>
                  {rede.map((e) => (
                    <option key={e.id} value={formatarCnpj(e.cnpj!)}>
                      {e.nome}
                    </option>
                  ))}
                </datalist>
                {cnpjEfetivo && !dividir && !documentoValido(cnpjEfetivo) && (
                  <p className="text-[11px] text-destructive">CNPJ ou CPF inválido</p>
                )}
              </div>
            </div>

            {rede.length > 1 && !dividir && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-muted-foreground">
                  CNPJs da rede{jornada?.contaMae ? ` ${jornada.contaMae.nome}` : ""}:
                </span>
                {rede.map((e) => {
                  const f = formatarCnpj(e.cnpj!);
                  const ativo = f.replace(/\D/g, "") === cnpjEfetivo.replace(/\D/g, "");
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setCnpj(f)}
                      className={`rounded-full border px-2 py-0.5 ${ativo ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                      title={f}
                    >
                      {e.nome}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-2 rounded-md border border-dashed p-3">
              <label className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  checked={dividir}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setDividir(on);
                    if (on && partes.length === 0)
                      setPartes([
                        { cnpj: cnpjEfetivo, valor: valor || null },
                        { cnpj: "", valor: null },
                      ]);
                  }}
                />
                Faturar em mais de um CNPJ (filiais da mesma empresa)
              </label>
              {dividir && (
                <div className="space-y-2">
                  {partes.map((p, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-2">
                      <Input
                        className="h-8 min-w-[180px] flex-1"
                        placeholder="CNPJ"
                        list={`cnpjs-rede-${dealId}`}
                        value={p.cnpj}
                        onChange={(e) =>
                          setPartes((xs) =>
                            xs.map((x, k) => (k === i ? { ...x, cnpj: e.target.value } : x)),
                          )
                        }
                      />
                      <CurrencyInput
                        className="h-8 w-36"
                        align="right"
                        value={p.valor}
                        vazio="nulo"
                        title="Valor deste CNPJ"
                        onValueChange={(v) =>
                          setPartes((xs) => xs.map((x, k) => (k === i ? { ...x, valor: v } : x)))
                        }
                      />
                      <button
                        type="button"
                        className="text-[11px] text-muted-foreground hover:text-destructive"
                        onClick={() => setPartes((xs) => xs.filter((_, k) => k !== i))}
                      >
                        tirar
                      </button>
                      {p.cnpj.trim() && !cnpjValido(p.cnpj) && (
                        <span className="w-full text-[11px] text-destructive">CNPJ inválido</span>
                      )}
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={() => setPartes((xs) => [...xs, { cnpj: "", valor: null }])}
                    >
                      + outro CNPJ
                    </button>
                    <span
                      className={
                        Math.abs(somaPartes - (valor || 0)) < 0.01
                          ? "text-muted-foreground"
                          : "text-destructive"
                      }
                    >
                      Soma {moedaComCentavos(somaPartes)} de {moedaComCentavos(valor || 0)}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Continua sendo uma venda só; cada CNPJ vira uma nota. CNPJ que ainda não está no
                    Compass entra como filial da conta-mãe.
                  </p>
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-[11px]">Emissão da nota</Label>
                <Input type="date" value={emissao} onChange={(e) => setEmissao(e.target.value)} />
                {emissaoSugerida && !emissao && (
                  <button
                    type="button"
                    className="text-[11px] text-primary hover:underline"
                    onClick={() => setEmissao(emissaoSugerida)}
                  >
                    Sugerida: {emissaoSugerida.split("-").reverse().join("/")}
                  </button>
                )}
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Parcelas</Label>
                <Input
                  type="number"
                  min={1}
                  max={24}
                  value={parcelas}
                  onChange={(e) => setParcelas(e.target.value)}
                  disabled={politica?.aceita_parcelamento === false}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Forma de pagamento</Label>
                <Input
                  value={forma}
                  onChange={(e) => setForma(e.target.value)}
                  placeholder={politica?.forma_pagamento ?? "Boleto"}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Prazo de pagamento combinado</Label>
                <Input
                  value={prazo}
                  onChange={(e) => setPrazo(e.target.value)}
                  placeholder={
                    politica?.prazo_tipo
                      ? `Regra do cliente: ${
                          emissao
                            ? `1º vencimento ${primeiroVencimento(emissao, politica).split("-").reverse().join("/")}`
                            : (resumoPolitica({ ...politica, exige_oc: null }).find((r) =>
                                /Paga|vista/.test(r),
                              ) ?? "")
                        }`
                      : "15 dias após a emissão"
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Quem recebe nota e boleto</Label>
                <select
                  className={selectCls}
                  value={contatoId}
                  onChange={(e) => setContatoId(e.target.value)}
                >
                  <option value="">
                    {(politica?.emails_nf ?? []).length > 0
                      ? `E-mails da política (${politica?.emails_nf.join(", ")})`
                      : "Escolha um contato"}
                  </option>
                  {(fat?.contatos ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome ?? c.email}
                      {c.email ? ` · ${c.email}` : ""}
                      {c.arquivado ? " · arquivado" : ""}
                    </option>
                  ))}
                </select>
                {emailsExtras.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {emailsExtras.map((e) => (
                      <span
                        key={e}
                        className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]"
                      >
                        {e}
                        <button
                          type="button"
                          aria-label={`Tirar ${e}`}
                          className="text-muted-foreground hover:text-foreground"
                          onClick={() => setEmailsExtras((xs) => xs.filter((x) => x !== e))}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex gap-1 pt-1">
                  <Input
                    value={novoEmail}
                    onChange={(e) => setNovoEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addEmail();
                      }
                    }}
                    list={`emails-fat-${dealId}`}
                    placeholder="Mais um contato: escolha ou digite o e-mail"
                    className="h-8 text-[12px]"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={!novoEmail.trim()}
                    onClick={addEmail}
                  >
                    Adicionar
                  </Button>
                </div>
                <datalist id={`emails-fat-${dealId}`}>
                  {(fat?.contatos ?? [])
                    .filter((c) => c.email && c.id !== contatoId)
                    .map((c) => (
                      <option key={c.id} value={c.email!}>
                        {c.nome ?? ""}
                      </option>
                    ))}
                </datalist>
              </div>
            </div>

            <div className="space-y-1">
              <Label>Observações para o ADM e o CS</Label>
              <Textarea
                rows={3}
                value={briefing}
                onChange={(e) => setBriefing(e.target.value)}
                placeholder="O que foi fechado, se fatura como licença, OS aprovada, qual capacitação, prazos combinados"
              />
            </div>

            {pendencias.length > 0 && (
              <ul className="space-y-1 rounded-md border p-2 text-[12px]">
                {pendencias.map((p) => (
                  <li
                    key={p.campo + p.mensagem}
                    className={
                      p.bloqueia ? "text-destructive" : "text-amber-700 dark:text-amber-400"
                    }
                  >
                    {p.bloqueia ? "✕" : "!"} {p.mensagem}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <Label>Motivo</Label>
            <div className="flex flex-wrap gap-1.5">
              {MOTIVOS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMotivo(m)}
                  className={`rounded-full border px-2.5 py-1 text-[12px] ${
                    motivo === m
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <Input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ou escreva o motivo"
            />
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={
              acao.isPending ||
              (modo === "ganho" ? bloqueado || !partesOk : motivo.trim().length < 2)
            }
            onClick={() => acao.mutate()}
          >
            {acao.isPending ? "Salvando…" : modo === "ganho" ? "Registrar venda" : "Marcar perda"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
