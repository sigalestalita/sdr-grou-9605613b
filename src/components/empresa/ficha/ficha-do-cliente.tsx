import { SaudeExplicada } from "@/components/cs/saude-explicada";
import { dataDaPlanilha, expiracaoDeCreditosDaSinaleira } from "@/lib/cs/sinaleira-painel";
import { PapelENotaDoContato } from "@/components/crm/papel-e-nota-do-contato";
import { EditarContatoDialog } from "@/components/comercial/editar-contato-dialog";
import { editarDadosDoContato } from "@/lib/negocio-contatos.functions";
import { Voltar } from "@/components/voltar";
import { CicloDeVidaDaEmpresa } from "@/components/empresa/ciclo-de-vida";
import { AnalistasPdaTab } from "@/components/cs/analistas-pda-tab";
import { Link, useNavigate } from "@tanstack/react-router";
import { marcarNaoCliente } from "@/lib/cs-nao-cliente.functions";
import { useMemo, useState } from "react";
import { formatarValorContrato, valoresDoContrato } from "@/lib/empresa/valores-do-contrato";
import { valorVazio } from "@/lib/ficha/campos-vazios";
import { TudoDaEmpresaPanel } from "@/components/empresa/tudo-da-empresa";
import { ConversasWhatsappDaEmpresa } from "@/components/empresa/conversas-whatsapp";
import { NovoNegocioButton } from "@/components/comercial/novo-negocio";
import { BotaoNovaTarefa } from "@/components/tarefas/nova-tarefa-avulsa";
import { BotaoMesclar, FaixaArquivado } from "@/components/mescla/mesclar-dialog";
import { ResumoDaConta } from "@/components/empresa/resumo-da-conta";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { enriquecerEmpresa } from "@/lib/enriquecer.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  addCsRecord,
  addCsTag,
  tagDoContato,
  addCsTimelineEntry,
  deleteCsContact,
  getCsClient,
  moveCsStage,
  removeCsTag,
  saveCsClient,
  saveCsContact,
  editarContatoDoCliente,
  setCsOwner,
} from "@/lib/cs.functions";
import {
  CS_ALERT_TYPE_LABEL,
  CS_CLIENT_TYPE_LABEL,
  CS_ORIGIN_LABEL,
  CS_SERVICE_TYPE_LABEL,
  CS_TAG_USO_LABEL,
  CS_SIGNAL_CLASS,
  CS_STAGES,
  CS_STAGE_LABEL,
  analyzeSignalTrend,
  healthLabel,
  type CsSignal,
} from "@/lib/cs-types";
import { SinaleiraComMovimento } from "@/components/cs/sinaleira-movimentacao";
import { CsMeetingsTab } from "@/components/cs/cs-meetings-tab";
import { CsSalesTab } from "@/components/cs/cs-sales-tab";
import { CsTasksPanel } from "@/components/cs/cs-tasks-panel";
import { CsMasterclassPanel } from "@/components/cs/cs-masterclass-panel";
import { CsOportunidadePanel } from "@/components/cs/cs-oportunidade-panel";
import { CsJourneyPanel } from "@/components/cs/cs-journey-panel";
import { CsPlataformaPanel } from "@/components/cs/cs-plataforma-panel";
import { PoliticaFaturamentoCard } from "@/components/faturamento/politica-card";
import { AlternarVistaDaFicha, ModoDaFichaProvider } from "@/components/ui/cartoes";
import { CadastroContaAzulCard } from "@/components/faturamento/cadastro-conta-azul";
import {
  ClientEditor,
  ContactsPanel,
  OutrasPessoasPanel,
  PropertyRow,
  RecordsPanel,
  TagsPanel,
  TREND_LABEL,
  UnifiedTimeline,
  fmtDate,
  type ManualChannel,
} from "@/components/cs/cs-client-sections";
import { quadroDaFicha, type NegocioDaFicha } from "@/lib/empresa/quadro-da-ficha.functions";
import { tudoDaEmpresa } from "@/lib/empresa-unificada.functions";
import {
  avisoDataImportada,
  dataBr,
  dataCriacaoDoNegocio,
  dataFechamentoDoNegocio,
  dataHoraBr,
  marcosDoNegocio,
} from "@/lib/empresa/data-original";
import { produtoAtivo } from "@/lib/empresa/produto-ativo";
import {
  AbasDaFicha,
  CampoCabeca,
  CartaoAberto,
  HistoricoTrocas,
  Kpi,
  NotaRd,
  SelResponsavel,
  TransferirTudoDialog,
  useTroca,
} from "@/components/empresa/ficha/pecas";
import { rotuloDoNegocio } from "@/lib/empresa/responsavel-ficha";
import {
  ArrowLeft,
  Building2,
  CircleDollarSign,
  ExternalLink,
  Handshake,
  MessageCircle,
  Pencil,
  PhoneCall,
  Users,
  UserPlus,
} from "lucide-react";

const ABAS = ["resumo", "contatos", "negocios", "atividades", "vendas", "cs"] as const;
type Aba = (typeof ABAS)[number];
type FiltroAtividade = "tudo" | "whatsapp" | "emails" | "reunioes" | "notas" | "negocios";
type FiltroNegocio = "todos" | "abertos" | "ganhos" | "perdidos" | "arquivados";

const SINAL_CURTO: Record<string, string> = {
  preto: "Preto · vencido",
  verde: "Verde",
  amarelo: "Amarelo",
  vermelho: "Vermelho",
  azul: "Azul · ilimitado",
  sem_dado: "Sem dado",
};
const selectCls = "h-8 w-full rounded-md border bg-background px-2 text-[13px]";

const brl = (v: number | null | undefined) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function datas(n: NegocioDaFicha) {
  return {
    created_at: n.createdAt,
    created_at_original: n.createdAtOriginal,
    rd_created_at: n.rdCreatedAt,
    closed_at: n.closedAt,
    closed_at_original: n.closedAtOriginal,
  };
}

function textoRenovacao(
  iso: string | null | undefined,
): { texto: string; vencida: boolean } | null {
  if (!iso) return null;
  const dia = new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(dia.getTime())) return null;
  const dias = Math.round((Date.now() - dia.getTime()) / 86400000);
  const quando = dataBr(iso);
  if (dias > 0)
    return { texto: `Renovação vencida há ${dias} dias (prevista para ${quando})`, vencida: true };
  if (dias > -90)
    return { texto: `Renovação em ${Math.abs(dias)} dias (${quando})`, vencida: false };
  return null;
}

/**
 * Ficha do cliente no desenho aprovado: uma linha de cabeçalho, seis abas e,
 * no Resumo, a coluna da direita só com responsáveis, sobre e tags. Os painéis
 * antigos continuam na aba em que o assunto cabe.
 */
