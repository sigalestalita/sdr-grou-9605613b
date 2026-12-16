import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { Voltar } from "@/components/voltar";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import {
  getLeadDetail,
  trazerParaOKanban,
  updateLead,
  addLeadNote,
  recalcLeadScore,
  registerLeadCardOpen,
} from "@/lib/leads.functions";
import { enrichLead, suggestApproach } from "@/lib/ai.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { PRIORITY_LABEL, PRIORITY_COLOR } from "@/lib/lead-types";
import { LEAD_TYPE_LABEL, LEAD_TYPE_COLOR, type LeadType } from "@/lib/lead-type";
import { MOTIVOS_DE_DESCARTE } from "@/lib/leads/motivos-descarte";
import { LeadNaEspinha } from "@/components/leads/lead-na-espinha";
import { ReuniaoDoLead } from "@/components/leads/reuniao-do-lead";
import { AnotacoesDoContato } from "@/components/leads/anotacoes-do-contato";
import { HistoricoDoLead } from "@/components/leads/historico-do-lead";
import { EditarDadosDoLead } from "@/components/leads/editar-dados-do-lead";
import { RespostasDoFormulario } from "@/components/leads/respostas-do-formulario";
import {
  ArrowLeft,
  MessageSquare,
  Linkedin,
  Globe,
  Sparkles,
  Wand2,
  Copy,
  Building2,
  ExternalLink,
  ArrowRight,
  Pencil,
} from "lucide-react";
import { LeadWhatsappTab } from "@/components/whatsapp/lead-whatsapp-tab";
import { TouchSequence } from "@/components/leads/touch-sequence";
import { CadenceJourney } from "@/components/leads/cadence-journey";
import { BantPanel } from "@/components/leads/bant-panel";
import { getTouchRules } from "@/lib/touches.functions";
import { DEFAULT_TOUCH_RULES, TOUCH_STAGE_SLUGS } from "@/lib/touch-types";
import { AdicionarCampos } from "@/components/ui/adicionar-campos";
import { valorVazio } from "@/lib/ficha/campos-vazios";
import {
  AlternarVistaDaFicha,
  Cartao,
  ColunaDeCartoes,
  ModoDaFichaProvider,
  Recolhivel,
} from "@/components/ui/cartoes";

type AbaDoLead = "historico" | "qualificacao";

export const Route = createFileRoute("/_app/lead/$id")({
  // Histórico é a visão padrão (como no RD); o kanban abre direto na qualificação.
  validateSearch: (s: Record<string, unknown>): { aba?: AbaDoLead } =>
    s.aba === "qualificacao" || s.aba === "historico" ? { aba: s.aba } : {},
  component: LeadDetailPage,
});

