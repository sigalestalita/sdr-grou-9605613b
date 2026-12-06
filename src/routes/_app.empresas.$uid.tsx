import { SaudeExplicada } from "@/components/cs/saude-explicada";
import { Voltar } from "@/components/voltar";
import { CicloDeVidaDaEmpresa } from "@/components/empresa/ciclo-de-vida";
import { AnalistasPdaTab } from "@/components/cs/analistas-pda-tab";
import { createFileRoute, Link, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { abrirFichaDaEmpresa } from "@/lib/empresa-unificada.functions";
import { formatarValorContrato } from "@/lib/empresa/valores-do-contrato";
import { valorVazio } from "@/lib/ficha/campos-vazios";
import { TudoDaEmpresaPanel } from "@/components/empresa/tudo-da-empresa";
import { ConversasWhatsappDaEmpresa } from "@/components/empresa/conversas-whatsapp";
import { FichaDaEmpresa } from "@/components/empresa/ficha-da-empresa";
import { NovoNegocioButton } from "@/components/comercial/novo-negocio";
import { BotaoMesclar, FaixaArquivado } from "@/components/mescla/mesclar-dialog";
import { ResumoDaConta } from "@/components/empresa/resumo-da-conta";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { enriquecerEmpresa } from "@/lib/enriquecer.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PontoDeEstado } from "@/components/layout/lista-e-detalhe";
import { useVisualLigado } from "@/lib/use-visual";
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
  setCsOwner,
} from "@/lib/cs.functions";
import {
  CS_ALERT_TYPE_LABEL,
  CS_CLIENT_TYPE_LABEL,
  CS_ORIGIN_LABEL,
  CS_SERVICE_TYPE_LABEL,
  CS_TAG_USO_LABEL,
  CS_SIGNAL_CLASS,
  CS_SIGNAL_LABEL,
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
import {
  AlternarVistaDaFicha,
  Cartao,
  ColunaDeCartoes,
  ModoDaFichaProvider,
  Recolhivel,
} from "@/components/ui/cartoes";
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
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Pencil,
  PhoneCall,
} from "lucide-react";

export const Route = createFileRoute("/_app/empresas/$uid")({
  component: CompanyPage,
});

