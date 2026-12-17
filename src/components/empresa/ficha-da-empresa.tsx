import { CicloDeVidaDaEmpresa } from "@/components/empresa/ciclo-de-vida";
import { PapelENotaDoContato } from "@/components/crm/papel-e-nota-do-contato";
import {
  EditarContatoDialog,
  type ContatoEditavel,
} from "@/components/comercial/editar-contato-dialog";
import { BotaoMesclar, FaixaArquivado } from "@/components/mescla/mesclar-dialog";
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import {
  ArrowLeft,
  Building2,
  CircleDollarSign,
  ExternalLink,
  Handshake,
  LifeBuoy,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  PhoneCall,
  StickyNote,
  UserPlus,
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
import { AlternarVistaDaFicha, ModoDaFichaProvider } from "@/components/ui/cartoes";
import { NovoNegocioButton } from "@/components/comercial/novo-negocio";
import { BotaoNovaTarefa } from "@/components/tarefas/nova-tarefa-avulsa";
import { novoContatoNaEmpresa } from "@/lib/negocio-contatos.functions";
import { quadroDaFicha, type NegocioDaFicha } from "@/lib/empresa/quadro-da-ficha.functions";
import { formatarValorContrato, valoresDoContrato } from "@/lib/empresa/valores-do-contrato";
import {
  avisoDataImportada,
  dataBr,
  dataCriacaoDoNegocio,
  dataFechamentoDoNegocio,
  dataHoraBr,
  marcosDoNegocio,
} from "@/lib/empresa/data-original";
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

/*
 * Ficha da empresa que ainda não é cliente.
 * O mesmo desenho da ficha do cliente: cabeçalho numa linha, abas e a coluna
 * da direita no Resumo. Saúde, sinaleira e tarefas do CS aparecem quando a
 * empresa virar cliente — o aviso fica na aba CS.
 */
const ABAS = ["resumo", "contatos", "negocios", "atividades", "vendas", "cs"] as const;
type Aba = (typeof ABAS)[number];
type FiltroAtv = "tudo" | "whatsapp" | "emails" | "reunioes" | "notas" | "negocios";
type FiltroNeg = "todos" | "abertos" | "ganhos" | "perdidos" | "arquivados";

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
  ciclo_de_vida: "Ciclo de vida",
};
const TIPO_EMPRESA: Record<string, string> = {
  empresa: "Empresa",
  pessoa_fisica: "Pessoa física",
  consultoria: "Consultoria",
};
const selectCls = "h-8 w-full rounded-md border bg-background px-2 text-[13px]";

type CampoEditavel =
  | "cnpj"
  | "segmento"
  | "porte"
  | "cidade"
  | "estado"
  | "telefone"
  | "site_url"
  | "linkedin_url";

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