function LeadDetailPage() {
  const { id } = useParams({ from: "/_app/lead/$id" });
  const { aba = "historico" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const fetchFn = useServerFn(getLeadDetail);
  const updateFn = useServerFn(updateLead);
  const trazerFn = useServerFn(trazerParaOKanban);
  const addNoteFn = useServerFn(addLeadNote);
  const recalcFn = useServerFn(recalcLeadScore);
  const enrichFn = useServerFn(enrichLead);
  const suggestFn = useServerFn(suggestApproach);
  const registerCardOpenFn = useServerFn(registerLeadCardOpen);
  const touchRulesFn = useServerFn(getTouchRules);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["lead", id],
    queryFn: () => fetchFn({ data: { id } }),
  });

  const { data: touchRules } = useQuery({
    queryKey: ["touch-rules"],
    queryFn: () => touchRulesFn({}),
  });

  const [note, setNote] = useState("");
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [lostFor, setLostFor] = useState<string | null>(null);
  const openedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!data?.lead?.id) return;
    if (openedRef.current === data.lead.id) return;
    openedRef.current = data.lead.id;
    registerCardOpenFn({ data: { leadId: data.lead.id } })
      .then(() => qc.invalidateQueries({ queryKey: ["lead", id] }))
      .catch(() => undefined);
  }, [data?.lead?.id, id, qc, registerCardOpenFn]);

  const [editandoDados, setEditandoDados] = useState(false);
  const update = useMutation({
    mutationFn: (patch: Record<string, unknown>) => updateFn({ data: { id, patch } }),
    onSuccess: () => {
      toast.success("Salvo");
      qc.invalidateQueries({ queryKey: ["lead", id] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const addNoteMut = useMutation({
    mutationFn: (content: string) => addNoteFn({ data: { leadId: id, content } }),
    onSuccess: () => {
      setNote("");
      toast.success("Observação adicionada");
      qc.invalidateQueries({ queryKey: ["lead", id] });
    },
  });

  const enrich = useMutation({
    mutationFn: () => enrichFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Lead enriquecido pela IA");
      qc.invalidateQueries({ queryKey: ["lead", id] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const suggest = useMutation({
    mutationFn: () => suggestFn({ data: { id } }),
    onSuccess: (r) => setSuggestion(r.message),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const recalc = useMutation({
    mutationFn: () => recalcFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Score recalculado");
      qc.invalidateQueries({ queryKey: ["lead", id] });
    },
  });

  if (isLoading) return <div className="p-8 text-sm text-muted-foreground">Carregando…</div>;
  if (!data) return null;
  const lead = data.lead;
  const currentStage = data.stages.find((s) => s.id === lead.stage_id) ?? null;
  const profilesById = new Map(
    data.profiles.map((profile) => [profile.id, profile.full_name ?? profile.email ?? profile.id]),
  );
  const sdrUserIds = new Set(data.sdrUserIds);
  const visibleInteractions = data.interactions.filter(
    (interaction) =>
      (interaction.type !== "card_opened" && interaction.type !== "status_change") ||
      (!!interaction.author_id && sdrUserIds.has(interaction.author_id)),
  );
  const cardOpenEvents = visibleInteractions.filter(
    (interaction) => interaction.type === "card_opened",
  );
  const stageChangeEvents = visibleInteractions.filter(
    (interaction) => interaction.type === "status_change",
  );
  const firstCardOpen = cardOpenEvents.at(-1) ?? null;
  const lastCardOpen = cardOpenEvents[0] ?? null;
  const firstStageChange = stageChangeEvents.at(-1) ?? null;
  const lastStageChange = stageChangeEvents[0] ?? null;
  const firstCardOpenAuthor = firstCardOpen?.author_id
    ? (profilesById.get(firstCardOpen.author_id) ?? null)
    : null;
  const lastCardOpenAuthor = lastCardOpen?.author_id
    ? (profilesById.get(lastCardOpen.author_id) ?? null)
    : null;
  const timeToFirstCardOpen =
    lead.created_at && firstCardOpen?.created_at
      ? formatDurationBetween(lead.created_at, firstCardOpen.created_at)
      : null;

  const moveToStage = (stageId: string, slug: string) => {
    if (stageId === lead.stage_id) return;
    if (slug === "desqualificado") {
      const min = (touchRules ?? DEFAULT_TOUCH_RULES).minTouchesBeforeDiscard;
      const done = lead.touch_count ?? 0;
      if (done < min) {
        const ok = window.confirm(
          `Este lead possui apenas ${done} ${done === 1 ? "tentativa" : "tentativas"} de contato (mínimo configurado: ${min}). Deseja realmente descartá-lo?`,
        );
        if (!ok) return;
      }
      setLostFor(stageId);
      return;
    }
    update.mutate({
      stage_id: stageId,
      stage_entered_at: new Date().toISOString(),
      last_action_at: new Date().toISOString(),
    });
  };

  const whatsappUrl = lead.phone
    ? `https://wa.me/${lead.phone.replace(/\D/g, "")}${
        suggestion ? `?text=${encodeURIComponent(suggestion)}` : ""
      }`
    : null;

  const stageIndex = data.stages.findIndex((s) => s.id === lead.stage_id);
  const nextStage = stageIndex >= 0 ? data.stages[stageIndex + 1] : undefined;
  const agendadoStage = data.stages.find((s) => s.slug === "agendado") ?? null;

  return (
    <ModoDaFichaProvider>
      <div className="pb-8">
        {lostFor && (
          <LostReasonDialog
            initial={lead.lost_reason ?? ""}
            onClose={() => setLostFor(null)}
            onConfirm={(reason) => {
              update.mutate({
                stage_id: lostFor,
                stage_entered_at: new Date().toISOString(),
                last_action_at: new Date().toISOString(),
                lost_reason: reason,
              });
              setLostFor(null);
            }}
          />
        )}
        {editandoDados && (
          <EditarDadosDoLead
            lead={lead}
            salvando={update.isPending}
            onFechar={() => setEditandoDados(false)}
            onSalvar={(patch) => update.mutate(patch, { onSuccess: () => setEditandoDados(false) })}
          />
        )}
        <header className="page-header sticky top-0 z-20">
          <div className="flex min-w-0 items-center gap-3">
            <Voltar
              to="/kanban"
              title="Voltar"
              className="grid h-8 w-8 place-items-center rounded-md border border-border text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
            </Voltar>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="page-title truncate">{lead.name}</h1>
                <button
                  type="button"
                  onClick={() => setEditandoDados(true)}
                  title="Editar nome, cargo, empresa, e-mail e telefone"
                  aria-label="Editar dados do lead"
                  className="grid h-6 w-6 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <Badge
                  variant="outline"
                  className="h-[18px] px-1.5 text-[10px] font-medium"
                  style={{
                    borderColor: PRIORITY_COLOR[lead.priority],
                    color: PRIORITY_COLOR[lead.priority],
                  }}
                >
                  {PRIORITY_LABEL[lead.priority]} · {lead.score} pts
                </Badge>
                {currentStage?.slug === "desqualificado" && (
                  <Badge
                    variant="outline"
                    className="h-[18px] border-destructive/50 px-1.5 text-[10px] text-destructive"
                  >
                    Descartado: {lead.lost_reason ?? "sem motivo"}
                  </Badge>
                )}
                {lead.sem_ia_automatica && (
                  <Badge
                    variant="outline"
                    className="h-[18px] px-1.5 text-[10px] text-muted-foreground"
                    title="Este card não recebe a abertura automática da IA no WhatsApp nem follow-ups automáticos."
                  >
                    Sem IA automática
                  </Badge>
                )}
              </div>
              <p className="truncate text-[12px] text-muted-foreground">
                {[lead.position, lead.company_name, lead.email, lead.phone]
                  .filter(Boolean)
                  .join(" · ") || "Sem cargo/empresa"}
                {lead.company_id && (
                  <>
                    {" · "}
                    <Link
                      to="/empresas/$uid"
                      params={{ uid: lead.company_id }}
                      className="text-primary hover:underline"
                    >
                      abrir ficha da empresa
                    </Link>
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <AlternarVistaDaFicha />
            <select
              value={lead.stage_id ?? ""}
              onChange={(e) => {
                const s = data.stages.find((x) => x.id === e.target.value);
                if (s) moveToStage(s.id, s.slug);
              }}
              disabled={update.isPending}
              className="h-8 rounded-md border border-input bg-background px-2 text-[13px]"
              title="Mover para etapa"
            >
              {data.stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.id === lead.stage_id ? " (atual)" : ""}
                </option>
              ))}
            </select>
            {nextStage && (
              <Button
                size="sm"
                variant="outline"
                className="h-8"
                disabled={update.isPending}
                onClick={() => moveToStage(nextStage.id, nextStage.slug)}
                title={`Avançar para ${nextStage.name}`}
              >
                Avançar <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Button>
            )}
            <Button size="sm" variant="outline" className="h-8" onClick={() => recalc.mutate()}>
              Recalcular score
            </Button>
            {whatsappUrl && (
              <a href={whatsappUrl} target="_blank" rel="noreferrer">
                <Button size="sm" className="h-8">
                  <MessageSquare className="mr-1 h-3.5 w-3.5" />
                  WhatsApp
                </Button>
              </a>
            )}
          </div>
        </header>

        <ColunaDeCartoes className="p-4">
          {lead.oculto_sdr && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-4 py-3 text-[13px]">
              <span className="text-muted-foreground">
                Este lead está <strong className="text-foreground">fora do kanban</strong>
                {lead.source === "rd_marketing"
                  ? " (base de marketing do RD)"
                  : " (importado do RD)"}
                . Editar qualquer campo traz ele de volta.
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  await trazerFn({ data: { id: lead.id } });
                  toast.success("Lead no kanban");
                  qc.invalidateQueries({ queryKey: ["lead", lead.id] });
                }}
              >
                Trazer para o kanban
              </Button>
            </div>
          )}
          <div className="flex gap-1 border-b">
            {(
              [
                ["historico", "Histórico"],
                ["qualificacao", "Qualificação e atendimento"],
              ] as const
            ).map(([k, rotulo]) => (
              <button
                key={k}
                type="button"
                onClick={() => navigate({ search: { aba: k }, replace: true })}
                className={`-mb-px border-b-2 px-3 py-2 text-[13px] font-medium ${
                  aba === k
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {rotulo}
              </button>
            ))}
          </div>

          {aba === "historico" ? (
            <HistoricoDoLead leadId={lead.id} />
          ) : (
            <>
              {lead.original_company_name && lead.original_company_name !== lead.company_name && (
                <p className="text-[12px] text-warning">
                  Convertido no formulário como{" "}
                  <span className="font-medium">{lead.original_company_name}</span> — atualizado
                  pelo LinkedIn
                </p>
              )}

              <LeadNaEspinha leadId={lead.id} />

              <ReuniaoDoLead
                lead={lead}
                salvando={update.isPending}
                avisoEtapa={
                  currentStage?.slug !== "agendado" && agendadoStage
                    ? `Ao salvar a data, o lead vai para "${agendadoStage.name}".`
                    : undefined
                }
                onUpdate={(patch) => {
                  // Marcar a reunião leva o lead para a etapa Agendado, como no kanban.
                  if (patch.meeting_at && agendadoStage && agendadoStage.id !== lead.stage_id) {
                    const agora = new Date().toISOString();
                    update.mutate({
                      ...patch,
                      stage_id: agendadoStage.id,
                      stage_entered_at: agora,
                      last_action_at: agora,
                    });
                    return;
                  }
                  update.mutate(patch);
                }}
                executivos={data.executivoIds.map((uid) => ({
                  id: uid,
                  nome: profilesById.get(uid) ?? uid,
                }))}
              />

              <Cartao
                id="lead-pesquisa"
                titulo="Pesquisa rápida para abordagem"
                vazio={!lead.linkedin_url && !lead.company_linkedin && !lead.company_website}
              >
                <CardR titulo="Pesquisa" className="p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-[13px] font-semibold">
                      <Sparkles className="h-3.5 w-3.5 text-primary" />
                      Pesquisa rápida para abordagem
                    </h2>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => enrich.mutate()}
                      disabled={enrich.isPending}
                    >
                      <Wand2 className="h-4 w-4 mr-1" />
                      {enrich.isPending ? "Enriquecendo…" : "Enriquecer com IA"}
                    </Button>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-2">
                    <QuickLink
                      icon={<Linkedin className="h-5 w-5" />}
                      label="LinkedIn do lead"
                      sublabel={lead.name}
                      url={lead.linkedin_url}
                    />
                    <QuickLink
                      icon={<Building2 className="h-5 w-5" />}
                      label="LinkedIn da empresa"
                      sublabel={lead.company_name}
                      url={lead.company_linkedin}
                    />
                    <QuickLink
                      icon={<Globe className="h-5 w-5" />}
                      label="Site da empresa"
                      sublabel={lead.company_name}
                      url={lead.company_website}
                    />
                  </div>
                </CardR>
              </Cartao>

              <div className="grid md:grid-cols-2 gap-4">
                <CardR titulo="Dados do lead" essencial className="p-5 space-y-3">
                  <h2 className="font-semibold flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Dados do lead
                  </h2>
                  <Field
                    label="Nome"
                    value={lead.name}
                    onSave={(v) => update.mutate({ name: v })}
                  />
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Responsável pelo lead</p>
                    <Select
                      value={lead.assigned_to ?? "__none"}
                      onValueChange={(v) =>
                        update.mutate({ assigned_to: v === "__none" ? null : v })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecionar responsável" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none">— Sem responsável —</SelectItem>
                        {data.profiles.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.full_name ?? p.email ?? p.id}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <p className="text-xs text-muted-foreground">Tipo do lead</p>
                      {lead.lead_type && (
                        <Badge
                          variant="outline"
                          className="text-[10px]"
                          style={{
                            borderColor: LEAD_TYPE_COLOR[lead.lead_type as LeadType],
                            color: LEAD_TYPE_COLOR[lead.lead_type as LeadType],
                          }}
                        >
                          {LEAD_TYPE_LABEL[lead.lead_type as LeadType]}
                        </Badge>
                      )}
                    </div>
                    <Select
                      value={lead.lead_type ?? "__none"}
                      onValueChange={(v) => update.mutate({ lead_type: v === "__none" ? null : v })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecionar tipo" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none">— Não definido —</SelectItem>
                        <SelectItem value="consultoria">Consultoria</SelectItem>
                        <SelectItem value="empresa">Empresa</SelectItem>
                        <SelectItem value="pessoa_fisica">Pessoa Física</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <AdicionarCampos
                    campos={[
                      {
                        id: "email",
                        rotulo: "E-mail",
                        vazio: valorVazio(lead.email),
                        children: (
                          <Field
                            label="E-mail"
                            value={lead.email}
                            onSave={(v) => update.mutate({ email: v })}
                          />
                        ),
                      },
                      {
                        id: "telefone",
                        rotulo: "Telefone",
                        vazio: valorVazio(lead.phone),
                        children: (
                          <Field
                            label="Telefone"
                            value={lead.phone}
                            onSave={(v) => update.mutate({ phone: v })}
                          />
                        ),
                      },
                      {
                        id: "cargo",
                        rotulo: "Cargo",
                        vazio: valorVazio(lead.position),
                        children: (
                          <Field
                            label="Cargo"
                            value={lead.position}
                            onSave={(v) => update.mutate({ position: v })}
                          />
                        ),
                      },
                      {
                        id: "linkedin",
                        rotulo: "LinkedIn pessoal",
                        vazio: valorVazio(lead.linkedin_url),
                        children: (
                          <Field
                            label="LinkedIn pessoal"
                            value={lead.linkedin_url}
                            onSave={(v) => update.mutate({ linkedin_url: v })}
                          />
                        ),
                      },
                      {
                        id: "demo",
                        rotulo: "Demo Free",
                        vazio: lead.demo_free == null,
                        children: (
                          <div>
                            <p className="mb-1 text-xs text-muted-foreground">Demo Free</p>
                            <Select
                              value={
                                lead.demo_free === null || lead.demo_free === undefined
                                  ? "__none"
                                  : lead.demo_free
                                    ? "yes"
                                    : "no"
                              }
                              onValueChange={(v) =>
                                update.mutate({ demo_free: v === "__none" ? null : v === "yes" })
                              }
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Selecionar" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__none">— Não informado —</SelectItem>
                                <SelectItem value="yes">Sim</SelectItem>
                                <SelectItem value="no">Não</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        ),
                      },
                    ]}
                  />
                  {currentStage?.slug === "desqualificado" && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-xs text-muted-foreground">Motivo de descarte</p>
                        <Badge
                          variant="outline"
                          className="text-[10px] border-rose-500/60 text-rose-600 dark:text-rose-400"
                        >
                          {lead.lost_reason ?? "Sem motivo"}
                        </Badge>
                      </div>
                      {(() => {
                        // A mesma lista do diálogo e do filtro do kanban.
                        const presets = MOTIVOS_DE_DESCARTE;
                        const current = lead.lost_reason ?? "";
                        const isPreset = (presets as readonly string[]).includes(current);
                        return (
                          <div className="space-y-2">
                            <Select
                              value={current === "" ? "__none" : isPreset ? current : "__custom"}
                              onValueChange={(v) => {
                                if (v === "__none") update.mutate({ lost_reason: null });
                                else if (v !== "__custom") update.mutate({ lost_reason: v });
                              }}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Selecionar motivo" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__none">— Sem motivo —</SelectItem>
                                {presets.map((r) => (
                                  <SelectItem key={r} value={r}>
                                    {r}
                                  </SelectItem>
                                ))}
                                <SelectItem value="__custom">Outro…</SelectItem>
                              </SelectContent>
                            </Select>
                            {!isPreset && current !== "" && (
                              <Field
                                label="Motivo customizado"
                                value={lead.lost_reason}
                                onSave={(v) => update.mutate({ lost_reason: v })}
                              />
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </CardR>

                <CardR titulo="Empresa" essencial className="p-5 space-y-3">
                  <h2 className="font-semibold flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-primary" />
                    Empresa
                  </h2>
                  {lead.original_company_name &&
                    lead.original_company_name !== lead.company_name && (
                      <div className="text-xs bg-amber-500/10 border border-amber-500/30 rounded-md px-2 py-1.5 text-amber-700 dark:text-amber-400">
                        <span className="font-medium">Empresa no formulário:</span>{" "}
                        {lead.original_company_name}
                        <p className="text-[10px] opacity-80 mt-0.5">
                          Lead converteu com essa empresa, mas o LinkedIn mostra empresa atual
                          diferente.
                        </p>
                      </div>
                    )}
                  <AdicionarCampos
                    campos={[
                      {
                        id: "empresa",
                        rotulo: "Empresa",
                        vazio: valorVazio(lead.company_name),
                        children: (
                          <Field
                            label="Empresa"
                            value={lead.company_name}
                            onSave={(v) => update.mutate({ company_name: v })}
                          />
                        ),
                      },
                      {
                        id: "site",
                        rotulo: "Site",
                        vazio: valorVazio(lead.company_website),
                        children: (
                          <Field
                            label="Site"
                            value={lead.company_website}
                            onSave={(v) => update.mutate({ company_website: v })}
                          />
                        ),
                      },
                      {
                        id: "linkedin-empresa",
                        rotulo: "LinkedIn da empresa",
                        vazio: valorVazio(lead.company_linkedin),
                        children: (
                          <Field
                            label="LinkedIn empresa"
                            value={lead.company_linkedin}
                            onSave={(v) => update.mutate({ company_linkedin: v })}
                          />
                        ),
                      },
                      {
                        id: "area",
                        rotulo: "Área",
                        vazio: valorVazio(lead.company_segment),
                        children: (
                          <Field
                            label="Área"
                            value={lead.company_segment}
                            onSave={(v) => update.mutate({ company_segment: v })}
                          />
                        ),
                      },
                      {
                        id: "tamanho",
                        rotulo: "Tamanho",
                        vazio: valorVazio(lead.company_size),
                        children: (
                          <Field
                            label="Tamanho"
                            value={lead.company_size}
                            onSave={(v) => update.mutate({ company_size: v })}
                          />
                        ),
                      },
                      {
                        id: "local",
                        rotulo: "Localização",
                        vazio: valorVazio(lead.company_location),
                        children: (
                          <Field
                            label="Localização"
                            value={lead.company_location}
                            onSave={(v) => update.mutate({ company_location: v })}
                          />
                        ),
                      },
                      {
                        id: "analise",
                        rotulo: "Análise da empresa",
                        vazio: valorVazio(lead.company_summary),
                        children: (
                          <div>
                            <p className="mb-1 text-xs text-muted-foreground">
                              Análise da empresa (IA)
                            </p>
                            <Textarea
                              value={lead.company_summary ?? ""}
                              onChange={(e) => update.mutate({ company_summary: e.target.value })}
                              rows={4}
                              placeholder="Clique em Enriquecer com IA para gerar a análise."
                            />
                          </div>
                        ),
                      },
                    ]}
                  />
                  {lead.linkedin_company_size &&
                    lead.linkedin_company_size !== lead.company_size && (
                      <div className="text-xs bg-blue-500/10 border border-blue-500/30 rounded-md px-2 py-1.5 text-blue-700 dark:text-blue-400">
                        <span className="font-medium">Tamanho no LinkedIn:</span>{" "}
                        {lead.linkedin_company_size}
                        <p className="text-[10px] opacity-80 mt-0.5">
                          Porte informado no formulário difere do tamanho atual da empresa no
                          LinkedIn.
                        </p>
                      </div>
                    )}
                </CardR>
              </div>

              <Cartao
                id="lead-contexto"
                titulo="Contexto de conversão"
                vazio={
                  !lead.source &&
                  !lead.channel &&
                  !lead.campaign &&
                  !lead.ad_name &&
                  !lead.form_name &&
                  !lead.converted_at &&
                  !lead.form_payload
                }
              >
                <CardR titulo="Contexto de conversão" className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold">Contexto de conversão</h2>
                    <span className="text-xs text-muted-foreground">{lead.enrichment_status}</span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3 text-sm">
                    <Info label="Origem" value={lead.source} />
                    <Info label="Canal" value={lead.channel} />
                    <Info label="Campanha" value={lead.campaign} />
                    <Info label="Anúncio" value={lead.ad_name} />
                    <Info label="Formulário" value={lead.form_name} />
                    <Info label="Conversão" value={lead.converted_at} />
                  </div>
                  <RespostasDoFormulario formPayload={lead.form_payload} />
                </CardR>
              </Cartao>

              <CadenceJourney leadId={lead.id} />

              <Cartao id="lead-bant" titulo="BANT" essencial>
                <BantPanel leadId={lead.id} />
              </Cartao>

              {(TOUCH_STAGE_SLUGS.includes(currentStage?.slug ?? "") ||
                (lead.touch_count ?? 0) > 0) && <TouchSequence leadId={lead.id} />}

              <CardR titulo="Linha do tempo do atendimento" className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">Linha do tempo do atendimento</h2>
                  <span className="text-xs text-muted-foreground">Horários exatos do card</span>
                </div>
                {valorVazio(formatDateTime(firstCardOpen?.created_at ?? null)) &&
                valorVazio(firstCardOpenAuthor) &&
                valorVazio(formatDateTime(lastCardOpen?.created_at ?? null)) &&
                valorVazio(lastCardOpenAuthor) &&
                valorVazio(formatDateTime(firstStageChange?.created_at ?? null)) &&
                valorVazio(formatDateTime(lastStageChange?.created_at ?? null)) &&
                valorVazio(timeToFirstCardOpen) ? (
                  <p className="text-xs text-muted-foreground">Nenhum marco registrado.</p>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-3 text-sm">
                    <Info
                      label="Primeira abertura do card"
                      value={formatDateTime(firstCardOpen?.created_at ?? null)}
                    />
                    <Info label="Usuário da primeira abertura" value={firstCardOpenAuthor} />
                    <Info
                      label="Última abertura do card"
                      value={formatDateTime(lastCardOpen?.created_at ?? null)}
                    />
                    <Info label="Usuário da última abertura" value={lastCardOpenAuthor} />
                    <Info
                      label="Primeira mudança de etapa"
                      value={formatDateTime(firstStageChange?.created_at ?? null)}
                    />
                    <Info
                      label="Última mudança de etapa"
                      value={formatDateTime(lastStageChange?.created_at ?? null)}
                    />
                    <Info
                      label="Tempo entre entrada no Kanban e primeira abertura"
                      value={timeToFirstCardOpen}
                    />
                  </div>
                )}
              </CardR>

              <CardR titulo="Abordagem" className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">Abordagem</h2>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => enrich.mutate()}
                      disabled={enrich.isPending}
                    >
                      <Wand2 className="h-4 w-4 mr-1" />
                      {enrich.isPending ? "Enriquecendo…" : "Enriquecer com IA"}
                    </Button>
                    <Button size="sm" onClick={() => suggest.mutate()} disabled={suggest.isPending}>
                      <Sparkles className="h-4 w-4 mr-1" />
                      {suggest.isPending ? "Gerando…" : "Sugerir mensagem"}
                    </Button>
                  </div>
                </div>
                {suggestion && (
                  <div className="bg-muted rounded-md p-3 border">
                    <div className="flex justify-between mb-2">
                      <p className="text-xs font-semibold text-muted-foreground">Sugestão IA</p>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(suggestion);
                            toast.success("Copiado");
                          }}
                          className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                        >
                          <Copy className="h-3 w-3" /> Copiar
                        </button>
                        {whatsappUrl && (
                          <a href={whatsappUrl} target="_blank" rel="noreferrer">
                            <Button
                              size="sm"
                              className="bg-[#25D366] hover:bg-[#25D366]/90 text-white h-7 px-2.5"
                            >
                              <MessageSquare className="h-3.5 w-3.5 mr-1" /> Enviar no WhatsApp
                            </Button>
                          </a>
                        )}
                      </div>
                    </div>
                    <p className="text-sm whitespace-pre-wrap">{suggestion}</p>
                  </div>
                )}
              </CardR>

              <CardR titulo="WhatsApp" essencial className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold flex items-center gap-2">
                    <MessageSquare className="h-4 w-4" /> WhatsApp
                  </h2>
                  {lead.phone && (
                    <span className="text-xs text-muted-foreground">{lead.phone}</span>
                  )}
                </div>
                <LeadWhatsappTab leadId={lead.id} leadHasPhone={!!lead.phone} />
              </CardR>

              <div className="grid md:grid-cols-2 gap-4">
                <CardR titulo="Observações internas" className="p-5 space-y-3">
                  <h2 className="font-semibold">Observações internas</h2>
                  <div className="space-y-2">
                    <Textarea
                      placeholder="Adicione uma observação…"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      rows={2}
                    />
                    <Button
                      size="sm"
                      disabled={!note.trim()}
                      onClick={() => addNoteMut.mutate(note)}
                    >
                      Adicionar
                    </Button>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-auto">
                    {data.notes.map((n) => (
                      <div key={n.id} className="border-l-2 border-primary/40 pl-3 py-1">
                        <p className="text-sm whitespace-pre-wrap">{n.content}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {new Date(n.created_at).toLocaleString("pt-BR")}
                        </p>
                      </div>
                    ))}
                    {data.notes.length === 0 && (
                      <p className="text-xs text-muted-foreground">Nenhuma observação.</p>
                    )}
                  </div>
                </CardR>

                <CardR titulo="Histórico de interações" className="p-5 space-y-3">
                  <h2 className="font-semibold">Histórico de interações</h2>
                  <div className="space-y-2 max-h-72 overflow-auto">
                    {visibleInteractions.map((i) => (
                      <div key={i.id} className="text-sm border-b pb-2 last:border-0">
                        <div className="flex justify-between">
                          <span className="text-xs font-semibold text-primary">
                            {labelForInteraction(i.type)}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {new Date(i.created_at).toLocaleString("pt-BR")}
                          </span>
                        </div>
                        {i.author_id && (
                          <p className="text-[10px] text-muted-foreground mt-1">
                            Usuário: {profilesById.get(i.author_id) ?? i.author_id}
                          </p>
                        )}
                        {i.content && (
                          <p className="text-xs mt-1 whitespace-pre-wrap">{i.content}</p>
                        )}
                      </div>
                    ))}
                    {visibleInteractions.length === 0 && (
                      <p className="text-xs text-muted-foreground">Sem interações.</p>
                    )}
                  </div>
                </CardR>
              </div>

              {lead.contact_id ? <AnotacoesDoContato contactId={String(lead.contact_id)} /> : null}

              <CardR titulo="Resultado da abordagem" className="p-5">
                <h2 className="font-semibold mb-2">Resultado da abordagem</h2>
                <Textarea
                  defaultValue={lead.approach_result ?? ""}
                  onBlur={(e) => {
                    if (e.target.value !== (lead.approach_result ?? ""))
                      update.mutate({ approach_result: e.target.value });
                  }}
                  rows={3}
                />
              </CardR>
            </>
          )}
        </ColunaDeCartoes>
      </div>
    </ModoDaFichaProvider>
  );
}

function Field({
  label,
  value,
  onSave,
}: {
  label: string;
  value: string | null;
  onSave: (v: string) => void;
}) {
  const [v, setV] = useState(value ?? "");
  return (
    <div>
      <p className="text-xs text-muted-foreground mb-1">{label}</p>
      <Input
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          if (v !== (value ?? "")) onSave(v);
        }}
      />
    </div>
  );
}

function QuickLink({
  icon,
  label,
  sublabel,
  url,
}: {
  icon: React.ReactNode;
  label: string;
  sublabel: string | null;
  url: string | null;
}) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-3 rounded-lg border bg-background p-3 hover:border-primary hover:bg-primary/5 transition-colors group"
    >
      <div className="text-primary">{icon}</div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground truncate">{sublabel ?? url}</p>
      </div>
      <ExternalLink className="h-4 w-4 text-muted-foreground group-hover:text-primary shrink-0" />
    </a>
  );
}

function Info({ label, value }: { label: string; value: string | null }) {
  if (valorVazio(value)) return null;
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p>{value ?? "—"}</p>
    </div>
  );
}

function labelForInteraction(type: string) {
  switch (type) {
    case "card_opened":
      return "Card aberto";
    case "status_change":
      return "Mudança de etapa";
    case "routing":
      return "Alteração de responsável";
    case "enrichment":
      return "Enriquecimento";
    case "ai_suggestion":
      return "Sugestão de IA";
    case "rd_activity":
      return "Atividade RD";
    case "rd_note":
      return "Nota RD";
    case "whatsapp":
      return "WhatsApp";
    case "email":
      return "Email";
    case "call":
      return "Ligação";
    default:
      return type;
  }
}

function formatDateTime(value: string | null) {
  return value ? new Date(value).toLocaleString("pt-BR") : "—";
}

function formatDurationBetween(from: string, to: string) {
  const fromDate = new Date(from);
  const toDate = new Date(to);
  const diffMs = toDate.getTime() - fromDate.getTime();

  if (!Number.isFinite(diffMs) || diffMs < 0) return "—";

  const totalMinutes = Math.round(diffMs / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `${days}d ${hours}h ${minutes}min`;
  if (hours > 0) return `${hours}h ${minutes}min`;
  return `${minutes}min`;
}

function LostReasonDialog({
  initial,
  onClose,
  onConfirm,
}: {
  initial: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const reasons = MOTIVOS_DE_DESCARTE;
  const jaEhOficial = (reasons as readonly string[]).includes(initial);
  const initialMatch = jaEhOficial ? initial : initial ? "__other" : reasons[0];
  const [selected, setSelected] = useState<string>(initialMatch);
  const [custom, setCustom] = useState(jaEhOficial ? "" : initial);
  const isOther = selected === "__other";
  const finalReason = isOther ? custom.trim() : selected;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Motivo de desqualificação</DialogTitle>
          <DialogDescription>Escolha o motivo para mover este lead.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            className="h-9 w-full rounded-md border bg-background px-2 text-sm"
          >
            {reasons.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
            <option value="__other">Outros…</option>
          </select>
          {isOther && (
            <Input
              placeholder="Descreva o motivo"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              autoFocus
            />
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancelar
          </Button>
          <Button size="sm" disabled={!finalReason} onClick={() => onConfirm(finalReason)}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Bloco da ficha do lead que recolhe (o estado fica guardado por pessoa). */
function CardR({
  titulo,
  essencial,
  ...props
}: { titulo: string; essencial?: boolean } & React.ComponentProps<typeof Card>) {
  return (
    <Recolhivel id={`lead:${titulo}`} titulo={titulo} essencial={essencial}>
      <Card {...props} />
    </Recolhivel>
  );
}
