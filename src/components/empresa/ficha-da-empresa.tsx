import { CicloDeVidaDaEmpresa } from "@/components/empresa/ciclo-de-vida";
import { BotaoMesclar, FaixaArquivado } from "@/components/mescla/mesclar-dialog";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import {
  ArrowLeft,
  Building2,
  ExternalLink,
  LifeBuoy,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  PhoneCall,
  StickyNote,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PontoDeEstado } from "@/components/layout/lista-e-detalhe";
import { useVisualLigado } from "@/lib/use-visual";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  registrarAtividadeDaEmpresa,
  salvarDadosDaEmpresa,
  tudoDaEmpresa,
  TIPOS_ATIVIDADE_EMPRESA,
} from "@/lib/empresa-unificada.functions";
import { PropertyRow } from "@/components/cs/cs-client-sections";
import { TudoDaEmpresaPanel } from "@/components/empresa/tudo-da-empresa";
import { ConversasWhatsappDaEmpresa } from "@/components/empresa/conversas-whatsapp";
import { ResumoDaConta } from "@/components/empresa/resumo-da-conta";
import { ReunioesAnalisadas } from "@/components/reunioes-analisadas";
import { PoliticaFaturamentoCard } from "@/components/faturamento/politica-card";
import { FichaCadastralCard } from "@/components/fichas/ficha-cadastral";
import {
  AlternarVistaDaFicha,
  Cartao,
  ColunaDeCartoes,
  ModoDaFichaProvider,
  Recolhivel,
} from "@/components/ui/cartoes";
import { NovoNegocioButton } from "@/components/comercial/novo-negocio";

/*
 * Ficha da empresa que ainda não é cliente.
 *
 * O mesmo esqueleto da ficha do cliente, para o time não se perder: cabeçalho,
 * resumo da conta, e as três colunas (propriedades · atividade · associações)
 * com os painéis nos mesmos lugares. O que é só de cliente (saúde, sinaleira,
 * contrato, tarefas do CS) aparece como um painel avisando que chega quando a
 * empresa virar cliente.
 */