const TABS = ["atividades", "whatsapp", "reunioes", "vendas", "analistas", "registros"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = {
  atividades: "Atividades",
  whatsapp: "WhatsApp",
  reunioes: "Reuniões",
  vendas: "Vendas",
  analistas: "Analistas PDA",
  registros: "Registros",
};

/**
 * Página da empresa no padrão de registro do HubSpot: propriedades à esquerda,
 * atividade no centro, associações à direita. Substitui o antigo modal do CS.
 */
function CompanyPage() {
  const { uid } = useParams({ from: "/_app/empresas/$uid" });
  const navigate = useNavigate();
  const abrirFn = useServerFn(abrirFichaDaEmpresa);
  const { data: alvo, isLoading } = useQuery({
    queryKey: ["abrir-ficha", uid],
    queryFn: () => abrirFn({ data: { chave: uid } }),
    staleTime: 60_000,
  });
  // Ficha mesclada ou id da empresa com ficha: troca o endereço para a ficha.
  useEffect(() => {
    if (alvo?.tipo === "cliente" && alvo.clientUid !== uid)
      void navigate({ to: "/empresas/$uid", params: { uid: alvo.clientUid }, replace: true });
  }, [alvo, uid, navigate]);
  if (isLoading || (alvo?.tipo === "cliente" && alvo.clientUid !== uid))
    return <p className="p-6 text-sm text-muted-foreground">Carregando empresa…</p>;
  if (alvo?.tipo === "empresa") return <FichaDaEmpresa companyId={alvo.companyId} />;
  return <FichaDoCliente clientUid={uid} />;
}

/**
 * Ficha do cliente: a mesma para CS, comercial, SDR e ADM. Além da parte do
 * CS, mostra negócios, propostas, leads, faturas e requerimentos da empresa.
 */
function FichaDoCliente({ clientUid }: { clientUid: string }) {
  const minimal = useVisualLigado();
  const [tab, setTab] = useState<Tab>("atividades");
  const [editing, setEditing] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const getFn = useServerFn(getCsClient);
  const stageFn = useServerFn(moveCsStage);
  const ownerFn = useServerFn(setCsOwner);
  const tagFn = useServerFn(addCsTag);
  const untagFn = useServerFn(removeCsTag);
  const recordFn = useServerFn(addCsRecord);
  const entryFn = useServerFn(addCsTimelineEntry);
  const contactFn = useServerFn(saveCsContact);
  const delContactFn = useServerFn(deleteCsContact);
  const clientFn = useServerFn(saveCsClient);
  const qc = useQueryClient();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["cs-client", clientUid],
    queryFn: () => getFn({ data: { clientUid } }),
    // "não encontrado" não melhora tentando de novo: mostra o aviso na hora.
    retry: (n, e) => !/não encontrad/i.test(e instanceof Error ? e.message : "") && n < 2,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["cs-client", clientUid] });
    qc.invalidateQueries({ queryKey: ["cs-board"] });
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

  const profileName = useMemo(() => {
    const map = new Map((data?.profiles ?? []).map((p) => [p.id, p.full_name || p.email || p.id]));
    return (id: string | null | undefined) => (id ? (map.get(id) ?? "—") : "—");
  }, [data?.profiles]);

  const client = data?.client;
  const health = client ? healthLabel(client.health_score ?? 0) : null;
  const history = (data?.weeks ?? []).map(
    (w) =>
      ((data?.snapshots ?? []).find((s) => s.week_start === w)?.signal ?? "sem_dado") as CsSignal,
  );
  const trend = analyzeSignalTrend(history);
  const openAlerts = (data?.alerts ?? []).filter((a) => a.status === "open");
  // Colunas cruas da última semana sincronizada da planilha.
  const latestSheet = (() => {
    const snaps = data?.snapshots ?? [];
    const last = snaps[snaps.length - 1] as { metadata?: unknown } | undefined;
    const meta = last?.metadata as Record<string, unknown> | undefined;
    const sheet = meta?.["sheet"];
    return sheet && typeof sheet === "object" ? (sheet as Record<string, unknown>) : null;
  })();

  if (isLoading) {
    return <p className="p-6 text-sm text-muted-foreground">Carregando empresa…</p>;
  }
  if (isError || !client) {
    return (
      <div className="p-6">
        <Voltar
          to="/cs"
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

  const scoreTone =
    (client.health_score ?? 0) >= 70
      ? "bg-emerald-500"
      : (client.health_score ?? 0) >= 40
        ? "bg-amber-400"
        : "bg-red-500";

  const csNome = client.cs_responsavel_id ? profileName(client.cs_responsavel_id) : null;
  const comercialNome = client.comercial_responsavel_id
    ? profileName(client.comercial_responsavel_id)
    : null;

  return (
    <ModoDaFichaProvider>
      <div className="mx-auto max-w-[1400px] space-y-4 p-4 lg:p-6">
        {/* Cabeçalho do registro */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Voltar
              to="/cs"
              className="inline-flex items-center gap-1 text-[12px] text-muted-foreground transition-colors hover:text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Voltar
            </Voltar>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-md bg-primary/10 text-primary">
                <Building2 className="h-4.5 w-4.5" strokeWidth={1.75} />
              </span>
              <h1 className="truncate text-xl font-semibold">{client.nome_empresa}</h1>
              {!minimal && (
                <Badge variant="outline" className="font-mono text-[10px]">
                  {client.client_uid}
                </Badge>
              )}
              {minimal ? (
                <PontoDeEstado
                  tom={
                    (client.current_signal ?? "sem_dado") === "verde" ||
                    client.current_signal === "azul"
                      ? "ok"
                      : client.current_signal === "amarelo"
                        ? "atencao"
                        : client.current_signal === "vermelho" || client.current_signal === "preto"
                          ? "alerta"
                          : "neutro"
                  }
                  rotulo={CS_SIGNAL_LABEL[client.current_signal ?? "sem_dado"]}
                />
              ) : (
                <Badge
                  className={`text-[10px] ${
                    (client.current_signal ?? "sem_dado") === "sem_dado"
                      ? "border border-border bg-muted text-muted-foreground"
                      : `text-white ${CS_SIGNAL_CLASS[client.current_signal ?? "sem_dado"]}`
                  }`}
                >
                  {CS_SIGNAL_LABEL[client.current_signal ?? "sem_dado"]}
                </Badge>
              )}
              {health &&
                (minimal ? (
                  <PontoDeEstado
                    tom="neutro"
                    rotulo={`${health.label} · ${client.health_score ?? 0}`}
                  />
                ) : (
                  <Badge variant="outline" className={`text-[10px] ${health.cls}`}>
                    {health.label} · {client.health_score ?? 0}
                  </Badge>
                ))}
              {client.company_id && <CicloDeVidaDaEmpresa companyId={client.company_id} />}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {[
                CS_CLIENT_TYPE_LABEL[client.tipo_lead] ?? client.tipo_lead,
                CS_ORIGIN_LABEL[client.origem] ?? client.origem,
                CS_STAGE_LABEL[(client.journey_stage ?? "onboarding") as never],
                csNome && csNome !== "—" ? `CS: ${csNome}` : null,
                comercialNome && comercialNome !== "—" ? `Comercial: ${comercialNome}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AlternarVistaDaFicha />
            {client.company_id && (
              <BotaoMesclar
                entidade="empresa"
                registro={{ id: client.company_id, nome: client.nome_empresa }}
                ocultar={client.tipo_lead === "consultoria"}
              />
            )}
            {/* Mesmo botão da ficha de quem ainda não é cliente: o negócio nasce nesta empresa. */}
            <NovoNegocioButton
              variant="outline"
              className="h-8"
              empresa={
                client.company_id
                  ? { id: client.company_id, nome: client.nome_empresa, cnpj: client.cnpj ?? null }
                  : null
              }
            />
            <Button
              size="sm"
              variant="outline"
              disabled={enrich.isPending}
              onClick={() => enrich.mutate()}
            >
              {enrich.isPending ? "Buscando no site…" : "Enriquecer"}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setTab("atividades");
                setComposerOpen(true);
              }}
            >
              <PhoneCall className="mr-1.5 h-3.5 w-3.5" /> Registrar contato
            </Button>
          </div>
        </div>

        {client.company_id ? <FaixaArquivado entidade="empresa" id={client.company_id} /> : null}

        {/* Resumo por time: o que cada time fez com a conta (todos veem). */}
        {client.company_id ? <ResumoDaConta companyId={client.company_id} /> : null}

        {/* Três colunas: propriedades · atividade · associações */}
        <div
          className={
            minimal
              ? "grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]"
              : "grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)_300px]"
          }
        >
          {/* Esquerda */}
          <div className="space-y-4">
            <Panel title="Saúde do cliente">
              <div className="flex items-baseline justify-between">
                <span className="metric-value text-2xl">{client.health_score ?? 0}</span>
                <span className={`text-xs font-medium ${health?.cls ?? ""}`}>{health?.label}</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <span
                  className={`block h-full ${scoreTone}`}
                  style={{ width: `${Math.min(100, client.health_score ?? 0)}%` }}
                />
              </div>
              <SinaleiraComMovimento
                className="mt-4"
                snapshots={data?.snapshots ?? []}
                weeks={data?.weeks ?? []}
              />
              <p className="mt-1.5 text-xs text-muted-foreground">
                Tendência: {TREND_LABEL[trend.kind]}
                {client.pda_consumo_pct != null &&
                  ` · consumo ${Math.round((client.pda_consumo_pct ?? 0) * 100)}%`}
              </p>
              <SaudeExplicada clientUid={clientUid} />
            </Panel>

            <Panel title="Oportunidade comercial">
              <CsOportunidadePanel clientUid={clientUid} />
            </Panel>

            <Panel title="Masterclasses">
              <CsMasterclassPanel clientUid={clientUid} />
            </Panel>

            <Panel title="Jornadas Reais (e-mails por marco)">
              <CsJourneyPanel clientUid={clientUid} />
            </Panel>

            <Panel title="Plataforma de CS">
              <CsPlataformaPanel clientUid={clientUid} />
            </Panel>

            <Panel
              essencial
              title="Sobre esta empresa"
              action={
                !editing && (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="inline-flex items-center gap-1 text-[12px] text-primary hover:underline"
                  >
                    <Pencil className="h-3 w-3" /> Editar
                  </button>
                )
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
                  <PropertyRow label="Etapa">
                    <select
                      value={client.journey_stage ?? "onboarding"}
                      onChange={(e) => stage.mutate(e.target.value)}
                      className="h-7 w-full rounded border bg-background px-1.5 text-[12px]"
                    >
                      {CS_STAGES.map((s) => (
                        <option key={s} value={s}>
                          {CS_STAGE_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </PropertyRow>
                  <PropertyRow label="Responsável CS">
                    <OwnerSelect
                      value={client.cs_responsavel_id}
                      profiles={data?.profiles ?? []}
                      onChange={(userId) => owner.mutate({ field: "cs_responsavel_id", userId })}
                    />
                  </PropertyRow>
                  <PropertyRow label="Executivo">
                    <OwnerSelect
                      value={client.comercial_responsavel_id}
                      profiles={data?.profiles ?? []}
                      onChange={(userId) =>
                        owner.mutate({ field: "comercial_responsavel_id", userId })
                      }
                    />
                  </PropertyRow>
                  <PropertyRow label="Tipo">
                    {CS_CLIENT_TYPE_LABEL[client.tipo_lead] ?? client.tipo_lead}
                  </PropertyRow>
                  <PropertyRow label="Origem">
                    {CS_ORIGIN_LABEL[client.origem] ?? client.origem}
                  </PropertyRow>
                  <PropertyRow label="Serviço">
                    {client.tipo_servico
                      ? (CS_SERVICE_TYPE_LABEL[client.tipo_servico] ?? client.tipo_servico)
                      : "—"}
                  </PropertyRow>
                  <PropertyRow label="Uso do PDA">
                    {client.tag_uso ? (CS_TAG_USO_LABEL[client.tag_uso] ?? client.tag_uso) : "—"}
                  </PropertyRow>
                  <PropertyRow label="CNPJ">{client.cnpj || "—"}</PropertyRow>
                  <PropertyRow label="Login PDA">{client.login_pda || "—"}</PropertyRow>
                  <PropertyRow label="Setor">{client.setor || "—"}</PropertyRow>
                  <PropertyRow label="Porte">
                    {client.porte || "—"}
                    {client.num_funcionarios != null
                      ? ` · ${client.num_funcionarios} funcionários`
                      : ""}
                  </PropertyRow>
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
            </Panel>

            <Panel title="Contrato" essencial>
              <div className="divide-y">
                <PropertyRow label="Valor total já vendido" largo>
                  {formatarValorContrato(data?.valoresContrato?.vendido ?? 0)}
                </PropertyRow>
                <PropertyRow label="Valor total em propostas" largo>
                  {formatarValorContrato(data?.valoresContrato?.propostas ?? 0)}
                </PropertyRow>
                <PropertyRow label="Início" largo>
                  {fmtDate(client.data_inicio_contrato)}
                </PropertyRow>
                <PropertyRow label="Renovação" largo>
                  {fmtDate(client.data_renovacao)}
                </PropertyRow>
                <PropertyRow label="Último contato" largo>
                  {fmtDate(client.last_contact_at)}
                </PropertyRow>
                <PropertyRow label="Na etapa desde" largo>
                  {fmtDate(client.stage_entered_at)}
                </PropertyRow>
              </div>
            </Panel>

            {latestSheet && Object.keys(latestSheet).length > 0 && (
              <Panel
                title="Planilha da sinaleira"
                action={
                  <button
                    type="button"
                    onClick={() => setSheetOpen((v) => !v)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    {sheetOpen ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </button>
                }
              >
                {sheetOpen ? (
                  <div className="divide-y">
                    {Object.entries(latestSheet).filter(([, v]) => !valorVazio(v)).length === 0 ? (
                      <p className="text-[12px] text-muted-foreground">
                        Nada preenchido nesta sincronização.
                      </p>
                    ) : (
                      Object.entries(latestSheet)
                        .filter(([, v]) => !valorVazio(v))
                        .map(([k, v]) => (
                          <PropertyRow key={k} label={k}>
                            {String(v)}
                          </PropertyRow>
                        ))
                    )}
                  </div>
                ) : (
                  <p className="text-[12px] text-muted-foreground">
                    {Object.keys(latestSheet).length} colunas da última sincronização.
                  </p>
                )}
              </Panel>
            )}
          </div>

          {/* Centro */}
          <div className="min-w-0 space-y-4">
            {openAlerts.length > 0 && (
              <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
                <p className="mb-1 flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5 text-warning" /> {openAlerts.length}{" "}
                  alerta(s) em aberto
                </p>
                <ul className="space-y-0.5 text-muted-foreground">
                  {openAlerts.map((a) => (
                    <li key={a.id}>{a.reason}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="surface-panel">
              <div className="flex gap-1 overflow-x-auto border-b px-3">
                {TABS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTab(t)}
                    className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] font-medium ${
                      tab === t
                        ? "border-primary text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {TAB_LABEL[t]}
                  </button>
                ))}
              </div>
              <div className="p-4">
                {tab === "atividades" && (
                  <UnifiedTimeline
                    // E-mails e WhatsApp já aparecem nas listas próprias; os eventos
                    // automáticos gerados por eles ficariam duplicados.
                    timeline={(data?.timeline ?? []).filter(
                      (ev) => !(ev.metadata as { automatico?: boolean } | null)?.automatico,
                    )}
                    emails={data?.emails ?? []}
                    agenda={data?.agenda ?? []}
                    whatsapp={data?.whatsapp ?? []}
                    records={data?.records ?? []}
                    authorName={profileName}
                    pending={addEntry.isPending}
                    onAddEntry={(v) => addEntry.mutate(v)}
                    composerOpen={composerOpen}
                    onComposerOpenChange={setComposerOpen}
                    currentSignal={client.current_signal}
                  />
                )}
                {tab === "whatsapp" && (
                  <ConversasWhatsappDaEmpresa
                    clientUid={clientUid}
                    companyId={client.company_id ?? null}
                  />
                )}
                {tab === "reunioes" && (
                  <CsMeetingsTab clientUid={clientUid} authorName={profileName} />
                )}
                {tab === "vendas" && <CsSalesTab clientUid={clientUid} authorName={profileName} />}
                {tab === "analistas" && <AnalistasPdaTab clientUid={clientUid} />}
                {tab === "registros" && (
                  <RecordsPanel
                    records={data?.records ?? []}
                    authorName={profileName}
                    pending={addRecord.isPending}
                    onAdd={(v) => addRecord.mutate(v)}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Direita */}
          <ColunaDeCartoes className={minimal ? "lg:col-span-2" : ""}>
            {client.company_id ? (
              <Panel title="Todos os times">
                <TudoDaEmpresaPanel companyId={client.company_id} />
              </Panel>
            ) : null}
            <Cartao id="politica-faturamento" titulo="Política de faturamento">
              <PoliticaFaturamentoCard uid={clientUid} />
            </Cartao>
            <CadastroContaAzulCard uid={clientUid} />

            <Panel title="Tarefas" essencial>
              <CsTasksPanel
                clientUid={clientUid}
                evidenceChannels={data?.evidenceChannels ?? []}
                isManager={Boolean(data?.isManager)}
              />
            </Panel>

            <Cartao
              id="cs-contatos"
              titulo="Contatos"
              vazio={data ? (data.contacts ?? []).length === 0 : undefined}
            >
              <Panel title={`Contatos (${(data?.contacts ?? []).length})`}>
                <ContactsPanel
                  contacts={data?.contacts ?? []}
                  pending={saveContact.isPending}
                  onSave={(v) => saveContact.mutate(v as never)}
                  onDelete={(id) => delContact.mutate(id)}
                  onTag={(contactId, tag, acao) => tagContato.mutate({ contactId, tag, acao })}
                />
                {(data?.semEmailOcultos ?? 0) > 0 && (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {data?.semEmailOcultos} contato(s) sem e-mail ocultos.
                  </p>
                )}
              </Panel>
            </Cartao>

            {(data?.outrasPessoas ?? []).length > 0 && (
              <Panel title={`Outras pessoas da empresa (${(data?.outrasPessoas ?? []).length})`}>
                <OutrasPessoasPanel pessoas={data?.outrasPessoas ?? []} />
              </Panel>
            )}

            <Cartao
              id="cs-tags"
              titulo="Tags"
              vazio={data ? (data.tags ?? []).length === 0 : undefined}
            >
              <Panel title={`Tags (${(data?.tags ?? []).length})`}>
                <TagsPanel
                  tags={data?.tags ?? []}
                  pending={addTag.isPending}
                  onAdd={(t) => addTag.mutate(t)}
                  onRemove={(id) => rmTag.mutate(id)}
                />
              </Panel>
            </Cartao>

            {(data?.children ?? []).length > 0 && (
              <Panel title={`Empresas atendidas (${(data?.children ?? []).length})`}>
                <div className="space-y-1">
                  {(data?.children ?? []).map((c) => (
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
              </Panel>
            )}

            <Cartao
              id="cs-alertas"
              titulo="Alertas"
              vazio={data ? (data.alerts ?? []).length === 0 : undefined}
            >
              <Panel title={`Alertas (${(data?.alerts ?? []).length})`}>
                {(data?.alerts ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhum alerta gerado.</p>
                ) : (
                  <div className="space-y-1.5">
                    {(data?.alerts ?? []).slice(0, 8).map((a) => (
                      <div key={a.id} className="rounded border px-2 py-1.5 text-[12px]">
                        <p className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium">
                            {CS_ALERT_TYPE_LABEL[a.alert_type] ?? a.alert_type}
                          </span>
                          <Badge
                            variant={a.status === "open" ? "default" : "outline"}
                            className="text-[10px]"
                          >
                            {a.status === "open" ? "aberto" : "resolvido"}
                          </Badge>
                        </p>
                        <p className="line-clamp-2 text-muted-foreground">{a.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            </Cartao>
          </ColunaDeCartoes>
        </div>
      </div>
    </ModoDaFichaProvider>
  );
}

function Panel({
  title,
  action,
  essencial,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  essencial?: boolean;
  children: React.ReactNode;
}) {
  // Todo painel da ficha recolhe (o id ignora a contagem entre parênteses).
  return (
    <Recolhivel
      id={`painel:${title.replace(/\s*\(\d+\)$/, "")}`}
      titulo={title}
      essencial={essencial}
    >
      <section className="surface-panel p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="section-label">{title}</h2>
          {action}
        </div>
        {children}
      </section>
    </Recolhivel>
  );
}

function OwnerSelect({
  value,
  profiles,
  onChange,
}: {
  value: string | null | undefined;
  profiles: { id: string; full_name: string | null; email: string | null }[];
  onChange: (userId: string | null) => void;
}) {
  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
      className="h-7 w-full rounded border bg-background px-1.5 text-[12px]"
    >
      <option value="">—</option>
      {profiles.map((p) => (
        <option key={p.id} value={p.id}>
          {p.full_name || p.email}
        </option>
      ))}
    </select>
  );
}