export function FichaDaEmpresa({ companyId }: { companyId: string }) {
  const minimal = useVisualLigado();
  const qc = useQueryClient();
  const fn = useServerFn(tudoDaEmpresa);
  const quadroFn = useServerFn(quadroDaFicha);
  const salvarFn = useServerFn(salvarDadosDaEmpresa);
  const registrarFn = useServerFn(registrarAtividadeDaEmpresa);
  const [aba, setAba] = useState<Aba>("resumo");
  const [filtroAtv, setFiltroAtv] = useState<FiltroAtv>("tudo");
  const [filtroNeg, setFiltroNeg] = useState<FiltroNeg>("todos");
  const [editando, setEditando] = useState(false);
  const [tipo, setTipo] = useState<string>("nota");
  const [descricao, setDescricao] = useState("");
  const [busca, setBusca] = useState("");
  const novoContatoFn = useServerFn(novoContatoNaEmpresa);
  const [criandoContato, setCriandoContato] = useState(false);
  const vazioContato = { nome: "", cargo: "", email: "", telefone: "", linkedin: "" };
  const [formContato, setFormContato] = useState(vazioContato);
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [destinoLote, setDestinoLote] = useState("");
  const [campoLote, setCampoLote] = useState<"owner_user_id" | "executivo_user_id" | "sdr_user_id">(
    "owner_user_id",
  );
  const [transferirAberto, setTransferirAberto] = useState(false);
  const troca = useTroca({ companyId });

  const { data: d, isLoading } = useQuery({
    queryKey: ["tudo-da-empresa", companyId],
    queryFn: () => fn({ data: { companyId } }),
    staleTime: 60_000,
  });
  const quadro = useQuery({
    queryKey: ["quadro-ficha", companyId],
    queryFn: () => quadroFn({ data: { companyId } }),
  });
  const [editandoContato, setEditandoContato] = useState<ContatoEditavel | null>(null);
  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ["tudo-da-empresa", companyId] });
    qc.invalidateQueries({ queryKey: ["quadro-ficha", companyId] });
    qc.invalidateQueries({ queryKey: ["resumo-da-conta", companyId] });
  };
  const criarContato = useMutation({
    mutationFn: () =>
      novoContatoFn({
        data: {
          companyId,
          nome: formContato.nome,
          cargo: formContato.cargo || undefined,
          email: formContato.email || undefined,
          telefone: formContato.telefone || undefined,
          linkedin: formContato.linkedin || undefined,
        },
      }),
    onSuccess: (r) => {
      toast.success(
        r.situacao === "ja_na_empresa"
          ? "Esse contato já estava na empresa"
          : r.situacao === "ligado"
            ? "Contato já cadastrado: agora está nesta empresa"
            : "Contato cadastrado",
      );
      setFormContato(vazioContato);
      setCriandoContato(false);
      recarregar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não deu para salvar o contato"),
  });
  const salvar = useMutation({
    mutationFn: (v: {
      campo: CampoEditavel | "owner_user_id" | "sdr_user_id";
      valor: string | null;
    }) => salvarFn({ data: { companyId, ...v } }),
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

  const pessoas = useMemo(() => d?.pessoas ?? [], [d?.pessoas]);
  const nomePessoa = (id: string | null | undefined) =>
    id ? (pessoas.find((p) => p.id === id)?.nome ?? "—") : "—";

  if (isLoading) return <p className="p-6 text-sm text-muted-foreground">Carregando empresa…</p>;
  const e = d?.empresa;
  if (!d || !e) return <p className="p-6 text-sm text-destructive">Empresa não encontrada.</p>;

  const anterior = e.provenance?.nome_anterior;
  const negocios = quadro.data?.negocios ?? [];
  const abertos = negocios.filter((n) => n.status === "open" && !n.arquivadoEm && !n.exemplo);
  const ganhos = negocios.filter((n) => n.status === "won" && !n.arquivadoEm && !n.exemplo);
  const totalVendido = valoresDoContrato(
    negocios.map((n) => ({
      status: n.status,
      valor: n.valor,
      exemplo: n.exemplo,
      arquivado: n.arquivadoEm,
    })),
  ).vendido;
  const contatos = (quadro.data?.contatos ?? []).filter((c) => {
    const q = busca.trim().toLowerCase();
    if (!q) return true;
    return [c.nome, c.email, c.cargo, c.telefone].some((v) => (v ?? "").toLowerCase().includes(q));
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
  const atividadesFiltradas = d.atividades.filter((a) => {
    if (filtroAtv === "emails") return a.tipo === "email";
    if (filtroAtv === "notas") return a.tipo === "nota" || a.tipo === "ligacao";
    if (filtroAtv === "reunioes") return a.tipo === "reuniao";
    return true;
  });

  const passa = (n: NegocioDaFicha) => {
    if (filtroNeg === "arquivados") return !!n.arquivadoEm;
    if (n.arquivadoEm) return false;
    if (filtroNeg === "abertos") return n.status === "open";
    if (filtroNeg === "ganhos") return n.status === "won";
    if (filtroNeg === "perdidos") return n.status === "lost";
    return true;
  };

  const registrarBloco = (
    <div className="rounded-lg border p-3" id="registrar-na-empresa">
      <div className="mb-2 flex flex-wrap gap-1.5">
        {TIPOS_ATIVIDADE_EMPRESA.map((t) => {
          const Icone = ICONE[t.valor] ?? StickyNote;
          return (
            <button
              key={t.valor}
              type="button"
              onClick={() => setTipo(t.valor)}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] ${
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
  );

  const listaAtividades = (itens: typeof d.atividades) =>
    itens.length === 0 ? (
      <p className="text-[13px] text-muted-foreground">Nada registrado ainda na empresa.</p>
    ) : (
      <ol className="relative space-y-0 border-l border-border pl-5">
        {itens.map((a) => {
          const Icone = ICONE[a.tipo] ?? StickyNote;
          return (
            <li key={a.id} className="relative pb-4 last:pb-0">
              <span className="absolute -left-[27px] top-0.5 grid h-4 w-4 place-items-center rounded-full bg-background">
                <Icone className="h-3 w-3 text-muted-foreground" />
              </span>
              <p className="text-[12px] font-medium">
                {ROTULO_ATIVIDADE[a.tipo] ?? a.tipo}
                {a.funil ? (
                  <span className="ml-1 font-normal text-muted-foreground">· {a.funil}</span>
                ) : null}
              </p>
              {a.descricao ? (
                <p className="mt-0.5 whitespace-pre-wrap text-[12px] text-muted-foreground">
                  {a.descricao}
                </p>
              ) : null}
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {format(new Date(a.quando), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                {a.autor ? ` · ${a.autor}` : ""}
              </p>
            </li>
          );
        })}
      </ol>
    );

  const alvos = [
    {
      entidade: "empresa" as const,
      ids: [companyId],
      campo: "owner_user_id",
      rotulo: "Dono da empresa",
    },
    {
      entidade: "empresa" as const,
      ids: [companyId],
      campo: "sdr_user_id",
      rotulo: "SDR da empresa",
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
  ].filter((a) => a.ids.length > 0);

  return (
    <ModoDaFichaProvider>
      <div className="mx-auto max-w-[1400px] space-y-4 p-4 lg:p-6">
        <header className="surface-panel px-4 py-3">
          <div className="mb-2 flex flex-wrap items-center gap-1 text-[12px] text-muted-foreground">
            <Link to="/empresas" className="inline-flex items-center gap-1 hover:text-primary">
              <ArrowLeft className="h-3.5 w-3.5" /> Voltar
            </Link>
            <span>· Empresas / {e.nome}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="flex min-w-[16rem] items-center gap-2">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
                <Building2 className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h1 className="truncate text-lg font-semibold">{e.nome}</h1>
                  {minimal ? (
                    <PontoDeEstado tom="neutro" rotulo="Ainda não é cliente" />
                  ) : (
                    <Badge variant="outline" className="text-[10px]">
                      Ainda não é cliente
                    </Badge>
                  )}
                  {!minimal && e.uid ? (
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {e.uid}
                    </Badge>
                  ) : null}
                  <CicloDeVidaDaEmpresa companyId={e.id} />
                  {abertos.length > 0 && (
                    <Badge variant="outline" className="text-[10px]">
                      {abertos.length} negócio{abertos.length > 1 ? "s" : ""} aberto
                      {abertos.length > 1 ? "s" : ""}
                    </Badge>
                  )}
                </div>
                <p className="truncate text-[12px] text-muted-foreground">
                  {[
                    [e.cidade, e.estado].filter(Boolean).join(", "),
                    e.segmento,
                    e.tipo_lead ? (TIPO_EMPRESA[e.tipo_lead] ?? e.tipo_lead) : null,
                    e.fonte_original,
                    anterior ? `antes "${anterior}"` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </p>
              </div>
            </div>
            <CampoCabeca rotulo="Dono">
              <select
                value={e.owner_user_id ?? ""}
                disabled={salvar.isPending || troca.isPending}
                onChange={(ev) =>
                  salvar.mutate({ campo: "owner_user_id", valor: ev.target.value || null })
                }
                className={selectCls}
              >
                <option value="">Sem dono</option>
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </CampoCabeca>
            <CampoCabeca rotulo="SDR">
              <select
                value={e.sdr_user_id ?? ""}
                disabled={salvar.isPending || troca.isPending}
                onChange={(ev) =>
                  salvar.mutate({ campo: "sdr_user_id", valor: ev.target.value || null })
                }
                className={selectCls}
              >
                <option value="">Sem SDR</option>
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </CampoCabeca>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <AlternarVistaDaFicha />
              <BotaoMesclar
                entidade="empresa"
                registro={{ id: e.id, nome: e.nome }}
                ocultar={e.tipo_lead === "consultoria"}
              />
              <Button
                size="sm"
                variant="outline"
                className="h-8"
                title="Cadastrar uma pessoa desta empresa (dá para fazer antes de criar negócio)"
                onClick={() => {
                  setAba("contatos");
                  setCriandoContato(true);
                }}
              >
                <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Contato
              </Button>
              <BotaoNovaTarefa className="h-8" empresa={{ id: e.id, nome: e.nome }} />
              <NovoNegocioButton
                variant="outline"
                className="h-8"
                rotulo="Negócio"
                empresa={{ id: e.id, nome: e.nome, cnpj: e.cnpj }}
              />
              <Button
                size="sm"
                onClick={() => {
                  setAba("atividades");
                  setFiltroAtv("tudo");
                  setTimeout(
                    () =>
                      document
                        .getElementById("registrar-na-empresa")
                        ?.querySelector("textarea")
                        ?.focus(),
                    50,
                  );
                }}
              >
                <PhoneCall className="mr-1.5 h-3.5 w-3.5" /> Registrar contato
              </Button>
            </div>
          </div>
        </header>

        <FaixaArquivado entidade="empresa" id={e.id} />

        <AbasDaFicha
          abas={[
            { id: "resumo", label: "Resumo" },
            {
              id: "contatos",
              label: "Contatos",
              n: quadro.data?.contatos.length ?? d.contatos.length,
            },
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
                  detalhe={`${ganhos.length} venda(s) ganha(s)`}
                  icone={<CircleDollarSign className="h-4 w-4" />}
                />
                <Kpi
                  rotulo="Negócios abertos"
                  valor={String(abertos.length)}
                  detalhe={`${brl(abertos.reduce((s, n) => s + (n.valor ?? 0), 0))} em aberto`}
                  icone={<Handshake className="h-4 w-4" />}
                />
                <Kpi
                  rotulo="Última atividade"
                  valor={dataBr(d.atividades[0]?.quando)}
                  detalhe={
                    d.atividades[0]
                      ? (ROTULO_ATIVIDADE[d.atividades[0].tipo] ?? d.atividades[0].tipo)
                      : "nada ainda"
                  }
                  icone={<MessageCircle className="h-4 w-4" />}
                />
                <Kpi
                  rotulo="Contatos"
                  valor={String(quadro.data?.contatos.length ?? d.contatos.length)}
                  detalhe="pessoas na base"
                  icone={<Users className="h-4 w-4" />}
                />
              </div>
              <ResumoDaConta companyId={companyId} />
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
                {listaAtividades(d.atividades.slice(0, 5))}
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
                    <p className="text-[11px] text-muted-foreground">Dono</p>
                    <SelResponsavel
                      userId={e.owner_user_id}
                      rd={e.owner_original}
                      pessoas={pessoas}
                      vazio="Sem dono"
                      disabled={troca.isPending || salvar.isPending}
                      onChange={(id) => salvar.mutate({ campo: "owner_user_id", valor: id })}
                    />
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">SDR</p>
                    <SelResponsavel
                      userId={e.sdr_user_id}
                      rd={e.sdr_original}
                      pessoas={pessoas}
                      vazio="Sem SDR"
                      disabled={troca.isPending || salvar.isPending}
                      onChange={(id) => salvar.mutate({ campo: "sdr_user_id", valor: id })}
                    />
                  </div>
                </div>
              </CartaoAberto>
              <CartaoAberto titulo="Todos os times">
                <TudoDaEmpresaPanel companyId={companyId} />
              </CartaoAberto>
              <CartaoAberto
                titulo="Sobre a empresa"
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
                  <PropertyRow label="Na base desde">
                    {dataBr(e.created_at_original ?? e.created_at)}
                    {e.created_at_original &&
                    e.created_at_original.slice(0, 10) !== e.created_at.slice(0, 10)
                      ? ` · importada em ${dataBr(e.created_at)}`
                      : ""}
                  </PropertyRow>
                </div>
              </CartaoAberto>
              <CartaoAberto titulo="Ficha cadastral">
                <FichaCadastralCard companyId={companyId} />
              </CartaoAberto>
            </aside>
          </div>
        )}

        {aba === "contatos" && (
          <div className="space-y-4">
            <CartaoAberto
              titulo={`Contatos · ${quadro.data?.contatos.length ?? d.contatos.length} pessoas`}
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={busca}
                    onChange={(ev) => setBusca(ev.target.value)}
                    placeholder="Buscar por nome ou e-mail"
                    className="h-8 w-56 text-[13px]"
                  />
                  {!criandoContato && (
                    <Button size="sm" className="h-8" onClick={() => setCriandoContato(true)}>
                      <UserPlus className="mr-1 h-3.5 w-3.5" /> Novo contato
                    </Button>
                  )}
                </div>
              }
            >
              {criandoContato && (
                <form
                  className="mb-4 grid gap-2 rounded-lg border border-border/70 bg-muted/30 p-3 sm:grid-cols-2"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    if (formContato.nome.trim().length < 2) {
                      toast.error("Informe o nome do contato");
                      return;
                    }
                    criarContato.mutate();
                  }}
                >
                  <Input
                    autoFocus
                    value={formContato.nome}
                    onChange={(ev) => setFormContato({ ...formContato, nome: ev.target.value })}
                    placeholder="Nome *"
                    className="h-9 text-[13px]"
                  />
                  <Input
                    value={formContato.cargo}
                    onChange={(ev) => setFormContato({ ...formContato, cargo: ev.target.value })}
                    placeholder="Cargo"
                    className="h-9 text-[13px]"
                  />
                  <Input
                    type="email"
                    value={formContato.email}
                    onChange={(ev) => setFormContato({ ...formContato, email: ev.target.value })}
                    placeholder="E-mail"
                    className="h-9 text-[13px]"
                  />
                  <Input
                    value={formContato.telefone}
                    onChange={(ev) => setFormContato({ ...formContato, telefone: ev.target.value })}
                    placeholder="Telefone ou WhatsApp"
                    className="h-9 text-[13px]"
                  />
                  <Input
                    value={formContato.linkedin}
                    onChange={(ev) => setFormContato({ ...formContato, linkedin: ev.target.value })}
                    placeholder="LinkedIn (linkedin.com/in/…)"
                    className="h-9 text-[13px] sm:col-span-2"
                  />
                  <div className="flex justify-end gap-2 sm:col-span-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setCriandoContato(false);
                        setFormContato(vazioContato);
                      }}
                    >
                      Cancelar
                    </Button>
                    <Button type="submit" size="sm" disabled={criarContato.isPending}>
                      {criarContato.isPending ? "Salvando…" : "Salvar contato"}
                    </Button>
                  </div>
                </form>
              )}
              {editandoContato && (
                <EditarContatoDialog
                  contato={editandoContato}
                  onClose={() => setEditandoContato(null)}
                  onSalvo={recarregar}
                />
              )}
              {contatos.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">Nenhum contato na base.</p>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Pessoa</th>
                      <th>E-mail · telefone</th>
                      <th>Responsável</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contatos.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <p className="flex items-center gap-1 font-medium">
                            {c.nome || c.email || "Sem nome"}
                            <button
                              type="button"
                              onClick={() => setEditandoContato(c)}
                              title="Editar nome, cargo, e-mail e telefone"
                              aria-label={`Editar contato ${c.nome ?? ""}`}
                              className="grid h-5 w-5 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {c.cargo || "Cargo não informado"}
                          </p>
                          <PapelENotaDoContato
                            key={`${c.id}:${c.papel ?? ""}:${c.notaInternaEm ?? ""}`}
                            contactId={c.id}
                            papel={c.papel}
                            nota={c.notaInterna}
                            notaEm={c.notaInternaEm}
                            notaPorNome={c.notaInternaPor ? nomePessoa(c.notaInternaPor) : null}
                          />
                        </td>
                        <td>
                          {c.email ? (
                            <a href={`mailto:${c.email}`} className="text-primary hover:underline">
                              {c.email}
                            </a>
                          ) : (
                            "—"
                          )}
                          <p className="text-[11px] text-muted-foreground">{c.telefone || "—"}</p>
                        </td>
                        <td>
                          <SelResponsavel
                            userId={c.ownerUserId}
                            rd={c.ownerOriginal}
                            pessoas={pessoas}
                            disabled={troca.isPending}
                            onChange={(id) =>
                              troca.mutate({
                                entidade: "contato",
                                ids: [c.id],
                                campo: "owner_user_id",
                                destino: id,
                              })
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CartaoAberto>
            <CartaoAberto titulo="Como funciona a troca de responsável">
              <NotaRd />
            </CartaoAberto>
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
                  empresa={{ id: e.id, nome: e.nome, cnpj: e.cnpj }}
                />
              </div>
            </div>
            {selecionados.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-[13px]">
                <span>{selecionados.length} selecionado(s)</span>
                <select
                  value={destinoLote}
                  onChange={(ev) => setDestinoLote(ev.target.value)}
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
                  onChange={(ev) => setCampoLote(ev.target.value as typeof campoLote)}
                  className={`${selectCls} w-44`}
                >
                  <option value="owner_user_id">Dono do negócio</option>
                  <option value="executivo_user_id">Executivo</option>
                  <option value="sdr_user_id">SDR</option>
                </select>
                <Button
                  size="sm"
                  disabled={!destinoLote || troca.isPending}
                  onClick={() =>
                    troca.mutate(
                      {
                        entidade: "negocio",
                        ids: selecionados,
                        campo: campoLote,
                        destino: destinoLote,
                      },
                      { onSuccess: () => setSelecionados([]) },
                    )
                  }
                >
                  Transferir
                </Button>
                <Button size="sm" variant="outline" onClick={() => setSelecionados([])}>
                  Cancelar
                </Button>
              </div>
            )}
            {negocios.filter(passa).map((n) => {
              const criado = dataCriacaoDoNegocio(datas(n));
              const fechado = dataFechamentoDoNegocio(datas(n));
              const rd = n.rdOwner ?? n.ownerOriginal;
              return (
                <article key={n.id} className="surface-panel p-4">
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={selecionados.includes(n.id)}
                        onChange={(ev) =>
                          setSelecionados((ids) =>
                            ev.target.checked ? [...ids, n.id] : ids.filter((x) => x !== n.id),
                          )
                        }
                      />
                      <span>
                        <Link
                          to="/negocio/$id"
                          params={{ id: n.id }}
                          className="font-medium text-primary hover:underline"
                        >
                          {n.nome ?? "Negócio"}
                        </Link>
                        <p className="text-[12px] text-muted-foreground">
                          {n.etapa ? `${n.etapa} · ` : ""}
                          criado em {dataBr(criado)}
                          {fechado && n.status !== "open" ? ` · fechado em ${dataBr(fechado)}` : ""}
                          {n.exemplo ? " · exemplo" : ""}
                        </p>
                        {avisoDataImportada(criado, n.createdAt) ? (
                          <p className="text-[11px] text-muted-foreground">
                            {avisoDataImportada(criado, n.createdAt)}
                          </p>
                        ) : null}
                      </span>
                    </label>
                    <div className="text-right">
                      <Badge variant="outline" className="text-[10px]">
                        {n.status === "won" ? "Ganho" : n.status === "lost" ? "Perdido" : "Aberto"}
                      </Badge>
                      <p className="mt-1 font-medium">{brl(n.valor)}</p>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {(
                      [
                        ["owner_user_id", "Dono", n.ownerUserId, "Sem dono"],
                        ["executivo_user_id", "Executivo", n.executivoUserId, "Sem executivo"],
                        ["sdr_user_id", "SDR", n.sdrUserId, "Sem SDR"],
                      ] as const
                    ).map(([campo, rotulo, userId]) => {
                      const r = rotuloDoNegocio(campo, {
                        userId,
                        ownerUserId: n.ownerUserId,
                        ownerNome: n.ownerUserId ? nomePessoa(n.ownerUserId) : null,
                        rd,
                      });
                      return (
                        <div key={campo}>
                          <p className="text-[11px] text-muted-foreground">{rotulo}</p>
                          <SelResponsavel
                            userId={userId}
                            rd={r.rd}
                            pessoas={pessoas}
                            vazio={r.vazio}
                            nota={r.nota}
                            disabled={troca.isPending}
                            onChange={(id) =>
                              troca.mutate({ entidade: "negocio", ids: [n.id], campo, destino: id })
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
            <CartaoAberto titulo="Histórico de trocas">
              <HistoricoTrocas itens={quadro.data?.historico ?? []} nome={(id) => nomePessoa(id)} />
            </CartaoAberto>
            <CartaoAberto titulo={`Leads do SDR (${quadro.data?.leads.length ?? d.leads.length})`}>
              {(quadro.data?.leads ?? []).length === 0 && d.leads.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">Nenhum lead desta empresa.</p>
              ) : (
                <ul className="space-y-2">
                  {(
                    quadro.data?.leads ??
                    d.leads.map((l) => ({
                      id: l.id,
                      nome: l.nome,
                      cargo: l.cargo,
                      assignedTo: l.assignedTo,
                      rdOwner: l.rdOwner,
                      etapa: null as string | null,
                    }))
                  ).map((l) => (
                    <li
                      key={l.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-[13px]"
                    >
                      <div>
                        <Link
                          to="/lead/$id"
                          params={{ id: l.id }}
                          className="font-medium text-primary hover:underline"
                        >
                          {l.nome ?? "Lead"}
                        </Link>
                        <p className="text-[11px] text-muted-foreground">
                          {[l.cargo, "etapa" in l ? (l as { etapa?: string | null }).etapa : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      {"assignedTo" in l ? (
                        <SelResponsavel
                          userId={l.assignedTo}
                          rd={l.rdOwner}
                          pessoas={pessoas}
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
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CartaoAberto>
          </div>
        )}

        {aba === "atividades" && (
          <div className="surface-panel space-y-4 p-4">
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
            <p className="text-[12px] text-muted-foreground">
              Datas de negócios vindos do RD mostram o dia original no RD. A data de importação
              aparece só quando é outro dia.
            </p>
            {(filtroAtv === "tudo" || filtroAtv === "notas") && registrarBloco}
            {filtroAtv === "whatsapp" && <ConversasWhatsappDaEmpresa companyId={companyId} />}
            {filtroAtv === "reunioes" && (
              <div className="space-y-4">
                <ReunioesAnalisadas companyId={companyId} />
                {listaAtividades(d.atividades.filter((a) => a.tipo === "reuniao"))}
              </div>
            )}
            {(filtroAtv === "tudo" || filtroAtv === "emails" || filtroAtv === "notas") &&
              listaAtividades(filtroAtv === "tudo" ? d.atividades : atividadesFiltradas)}
            {filtroAtv === "negocios" && (
              <ul className="space-y-3">
                {marcos
                  .slice()
                  .sort((a, b) => b.quando.localeCompare(a.quando))
                  .map((m) => (
                    <li key={m.id} className="border-b pb-2 text-[13px]">
                      <div className="flex justify-between gap-3">
                        <p className="font-medium">{m.titulo}</p>
                        <span className="text-[12px] text-muted-foreground">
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
                detalhe="ganhos, sem arquivado e sem exemplo"
              />
              <Kpi rotulo="Vendas" valor={String(ganhos.length)} />
              <Kpi
                rotulo="Ticket médio"
                valor={ganhos.length ? formatarValorContrato(totalVendido / ganhos.length) : "—"}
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
            <CartaoAberto titulo="Negócios ganhos">
              {ganhos.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">Nenhum negócio ganho.</p>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Fechado em</th>
                      <th>Negócio</th>
                      <th className="text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ganhos.map((n) => {
                      const fechado =
                        dataFechamentoDoNegocio(datas(n)) ?? dataCriacaoDoNegocio(datas(n));
                      return (
                        <tr key={n.id}>
                          <td>{dataBr(fechado)}</td>
                          <td>
                            <Link
                              to="/negocio/$id"
                              params={{ id: n.id }}
                              className="text-primary hover:underline"
                            >
                              {n.nome}
                            </Link>
                          </td>
                          <td className="text-right">{brl(n.valor)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2} className="text-right text-[12px]">
                        Total vendido
                      </td>
                      <td className="text-right font-semibold">
                        {formatarValorContrato(totalVendido)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </CartaoAberto>
            <p className="rounded-lg border border-dashed p-3 text-[12px] text-muted-foreground">
              Faturamento chega depois. Esta lista é dos negócios ganhos no RD e o total é o mesmo
              de “valor total já vendido”.
            </p>
          </div>
        )}

        {aba === "cs" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <CartaoAberto titulo="Customer Success">
              <div className="flex items-start gap-2 text-[13px] text-muted-foreground">
                <LifeBuoy className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  Ainda não é cliente. Saúde, sinaleira, contrato, tarefas e analistas do CS
                  aparecem aqui quando a empresa virar cliente.
                </p>
              </div>
            </CartaoAberto>
            <PoliticaFaturamentoCard companyId={companyId} />
          </div>
        )}

        <TransferirTudoDialog
          aberto={transferirAberto}
          onOpenChange={setTransferirAberto}
          pessoas={pessoas}
          alvos={alvos}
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