const TABS = ["atividades", "whatsapp", "negocios", "reunioes", "leads"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = {
  atividades: "Atividades",
  whatsapp: "WhatsApp",
  negocios: "Negócios",
  reunioes: "Reuniões",
  leads: "Leads do SDR",
};
const ICONE: Record<string, typeof StickyNote> = {
  nota: StickyNote,
  ligacao: Phone,
  whatsapp: MessageCircle,
  email: Mail,
  reuniao: Users,
};
const ROTULO_ATIVIDADE: Record<string, string> = {
  ...Object.fromEntries(TIPOS_ATIVIDADE_EMPRESA.map((t) => [t.valor, t.rotulo])),
  mescla: "Mescla",
};
const TIPO_EMPRESA: Record<string, string> = {
  empresa: "Empresa",
  pessoa_fisica: "Pessoa física",
  consultoria: "Consultoria",
};
const STATUS_NEGOCIO: Record<string, { label: string; cls: string }> = {
  open: { label: "Aberto", cls: "border-sky-500/40 text-sky-600 dark:text-sky-400" },
  won: { label: "Ganho", cls: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400" },
  lost: { label: "Perdido", cls: "border-red-500/40 text-red-600 dark:text-red-400" },
};
const brl = (v: number | null | undefined) =>
  v == null
    ? "—"
    : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const dataBr = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";

type CampoEditavel =
  | "cnpj"
  | "segmento"
  | "porte"
  | "cidade"
  | "estado"
  | "telefone"
  | "site_url"
  | "linkedin_url"
  | "owner_user_id"
  | "sdr_user_id";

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

export function FichaDaEmpresa({ companyId }: { companyId: string }) {
  const minimal = useVisualLigado();
  const qc = useQueryClient();
  const fn = useServerFn(tudoDaEmpresa);
  const salvarFn = useServerFn(salvarDadosDaEmpresa);
  const registrarFn = useServerFn(registrarAtividadeDaEmpresa);
  const [tab, setTab] = useState<Tab>("atividades");
  const [editando, setEditando] = useState(false);
  const [tipo, setTipo] = useState<string>("nota");
  const [descricao, setDescricao] = useState("");

  const { data: d, isLoading } = useQuery({
    queryKey: ["tudo-da-empresa", companyId],
    queryFn: () => fn({ data: { companyId } }),
    staleTime: 60_000,
  });
  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ["tudo-da-empresa", companyId] });
    qc.invalidateQueries({ queryKey: ["resumo-da-conta", companyId] });
  };
  const salvar = useMutation({
    mutationFn: (v: { campo: CampoEditavel; valor: string | null }) =>
      salvarFn({ data: { companyId, ...v } }),
    onSuccess: () => {
      toast.success("Empresa atualizada");
      recarregar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  const registrar = useMutation({
    mutationFn: () =>
      registrarFn({ data: { companyId, tipo: tipo as never, descricao: descricao.trim() } }),
    onSuccess: () => {
      toast.success("Registrado no histórico da empresa");
      setDescricao("");
      recarregar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  if (isLoading) return <p className="p-6 text-sm text-muted-foreground">Carregando empresa…</p>;
  const e = d?.empresa;
  if (!d || !e) return <p className="p-6 text-sm text-destructive">Empresa não encontrada.</p>;

  const pessoa = (id: string | null) =>
    id ? (d.pessoas.find((p) => p.id === id)?.nome ?? null) : null;
  const anterior = e.provenance?.nome_anterior;
  const abertos = d.negocios.filter((n) => n.status === "open");

  return (
    <ModoDaFichaProvider>
      <div className="mx-auto max-w-[1400px] space-y-4 p-4 lg:p-6">
        {/* Cabeçalho do registro (igual ao do cliente) */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              to="/cs"
              className="inline-flex items-center gap-1 text-[12px] text-muted-foreground transition-colors hover:text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Empresas
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-md bg-primary/10 text-primary">
                <Building2 className="h-4.5 w-4.5" strokeWidth={1.75} />
              </span>
              <h1 className="truncate text-xl font-semibold">{e.nome}</h1>
              {!minimal && e.uid && (
                <Badge variant="outline" className="font-mono text-[10px]">
                  {e.uid}
                </Badge>
              )}
              {minimal ? (
                <PontoDeEstado tom="neutro" rotulo="Ainda não é cliente" />
              ) : (
                <Badge variant="outline" className="text-[10px]">
                  Ainda não é cliente
                </Badge>
              )}
              <CicloDeVidaDaEmpresa companyId={e.id} />
              {abertos.length > 0 && (
                <Badge variant="outline" className={`text-[10px] ${STATUS_NEGOCIO.open.cls}`}>
                  {abertos.length} negócio{abertos.length > 1 ? "s" : ""} aberto
                  {abertos.length > 1 ? "s" : ""}
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {[
                e.tipo_lead ? (TIPO_EMPRESA[e.tipo_lead] ?? e.tipo_lead) : null,
                e.fonte_original,
                pessoa(e.owner_user_id) ? `Dono: ${pessoa(e.owner_user_id)}` : null,
                pessoa(e.sdr_user_id) ? `SDR: ${pessoa(e.sdr_user_id)}` : null,
                anterior ? `antes "${anterior}"` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AlternarVistaDaFicha />
            <BotaoMesclar
              entidade="empresa"
              registro={{ id: e.id, nome: e.nome }}
              ocultar={e.tipo_lead === "consultoria"}
            />
            <NovoNegocioButton
              variant="outline"
              className="h-8"
              empresa={{ id: e.id, nome: e.nome, cnpj: e.cnpj }}
            />
            <Button
              size="sm"
              onClick={() => {
                setTab("atividades");
                setTimeout(() => document.getElementById("registrar-na-empresa")?.focus(), 50);
              }}
            >
              <PhoneCall className="mr-1.5 h-3.5 w-3.5" /> Registrar contato
            </Button>
          </div>
        </div>

        <FaixaArquivado entidade="empresa" id={e.id} />

        <ResumoDaConta companyId={companyId} />

        {/* Três colunas: propriedades · atividade · associações */}
        <div
          className={
            minimal
              ? "grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]"
              : "grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)_300px]"
          }
        >
          {/* Esquerda */}
          <ColunaDeCartoes>
            <Cartao id="cs-nao-cliente" titulo="Customer Success" vazio>
              <Panel title="Customer Success">
                <div className="flex items-start gap-2 text-[12px] text-muted-foreground">
                  <LifeBuoy className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    Ainda não é cliente. Saúde, sinaleira, contrato, tarefas e analistas do CS
                    aparecem aqui quando a empresa virar cliente.
                  </p>
                </div>
              </Panel>
            </Cartao>

            <Panel
              essencial
              title="Sobre esta empresa"
              action={
                <button
                  type="button"
                  onClick={() => setEditando((v) => !v)}
                  className="inline-flex items-center gap-1 text-[12px] text-primary hover:underline"
                >
                  <Pencil className="h-3 w-3" /> {editando ? "Pronto" : "Editar"}
                </button>
              }
            >
              <div className="divide-y">
                <PropertyRow label="Dono">
                  <select
                    value={e.owner_user_id ?? ""}
                    disabled={salvar.isPending}
                    onChange={(ev) =>
                      salvar.mutate({ campo: "owner_user_id", valor: ev.target.value || null })
                    }
                    className="h-7 w-full rounded border bg-background px-1.5 text-[12px]"
                  >
                    <option value="">—</option>
                    {d.pessoas.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                </PropertyRow>
                <PropertyRow label="SDR">
                  <select
                    value={e.sdr_user_id ?? ""}
                    disabled={salvar.isPending}
                    onChange={(ev) =>
                      salvar.mutate({ campo: "sdr_user_id", valor: ev.target.value || null })
                    }
                    className="h-7 w-full rounded border bg-background px-1.5 text-[12px]"
                  >
                    <option value="">—</option>
                    {d.pessoas.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                </PropertyRow>
                <PropertyRow label="Tipo">
                  {e.tipo_lead ? (TIPO_EMPRESA[e.tipo_lead] ?? e.tipo_lead) : "—"}
                </PropertyRow>
                <PropertyRow label="Origem">{e.fonte_original || "—"}</PropertyRow>
                {(
                  [
                    ["cnpj", "CNPJ", e.cnpj],
                    ["segmento", "Setor", e.segmento],
                    ["porte", "Porte", e.porte],
                    ["cidade", "Cidade", e.cidade],
                    ["estado", "UF", e.estado],
                    ["telefone", "Telefone", e.telefone],
                  ] as Array<[CampoEditavel, string, string | null]>
                ).map(([campo, rotulo, valor]) => (
                  <PropertyRow key={campo} label={rotulo}>
                    {editando ? (
                      <Input
                        key={`${campo}-${valor ?? ""}`}
                        defaultValue={valor ?? ""}
                        className="h-7 text-[12px]"
                        onBlur={(ev) => {
                          const v = ev.target.value.trim();
                          if (v !== (valor ?? "")) salvar.mutate({ campo, valor: v || null });
                        }}
                      />
                    ) : (
                      valor || "—"
                    )}
                  </PropertyRow>
                ))}
                {(
                  [
                    ["site_url", "Site", e.site_url],
                    ["linkedin_url", "LinkedIn", e.linkedin_url],
                  ] as Array<[CampoEditavel, string, string | null]>
                ).map(([campo, rotulo, valor]) => (
                  <PropertyRow key={campo} label={rotulo}>
                    {editando ? (
                      <Input
                        key={`${campo}-${valor ?? ""}`}
                        defaultValue={valor ?? ""}
                        placeholder="https://"
                        className="h-7 text-[12px]"
                        onBlur={(ev) => {
                          const v = ev.target.value.trim();
                          if (v !== (valor ?? "")) salvar.mutate({ campo, valor: v || null });
                        }}
                      />
                    ) : valor ? (
                      <a
                        href={valor}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        {campo === "linkedin_url" ? "perfil" : valor.replace(/^https?:\/\//, "")}{" "}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      "—"
                    )}
                  </PropertyRow>
                ))}
                <PropertyRow label="Na base desde">{dataBr(e.created_at)}</PropertyRow>
              </div>
            </Panel>
          </ColunaDeCartoes>

          {/* Centro */}
          <div className="min-w-0 space-y-4">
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
                    {t === "negocios" && d.negocios.length > 0 && ` (${d.negocios.length})`}
                    {t === "leads" && d.leads.length > 0 && ` (${d.leads.length})`}
                  </button>
                ))}
              </div>
              <div className="p-4">
                {tab === "atividades" && (
                  <div className="space-y-4">
                    <div className="rounded-lg border p-3">
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {TIPOS_ATIVIDADE_EMPRESA.map((t) => {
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
                        id="registrar-na-empresa"
                        rows={3}
                        value={descricao}
                        onChange={(ev) => setDescricao(ev.target.value)}
                        placeholder="O que aconteceu nesse contato com a empresa"
                      />
                      <div className="mt-2">
                        <Button
                          size="sm"
                          disabled={registrar.isPending || !descricao.trim()}
                          onClick={() => registrar.mutate()}
                        >
                          {registrar.isPending ? "Registrando…" : "Registrar"}
                        </Button>
                      </div>
                    </div>

                    {d.atividades.length === 0 ? (
                      <p className="text-[13px] text-muted-foreground">
                        Nada registrado ainda na empresa. O que cada time fez aparece no resumo da
                        conta, acima.
                      </p>
                    ) : (
                      <ol className="relative space-y-0 border-l border-border pl-5">
                        {d.atividades.map((a) => {
                          const Icone = ICONE[a.tipo] ?? StickyNote;
                          return (
                            <li key={a.id} className="relative pb-4 last:pb-0">
                              <span className="absolute -left-[27px] top-0.5 grid h-4 w-4 place-items-center rounded-full bg-background ring-4 ring-background">
                                <Icone className="h-3 w-3 text-muted-foreground" />
                              </span>
                              <p className="text-[12px] font-medium">
                                {ROTULO_ATIVIDADE[a.tipo] ?? a.tipo}
                                {a.funil && (
                                  <span className="ml-1 font-normal text-muted-foreground">
                                    · {a.funil}
                                  </span>
                                )}
                              </p>
                              {a.descricao && (
                                <p className="mt-0.5 whitespace-pre-wrap text-[12px] leading-relaxed text-muted-foreground">
                                  {a.descricao}
                                </p>
                              )}
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {format(new Date(a.quando), "dd/MM/yyyy 'às' HH:mm", {
                                  locale: ptBR,
                                })}
                                {a.autor ? ` · ${a.autor}` : ""}
                              </p>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </div>
                )}

                {tab === "negocios" && (
                  <div className="space-y-2">
                    {d.negocios.length === 0 ? (
                      <p className="text-[13px] text-muted-foreground">
                        Nenhum negócio com esta empresa.
                      </p>
                    ) : (
                      d.negocios.map((n) => {
                        const st = STATUS_NEGOCIO[n.status] ?? STATUS_NEGOCIO.open;
                        return (
                          <Link
                            key={n.id}
                            to="/negocio/$id"
                            params={{ id: n.id }}
                            className="flex items-start justify-between gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/40"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-medium">
                                {n.nome ?? "Negócio"}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {[n.etapa, n.responsavel, `aberto em ${dataBr(n.criadoEm)}`]
                                  .filter(Boolean)
                                  .join(" · ")}
                                {n.fechadoEm && n.status !== "open"
                                  ? ` · fechado em ${dataBr(n.fechadoEm)}`
                                  : ""}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              <Badge variant="outline" className={`text-[10px] ${st.cls}`}>
                                {st.label}
                              </Badge>
                              <span className="text-[12px] font-medium">{brl(n.valor)}</span>
                            </div>
                          </Link>
                        );
                      })
                    )}
                  </div>
                )}

                {tab === "whatsapp" && <ConversasWhatsappDaEmpresa companyId={companyId} />}
                {tab === "reunioes" && <ReunioesAnalisadas companyId={companyId} />}

                {tab === "leads" && (
                  <div className="space-y-2">
                    {d.leads.length === 0 ? (
                      <p className="text-[13px] text-muted-foreground">
                        Nenhum lead desta empresa.
                      </p>
                    ) : (
                      d.leads.map((l) => (
                        <Link
                          key={l.id}
                          to="/lead/$id"
                          params={{ id: l.id }}
                          className="flex items-start justify-between gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/40"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium">{l.nome ?? "Lead"}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {[l.cargo, l.sdr, `entrou em ${dataBr(l.criadoEm)}`]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                          {l.etapa && (
                            <Badge variant="outline" className="shrink-0 text-[10px]">
                              {l.etapa}
                            </Badge>
                          )}
                        </Link>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Direita */}
          <ColunaDeCartoes className={minimal ? "lg:col-span-2" : ""}>
            <Panel title="Todos os times">
              <TudoDaEmpresaPanel companyId={companyId} />
            </Panel>
            <Cartao id="politica-faturamento" titulo="Política de faturamento">
              <PoliticaFaturamentoCard companyId={companyId} />
            </Cartao>
            <Cartao id="ficha-cadastral" titulo="Ficha cadastral">
              <FichaCadastralCard companyId={companyId} />
            </Cartao>

            <Cartao id="empresa-contatos" titulo="Contatos" vazio={d.contatos.length === 0}>
              <Panel title={`Contatos (${d.contatos.length})`}>
                {d.contatos.length === 0 ? (
                  <p className="text-[12px] text-muted-foreground">Nenhum contato na base.</p>
                ) : (
                  <ul className="space-y-2">
                    {d.contatos.slice(0, 40).map((c) => (
                      <li key={c.id} className="flex items-start gap-2 text-[12px]">
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">
                          {(c.nome ?? c.email ?? "?")
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((p) => p[0]?.toUpperCase())
                            .join("")}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium">{c.nome || c.email || "Sem nome"}</p>
                          {c.cargo && <p className="truncate text-muted-foreground">{c.cargo}</p>}
                          {c.email && (
                            <a
                              href={`mailto:${c.email}`}
                              className="block truncate text-primary hover:underline"
                            >
                              {c.email}
                            </a>
                          )}
                          {c.telefone && <p className="text-muted-foreground">{c.telefone}</p>}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </Cartao>
          </ColunaDeCartoes>
        </div>
      </div>
    </ModoDaFichaProvider>
  );
}