export function FichaDoCliente({ clientUid }: { clientUid: string }) {
  const [aba, setAba] = useState<Aba>("resumo");
  const [filtroAtv, setFiltroAtv] = useState<FiltroAtividade>("tudo");
  const [filtroNeg, setFiltroNeg] = useState<FiltroNegocio>("todos");
  const [editing, setEditing] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [buscaContato, setBuscaContato] = useState("");
  const [abrirNovo, setAbrirNovo] = useState(0);
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [destinoLote, setDestinoLote] = useState("");
  const [campoLote, setCampoLote] = useState<"owner_user_id" | "executivo_user_id" | "sdr_user_id">(
    "owner_user_id",
  );
  const [transferirAberto, setTransferirAberto] = useState(false);

  const getFn = useServerFn(getCsClient);
  const stageFn = useServerFn(moveCsStage);
  const ownerFn = useServerFn(setCsOwner);
  const tagFn = useServerFn(addCsTag);
  const untagFn = useServerFn(removeCsTag);
  const recordFn = useServerFn(addCsRecord);
  const entryFn = useServerFn(addCsTimelineEntry);
  const contactFn = useServerFn(saveCsContact);
  const editarContatoCsFn = useServerFn(editarContatoDoCliente);
  const editarContatoCrmFn = useServerFn(editarDadosDoContato);
  const [editandoContato, setEditandoContato] = useState<{
    id: string;
    nome: string | null;
    cargo: string | null;
    email: string | null;
    telefone: string | null;
    crmId: string | null;
  } | null>(null);
  const delContactFn = useServerFn(deleteCsContact);
  const clientFn = useServerFn(saveCsClient);
  const quadroFn = useServerFn(quadroDaFicha);
  const tudoFn = useServerFn(tudoDaEmpresa);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const naoClienteFn = useServerFn(marcarNaoCliente);
  const naoCliente = useMutation({
    mutationFn: (motivo: string) =>
      naoClienteFn({ data: { clientUid, motivo: motivo || undefined } }),
    onSuccess: (r) => {
      toast.success(
        `Marcada como não cliente${r.ciclo ? ` (${r.ciclo === "lead" ? "lead" : "oportunidade"})` : ""}: sai da carteira do CS`,
      );
      qc.invalidateQueries();
      if (r.companyId) void navigate({ to: "/empresas/$uid", params: { uid: r.companyId } });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["cs-client", clientUid],
    queryFn: () => getFn({ data: { clientUid } }),
    retry: (n, e) => !/não encontrad/i.test(e instanceof Error ? e.message : "") && n < 2,
  });
  const companyId = data?.client?.company_id ?? null;
  const quadro = useQuery({
    queryKey: ["quadro-ficha", companyId],
    queryFn: () => quadroFn({ data: { companyId: companyId! } }),
    enabled: !!companyId,
  });
  const base = useQuery({
    queryKey: ["tudo-da-empresa", companyId],
    queryFn: () => tudoFn({ data: { companyId: companyId! } }),
    enabled: !!companyId,
    staleTime: 60_000,
  });
  const troca = useTroca({ companyId, clientUid });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["cs-client", clientUid] });
    qc.invalidateQueries({ queryKey: ["cs-board"] });
    if (companyId) {
      qc.invalidateQueries({ queryKey: ["quadro-ficha", companyId] });
      qc.invalidateQueries({ queryKey: ["tudo-da-empresa", companyId] });
    }
  };
  const useMut = <T,>(fn: (v: T) => Promise<unknown>, msg: string) =>
    useMutation({
      mutationFn: fn,
      onSuccess: () => {
        toast.success(msg);
        invalidate();
      },
      onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
    });

  const stage = useMut(
    (s: string) => stageFn({ data: { clientUid, stage: s as never } }),
    "Etapa atualizada",
  );
  const owner = useMut(
    (v: { field: "cs_responsavel_id" | "comercial_responsavel_id"; userId: string | null }) =>
      ownerFn({ data: { clientUid, ...v } }),
    "Responsável atualizado",
  );
  const addTag = useMut((t: string) => tagFn({ data: { clientUid, tag: t } }), "Tag adicionada");
  const rmTag = useMut((id: string) => untagFn({ data: { id } }), "Tag removida");
  const tagContatoFn = useServerFn(tagDoContato);
  const tagContato = useMut(
    (v: { contactId: string; tag: string; acao: "adicionar" | "remover" }) =>
      tagContatoFn({ data: v }),
    "Tag do contato atualizada",
  );
  const enrichFn = useServerFn(enriquecerEmpresa);
  const enrich = useMutation({
    mutationFn: () => enrichFn({ data: { clientUid } }),
    onSuccess: (r) => {
      toast.success(
        r.preenchidos.length
          ? `Preenchido: ${r.preenchidos.join(", ")}`
          : "Nada novo encontrado no site",
      );
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  const addRecord = useMut(
    (v: { tipo: string; content: string }) => recordFn({ data: { clientUid, ...v } }),
    "Registro salvo",
  );
  const addEntry = useMut(
    (v: {
      channel: ManualChannel;
      title: string;
      description: string | null;
      occurredAt: string;
      diagnostico?: {
        respostas: Record<string, "sim" | "nao" | "na">;
        causa: "analista_novo" | "falta_projeto" | "nao_ve_valor" | "outro" | null;
        observacao?: string | null;
      };
      executivo?: { projeto: string; contato?: string | null; resumo?: string | null };
    }) => entryFn({ data: { clientUid, ...v, countsAsContact: true } }),
    "Contato registrado na timeline",
  );
  const saveContact = useMut(
    (v: Record<string, unknown>) => contactFn({ data: { ...v, client_uid: clientUid } as never }),
    "Contato salvo",
  );
  const delContact = useMut((id: string) => delContactFn({ data: { id } }), "Contato removido");
  const saveClient = useMutation({
    mutationFn: (v: Record<string, unknown>) => clientFn({ data: { ...v, clientUid } as never }),
    onSuccess: () => {
      toast.success("Cliente atualizado");
      setEditing(false);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const pessoas = useMemo(
    () =>
      (data?.profiles ?? [])
        .map((p) => ({ id: p.id, nome: p.full_name || p.email || "—" }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [data?.profiles],
  );
  const profileName = useMemo(() => {
    const map = new Map(pessoas.map((p) => [p.id, p.nome]));
    return (id: string | null | undefined) => (id ? (map.get(id) ?? "—") : "—");
  }, [pessoas]);

  const client = data?.client;
  const negocios = quadro.data?.negocios ?? [];
  const produto = useMemo(() => {
    if (!client) return null;
    const itens = negocios
      .filter((n) => n.status === "won" && !n.arquivadoEm && !n.exemplo)
      .flatMap((n) => {
        const quando = dataFechamentoDoNegocio(datas(n)) ?? dataCriacaoDoNegocio(datas(n));
        return [...n.itens, n.produtosTexto ?? ""]
          .filter(Boolean)
          .map((nome) => ({ nome, quando }));
      });
    return produtoAtivo({
      itens,
      produtosAtivos: client.produtos_ativos,
      rotuloServico: client.tipo_servico
        ? (CS_SERVICE_TYPE_LABEL[client.tipo_servico] ?? client.tipo_servico)
        : null,
    });
  }, [client, negocios]);

  if (isLoading) return <p className="p-6 text-sm text-muted-foreground">Carregando empresa…</p>;
  if (isError || !client) {
    return (
      <div className="p-6">
        <Voltar
          to="/empresas"
          className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Voltar
        </Voltar>
        <p className="mt-4 text-sm text-destructive">
          {error instanceof Error && !/não encontrad/i.test(error.message)
            ? error.message
            : "Esta empresa ainda não tem ficha de CS (só empresas clientes aparecem aqui)."}
        </p>
      </div>
    );
  }

  const health = healthLabel(client.health_score ?? 0);
  const hojeIso = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const history = (data?.weeks ?? []).map(
    (w) =>
      ((data?.snapshots ?? []).find((s) => s.week_start === w)?.signal ?? "sem_dado") as CsSignal,
  );
  const trend = analyzeSignalTrend(history);
  const openAlerts = (data?.alerts ?? []).filter((a) => a.status === "open");
  // Vencimento da base PDA no topo (15/12/2026): expiração da conta e dos
  // créditos da última leitura da sinaleira; sem ela, a renovação da ficha.
  const vencimentoDaBase = (() => {
    const snaps = data?.snapshots ?? [];
    const meta = ((snaps[snaps.length - 1] as { metadata?: unknown } | undefined)?.metadata ??
      {}) as Record<string, unknown>;
    const sheet = (
      meta["sheet"] && typeof meta["sheet"] === "object" ? meta["sheet"] : {}
    ) as Record<string, unknown>;
    const conta = dataDaPlanilha(
      meta["data_expiracao_conta"] ?? sheet["Data Expiracao da Conta (informativo)"],
    );
    const creditos = expiracaoDeCreditosDaSinaleira(meta) ?? client?.data_renovacao ?? null;
    const semPrazo = !!conta && conta.startsWith("2100");
    return { conta: semPrazo ? null : conta, creditos, semPrazo };
  })();
  const latestSheet = (() => {
    const snaps = data?.snapshots ?? [];
    const last = snaps[snaps.length - 1] as { metadata?: unknown } | undefined;
    const meta = last?.metadata as Record<string, unknown> | undefined;
    const sheet = meta?.["sheet"];
    return sheet && typeof sheet === "object" ? (sheet as Record<string, unknown>) : null;
  })();
  const scoreTone =
    (client.health_score ?? 0) >= 70
      ? "bg-emerald-500"
      : (client.health_score ?? 0) >= 40
        ? "bg-amber-400"
        : "bg-red-500";
  const sinal = client.current_signal ?? "sem_dado";
  const empresa = base.data?.empresa;
  const renovacao = textoRenovacao(client.data_renovacao);
  const abertos = negocios.filter((n) => n.status === "open" && !n.arquivadoEm && !n.exemplo);
  const ganhos = negocios.filter((n) => n.status === "won" && !n.arquivadoEm && !n.exemplo);
  const totalVendido =
    data.valoresContrato?.vendido ??
    valoresDoContrato(ganhos.map((n) => ({ status: "won", valor: n.valor }))).vendido;
  const somaAbertos = abertos.reduce((s, n) => s + (n.valor ?? 0), 0);
  const contatosCs = data.contacts ?? [];
  const contatosFiltrados = contatosCs.filter((c) => {
    const q = buscaContato.trim().toLowerCase();
    if (!q) return true;
    return [c.nome, c.email, c.whatsapp, c.cargo].some((v) =>
      String(v ?? "")
        .toLowerCase()
        .includes(q),
    );
  });
  const marcos = negocios.flatMap((n) =>
    marcosDoNegocio({
      id: n.id,
      nome: n.nome,
      status: n.status,
      valor: n.valor,
      etapa: n.etapa,
      ownerOriginal: n.rdOwner ?? n.ownerOriginal,
      ...datas(n),
    }),
  );
  const timeline = [
    ...(data.timeline ?? []).filter(
      (ev) => !(ev.metadata as { automatico?: boolean } | null)?.automatico,
    ),
    ...marcos.map((m) => ({
      id: m.id,
      title: m.titulo,
      description: m.detalhe,
      channel: "negócio",
      occurred_at: m.quando,
      author_id: null as string | null,
      metadata: {},
    })),
  ];
  const recentes = [
    ...timeline.slice(0, 6).map((e) => ({
      id: e.id,
      quando: e.occurred_at,
      titulo: e.title,
      detalhe: e.description,
    })),
    ...(data.emails ?? []).slice(0, 3).map((e) => ({
      id: e.id,
      quando: e.received_at,
      titulo: e.subject || "E-mail",
      detalhe: e.snippet,
    })),
    ...(data.whatsapp ?? []).slice(0, 3).map((m) => ({
      id: m.id,
      quando: m.created_at,
      titulo:
        m.sender_type === "lead"
          ? `WhatsApp recebido · ${m.contact_name ?? "cliente"}`
          : "WhatsApp enviado",
      detalhe: m.body,
    })),
  ]
    .sort((a, b) => String(b.quando).localeCompare(String(a.quando)))
    .slice(0, 5);

  const passaFiltro = (n: NegocioDaFicha) => {
    if (filtroNeg === "arquivados") return !!n.arquivadoEm;
    if (n.arquivadoEm) return false;
    if (filtroNeg === "abertos") return n.status === "open";
    if (filtroNeg === "ganhos") return n.status === "won";
    if (filtroNeg === "perdidos") return n.status === "lost";
    return true;
  };
  const listaNeg = negocios.filter(passaFiltro);
  const arquivados = negocios.filter((n) => n.arquivadoEm);
  const rdConta = client.rd_owner || empresa?.owner_original || null;

  const alvosTransferencia = [
    companyId
      ? {
          entidade: "empresa" as const,
          ids: [companyId],
          campo: "sdr_user_id",
          rotulo: "SDR da empresa",
        }
      : null,
    companyId
      ? {
          entidade: "empresa" as const,
          ids: [companyId],
          campo: "owner_user_id",
          rotulo: "Dono da empresa",
        }
      : null,
    {
      entidade: "cliente" as const,
      ids: [clientUid],
      campo: "cs_responsavel_id",
      rotulo: "CS da conta",
    },
    {
      entidade: "cliente" as const,
      ids: [clientUid],
      campo: "comercial_responsavel_id",
      rotulo: "Executivo da conta",
    },
    {
      entidade: "negocio" as const,
      ids: abertos.map((n) => n.id),
      campo: "owner_user_id",
      rotulo: "Dono dos negócios abertos",
    },
    {
      entidade: "negocio" as const,
      ids: abertos.map((n) => n.id),
      campo: "executivo_user_id",
      rotulo: "Executivo dos negócios abertos",
    },
    {
      entidade: "negocio" as const,
      ids: abertos.map((n) => n.id),
      campo: "sdr_user_id",
      rotulo: "SDR dos negócios abertos",
    },
    {
      entidade: "contato" as const,
      ids: (quadro.data?.contatos ?? []).map((c) => c.id),
      campo: "owner_user_id",
      rotulo: "Dono dos contatos",
    },
    {
      entidade: "lead" as const,
      ids: (quadro.data?.leads ?? []).map((l) => l.id),
      campo: "assigned_to",
      rotulo: "Responsável dos leads",
    },
  ].filter((a): a is NonNullable<typeof a> => !!a && a.ids.length > 0);

  const transferirSelecionados = () => {
    if (!destinoLote || !selecionados.length) return;
    troca.mutate(
      { entidade: "negocio", ids: selecionados, campo: campoLote, destino: destinoLote },
      { onSuccess: () => setSelecionados([]) },
    );
  };

  return (
    <ModoDaFichaProvider>
      <div className="mx-auto max-w-[1400px] space-y-4 p-4 lg:p-6">
        <header className="surface-panel px-4 py-3">
          <div className="mb-2 flex flex-wrap items-center gap-1 text-[12px] text-muted-foreground">
            <Voltar to="/empresas" className="inline-flex items-center gap-1 hover:text-primary">
              <ArrowLeft className="h-3.5 w-3.5" /> Voltar
            </Voltar>
            <span>· Empresas / {client.nome_empresa}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="flex min-w-[16rem] items-center gap-2">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
                <Building2 className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h1 className="truncate text-lg font-semibold">{client.nome_empresa}</h1>
                  <Badge className="bg-emerald-600 text-[10px] text-white hover:bg-emerald-600">
                    {client.ativo === false ? "Inativo" : "Cliente"}
                  </Badge>
                  {companyId ? <CicloDeVidaDaEmpresa companyId={companyId} /> : null}
                </div>
                <p className="truncate text-[12px] text-muted-foreground">
                  {[
                    [empresa?.cidade, empresa?.estado].filter(Boolean).join(", "),
                    client.setor || empresa?.segmento,
                    CS_CLIENT_TYPE_LABEL[client.tipo_lead],
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </p>
              </div>
            </div>

            <CampoCabeca rotulo="Etapa">
              <select
                value={client.journey_stage ?? "onboarding"}
                onChange={(e) => stage.mutate(e.target.value)}
                className={selectCls}
              >
                {CS_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {CS_STAGE_LABEL[s]}
                  </option>
                ))}
              </select>
            </CampoCabeca>
            <CampoCabeca rotulo="CS">
              <select
                value={client.cs_responsavel_id ?? ""}
                onChange={(e) =>
                  owner.mutate({ field: "cs_responsavel_id", userId: e.target.value || null })
                }
                className={selectCls}
              >
                <option value="">Sem CS</option>
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </CampoCabeca>
            <CampoCabeca rotulo="Executivo">
              <select
                value={client.comercial_responsavel_id ?? ""}
                onChange={(e) =>
                  owner.mutate({
                    field: "comercial_responsavel_id",
                    userId: e.target.value || null,
                  })
                }
                className={selectCls}
              >
                <option value="">Sem executivo</option>
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </CampoCabeca>
            <CampoCabeca rotulo="Sinaleira">
              <p className="flex h-8 items-center gap-1.5 text-[13px] font-medium">
                <span className={`h-2 w-2 rounded-full ${CS_SIGNAL_CLASS[sinal]}`} />
                {SINAL_CURTO[sinal] ?? sinal}
              </p>
            </CampoCabeca>
            <CampoCabeca rotulo="Saúde">
              <p className={`flex h-8 items-center text-[13px] font-semibold ${health.cls}`}>
                {client.health_score ?? 0} {health.label}
              </p>
            </CampoCabeca>
            <CampoCabeca rotulo="Base PDA (login)">
              <p className="flex h-8 max-w-[14rem] items-center truncate text-[13px] font-medium">
                {client.login_pda || "—"}
              </p>
            </CampoCabeca>
            <CampoCabeca rotulo="Vencimento da base">
              <p
                className={`flex h-8 items-center text-[13px] font-medium ${
                  vencimentoDaBase.conta && vencimentoDaBase.conta < hojeIso
                    ? "text-destructive"
                    : ""
                }`}
                title={
                  vencimentoDaBase.creditos
                    ? `Créditos vencem em ${fmtDate(vencimentoDaBase.creditos)}`
                    : undefined
                }
              >
                {vencimentoDaBase.conta
                  ? fmtDate(vencimentoDaBase.conta)
                  : vencimentoDaBase.semPrazo
                    ? "Sem prazo"
                    : vencimentoDaBase.creditos
                      ? fmtDate(vencimentoDaBase.creditos)
                      : "—"}
                {vencimentoDaBase.conta &&
                vencimentoDaBase.creditos &&
                vencimentoDaBase.creditos !== vencimentoDaBase.conta ? (
                  <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                    · créditos {fmtDate(vencimentoDaBase.creditos)}
                  </span>
                ) : null}
              </p>
            </CampoCabeca>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <AlternarVistaDaFicha />
              {companyId ? (
                <BotaoMesclar
                  entidade="empresa"
                  registro={{ id: companyId, nome: client.nome_empresa }}
                  ocultar={client.tipo_lead === "consultoria"}
                />
              ) : null}
              {client.ativo !== false && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 text-muted-foreground"
                  disabled={naoCliente.isPending}
                  title="Empresa sem venda: tira da carteira do CS (o histórico fica guardado)"
                  onClick={() => {
                    const motivo = window.prompt(
                      `${client.nome_empresa} não é cliente? A ficha do CS é desativada (o histórico fica), sai do Kanban e a empresa vira lead ou oportunidade. Motivo (opcional):`,
                      "sem venda",
                    );
                    if (motivo !== null) naoCliente.mutate(motivo.trim());
                  }}
                >
                  Não é cliente
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                className="h-8"
                title="Cadastrar uma pessoa desta empresa (dá para fazer antes de criar negócio)"
                onClick={() => {
                  setAba("contatos");
                  setAbrirNovo((n) => n + 1);
                }}
              >
                <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Contato
              </Button>
              <BotaoNovaTarefa
                className="h-8"
                empresa={companyId ? { id: companyId, nome: client.nome_empresa } : null}
              />
              <NovoNegocioButton
                variant="outline"
                className="h-8"
                rotulo="Negócio"
                empresa={
                  companyId
                    ? { id: companyId, nome: client.nome_empresa, cnpj: client.cnpj ?? null }
                    : null
                }
              />
              <Button
                size="sm"
                onClick={() => {
                  setAba("atividades");
                  setFiltroAtv("tudo");
                  setComposerOpen(true);
                }}
              >
                <PhoneCall className="mr-1.5 h-3.5 w-3.5" /> Registrar contato
              </Button>
            </div>
          </div>
        </header>

        {companyId ? <FaixaArquivado entidade="empresa" id={companyId} /> : null}

        <AbasDaFicha
          abas={[
            { id: "resumo", label: "Resumo" },
            { id: "contatos", label: "Contatos", n: contatosCs.length },
            { id: "negocios", label: "Negócios", n: negocios.filter((n) => !n.arquivadoEm).length },
            { id: "atividades", label: "Atividades" },
            { id: "vendas", label: "Vendas", n: ganhos.length },
            { id: "cs", label: "CS" },
          ]}
          ativa={aba}
          onChange={setAba}
        />

        {aba === "resumo" && (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <Kpi
                  rotulo="Total vendido"
                  valor={formatarValorContrato(totalVendido)}
                  detalhe={`${ganhos.length} venda${ganhos.length === 1 ? "" : "s"} ganha${ganhos.length === 1 ? "" : "s"} no RD`}
                  icone={<CircleDollarSign className="h-4 w-4" />}
                />
                <Kpi
                  rotulo="Negócios abertos"
                  valor={String(abertos.length)}
                  detalhe={`${brl(somaAbertos)} em aberto`}
                  icone={<Handshake className="h-4 w-4" />}
                />
                <Kpi
                  rotulo="Último contato"
                  valor={dataBr(client.last_contact_at)}
                  detalhe={
                    client.last_contact_at
                      ? formatDistanceToNow(new Date(client.last_contact_at), {
                          addSuffix: true,
                          locale: ptBR,
                        })
                      : "sem contato registrado"
                  }
                  icone={<MessageCircle className="h-4 w-4" />}
                />
                <Kpi
                  rotulo="Contatos"
                  valor={String(contatosCs.length)}
                  detalhe={
                    (data.semEmailOcultos ?? 0) > 0
                      ? `${data.semEmailOcultos} sem e-mail, ocultos`
                      : "pessoas com e-mail"
                  }
                  icone={<Users className="h-4 w-4" />}
                />
              </div>

              {renovacao && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]">
                  <p>
                    {renovacao.texto}
                    {` · sinaleira ${SINAL_CURTO[sinal] ?? sinal} · saúde ${client.health_score ?? 0}.`}
                  </p>
                  <Button size="sm" variant="outline" className="h-7" onClick={() => setAba("cs")}>
                    Ver aba CS
                  </Button>
                </div>
              )}
              {openAlerts.length > 0 && (
                <div className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]">
                  <p className="font-medium">{openAlerts.length} alerta(s) em aberto</p>
                  <ul className="mt-1 text-muted-foreground">
                    {openAlerts.map((a) => (
                      <li key={a.id}>{a.reason}</li>
                    ))}
                  </ul>
                </div>
              )}

              {companyId ? <ResumoDaConta companyId={companyId} /> : null}

              <CartaoAberto
                titulo="Próximos passos"
                action={
                  <button
                    type="button"
                    className="text-[12px] text-primary"
                    onClick={() => setAba("cs")}
                  >
                    Ver tarefas
                  </button>
                }
              >
                <CsTasksPanel
                  clientUid={clientUid}
                  evidenceChannels={data.evidenceChannels ?? []}
                  isManager={Boolean(data.isManager)}
                />
              </CartaoAberto>

              <CartaoAberto
                titulo="Atividade recente"
                action={
                  <button
                    type="button"
                    className="text-[12px] text-primary"
                    onClick={() => setAba("atividades")}
                  >
                    Ver todas →
                  </button>
                }
              >
                {recentes.length === 0 ? (
                  <p className="text-[13px] text-muted-foreground">Nada registrado ainda.</p>
                ) : (
                  <ul className="divide-y">
                    {recentes.map((r) => (
                      <li
                        key={r.id}
                        className="flex items-start justify-between gap-3 py-2 text-[13px]"
                      >
                        <div className="min-w-0">
                          <p className="font-medium">{r.titulo}</p>
                          {r.detalhe ? (
                            <p className="truncate text-[12px] text-muted-foreground">
                              {r.detalhe}
                            </p>
                          ) : null}
                        </div>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {dataHoraBr(r.quando)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CartaoAberto>
            </div>

            <aside className="space-y-4">
              <CartaoAberto
                titulo="Responsáveis"
                action={
                  <button
                    type="button"
                    className="text-[12px] text-primary"
                    onClick={() => setTransferirAberto(true)}
                  >
                    Transferir tudo
                  </button>
                }
              >
                <div className="space-y-3">
                  <div>
                    <p className="text-[11px] text-muted-foreground">Customer Success</p>
                    <SelResponsavel
                      userId={client.cs_responsavel_id}
                      rd={rdConta}
                      pessoas={pessoas}
                      vazio="Sem CS"
                      disabled={owner.isPending || troca.isPending}
                      onChange={(userId) => owner.mutate({ field: "cs_responsavel_id", userId })}
                    />
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Executivo</p>
                    <SelResponsavel
                      userId={client.comercial_responsavel_id}
                      rd={rdConta}
                      pessoas={pessoas}
                      vazio="Sem executivo"
                      disabled={owner.isPending || troca.isPending}
                      onChange={(userId) =>
                        owner.mutate({ field: "comercial_responsavel_id", userId })
                      }
                    />
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">SDR</p>
                    <SelResponsavel
                      userId={empresa?.sdr_user_id}
                      rd={empresa?.sdr_original}
                      pessoas={pessoas}
                      vazio="Sem SDR"
                      disabled={!companyId || troca.isPending}
                      onChange={(id) => {
                        if (!companyId) return;
                        troca.mutate({
                          entidade: "empresa",
                          ids: [companyId],
                          campo: "sdr_user_id",
                          destino: id,
                        });
                      }}
                    />
                  </div>
                  {empresa?.owner_user_id || empresa?.owner_original ? (
                    <div>
                      <p className="text-[11px] text-muted-foreground">Dono da empresa</p>
                      <SelResponsavel
                        userId={empresa?.owner_user_id}
                        rd={empresa?.owner_original}
                        pessoas={pessoas}
                        vazio="Sem dono"
                        disabled={!companyId || troca.isPending}
                        onChange={(id) => {
                          if (!companyId) return;
                          troca.mutate({
                            entidade: "empresa",
                            ids: [companyId],
                            campo: "owner_user_id",
                            destino: id,
                          });
                        }}
                      />
                    </div>
                  ) : null}
                </div>
              </CartaoAberto>

              {companyId ? (
                <CartaoAberto titulo="Todos os times">
                  <TudoDaEmpresaPanel companyId={companyId} />
                </CartaoAberto>
              ) : null}

              <CartaoAberto
                titulo="Sobre a empresa"
                action={
                  <span className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={enrich.isPending}
                      onClick={() => enrich.mutate()}
                      className="text-[12px] text-primary hover:underline"
                    >
                      {enrich.isPending ? "Buscando…" : "Enriquecer"}
                    </button>
                    {!editing && (
                      <button
                        type="button"
                        onClick={() => setEditing(true)}
                        className="inline-flex items-center gap-1 text-[12px] text-primary hover:underline"
                      >
                        <Pencil className="h-3 w-3" /> Editar
                      </button>
                    )}
                  </span>
                }
              >
                {editing ? (
                  <ClientEditor
                    client={client}
                    pending={saveClient.isPending}
                    onSave={(v) => saveClient.mutate(v)}
                    onCancel={() => setEditing(false)}
                  />
                ) : (
                  <div className="divide-y">
                    <PropertyRow label="CNPJ">{client.cnpj || "—"}</PropertyRow>
                    <PropertyRow label="Setor">{client.setor || "—"}</PropertyRow>
                    <PropertyRow label="Funcionários">
                      {client.num_funcionarios != null ? client.num_funcionarios : "—"}
                    </PropertyRow>
                    <PropertyRow label="Porte">{client.porte || "—"}</PropertyRow>
                    <PropertyRow label="Origem">
                      {CS_ORIGIN_LABEL[client.origem] ?? client.origem}
                    </PropertyRow>
                    <PropertyRow label="Tipo">
                      {CS_CLIENT_TYPE_LABEL[client.tipo_lead] ?? client.tipo_lead}
                    </PropertyRow>
                    <PropertyRow label="Serviço">
                      {client.tipo_servico
                        ? (CS_SERVICE_TYPE_LABEL[client.tipo_servico] ?? client.tipo_servico)
                        : "—"}
                    </PropertyRow>
                    <PropertyRow label="Produto ativo">
                      {produto ? produto.nome : "—"}
                      {produto?.origem === "licenca" ? (
                        <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                          licença dos negócios ganhos
                        </span>
                      ) : null}
                    </PropertyRow>
                    <PropertyRow label="Uso do PDA">
                      {client.tag_uso ? (CS_TAG_USO_LABEL[client.tag_uso] ?? client.tag_uso) : "—"}
                    </PropertyRow>
                    <PropertyRow label="Login PDA">{client.login_pda || "—"}</PropertyRow>
                    <PropertyRow label="Contrato">
                      {fmtDate(client.data_inicio_contrato)} → {fmtDate(client.data_renovacao)}
                    </PropertyRow>
                    <PropertyRow label="Na base desde">{dataBr(empresa?.created_at)}</PropertyRow>
                    <PropertyRow label="Site">
                      {client.site_url ? (
                        <a
                          href={client.site_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          {client.site_url.replace(/^https?:\/\//, "")}{" "}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        "—"
                      )}
                    </PropertyRow>
                    <PropertyRow label="LinkedIn">
                      {client.linkedin_url ? (
                        <a
                          href={client.linkedin_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          perfil <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        "—"
                      )}
                    </PropertyRow>
                    {client.dg_ativo ? <PropertyRow label="DG ativo">Sim</PropertyRow> : null}
                    {client.parent_client_uid && (
                      <PropertyRow label="Consultoria-mãe">
                        <Link
                          to="/empresas/$uid"
                          params={{ uid: client.parent_client_uid }}
                          className="text-primary hover:underline"
                        >
                          {client.parent_client_uid}
                        </Link>
                      </PropertyRow>
                    )}
                  </div>
                )}
              </CartaoAberto>

              <CartaoAberto titulo={`Tags (${(data.tags ?? []).length})`}>
                <TagsPanel
                  tags={data.tags ?? []}
                  pending={addTag.isPending}
                  onAdd={(t) => addTag.mutate(t)}
                  onRemove={(id) => rmTag.mutate(id)}
                />
              </CartaoAberto>
            </aside>
          </div>
        )}

        {aba === "contatos" && (
          <div className="space-y-4">
            <CartaoAberto
              titulo={`Contatos · ${contatosCs.length} pessoas`}
              action={
                <div className="flex items-center gap-2">
                  <Input
                    value={buscaContato}
                    onChange={(e) => setBuscaContato(e.target.value)}
                    placeholder="Buscar por nome ou e-mail"
                    className="h-8 w-56 text-[13px]"
                  />
                  <Button size="sm" onClick={() => setAbrirNovo((n) => n + 1)}>
                    Novo contato
                  </Button>
                </div>
              }
            >
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Pessoa</th>
                      <th>E-mail · telefone</th>
                      <th>Tags</th>
                      <th>Responsável</th>
                      <th>Último contato</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contatosFiltrados.map((c) => {
                      const crm = quadro.data?.contatos.find((x) => x.id === c.contact_id);
                      const lead = quadro.data?.leads.find(
                        (l) => l.id === c.leadId || (c.contact_id && l.contactId === c.contact_id),
                      );
                      return (
                        <tr key={c.id}>
                          <td>
                            <p className="font-medium">
                              {c.leadId ? (
                                <Link
                                  to="/lead/$id"
                                  params={{ id: c.leadId }}
                                  className="text-primary hover:underline"
                                >
                                  {c.nome}
                                </Link>
                              ) : (
                                c.nome
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setEditandoContato({
                                    id: c.id,
                                    nome: c.nome,
                                    cargo: c.cargo ?? null,
                                    email: c.email ?? null,
                                    telefone: c.whatsapp ?? null,
                                    crmId: crm?.id ?? null,
                                  })
                                }
                                title="Editar nome, cargo, e-mail e WhatsApp"
                                aria-label={`Editar contato ${c.nome}`}
                                className="ml-1 inline-grid h-5 w-5 place-items-center rounded align-middle text-muted-foreground hover:bg-muted hover:text-foreground"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {c.cargo || "Cargo não informado"}
                            </p>
                            {crm && (
                              <PapelENotaDoContato
                                key={`${crm.id}:${crm.papel ?? ""}:${crm.notaInternaEm ?? ""}`}
                                contactId={crm.id}
                                papel={crm.papel}
                                nota={crm.notaInterna}
                                notaEm={crm.notaInternaEm}
                                notaPorNome={
                                  crm.notaInternaPor
                                    ? (pessoas.find((p) => p.id === crm.notaInternaPor)?.nome ??
                                      null)
                                    : null
                                }
                              />
                            )}
                          </td>
                          <td>
                            <p>{c.email || "—"}</p>
                            <p className="text-[11px] text-muted-foreground">{c.whatsapp || "—"}</p>
                          </td>
                          <td>
                            <div className="flex flex-wrap gap-1">
                              {((c.tags as string[] | null) ?? []).map((t) => (
                                <Badge key={t} variant="outline" className="text-[10px]">
                                  {t}
                                </Badge>
                              ))}
                            </div>
                          </td>
                          <td>
                            {crm ? (
                              <SelResponsavel
                                userId={crm.ownerUserId}
                                rd={crm.ownerOriginal}
                                pessoas={pessoas}
                                disabled={troca.isPending}
                                onChange={(id) =>
                                  troca.mutate({
                                    entidade: "contato",
                                    ids: [crm.id],
                                    campo: "owner_user_id",
                                    destino: id,
                                  })
                                }
                              />
                            ) : (
                              <p className="text-[12px] text-muted-foreground">Sem ficha no CRM</p>
                            )}
                            {lead ? (
                              <div className="mt-2">
                                <p className="text-[11px] text-muted-foreground">Lead (SDR)</p>
                                <SelResponsavel
                                  userId={lead.assignedTo}
                                  rd={lead.rdOwner}
                                  pessoas={pessoas}
                                  vazio="Sem responsável"
                                  disabled={troca.isPending}
                                  onChange={(id) =>
                                    troca.mutate({
                                      entidade: "lead",
                                      ids: [lead.id],
                                      campo: "assigned_to",
                                      destino: id,
                                    })
                                  }
                                />
                              </div>
                            ) : null}
                          </td>
                          <td className="text-[12px] text-muted-foreground">
                            {lead?.lastTouchAt ? dataBr(lead.lastTouchAt) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {(data.semEmailOcultos ?? 0) > 0 && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {data.semEmailOcultos} contato(s) sem e-mail ocultos.
                </p>
              )}
            </CartaoAberto>

            {editandoContato && (
              <EditarContatoDialog
                contato={editandoContato}
                onClose={() => setEditandoContato(null)}
                onSalvo={invalidate}
                salvarCom={async (v) => {
                  // O contato da ficha e o do CRM são a mesma pessoa: os dois mudam juntos.
                  await editarContatoCsFn({
                    data: {
                      id: editandoContato.id,
                      nome: v.nome,
                      cargo: v.cargo,
                      email: v.email,
                      whatsapp: v.telefone,
                    },
                  });
                  if (editandoContato.crmId)
                    await editarContatoCrmFn({
                      data: { contactId: editandoContato.crmId, ...v },
                    });
                }}
              />
            )}
            <CartaoAberto titulo="Cadastro completo">
              <ContactsPanel
                contacts={contatosCs}
                pending={saveContact.isPending}
                onSave={(v) => saveContact.mutate(v as never)}
                onDelete={(id) => delContact.mutate(id)}
                onTag={(contactId, tag, acao) => tagContato.mutate({ contactId, tag, acao })}
                abrirNovo={abrirNovo}
              />
            </CartaoAberto>

            <div className="grid gap-4 lg:grid-cols-2">
              <CartaoAberto
                titulo={`Outras pessoas da empresa (${(data.outrasPessoas ?? []).length})`}
              >
                <OutrasPessoasPanel pessoas={data.outrasPessoas ?? []} />
              </CartaoAberto>
              <CartaoAberto titulo="Como funciona a troca de responsável">
                <NotaRd />
              </CartaoAberto>
            </div>
          </div>
        )}

        {aba === "negocios" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ["todos", "Todos"],
                    ["abertos", "Abertos"],
                    ["ganhos", "Ganhos"],
                    ["perdidos", "Perdidos"],
                    ["arquivados", "Arquivados"],
                  ] as const
                ).map(([id, rotulo]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFiltroNeg(id)}
                    className={`rounded-full border px-2.5 py-1 text-[12px] ${
                      filtroNeg === id
                        ? "border-primary bg-primary/10 text-primary"
                        : "text-muted-foreground"
                    }`}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setTransferirAberto(true)}>
                  Transferir carteira
                </Button>
                <NovoNegocioButton
                  className="h-8"
                  rotulo="Novo negócio"
                  empresa={
                    companyId
                      ? { id: companyId, nome: client.nome_empresa, cnpj: client.cnpj ?? null }
                      : null
                  }
                />
              </div>
            </div>

            {selecionados.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-[13px]">
                <span>{selecionados.length} negócio(s) selecionado(s)</span>
                <span className="text-muted-foreground">transferir para</span>
                <select
                  value={destinoLote}
                  onChange={(e) => setDestinoLote(e.target.value)}
                  className={`${selectCls} w-48`}
                >
                  <option value="">Escolher pessoa…</option>
                  {pessoas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
                <select
                  value={campoLote}
                  onChange={(e) => setCampoLote(e.target.value as typeof campoLote)}
                  className={`${selectCls} w-44`}
                >
                  <option value="owner_user_id">Dono do negócio</option>
                  <option value="executivo_user_id">Executivo</option>
                  <option value="sdr_user_id">SDR</option>
                </select>
                <Button
                  size="sm"
                  disabled={!destinoLote || troca.isPending}
                  onClick={transferirSelecionados}
                >
                  Transferir
                </Button>
                <Button size="sm" variant="outline" onClick={() => setSelecionados([])}>
                  Cancelar
                </Button>
              </div>
            )}

            {quadro.isLoading && (
              <p className="text-[13px] text-muted-foreground">Carregando negócios…</p>
            )}
            {listaNeg.map((n) => {
              const criado = dataCriacaoDoNegocio(datas(n));
              const fechado = dataFechamentoDoNegocio(datas(n));
              const aviso = avisoDataImportada(criado, n.createdAt);
              const rd = n.rdOwner ?? n.ownerOriginal;
              return (
                <article key={n.id} className="surface-panel p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <label className="flex min-w-0 items-start gap-2">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={selecionados.includes(n.id)}
                        onChange={(e) =>
                          setSelecionados((ids) =>
                            e.target.checked ? [...ids, n.id] : ids.filter((x) => x !== n.id),
                          )
                        }
                      />
                      <span className="min-w-0">
                        <Link
                          to="/negocio/$id"
                          params={{ id: n.id }}
                          className="font-medium text-primary hover:underline"
                        >
                          {n.nome ?? "Negócio"}
                        </Link>
                        <span className="ml-2">
                          <Badge variant="outline" className="text-[10px]">
                            {n.status === "won"
                              ? "Ganho"
                              : n.status === "lost"
                                ? "Perdido"
                                : "Aberto"}
                          </Badge>
                          {n.exemplo ? (
                            <Badge variant="outline" className="ml-1 text-[10px]">
                              exemplo
                            </Badge>
                          ) : null}
                        </span>
                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                          Criado em {dataBr(criado)}
                          {fechado && n.status !== "open" ? ` · fechado em ${dataBr(fechado)}` : ""}
                          {n.etapa ? ` · ${n.etapa}` : ""}
                        </p>
                        {aviso ? (
                          <p className="text-[11px] text-muted-foreground">{aviso}</p>
                        ) : null}
                      </span>
                    </label>
                    <div className="text-right">
                      <p className="font-semibold">{brl(n.valor)}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {n.status === "won" ? "valor travado (ganho)" : "valor"}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Dono do negócio</p>
                      <SelResponsavel
                        userId={n.ownerUserId}
                        rd={rd}
                        pessoas={pessoas}
                        vazio="Sem dono"
                        disabled={troca.isPending}
                        onChange={(id) =>
                          troca.mutate({
                            entidade: "negocio",
                            ids: [n.id],
                            campo: "owner_user_id",
                            destino: id,
                          })
                        }
                      />
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Executivo</p>
                      <SelResponsavel
                        userId={n.executivoUserId}
                        {...(() => {
                          const r = rotuloDoNegocio("executivo_user_id", {
                            userId: n.executivoUserId,
                            ownerUserId: n.ownerUserId,
                            ownerNome: n.ownerUserId
                              ? pessoas.find((p) => p.id === n.ownerUserId)?.nome
                              : null,
                          });
                          return { rd: r.rd, vazio: r.vazio, nota: r.nota };
                        })()}
                        pessoas={pessoas}
                        disabled={troca.isPending}
                        onChange={(id) =>
                          troca.mutate({
                            entidade: "negocio",
                            ids: [n.id],
                            campo: "executivo_user_id",
                            destino: id,
                          })
                        }
                      />
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">SDR</p>
                      <SelResponsavel
                        userId={n.sdrUserId}
                        {...(() => {
                          const r = rotuloDoNegocio("sdr_user_id", {
                            userId: n.sdrUserId,
                            ownerUserId: n.ownerUserId,
                            ownerNome: n.ownerUserId
                              ? pessoas.find((p) => p.id === n.ownerUserId)?.nome
                              : null,
                          });
                          return { rd: r.rd, vazio: r.vazio, nota: r.nota };
                        })()}
                        pessoas={pessoas}
                        disabled={troca.isPending}
                        onChange={(id) =>
                          troca.mutate({
                            entidade: "negocio",
                            ids: [n.id],
                            campo: "sdr_user_id",
                            destino: id,
                          })
                        }
                      />
                    </div>
                  </div>
                </article>
              );
            })}
            {filtroNeg === "todos" &&
              arquivados.map((n) => (
                <article
                  key={n.id}
                  className="rounded-lg border border-dashed p-3 text-[13px] text-muted-foreground"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p>
                      {n.nome ?? "Negócio"}{" "}
                      <Badge variant="outline" className="text-[10px]">
                        Arquivado
                      </Badge>
                    </p>
                    <span>{brl(n.valor)}</span>
                  </div>
                  <p className="mt-1 text-[12px]">
                    Ganho histórico que continua aberto no RD e não entra no total vendido.
                  </p>
                </article>
              ))}

            <div className="grid gap-3 lg:grid-cols-3">
              <CartaoAberto titulo="Mostra sempre o dono do RD">
                <p className="text-[12px] text-muted-foreground">
                  O “No RD” é o nome de quem era dono no RD e fica ao lado de cada responsável,
                  mesmo depois da troca. Assim dá para ver com quem o negócio nasceu.
                </p>
              </CartaoAberto>
              <CartaoAberto titulo="Quem saiu da empresa">
                <p className="text-[12px] text-muted-foreground">
                  Negócios cujo dono do RD não tem usuário no Compass ganham o aviso “Sem usuário no
                  Compass”. Em Transferir carteira dá para passar vários de uma vez.
                </p>
              </CartaoAberto>
              <CartaoAberto titulo="Histórico de trocas">
                <HistoricoTrocas itens={quadro.data?.historico ?? []} nome={profileName} />
              </CartaoAberto>
            </div>

            {(quadro.data?.leads.length ?? 0) > 0 && (
              <CartaoAberto titulo={`Leads do SDR (${quadro.data?.leads.length ?? 0})`}>
                <ul className="space-y-2">
                  {(quadro.data?.leads ?? []).map((l) => (
                    <li
                      key={l.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-[13px]"
                    >
                      <Link
                        to="/lead/$id"
                        params={{ id: l.id }}
                        className="font-medium text-primary hover:underline"
                      >
                        {l.nome ?? "Lead"}
                      </Link>
                      <SelResponsavel
                        userId={l.assignedTo}
                        rd={l.rdOwner}
                        pessoas={pessoas}
                        vazio="Sem responsável"
                        disabled={troca.isPending}
                        onChange={(id) =>
                          troca.mutate({
                            entidade: "lead",
                            ids: [l.id],
                            campo: "assigned_to",
                            destino: id,
                          })
                        }
                      />
                    </li>
                  ))}
                </ul>
              </CartaoAberto>
            )}
          </div>
        )}

        {aba === "atividades" && (
          <div className="surface-panel p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ["tudo", "Tudo"],
                    ["whatsapp", "WhatsApp"],
                    ["emails", "E-mails"],
                    ["reunioes", "Reuniões"],
                    ["notas", "Notas e registros"],
                    ["negocios", "Negócios"],
                  ] as const
                ).map(([id, rotulo]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFiltroAtv(id)}
                    className={`rounded-full border px-2.5 py-1 text-[12px] ${
                      filtroAtv === id
                        ? "border-primary bg-primary/10 text-primary"
                        : "text-muted-foreground"
                    }`}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>
              <Button size="sm" variant="outline" onClick={() => setComposerOpen(true)}>
                Registrar contato
              </Button>
            </div>
            <p className="mb-3 text-[12px] text-muted-foreground">
              Datas de negócios e contatos vindos do RD mostram o dia original no RD. A data de
              importação para o Compass fica só como informação, quando é outro dia.
            </p>
            {filtroAtv === "tudo" && (
              <UnifiedTimeline
                timeline={timeline}
                emails={data.emails ?? []}
                agenda={data.agenda ?? []}
                whatsapp={data.whatsapp ?? []}
                records={data.records ?? []}
                authorName={profileName}
                pending={addEntry.isPending}
                onAddEntry={(v) => addEntry.mutate(v)}
                composerOpen={composerOpen}
                onComposerOpenChange={setComposerOpen}
                currentSignal={client.current_signal}
              />
            )}
            {filtroAtv === "whatsapp" && (
              <ConversasWhatsappDaEmpresa clientUid={clientUid} companyId={companyId} />
            )}
            {filtroAtv === "emails" && (
              <UnifiedTimeline
                timeline={[]}
                emails={data.emails ?? []}
                agenda={[]}
                whatsapp={[]}
                records={[]}
                authorName={profileName}
                pending={addEntry.isPending}
                onAddEntry={(v) => addEntry.mutate(v)}
                composerOpen={false}
              />
            )}
            {filtroAtv === "reunioes" && (
              <CsMeetingsTab clientUid={clientUid} authorName={profileName} />
            )}
            {filtroAtv === "notas" && (
              <RecordsPanel
                records={data.records ?? []}
                authorName={profileName}
                pending={addRecord.isPending}
                onAdd={(v) => addRecord.mutate(v)}
              />
            )}
            {filtroAtv === "negocios" && (
              <ul className="space-y-3">
                {marcos
                  .slice()
                  .sort((a, b) => b.quando.localeCompare(a.quando))
                  .map((m) => (
                    <li key={m.id} className="border-b pb-2 text-[13px]">
                      <div className="flex justify-between gap-3">
                        <p className="font-medium">{m.titulo}</p>
                        <span className="shrink-0 text-[12px] text-muted-foreground">
                          {dataHoraBr(m.quando)}
                        </span>
                      </div>
                      {m.detalhe ? (
                        <p className="text-[12px] text-muted-foreground">{m.detalhe}</p>
                      ) : null}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        )}

        {aba === "vendas" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <Kpi
                rotulo="Total vendido"
                valor={formatarValorContrato(totalVendido)}
                detalhe="somente negócios ganhos no RD"
              />
              <Kpi rotulo="Vendas" valor={String(ganhos.length)} detalhe="ganhos não arquivados" />
              <Kpi
                rotulo="Ticket médio"
                valor={ganhos.length ? formatarValorContrato(totalVendido / ganhos.length) : "—"}
                detalhe={ganhos.length ? `${ganhos.length} venda(s)` : "sem venda"}
              />
              <Kpi
                rotulo="Última venda"
                valor={dataBr(
                  ganhos
                    .map((n) => dataFechamentoDoNegocio(datas(n)) ?? dataCriacaoDoNegocio(datas(n)))
                    .sort()
                    .at(-1),
                )}
              />
            </div>
            <CartaoAberto
              titulo="Negócios ganhos"
              action={
                <span className="text-[11px] text-muted-foreground">
                  ordenado pela data de fechamento no RD
                </span>
              }
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Fechado em</th>
                    <th>Negócio</th>
                    <th>Responsável</th>
                    <th className="text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {ganhos
                    .slice()
                    .sort((a, b) =>
                      String(dataFechamentoDoNegocio(datas(b)) ?? "").localeCompare(
                        String(dataFechamentoDoNegocio(datas(a)) ?? ""),
                      ),
                    )
                    .map((n) => {
                      const fechado =
                        dataFechamentoDoNegocio(datas(n)) ?? dataCriacaoDoNegocio(datas(n));
                      return (
                        <tr key={n.id}>
                          <td>
                            {dataBr(fechado)}
                            {avisoDataImportada(fechado, n.closedAt ?? n.createdAt) ? (
                              <p className="text-[11px] text-muted-foreground">
                                {avisoDataImportada(fechado, n.closedAt ?? n.createdAt)}
                              </p>
                            ) : null}
                          </td>
                          <td>
                            <Link
                              to="/negocio/$id"
                              params={{ id: n.id }}
                              className="font-medium text-primary hover:underline"
                            >
                              {n.nome}
                            </Link>
                            <p className="text-[11px] text-muted-foreground">
                              {n.etapa ?? "Etapa Venda"}
                            </p>
                          </td>
                          <td>
                            <SelResponsavel
                              userId={n.ownerUserId}
                              rd={n.rdOwner ?? n.ownerOriginal}
                              pessoas={pessoas}
                              disabled={troca.isPending}
                              onChange={(id) =>
                                troca.mutate({
                                  entidade: "negocio",
                                  ids: [n.id],
                                  campo: "owner_user_id",
                                  destino: id,
                                })
                              }
                            />
                          </td>
                          <td className="text-right font-medium">{brl(n.valor)}</td>
                        </tr>
                      );
                    })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3} className="text-right text-[12px] text-muted-foreground">
                      Total vendido
                    </td>
                    <td className="text-right font-semibold">
                      {formatarValorContrato(totalVendido)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </CartaoAberto>
            <div className="grid gap-3 lg:grid-cols-2">
              <p className="rounded-lg border border-dashed p-3 text-[12px] text-muted-foreground">
                Faturamento chega depois. Enquanto a planilha de faturamento/receita não alimenta o
                Compass, esta aba lista os negócios ganhos no RD. Quando ela chegar, notas e
                receitas aparecem aqui junto dos negócios, sem trocar o total.
              </p>
              {arquivados.length > 0 && (
                <p className="rounded-lg border border-dashed p-3 text-[12px] text-muted-foreground">
                  {arquivados.length} negócio(s) arquivado(s) ficam de fora desta conta e não entram
                  no total vendido.
                </p>
              )}
            </div>
            <CartaoAberto titulo="Lançamentos de venda do CS">
              <CsSalesTab clientUid={clientUid} authorName={profileName} />
            </CartaoAberto>
          </div>
        )}

        {aba === "cs" && (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
            <CartaoAberto titulo="Saúde do cliente">
              <div className="flex items-baseline justify-between">
                <span className={`text-3xl font-semibold ${health.cls}`}>
                  {client.health_score ?? 0}
                </span>
                <span className={`text-xs font-medium ${health.cls}`}>{health.label}</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <span
                  className={`block h-full ${scoreTone}`}
                  style={{ width: `${Math.min(100, client.health_score ?? 0)}%` }}
                />
              </div>
              <p className="mt-2 text-[13px]">
                <span
                  className={`mr-1 inline-block h-2 w-2 rounded-full ${CS_SIGNAL_CLASS[sinal]}`}
                />
                Sinaleira: {SINAL_CURTO[sinal] ?? sinal}
              </p>
              <SinaleiraComMovimento
                className="mt-3"
                snapshots={data.snapshots ?? []}
                weeks={data.weeks ?? []}
              />
              <p className="mt-1.5 text-xs text-muted-foreground">
                Tendência: {TREND_LABEL[trend.kind]}
                {client.pda_consumo_pct != null &&
                  ` · consumo ${Math.round((client.pda_consumo_pct ?? 0) * 100)}%`}
              </p>
              <SaudeExplicada clientUid={clientUid} />
              {latestSheet && Object.keys(latestSheet).length > 0 && (
                <details className="mt-3 rounded-md border p-2">
                  <summary className="cursor-pointer text-[12px] font-medium">
                    Planilha da sinaleira · {Object.keys(latestSheet).length} colunas
                  </summary>
                  <div className="mt-2 divide-y">
                    {Object.entries(latestSheet)
                      .filter(([, v]) => !valorVazio(v))
                      .map(([k, v]) => (
                        <PropertyRow key={k} label={k}>
                          {String(v)}
                        </PropertyRow>
                      ))}
                  </div>
                </details>
              )}
            </CartaoAberto>

            <CartaoAberto titulo="Contrato">
              <div className="divide-y">
                <PropertyRow label="Produto ativo" largo>
                  {produto?.nome ?? "—"}
                </PropertyRow>
                <PropertyRow label="Início" largo>
                  {fmtDate(client.data_inicio_contrato)}
                </PropertyRow>
                <PropertyRow label="Renovação" largo>
                  {fmtDate(client.data_renovacao)}
                  {renovacao?.vencida ? " · vencida" : ""}
                </PropertyRow>
                <PropertyRow label="Valor total já vendido" largo>
                  {formatarValorContrato(totalVendido)}
                </PropertyRow>
                <PropertyRow label="Valor total em propostas" largo>
                  {formatarValorContrato(data.valoresContrato?.propostas ?? 0)}
                </PropertyRow>
                <PropertyRow label="Na etapa desde" largo>
                  {fmtDate(client.stage_entered_at)}
                </PropertyRow>
                <PropertyRow label="Último contato" largo>
                  {fmtDate(client.last_contact_at)}
                </PropertyRow>
              </div>
            </CartaoAberto>

            <CartaoAberto titulo="Plataforma de CS">
              <CsPlataformaPanel clientUid={clientUid} />
            </CartaoAberto>

            <CartaoAberto
              titulo="Masterclasses"
              action={<span className="text-[12px] text-primary">+ Registrar</span>}
            >
              <CsMasterclassPanel clientUid={clientUid} />
            </CartaoAberto>
            <CartaoAberto titulo="Jornadas reais (e-mails por marco)">
              <CsJourneyPanel clientUid={clientUid} />
            </CartaoAberto>
            <CartaoAberto
              titulo="Oportunidade comercial"
              action={<span className="text-[12px] text-primary">+ Sinalizar</span>}
            >
              <CsOportunidadePanel clientUid={clientUid} />
            </CartaoAberto>

            <CartaoAberto titulo="Alertas e tarefas do CS" className="lg:col-span-2">
              {(data.alerts ?? []).length === 0 ? (
                <p className="mb-3 text-[12px] text-muted-foreground">
                  Nenhum alerta aberto e nenhuma tarefa fora do painel abaixo.
                </p>
              ) : (
                <div className="mb-3 space-y-1.5">
                  {(data.alerts ?? []).map((a) => (
                    <div key={a.id} className="rounded border px-2 py-1.5 text-[12px]">
                      <p className="flex items-center justify-between gap-2">
                        <span className="font-medium">
                          {CS_ALERT_TYPE_LABEL[a.alert_type] ?? a.alert_type}
                        </span>
                        <Badge
                          variant={a.status === "open" ? "default" : "outline"}
                          className="text-[10px]"
                        >
                          {a.status === "open" ? "aberto" : "resolvido"}
                        </Badge>
                      </p>
                      <p className="text-muted-foreground">{a.reason}</p>
                    </div>
                  ))}
                </div>
              )}
              <CsTasksPanel
                clientUid={clientUid}
                evidenceChannels={data.evidenceChannels ?? []}
                isManager={Boolean(data.isManager)}
              />
            </CartaoAberto>

            <div className="space-y-4">
              <PoliticaFaturamentoCard uid={clientUid} />
              <CadastroContaAzulCard uid={clientUid} />
              <CartaoAberto titulo="Analistas PDA">
                <AnalistasPdaTab clientUid={clientUid} />
              </CartaoAberto>
              {(data.children ?? []).length > 0 && (
                <CartaoAberto titulo={`Empresas atendidas (${data.children.length})`}>
                  <div className="space-y-1">
                    {data.children.map((c) => (
                      <Link
                        key={c.client_uid}
                        to="/empresas/$uid"
                        params={{ uid: c.client_uid }}
                        className="flex items-center justify-between gap-2 rounded px-1.5 py-1 text-[13px] hover:bg-muted"
                      >
                        <span className="truncate">{c.nome_empresa}</span>
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${CS_SIGNAL_CLASS[c.current_signal ?? "sem_dado"]}`}
                        />
                      </Link>
                    ))}
                  </div>
                </CartaoAberto>
              )}
            </div>
          </div>
        )}

        <TransferirTudoDialog
          aberto={transferirAberto}
          onOpenChange={setTransferirAberto}
          pessoas={pessoas}
          alvos={alvosTransferencia}
          pending={troca.isPending}
          onConfirm={async ({ destino, motivo, escolhidos }) => {
            for (const alvo of escolhidos) {
              await troca.mutateAsync({
                entidade: alvo.entidade,
                ids: alvo.ids,
                campo: alvo.campo,
                destino,
                motivo: motivo || undefined,
              });
            }
            setTransferirAberto(false);
          }}
        />
      </div>
    </ModoDaFichaProvider>
  );
}
