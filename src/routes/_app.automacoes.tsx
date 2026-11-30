import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Bot,
  Briefcase,
  Clock,
  Filter,
  GitBranch,
  History,
  LayoutTemplate,
  LifeBuoy,
  Link2,
  ListChecks,
  Mail,
  MessageCircle,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  Workflow,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ConteudoDoEmail,
  PreviaDoEmail,
  type EmailConteudo,
} from "@/components/email-marketing/editor-de-email";
import {
  excluirAutomacao,
  execucoesDaAutomacao,
  listarAutomacoes,
  montarAutomacaoComIa,
  contarPublico,
  mudarEstadoAutomacao,
  rodarAutomacoesAgora,
  salvarAutomacao,
  type CatalogoAutomacoes,
} from "@/lib/automacoes.functions";
import {
  CAMPOS,
  CAMPOS_EDITAVEIS,
  CAMPO_DATA,
  CENARIOS,
  DESTINOS,
  ENTIDADES,
  GATILHOS,
  NOME_DESTINO,
  NOME_ENTIDADE,
  NOME_OPERADOR,
  OPERADORES_POR_TIPO,
  PASSOS,
  TIPOS_GATILHO,
  TIPOS_PASSO,
  VARIAVEIS,
  comIds,
  listaNoCaminho,
  mudarLista,
  problemasDaAutomacao,
  resumoDoGatilho,
  todosOsPassos,
  type Automacao,
  type CaminhoDaLista,
  type Condicao,
  type CondicaoDoRamo,
  type PassoSe,
  type Entidade,
  type Passo,
  type TipoPasso,
} from "@/lib/automacoes/modelo";

export const Route = createFileRoute("/_app/automacoes")({
  component: AutomacoesPage,
  head: () => ({ meta: [{ title: "Automações | Grou Compass" }] }),
});

const SELECT = "h-8 w-full rounded-md border bg-background px-2 text-[13px]";
type Estado = "desligada" | "teste" | "ligada";
type Linha = Automacao & {
  id: string;
  estado: Estado;
  cenario: string | null;
  criada_com_ia: boolean;
  stats: { semana: number; erros: number; emAndamento: number; testes: number };
};

const AUTOMACAO_VAZIA: Automacao = {
  nome: "",
  descricao: "",
  gatilho: { tipo: "criado", entidade: "negocio" },
  condicoes: [],
  passos: [{ tipo: "notificar", para: "responsavel", titulo: "" }],
  limite_diario: 100,
};

const EXEMPLOS_IA = [
  "Quando um negócio do funil de Novos Negócios ficar 10 dias sem atividade, criar tarefa para o executivo e me avisar.",
  "45 dias antes da renovação do cliente, abrir negócio de renovação e mandar e-mail para o contato perguntando como está o uso do PDA.",
  "Quando um lead de consultoria entrar, mandar e-mail de boas-vindas assinado pela SDR e, 3 dias depois, lembrar a SDR do follow-up.",
  "Quando um ticket urgente for aberto, avisar a gestão e o CS da conta.",
];

function AutomacoesPage() {
  const qc = useQueryClient();
  const listarFn = useServerFn(listarAutomacoes);
  const estadoFn = useServerFn(mudarEstadoAutomacao);
  const excluirFn = useServerFn(excluirAutomacao);
  const rodarFn = useServerFn(rodarAutomacoesAgora);
  const { data, isLoading, error } = useQuery({
    queryKey: ["automacoes"],
    queryFn: () => listarFn(),
  });
  const [editando, setEditando] = useState<{
    id?: string;
    automacao: Automacao;
    cenario?: string;
    criadaComIa?: boolean;
    explicacao?: string;
  } | null>(null);
  const [iaAberta, setIaAberta] = useState(false);
  const [cenariosAbertos, setCenariosAbertos] = useState(false);
  const [historico, setHistorico] = useState<Linha | null>(null);

  const recarregar = () => qc.invalidateQueries({ queryKey: ["automacoes"] });
  const mudarEstado = useMutation({
    mutationFn: (v: { id: string; estado: Estado }) => estadoFn({ data: v }),
    onSuccess: (_r, v) => {
      toast.success(
        v.estado === "ligada"
          ? "Automação ligada: vale para o que acontecer daqui em diante"
          : v.estado === "teste"
            ? "Em teste: registra o que faria, sem fazer"
            : "Automação desligada",
      );
      recarregar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  const excluir = useMutation({
    mutationFn: (id: string) => excluirFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Automação excluída");
      recarregar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  const rodar = useMutation({
    mutationFn: () => rodarFn(),
    onSuccess: (r) => {
      toast.success(`Rodou: ${r.entraram} entrada(s) nova(s), ${r.executadas} execução(ões)`);
      recarregar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  if (error)
    return (
      <p className="p-6 text-sm text-destructive">
        {error instanceof Error ? error.message : "Erro ao carregar"}
      </p>
    );

  const lista = (data?.automacoes ?? []) as unknown as Linha[];
  const cat = data?.catalogo;

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 lg:p-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            <Workflow className="h-5 w-5 text-muted-foreground" /> Automações
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] text-muted-foreground">
            “Quando acontecer X, se Y, faça Z”, para todos os times: tarefas, avisos, e-mails,
            WhatsApp, negócios e tickets. Só a gestão cria e liga. Toda automação nasce desligada:
            teste primeiro (registra o que faria, sem fazer), depois ligue.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setCenariosAbertos(true)}>
            <LayoutTemplate className="mr-1 h-3.5 w-3.5" /> Cenários prontos
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setEditando({ automacao: AUTOMACAO_VAZIA })}
          >
            <Plus className="mr-1 h-3.5 w-3.5" /> Nova
          </Button>
          <Button size="sm" onClick={() => setIaAberta(true)}>
            <Sparkles className="mr-1 h-3.5 w-3.5" /> Criar com IA
          </Button>
        </div>
      </header>

      {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}

      {data && lista.length === 0 && (
        <div className="rounded-lg border border-dashed p-8 text-center text-[13px] text-muted-foreground">
          Nenhuma automação ainda. Comece por um cenário pronto ou descreva para a IA o que você
          quer.
        </div>
      )}

      <div className="space-y-3">
        {lista.map((a) => (
          <div key={a.id} className="surface-panel flex flex-wrap items-start gap-4 p-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[14px] font-semibold">{a.nome}</p>
                {a.criada_com_ia && (
                  <Badge variant="outline" className="gap-1 text-[10px]">
                    <Bot className="h-3 w-3" /> IA
                  </Badge>
                )}
                {a.cenario && (
                  <Badge variant="outline" className="text-[10px]">
                    cenário
                  </Badge>
                )}
              </div>
              <p className="text-[12px] text-muted-foreground">
                <b>Quando:</b> {resumoDoGatilho(a.gatilho, (id) => nomeDaEtapa(cat, id))}
                {a.condicoes.length > 0 && ` · ${a.condicoes.length} condição(ões)`}
                {" · "}
                <b>Faz:</b> {resumoDosPassos(a.passos)}
              </p>
              {a.descricao && <p className="text-[12px] text-muted-foreground">{a.descricao}</p>}
              <p className="text-[11px] text-muted-foreground">
                7 dias: {a.stats.semana} entrada(s)
                {a.stats.emAndamento > 0 && ` · ${a.stats.emAndamento} esperando`}
                {a.stats.erros > 0 && (
                  <span className="text-destructive"> · {a.stats.erros} com erro</span>
                )}
                {a.stats.testes > 0 && ` · ${a.stats.testes} em teste`} · limite {a.limite_diario}
                /dia
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="flex rounded-md border p-0.5 text-[12px]">
                {(["desligada", "teste", "ligada"] as Estado[]).map((e) => (
                  <button
                    key={e}
                    type="button"
                    disabled={mudarEstado.isPending}
                    onClick={() => {
                      if (e === a.estado) return;
                      if (
                        e === "ligada" &&
                        !confirm(
                          `Ligar "${a.nome}"? A partir de agora ela faz de verdade o que está configurado (até ${a.limite_diario} registros por dia).`,
                        )
                      )
                        return;
                      mudarEstado.mutate({ id: a.id, estado: e });
                    }}
                    className={`rounded px-2.5 py-1 capitalize ${
                      a.estado === e
                        ? e === "ligada"
                          ? "bg-emerald-600 text-white"
                          : e === "teste"
                            ? "bg-amber-500 text-white"
                            : "bg-muted text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {e}
                  </button>
                ))}
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setHistorico(a)}>
                  <History className="mr-1 h-3.5 w-3.5" /> Histórico
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setEditando({
                      id: a.id,
                      automacao: {
                        nome: a.nome,
                        descricao: a.descricao,
                        gatilho: a.gatilho,
                        condicoes: a.condicoes,
                        passos: a.passos,
                        limite_diario: a.limite_diario,
                      },
                    })
                  }
                >
                  <Pencil className="mr-1 h-3.5 w-3.5" /> Editar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={excluir.isPending}
                  onClick={() =>
                    confirm(`Excluir "${a.nome}" e o histórico dela?`) && excluir.mutate(a.id)
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {lista.some((a) => a.estado !== "desligada") && (
        <div className="flex items-center justify-end gap-2 text-[12px] text-muted-foreground">
          O Compass roda as automações a cada 5 minutos.
          <Button
            size="sm"
            variant="outline"
            disabled={rodar.isPending}
            onClick={() => rodar.mutate()}
          >
            <Play className="mr-1 h-3.5 w-3.5" /> {rodar.isPending ? "Rodando…" : "Rodar agora"}
          </Button>
        </div>
      )}

      {cenariosAbertos && (
        <Dialog open onOpenChange={setCenariosAbertos}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[760px]">
            <DialogHeader>
              <DialogTitle>Cenários prontos</DialogTitle>
              <DialogDescription>
                Escolha um, ajuste o que quiser e salve. Ele nasce desligado.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2 sm:grid-cols-2">
              {CENARIOS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCenariosAbertos(false);
                    setEditando({ automacao: structuredClone(c.automacao), cenario: c.id });
                  }}
                  className="rounded-lg border p-3 text-left transition-colors hover:bg-muted/50"
                >
                  <p className="text-[13px] font-semibold">{c.titulo}</p>
                  <p className="text-[11px] text-primary">{c.para}</p>
                  <p className="mt-1 text-[12px] text-muted-foreground">{c.automacao.descricao}</p>
                </button>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {iaAberta && (
        <CriarComIa
          onClose={() => setIaAberta(false)}
          onPronto={(r) => {
            setIaAberta(false);
            setEditando({ automacao: r.automacao, criadaComIa: true, explicacao: r.explicacao });
          }}
        />
      )}

      {editando && cat && (
        <Editor
          inicial={editando}
          catalogo={cat}
          onClose={() => setEditando(null)}
          onSalvo={() => {
            setEditando(null);
            recarregar();
          }}
        />
      )}

      {historico && <Historico automacao={historico} onClose={() => setHistorico(null)} />}
    </div>
  );
}

function nomeDaEtapa(cat: CatalogoAutomacoes | undefined, id: string) {
  return (
    cat?.etapasNegocio.find((e) => e.id === id)?.nome ??
    cat?.etapasLead.find((e) => e.id === id)?.nome ??
    id
  );
}

/* ------------------------------- IA -------------------------------- */

function CriarComIa({
  onClose,
  onPronto,
}: {
  onClose: () => void;
  onPronto: (r: { automacao: Automacao; explicacao: string }) => void;
}) {
  const fn = useServerFn(montarAutomacaoComIa);
  const [pedido, setPedido] = useState("");
  const montar = useMutation({
    mutationFn: () => fn({ data: { pedido } }),
    onSuccess: (r) => onPronto(r),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" /> Criar automação com IA
          </DialogTitle>
          <DialogDescription>
            Descreva com suas palavras: quando deve disparar, para quem e o que fazer. A IA monta,
            você revisa e salva (nasce desligada).
          </DialogDescription>
        </DialogHeader>
        <Textarea
          rows={5}
          value={pedido}
          onChange={(e) => setPedido(e.target.value)}
          placeholder="Ex.: quando um negócio for ganho, avisar o CS, esperar 3 dias e criar a tarefa de kickoff…"
        />
        <div className="space-y-1">
          <p className="text-[11px] text-muted-foreground">Exemplos:</p>
          {EXEMPLOS_IA.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => setPedido(e)}
              className="block w-full rounded-md border px-2 py-1 text-left text-[12px] text-muted-foreground hover:bg-muted/50"
            >
              {e}
            </button>
          ))}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={montar.isPending || pedido.trim().length < 8}
            onClick={() => montar.mutate()}
          >
            {montar.isPending ? "Montando…" : "Montar automação"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------ Editor ------------------------------ */

function passoVazio(tipo: TipoPasso, todos: Passo[] = []): Passo {
  switch (tipo) {
    case "esperar":
      return { tipo, dias: 1, horas: 0 };
    case "notificar":
      return { tipo, para: "responsavel", titulo: "" };
    case "criar_tarefa":
      return { tipo, para: "responsavel", titulo: "", prazo_dias: 1 };
    case "enviar_email":
      return { tipo, para: "contato", remetente: "responsavel", assunto: "", corpo: "" };
    case "enviar_whatsapp":
      return { tipo, template_id: "" };
    case "mudar_campo":
      return { tipo, campo: "", valor: "" };
    case "adicionar_tag":
      return { tipo, tag: "" };
    case "criar_negocio":
      return { tipo, nome: "", para: "executivo" };
    case "abrir_ticket":
      return { tipo, titulo: "", prioridade: "normal" };
    case "webhook":
      return { tipo, url: "https://" };
    case "se": {
      const email = [...todosOsPassos(todos)].reverse().find((x) => x.tipo === "enviar_email");
      return {
        tipo,
        condicao: { tipo: "abriu_email", passo: email?.id ?? "" },
        entao: [],
        senao: [],
      };
    }
  }
}

/** Nome curto de um e-mail do fluxo, para o "se abriu / clicou". */
function nomeDoEmail(todos: Passo[], id: string) {
  const p = todos.find((x) => x.id === id);
  if (!p || p.tipo !== "enviar_email") return "e-mail não encontrado";
  return p.assunto ? `“${p.assunto}”` : "e-mail sem assunto";
}

function resumoDoPasso(p: Passo, cat: CatalogoAutomacoes, todos: Passo[]): string {
  const quem = (para: string) =>
    para === "contato"
      ? "contato"
      : (NOME_DESTINO[para as keyof typeof NOME_DESTINO] ??
        cat.pessoas.find((x) => x.id === para)?.nome ??
        para);
  switch (p.tipo) {
    case "esperar":
      return (
        [p.dias ? `${p.dias} dia(s)` : "", p.horas ? `${p.horas}h` : ""]
          .filter(Boolean)
          .join(" e ") || "sem espera"
      );
    case "notificar":
      return `${quem(p.para)}: ${p.titulo || "sem título"}`;
    case "criar_tarefa":
      return `${quem(p.para)}: ${p.titulo || "sem título"} (${p.prazo_dias}d)`;
    case "enviar_email":
      return `${quem(p.para)}: ${p.assunto || "sem assunto"}`;
    case "enviar_whatsapp":
      return cat.templates.find((t) => t.id === p.template_id)?.nome ?? "escolha o template";
    case "mudar_campo":
      return p.campo ? `${p.campo} = ${p.valor}` : "escolha o campo";
    case "adicionar_tag":
      return p.tag || "sem tag";
    case "criar_negocio":
      return p.nome || "sem nome";
    case "abrir_ticket":
      return `${p.titulo || "sem título"} (${p.prioridade})`;
    case "webhook":
      return p.url;
    case "se":
      return p.condicao.tipo === "campos"
        ? `${p.condicao.condicoes.length} condição(ões) nos campos`
        : `${p.condicao.tipo === "abriu_email" ? "Abriu" : "Clicou em"} ${nomeDoEmail(todos, p.condicao.passo)}?`;
  }
}

/** "E-mail → Esperar → Se (sim: Aviso / não: E-mail)", para a lista de automações. */
function resumoDosPassos(ps: Passo[]): string {
  return ps
    .map((p) =>
      p.tipo === "se"
        ? `Se (sim: ${resumoDosPassos(p.entao) || "segue"} / não: ${resumoDosPassos(p.senao) || "segue"})`
        : PASSOS[p.tipo].nome,
    )
    .join(" → ");
}

const ICONE_DO_PASSO: Record<TipoPasso, typeof Bell> = {
  esperar: Clock,
  notificar: Bell,
  criar_tarefa: ListChecks,
  enviar_email: Mail,
  enviar_whatsapp: MessageCircle,
  mudar_campo: Pencil,
  adicionar_tag: Tag,
  criar_negocio: Briefcase,
  abrir_ticket: LifeBuoy,
  webhook: Link2,
  se: GitBranch,
};

type Selecao =
  | { k: "gatilho" }
  | { k: "condicoes" }
  | { k: "passo"; lista: CaminhoDaLista; i: number };

function Editor({
  inicial,
  catalogo,
  onClose,
  onSalvo,
}: {
  inicial: {
    id?: string;
    automacao: Automacao;
    cenario?: string;
    criadaComIa?: boolean;
    explicacao?: string;
  };
  catalogo: CatalogoAutomacoes;
  onClose: () => void;
  onSalvo: () => void;
}) {
  const salvarFn = useServerFn(salvarAutomacao);
  const iaFn = useServerFn(montarAutomacaoComIa);
  const [a, setA] = useState<Automacao>(() => ({
    ...inicial.automacao,
    passos: comIds(inicial.automacao.passos),
  }));
  const [sel, setSel] = useState<Selecao>({ k: "gatilho" });
  const [explicacao, setExplicacao] = useState(inicial.explicacao ?? "");
  const [ajuste, setAjuste] = useState("");
  const ent = a.gatilho.entidade;
  const todos = useMemo(() => todosOsPassos(a.passos), [a.passos]);
  const problemas = useMemo(
    () =>
      a.nome.trim().length >= 3 ? problemasDaAutomacao(a) : ["Dê um nome (3 letras ou mais)."],
    [a],
  );
  const salvar = useMutation({
    mutationFn: () =>
      salvarFn({
        data: {
          id: inicial.id,
          automacao: a,
          cenario: inicial.cenario,
          criadaComIa: inicial.criadaComIa,
        },
      }),
    onSuccess: () => {
      toast.success(
        inicial.id ? "Automação salva" : "Automação criada (desligada). Teste antes de ligar.",
      );
      onSalvo();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  const ajustar = useMutation({
    mutationFn: () => iaFn({ data: { pedido: ajuste, atual: a } }),
    onSuccess: (r) => {
      setA({ ...r.automacao, passos: comIds(r.automacao.passos) });
      setExplicacao(r.explicacao);
      setAjuste("");
      setSel({ k: "gatilho" });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  /* Mudanças na árvore de passos: sempre numa lista (raiz ou ramo). */
  const mudar = (lista: CaminhoDaLista, fn: (l: Passo[]) => Passo[]) =>
    setA((x) => ({ ...x, passos: comIds(mudarLista(x.passos, lista, fn)) }));
  const inserir = (lista: CaminhoDaLista, i: number, tipo: TipoPasso) => {
    mudar(lista, (l) => [...l.slice(0, i), passoVazio(tipo, a.passos), ...l.slice(i)]);
    setSel({ k: "passo", lista, i });
  };
  const passoSel = sel.k === "passo" ? (listaNoCaminho(a.passos, sel.lista)[sel.i] ?? null) : null;

  const etapasDaEntidade =
    ent === "lead"
      ? catalogo.etapasLead.map((e) => ({ id: e.id, nome: e.nome }))
      : catalogo.etapasNegocio.map((e) => ({
          id: e.id,
          nome: `${e.nome} · ${catalogo.funis.find((f) => f.id === e.funil)?.nome ?? ""}`,
        }));

  const tiposDisponiveis = TIPOS_PASSO.filter((t) => PASSOS[t].entidades.includes(ent));

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-[1180px]">
        <DialogHeader>
          <DialogTitle>{inicial.id ? "Editar automação" : "Nova automação"}</DialogTitle>
          <DialogDescription>
            Clique num bloco para editar. Use o + entre os blocos para incluir um passo ou um “Se…”
            que divide o fluxo em sim e não.
          </DialogDescription>
        </DialogHeader>

        {explicacao && (
          <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-[12px]">
            <p className="mb-1 flex items-center gap-1 font-medium">
              <Bot className="h-3.5 w-3.5" /> O que a IA montou
            </p>
            {explicacao}
          </div>
        )}

        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_150px]">
          <Input
            value={a.nome}
            onChange={(e) => setA({ ...a, nome: e.target.value })}
            placeholder="Nome da automação"
          />
          <Input
            value={a.descricao ?? ""}
            onChange={(e) => setA({ ...a, descricao: e.target.value })}
            placeholder="Para que serve (opcional)"
          />
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Input
              type="number"
              min={1}
              max={5000}
              className="w-20"
              value={a.limite_diario}
              onChange={(e) =>
                setA({ ...a, limite_diario: Math.max(1, Number(e.target.value) || 1) })
              }
              title="Máximo de registros por dia"
            />
            por dia
          </div>
        </div>

        <div className="grid gap-3 lg:grid-cols-[1fr_400px]">
          {/* Diagrama */}
          <div
            className="min-h-[420px] overflow-auto rounded-lg border p-4"
            style={{
              backgroundImage: "radial-gradient(circle, hsl(var(--border)) 1px, transparent 1px)",
              backgroundSize: "16px 16px",
            }}
          >
            <div className="mx-auto flex w-max min-w-full flex-col items-center">
              <NoDoDiagrama
                icone={Zap}
                cor="primary"
                titulo="Quando"
                texto={resumoDoGatilho(a.gatilho, (id) => nomeDaEtapa(catalogo, id))}
                ativo={sel.k === "gatilho"}
                onClick={() => setSel({ k: "gatilho" })}
              />
              <Ligacao />
              <NoDoDiagrama
                icone={Filter}
                titulo={a.gatilho.tipo === "publico" ? "Filtro do público" : "Só se"}
                texto={
                  a.condicoes.length
                    ? `${a.condicoes.length} filtro(s), todos valem`
                    : a.gatilho.tipo === "publico"
                      ? "Defina quem entra"
                      : "Sem condição: vale para todos"
                }
                ativo={sel.k === "condicoes"}
                onClick={() => setSel({ k: "condicoes" })}
              />
              <FluxoDePassos
                passos={a.passos}
                lista={[]}
                todos={todos}
                catalogo={catalogo}
                tipos={tiposDisponiveis}
                sel={sel}
                onSel={setSel}
                onInserir={inserir}
              />
              <div className="mt-1 rounded-full border bg-background px-3 py-1 text-[11px] text-muted-foreground">
                Fim
              </div>
            </div>
          </div>

          {/* Painel do bloco escolhido */}
          <div className="space-y-3 rounded-lg border bg-muted/10 p-3">
            {sel.k === "gatilho" && (
              <section className="space-y-2">
                <p className="text-[12px] font-semibold">Quando</p>
                <div className="grid gap-2">
                  <select
                    className={SELECT}
                    value={ent}
                    onChange={(e) => {
                      const nova = e.target.value as Entidade;
                      const tipo = GATILHOS[a.gatilho.tipo].entidades.includes(nova)
                        ? a.gatilho.tipo
                        : "criado";
                      setA({ ...a, gatilho: { tipo, entidade: nova }, condicoes: [] });
                    }}
                  >
                    {ENTIDADES.map((e) => (
                      <option key={e} value={e}>
                        {NOME_ENTIDADE[e]}
                      </option>
                    ))}
                  </select>
                  <select
                    className={SELECT}
                    value={a.gatilho.tipo}
                    onChange={(e) =>
                      setA({
                        ...a,
                        gatilho: {
                          tipo: e.target.value as Automacao["gatilho"]["tipo"],
                          entidade: ent,
                        },
                      })
                    }
                  >
                    {TIPOS_GATILHO.filter((t) => GATILHOS[t].entidades.includes(ent)).map((t) => (
                      <option key={t} value={t}>
                        {GATILHOS[t].nome}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {GATILHOS[a.gatilho.tipo].ajuda}
                </p>
                {a.gatilho.tipo === "publico" && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[12px]"
                    onClick={() => setSel({ k: "condicoes" })}
                  >
                    <Filter className="mr-1 h-3 w-3" /> Definir quem entra
                  </Button>
                )}
                {(a.gatilho.tipo === "data" || a.gatilho.tipo === "sem_atividade") && (
                  <div className="flex items-center gap-2 text-[12px]">
                    <Input
                      type="number"
                      min={0}
                      className="h-8 w-24"
                      value={a.gatilho.dias ?? ""}
                      onChange={(e) =>
                        setA({ ...a, gatilho: { ...a.gatilho, dias: Number(e.target.value) } })
                      }
                    />
                    {a.gatilho.tipo === "data"
                      ? `dias antes de: ${CAMPO_DATA[ent]?.nome ?? "—"}`
                      : "dias sem atividade"}
                  </div>
                )}
                {(a.gatilho.tipo === "email_aberto" || a.gatilho.tipo === "email_clicado") && (
                  <div className="space-y-1.5">
                    <select
                      className={SELECT}
                      value={
                        a.gatilho.campanha_id
                          ? `c:${a.gatilho.campanha_id}`
                          : a.gatilho.automacao_id
                            ? `a:${a.gatilho.automacao_id}`
                            : ""
                      }
                      onChange={(e) => {
                        const v = e.target.value;
                        setA({
                          ...a,
                          gatilho: {
                            tipo: a.gatilho.tipo,
                            entidade: ent,
                            campanha_id: v.startsWith("c:") ? v.slice(2) : undefined,
                            automacao_id: v.startsWith("a:") ? v.slice(2) : undefined,
                          },
                        });
                      }}
                    >
                      <option value="">Qualquer e-mail (campanha ou automação)</option>
                      <optgroup label="Campanha de e-mail marketing">
                        {catalogo.campanhas.map((c) => (
                          <option key={c.id} value={`c:${c.id}`}>
                            {c.nome}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="E-mail de outra automação">
                        {catalogo.automacoes
                          .filter((x) => x.id !== inicial.id)
                          .map((x) => (
                            <option key={x.id} value={`a:${x.id}`}>
                              {x.nome}
                            </option>
                          ))}
                      </optgroup>
                    </select>
                    <p className="text-[11px] text-muted-foreground">
                      Vale a primeira abertura (ou o primeiro clique) de cada envio. Abertura
                      depende das imagens do leitor; clique é mais confiável.
                      {ent !== "lead" &&
                        " Campanhas de e-mail marketing só chegam a leads; para negócio e cliente, use e-mails de automação."}
                    </p>
                  </div>
                )}
                {a.gatilho.tipo === "etapa" && (
                  <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-md border bg-background p-2">
                    {etapasDaEntidade.map((e) => {
                      const marcada = a.gatilho.etapas?.includes(e.id) ?? false;
                      return (
                        <label key={e.id} className="flex items-center gap-2 text-[12px]">
                          <input
                            type="checkbox"
                            checked={marcada}
                            onChange={() => {
                              const atuais = a.gatilho.etapas ?? [];
                              setA({
                                ...a,
                                gatilho: {
                                  ...a.gatilho,
                                  etapas: marcada
                                    ? atuais.filter((x) => x !== e.id)
                                    : [...atuais, e.id],
                                },
                              });
                            }}
                          />
                          {e.nome}
                        </label>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {sel.k === "condicoes" && (
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[12px] font-semibold">
                    {a.gatilho.tipo === "publico"
                      ? "Quem entra (todos valem)"
                      : "Só se (todas valem)"}
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-[12px]"
                    onClick={() =>
                      setA({
                        ...a,
                        condicoes: [
                          ...a.condicoes,
                          { campo: CAMPOS[ent][0].campo, op: "igual", valor: "" },
                        ],
                      })
                    }
                  >
                    <Plus className="mr-1 h-3 w-3" /> Filtro
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {a.gatilho.tipo === "publico"
                    ? "Use qualquer campo do lead, da empresa, do negócio, de e-mail, de WhatsApp e de formulários, com períodos. Ex.: negócios com Situação = Ganho e Fechado em entre 01/10 e 31/10."
                    : "Filtro na entrada: campos do registro, da empresa, de e-mail, de WhatsApp e de formulários, com períodos. Para dividir o caminho depois, use um bloco “Se…”."}
                </p>
                {a.gatilho.tipo === "publico" && <ContagemDoPublico a={a} />}
                {a.condicoes.length === 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    Sem condição: vale para todos.
                  </p>
                )}
                {a.condicoes.map((c, i) => (
                  <LinhaCondicao
                    key={i}
                    c={c}
                    entidade={ent}
                    catalogo={catalogo}
                    onChange={(n) =>
                      setA({ ...a, condicoes: a.condicoes.map((x, j) => (j === i ? n : x)) })
                    }
                    onRemove={() =>
                      setA({ ...a, condicoes: a.condicoes.filter((_x, j) => j !== i) })
                    }
                  />
                ))}
              </section>
            )}

            {sel.k === "passo" && passoSel && (
              <section className="space-y-2">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-semibold">{PASSOS[passoSel.tipo].nome}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {PASSOS[passoSel.tipo].ajuda}
                    </p>
                  </div>
                  <div className="flex gap-0.5">
                    <button
                      type="button"
                      title="Subir"
                      disabled={sel.i === 0}
                      onClick={() => {
                        mudar(sel.lista, (l) => trocar(l, sel.i, sel.i - 1));
                        setSel({ ...sel, i: sel.i - 1 });
                      }}
                      className="p-1 disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Descer"
                      disabled={sel.i >= listaNoCaminho(a.passos, sel.lista).length - 1}
                      onClick={() => {
                        mudar(sel.lista, (l) => trocar(l, sel.i, sel.i + 1));
                        setSel({ ...sel, i: sel.i + 1 });
                      }}
                      className="p-1 disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title={passoSel.tipo === "se" ? "Excluir o “Se” e os dois ramos" : "Excluir"}
                      onClick={() => {
                        mudar(sel.lista, (l) => l.filter((_x, j) => j !== sel.i));
                        setSel({ k: "gatilho" });
                      }}
                      className="p-1 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {passoSel.tipo === "se" ? (
                  <CamposDoSe
                    p={passoSel}
                    entidade={ent}
                    catalogo={catalogo}
                    todos={todos}
                    onChange={(n) =>
                      mudar(sel.lista, (l) => l.map((x, j) => (j === sel.i ? n : x)))
                    }
                  />
                ) : (
                  <CamposDoPasso
                    p={passoSel}
                    entidade={ent}
                    catalogo={catalogo}
                    onChange={(n) =>
                      mudar(sel.lista, (l) => l.map((x, j) => (j === sel.i ? n : x)))
                    }
                  />
                )}
                {passoSel.tipo !== "esperar" && passoSel.tipo !== "se" && (
                  <p className="text-[10px] text-muted-foreground">
                    Variáveis: {VARIAVEIS.map((v) => `{{${v.chave}}}`).join(" ")}
                  </p>
                )}
              </section>
            )}
          </div>
        </div>

        {/* Ajuste com IA */}
        <section className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-2">
          <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
          <Input
            className="h-8 min-w-[240px] flex-1 text-[12px]"
            value={ajuste}
            onChange={(e) => setAjuste(e.target.value)}
            placeholder="Pedir ajuste à IA: “se não abrir em 3 dias, mande outro e-mail e avise a SDR”"
          />
          <Button
            size="sm"
            variant="outline"
            disabled={ajustar.isPending || ajuste.trim().length < 8}
            onClick={() => ajustar.mutate()}
          >
            {ajustar.isPending ? "Ajustando…" : "Ajustar"}
          </Button>
        </section>

        {problemas.length > 0 && (
          <ul className="space-y-0.5 text-[12px] text-amber-700 dark:text-amber-400">
            {problemas.map((p) => (
              <li key={p}>• {p}</li>
            ))}
          </ul>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={salvar.isPending || problemas.length > 0}
            onClick={() => salvar.mutate()}
          >
            {salvar.isPending ? "Salvando…" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function trocar<T>(l: T[], i: number, j: number): T[] {
  if (j < 0 || j >= l.length) return l;
  const c = [...l];
  [c[i], c[j]] = [c[j], c[i]];
  return c;
}

/* ----------------------------- Diagrama ----------------------------- */

function Ligacao({ curta }: { curta?: boolean }) {
  return <div className={`w-px bg-border ${curta ? "h-2" : "h-4"}`} />;
}

function NoDoDiagrama({
  icone: Icone,
  titulo,
  texto,
  ativo,
  cor,
  onClick,
}: {
  icone: typeof Bell;
  titulo: string;
  texto: string;
  ativo: boolean;
  cor?: "primary" | "ramo";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-[250px] items-start gap-2 rounded-lg border bg-background p-2.5 text-left shadow-sm transition hover:border-primary/50 ${
        ativo ? "border-primary ring-2 ring-primary/30" : ""
      } ${cor === "ramo" ? "border-amber-400/70 bg-amber-50 dark:bg-amber-950/30" : ""}`}
    >
      <span
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
          cor === "primary"
            ? "bg-primary text-primary-foreground"
            : cor === "ramo"
              ? "bg-amber-500 text-white"
              : "bg-muted text-foreground"
        }`}
      >
        <Icone className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0">
        <span className="block text-[12px] font-semibold">{titulo}</span>
        <span className="line-clamp-2 block text-[11px] text-muted-foreground">{texto}</span>
      </span>
    </button>
  );
}

function BotaoInserir({
  tipos,
  onEscolher,
}: {
  tipos: readonly TipoPasso[];
  onEscolher: (t: TipoPasso) => void;
}) {
  return (
    <div className="flex flex-col items-center">
      <Ligacao curta />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            title="Incluir passo aqui"
            className="flex h-5 w-5 items-center justify-center rounded-full border bg-background text-muted-foreground hover:border-primary hover:text-primary"
          >
            <Plus className="h-3 w-3" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="w-64">
          {tipos.map((t) => {
            const I = ICONE_DO_PASSO[t];
            return (
              <DropdownMenuItem key={t} onSelect={() => onEscolher(t)} className="gap-2">
                <I className="h-3.5 w-3.5" />
                <span className="text-[12px]">{PASSOS[t].nome}</span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      <Ligacao curta />
    </div>
  );
}

function FluxoDePassos({
  passos,
  lista,
  todos,
  catalogo,
  tipos,
  sel,
  onSel,
  onInserir,
}: {
  passos: Passo[];
  lista: CaminhoDaLista;
  todos: Passo[];
  catalogo: CatalogoAutomacoes;
  tipos: readonly TipoPasso[];
  sel: Selecao;
  onSel: (s: Selecao) => void;
  onInserir: (lista: CaminhoDaLista, i: number, t: TipoPasso) => void;
}) {
  const ps = listaNoCaminho(passos, lista);
  const mesmo = (i: number) =>
    sel.k === "passo" &&
    sel.i === i &&
    sel.lista.length === lista.length &&
    sel.lista.every((x, k) => x === lista[k]);
  return (
    <div className="flex flex-col items-center">
      <BotaoInserir tipos={tipos} onEscolher={(t) => onInserir(lista, 0, t)} />
      {ps.map((p, i) => (
        <div key={p.id ?? i} className="flex flex-col items-center">
          <NoDoDiagrama
            icone={ICONE_DO_PASSO[p.tipo]}
            cor={p.tipo === "se" ? "ramo" : undefined}
            titulo={p.tipo === "se" ? "Se…" : PASSOS[p.tipo].nome}
            texto={resumoDoPasso(p, catalogo, todos)}
            ativo={mesmo(i)}
            onClick={() => onSel({ k: "passo", lista, i })}
          />
          {p.tipo === "se" && (
            <>
              <Ligacao curta />
              <div className="flex items-start gap-4 border-t border-border pt-0">
                {(["entao", "senao"] as const).map((ramo) => (
                  <div key={ramo} className="flex flex-col items-center">
                    <Ligacao curta />
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        ramo === "entao"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                      }`}
                    >
                      {ramo === "entao" ? "Sim" : "Não"}
                    </span>
                    <FluxoDePassos
                      passos={passos}
                      lista={[...lista, i, ramo]}
                      todos={todos}
                      catalogo={catalogo}
                      tipos={tipos}
                      sel={sel}
                      onSel={onSel}
                      onInserir={onInserir}
                    />
                    {p[ramo].length === 0 && (
                      <span className="text-[10px] text-muted-foreground">segue o fluxo</span>
                    )}
                  </div>
                ))}
              </div>
              <div className="h-px w-24 bg-border" />
            </>
          )}
          <BotaoInserir tipos={tipos} onEscolher={(t) => onInserir(lista, i + 1, t)} />
        </div>
      ))}
    </div>
  );
}

function CamposDoSe({
  p,
  entidade,
  catalogo,
  todos,
  onChange,
}: {
  p: PassoSe;
  entidade: Entidade;
  catalogo: CatalogoAutomacoes;
  todos: Passo[];
  onChange: (p: PassoSe) => void;
}) {
  const emails = todos.filter((x) => x.tipo === "enviar_email" && x.id);
  const c = p.condicao;
  return (
    <div className="space-y-2">
      <select
        className={SELECT}
        value={c.tipo}
        onChange={(e) => {
          const tipo = e.target.value as CondicaoDoRamo["tipo"];
          onChange({
            ...p,
            condicao:
              tipo === "campos"
                ? {
                    tipo,
                    condicoes: [{ campo: CAMPOS[entidade][0].campo, op: "igual", valor: "" }],
                  }
                : { tipo, passo: c.tipo === "campos" ? (emails.at(-1)?.id ?? "") : c.passo },
          });
        }}
      >
        <option value="abriu_email">Abriu um e-mail deste fluxo</option>
        <option value="clicou_email">Clicou num link de um e-mail deste fluxo</option>
        <option value="campos">Condição nos campos do registro (agora)</option>
      </select>
      {c.tipo !== "campos" ? (
        <>
          <select
            className={SELECT}
            value={c.passo}
            onChange={(e) => onChange({ ...p, condicao: { ...c, passo: e.target.value } })}
          >
            <option value="">Qual e-mail?</option>
            {emails.map((x) => (
              <option key={x.id} value={x.id}>
                {nomeDoEmail(todos, x.id!)}
              </option>
            ))}
          </select>
          {emails.length === 0 && (
            <p className="text-[11px] text-amber-700 dark:text-amber-400">
              Inclua antes um passo “Enviar e-mail”.
            </p>
          )}
          <p className="text-[11px] text-muted-foreground">
            Olha no momento em que o fluxo chega aqui: ponha um “Esperar” entre o e-mail e o “Se…”
            para dar tempo de a pessoa abrir. No modo teste, segue pelo “Não”.
          </p>
        </>
      ) : (
        <div className="space-y-1.5">
          {c.condicoes.map((x, i) => (
            <LinhaCondicao
              key={i}
              c={x}
              entidade={entidade}
              catalogo={catalogo}
              onChange={(n) =>
                onChange({
                  ...p,
                  condicao: { ...c, condicoes: c.condicoes.map((y, j) => (j === i ? n : y)) },
                })
              }
              onRemove={() =>
                c.condicoes.length > 1 &&
                onChange({
                  ...p,
                  condicao: { ...c, condicoes: c.condicoes.filter((_y, j) => j !== i) },
                })
              }
            />
          ))}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-[12px]"
            onClick={() =>
              onChange({
                ...p,
                condicao: {
                  ...c,
                  condicoes: [
                    ...c.condicoes,
                    { campo: CAMPOS[entidade][0].campo, op: "igual", valor: "" },
                  ],
                },
              })
            }
          >
            <Plus className="mr-1 h-3 w-3" /> Condição
          </Button>
        </div>
      )}
    </div>
  );
}

function LinhaCondicao({
  c,
  entidade,
  catalogo,
  onChange,
  onRemove,
}: {
  c: Condicao;
  entidade: Entidade;
  catalogo: CatalogoAutomacoes;
  onChange: (c: Condicao) => void;
  onRemove: () => void;
}) {
  const campos = CAMPOS[entidade];
  const campo = campos.find((f) => f.campo === c.campo);
  const tipo = campo?.tipo ?? "texto";
  const ops = OPERADORES_POR_TIPO[tipo];
  const grupos = [...new Set(campos.map((f) => f.grupo ?? "Outros"))];
  const opcoes: Array<{ id: string; nome: string }> =
    tipo === "pessoa"
      ? catalogo.pessoas
      : tipo === "etapa"
        ? entidade === "lead"
          ? catalogo.etapasLead
          : catalogo.etapasNegocio.map((e) => ({
              id: e.id,
              nome: `${e.nome} · ${catalogo.funis.find((f) => f.id === e.funil)?.nome ?? ""}`,
            }))
        : tipo === "funil"
          ? catalogo.funis
          : (campo?.opcoes ?? []).map((o) => ({ id: o, nome: NOME_OPCAO[o] ?? o }));
  const lista = Array.isArray(c.valor)
    ? c.valor
    : String(c.valor ?? "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
  const periodo = c.dias != null ? "dias" : c.de || c.ate ? "entre" : "qualquer";
  return (
    <div className="space-y-1.5 rounded-md border bg-background p-2">
      <div className="flex items-center gap-1.5">
        <select
          className={SELECT}
          value={c.campo}
          onChange={(e) => {
            const novo = campos.find((f) => f.campo === e.target.value);
            onChange({ campo: e.target.value, op: OPERADORES_POR_TIPO[novo?.tipo ?? "texto"][0] });
          }}
        >
          {grupos.map((g) => (
            <optgroup key={g} label={g}>
              {campos
                .filter((f) => (f.grupo ?? "Outros") === g)
                .map((f) => (
                  <option key={f.campo} value={f.campo}>
                    {f.nome}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <button
          type="button"
          onClick={onRemove}
          className="p-1 text-muted-foreground hover:text-destructive"
          title="Tirar este filtro"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <select
        className={SELECT}
        value={c.op}
        onChange={(e) =>
          onChange({ campo: c.campo, op: e.target.value as Condicao["op"], ref: c.ref })
        }
      >
        {ops.map((o) => (
          <option key={o} value={o}>
            {tipo === "sinal" ? (o === "aconteceu" ? "Sim" : "Não") : NOME_OPERADOR[o]}
          </option>
        ))}
      </select>

      {/* Valor conforme o tipo e o operador */}
      {tipo === "sinal" ? (
        <div className="space-y-1.5">
          {campo?.ref && (
            <select
              className={SELECT}
              value={c.ref ?? ""}
              onChange={(e) => onChange({ ...c, ref: e.target.value || undefined })}
            >
              <option value="">
                {campo.ref === "campanha" ? "Qualquer e-mail" : "Qualquer formulário/página"}
              </option>
              {(campo.ref === "campanha" ? catalogo.campanhas : catalogo.formularios).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome}
                </option>
              ))}
            </select>
          )}
          <select
            className={SELECT}
            value={periodo}
            onChange={(e) =>
              onChange({
                ...c,
                de: undefined,
                ate: undefined,
                dias: e.target.value === "dias" ? 30 : undefined,
                ...(e.target.value === "entre" ? { de: hojeIso(-30), ate: hojeIso(0) } : {}),
              })
            }
          >
            <option value="qualquer">Em qualquer data</option>
            <option value="entre">Entre datas</option>
            <option value="dias">Nos últimos dias</option>
          </select>
          {periodo === "entre" && <Periodo c={c} onChange={onChange} />}
          {periodo === "dias" && <Dias c={c} onChange={onChange} />}
        </div>
      ) : c.op === "vazio" || c.op === "preenchido" ? null : tipo === "data" ? (
        c.op === "entre" ? (
          <Periodo c={c} onChange={onChange} />
        ) : c.op === "ultimos_dias" || c.op === "proximos_dias" ? (
          <Dias c={c} onChange={onChange} />
        ) : (
          <Input
            type="date"
            className="h-8 text-[13px]"
            value={String(c.valor ?? "")}
            onChange={(e) => onChange({ ...c, valor: e.target.value })}
          />
        )
      ) : tipo === "numero" ? (
        c.op === "entre" ? (
          <div className="grid grid-cols-2 gap-1.5">
            <Input
              type="number"
              className="h-8 text-[13px]"
              placeholder="de"
              value={c.de ?? ""}
              onChange={(e) => onChange({ ...c, de: e.target.value || undefined })}
            />
            <Input
              type="number"
              className="h-8 text-[13px]"
              placeholder="até"
              value={c.ate ?? ""}
              onChange={(e) => onChange({ ...c, ate: e.target.value || undefined })}
            />
          </div>
        ) : (
          <Input
            type="number"
            className="h-8 text-[13px]"
            value={c.valor === undefined ? "" : String(c.valor)}
            onChange={(e) =>
              onChange({ ...c, valor: e.target.value === "" ? undefined : Number(e.target.value) })
            }
          />
        )
      ) : opcoes.length > 0 ? (
        c.op === "em" ? (
          <div className="max-h-36 space-y-0.5 overflow-y-auto rounded-md border p-1.5">
            {opcoes.map((o) => (
              <label key={o.id} className="flex items-center gap-1.5 text-[12px]">
                <input
                  type="checkbox"
                  checked={lista.includes(o.id)}
                  onChange={() =>
                    onChange({
                      ...c,
                      valor: lista.includes(o.id)
                        ? lista.filter((x) => x !== o.id)
                        : [...lista, o.id],
                    })
                  }
                />
                {o.nome}
              </label>
            ))}
          </div>
        ) : (
          <select
            className={SELECT}
            value={String(c.valor ?? "")}
            onChange={(e) => onChange({ ...c, valor: e.target.value })}
          >
            <option value="">—</option>
            {opcoes.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome}
              </option>
            ))}
          </select>
        )
      ) : (
        <Input
          className="h-8 text-[13px]"
          value={Array.isArray(c.valor) ? c.valor.join(", ") : String(c.valor ?? "")}
          onChange={(e) =>
            onChange({
              ...c,
              valor:
                c.op === "em"
                  ? e.target.value
                      .split(",")
                      .map((x) => x.trim())
                      .filter(Boolean)
                  : e.target.value,
            })
          }
          placeholder={c.op === "em" ? "valor1, valor2" : "valor"}
        />
      )}
    </div>
  );
}

const NOME_OPCAO: Record<string, string> = {
  open: "Em aberto",
  won: "Ganho",
  lost: "Perdido",
  sim: "Sim",
  nao: "Não",
  novos: "Novos negócios",
  novos_consultoria: "Novos consultoria",
  upsell: "Up sell",
  cross_sell: "Cross sell",
  indicacao: "Indicação",
  self_guru: "Self Guru",
  pessoa_fisica: "Pessoa física",
};

/** aaaa-mm-dd de hoje + n dias (horário de Brasília). */
function hojeIso(n: number) {
  const d = new Date(Date.now() + n * 86400000);
  return d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

function Periodo({ c, onChange }: { c: Condicao; onChange: (c: Condicao) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <label className="space-y-0.5 text-[10px] text-muted-foreground">
        de
        <Input
          type="date"
          className="h-8 text-[12px]"
          value={c.de ?? ""}
          onChange={(e) => onChange({ ...c, de: e.target.value || undefined, dias: undefined })}
        />
      </label>
      <label className="space-y-0.5 text-[10px] text-muted-foreground">
        até
        <Input
          type="date"
          className="h-8 text-[12px]"
          value={c.ate ?? ""}
          onChange={(e) => onChange({ ...c, ate: e.target.value || undefined, dias: undefined })}
        />
      </label>
    </div>
  );
}

function Dias({ c, onChange }: { c: Condicao; onChange: (c: Condicao) => void }) {
  return (
    <div className="flex items-center gap-1.5 text-[12px]">
      <Input
        type="number"
        min={0}
        className="h-8 w-24 text-[13px]"
        value={c.dias ?? ""}
        onChange={(e) =>
          onChange({
            ...c,
            dias: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)),
            de: undefined,
            ate: undefined,
          })
        }
      />
      dias
    </div>
  );
}

/** Quantos registros passam no filtro agora (gatilho “público”). */
function ContagemDoPublico({ a }: { a: Automacao }) {
  const contarFn = useServerFn(contarPublico);
  const contar = useMutation({
    mutationFn: () => contarFn({ data: { entidade: a.gatilho.entidade, condicoes: a.condicoes } }),
  });
  const r = contar.data;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed p-2 text-[12px]">
      <Button
        size="sm"
        variant="outline"
        className="h-7 text-[12px]"
        disabled={contar.isPending || a.condicoes.length === 0}
        onClick={() => contar.mutate()}
      >
        {contar.isPending ? "Contando…" : "Contar quem se encaixa"}
      </Button>
      {r?.total != null && (
        <span>
          <b>{r.total.toLocaleString("pt-BR")}</b>
          {r.total >= 20000 ? "+" : ""} registro(s) hoje
          {r.total > a.limite_diario ? ` · entram até ${a.limite_diario} por dia` : ""}
        </span>
      )}
      {r?.problemas?.length ? (
        <span className="text-amber-700 dark:text-amber-400">{r.problemas[0]}</span>
      ) : null}
      {contar.error && (
        <span className="text-destructive">
          {contar.error instanceof Error ? contar.error.message : "Erro"}
        </span>
      )}
    </div>
  );
}

function SelectDestino({
  value,
  onChange,
  catalogo,
  comContato,
}: {
  value: string;
  onChange: (v: string) => void;
  catalogo: CatalogoAutomacoes;
  comContato?: boolean;
}) {
  return (
    <select className={SELECT} value={value} onChange={(e) => onChange(e.target.value)}>
      {comContato && <option value="contato">Contato do registro (cliente/lead)</option>}
      {DESTINOS.map((d) => (
        <option key={d} value={d}>
          {NOME_DESTINO[d]}
        </option>
      ))}
      <optgroup label="Pessoa específica">
        {catalogo.pessoas.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nome}
          </option>
        ))}
      </optgroup>
    </select>
  );
}

type PassoEmail = Extract<Passo, { tipo: "enviar_email" }>;

const EXEMPLO_VARIAVEIS: Record<string, string> = {
  nome: "Maria Silva",
  responsavel: "Marcela",
  valor: "R$ 12.000,00",
  data: "15/12/2026",
  link: "https://compass.grougp.com/…",
};

/**
 * Passo "Enviar e-mail": destino e remetente no painel; o conteúdo abre no
 * mesmo editor da campanha de e-mail marketing (texto com marcações ou HTML,
 * imagem do topo, IA, prévia no computador e no celular).
 */
function PassoDeEmail({
  p,
  catalogo,
  onChange,
}: {
  p: PassoEmail;
  catalogo: CatalogoAutomacoes;
  onChange: (p: Passo) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState<EmailConteudo>({
    assunto: p.assunto,
    preheader: p.preheader ?? null,
    corpo: p.corpo,
    formato: p.formato ?? "texto",
    imagem_topo: p.imagem_topo ?? null,
  });
  const remetenteNome =
    p.remetente === "personalizado"
      ? p.remetente_nome || "Grou"
      : p.remetente === "grou"
        ? "Grou"
        : "Quem cuida do registro";
  const remetenteEmail =
    p.remetente === "personalizado"
      ? p.remetente_email || "…@grougp.com.br"
      : p.remetente === "grou"
        ? "marketing@grougp.com.br"
        : "e-mail de quem cuida";
  const abrir = () => {
    setRascunho({
      assunto: p.assunto,
      preheader: p.preheader ?? null,
      corpo: p.corpo,
      formato: p.formato ?? "texto",
      imagem_topo: p.imagem_topo ?? null,
    });
    setAberto(true);
  };
  return (
    <div className="space-y-2">
      <label className="block space-y-1">
        <span className="text-[11px] text-muted-foreground">Para</span>
        <SelectDestino
          comContato
          value={p.para}
          catalogo={catalogo}
          onChange={(v) => onChange({ ...p, para: v })}
        />
      </label>
      <label className="block space-y-1">
        <span className="text-[11px] text-muted-foreground">Remetente</span>
        <select
          className={SELECT}
          value={p.remetente}
          onChange={(e) => onChange({ ...p, remetente: e.target.value as PassoEmail["remetente"] })}
        >
          <option value="responsavel">Quem cuida do registro (e-mail dela)</option>
          <option value="grou">Grou (marketing@)</option>
          <option value="personalizado">Outro nome e e-mail @grougp.com.br</option>
        </select>
      </label>
      {p.remetente === "personalizado" && (
        <div className="grid grid-cols-2 gap-2">
          <Input
            className="h-8 text-[12px]"
            value={p.remetente_nome ?? ""}
            onChange={(e) => onChange({ ...p, remetente_nome: e.target.value || undefined })}
            placeholder="Nome"
          />
          <Input
            className="h-8 text-[12px]"
            value={p.remetente_email ?? ""}
            onChange={(e) =>
              onChange({ ...p, remetente_email: e.target.value.trim() || undefined })
            }
            placeholder="nome@grougp.com.br"
          />
        </div>
      )}
      <Input
        className="h-8 text-[12px]"
        value={p.responder_para ?? ""}
        onChange={(e) => onChange({ ...p, responder_para: e.target.value.trim() || undefined })}
        placeholder="Responder para (opcional)"
      />
      <button
        type="button"
        onClick={abrir}
        className="w-full rounded-md border bg-background p-2 text-left hover:border-primary/50"
      >
        <span className="flex items-center gap-1 text-[12px] font-semibold">
          <Mail className="h-3.5 w-3.5" /> {p.assunto || "Sem assunto"}
        </span>
        <span className="line-clamp-2 text-[11px] text-muted-foreground">
          {p.preheader || p.corpo.replace(/[#*_[\]{}|<>]/g, " ").slice(0, 140) || "Sem texto"}
        </span>
        <span className="mt-1 inline-block text-[11px] font-medium text-primary">
          Editar e-mail (editor do e-mail marketing) →
        </span>
      </button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-[1200px]">
          <DialogHeader>
            <DialogTitle>E-mail da automação</DialogTitle>
            <DialogDescription>
              Mesmo editor das campanhas. Além de {"{{primeiro_nome}}"}, {"{{empresa}}"} e{" "}
              {"{{email}}"}, valem {VARIAVEIS.map((v) => `{{${v.chave}}}`).join(" ")}.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <ConteudoDoEmail
                valor={rascunho}
                onChange={(patch) => setRascunho((r) => ({ ...r, ...patch }))}
                variaveisExtras={VARIAVEIS.map((v) => v.chave)}
                linhas={16}
              />
            </div>
            <PreviaDoEmail
              email={{
                ...rascunho,
                remetente_nome: remetenteNome,
                remetente_email: remetenteEmail,
              }}
              extras={EXEMPLO_VARIAVEIS}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            <Button
              disabled={!rascunho.assunto.trim() || !rascunho.corpo.trim()}
              onClick={() => {
                onChange({
                  ...p,
                  assunto: rascunho.assunto,
                  preheader: rascunho.preheader,
                  corpo: rascunho.corpo,
                  formato: rascunho.formato,
                  imagem_topo: rascunho.imagem_topo ?? null,
                });
                setAberto(false);
              }}
            >
              Usar este e-mail
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CamposDoPasso({
  p,
  entidade,
  catalogo,
  onChange,
}: {
  p: Passo;
  entidade: Entidade;
  catalogo: CatalogoAutomacoes;
  onChange: (p: Passo) => void;
}) {
  const num = (v: string) => Math.max(0, Number(v) || 0);
  switch (p.tipo) {
    case "esperar":
      return (
        <div className="flex items-center gap-2 text-[12px]">
          <Input
            type="number"
            className="h-8 w-20"
            value={p.dias}
            onChange={(e) => onChange({ ...p, dias: num(e.target.value) })}
          />
          dias
          <Input
            type="number"
            className="h-8 w-20"
            value={p.horas}
            onChange={(e) => onChange({ ...p, horas: Math.min(23, num(e.target.value)) })}
          />
          horas
        </div>
      );
    case "notificar":
      return (
        <div className="grid gap-2 sm:grid-cols-[200px_1fr]">
          <SelectDestino
            value={p.para}
            catalogo={catalogo}
            onChange={(v) => onChange({ ...p, para: v })}
          />
          <div className="space-y-1">
            <Input
              className="h-8 text-[13px]"
              value={p.titulo}
              onChange={(e) => onChange({ ...p, titulo: e.target.value })}
              placeholder="Título do aviso"
            />
            <Input
              className="h-8 text-[13px]"
              value={p.mensagem ?? ""}
              onChange={(e) => onChange({ ...p, mensagem: e.target.value })}
              placeholder="Detalhe (opcional)"
            />
          </div>
        </div>
      );
    case "criar_tarefa":
      return (
        <div className="grid gap-2 sm:grid-cols-[200px_1fr_110px]">
          <SelectDestino
            value={p.para}
            catalogo={catalogo}
            onChange={(v) => onChange({ ...p, para: v })}
          />
          <Input
            className="h-8 text-[13px]"
            value={p.titulo}
            onChange={(e) => onChange({ ...p, titulo: e.target.value })}
            placeholder="O que fazer"
          />
          <div className="flex items-center gap-1 text-[11px]">
            <Input
              type="number"
              className="h-8 w-14"
              value={p.prazo_dias}
              onChange={(e) => onChange({ ...p, prazo_dias: num(e.target.value) })}
            />
            dias
          </div>
        </div>
      );
    case "enviar_email":
      return <PassoDeEmail p={p} catalogo={catalogo} onChange={onChange} />;
    case "enviar_whatsapp":
      return (
        <select
          className={SELECT}
          value={p.template_id}
          onChange={(e) => onChange({ ...p, template_id: e.target.value })}
        >
          <option value="">Escolha um template aprovado</option>
          {catalogo.templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
            </option>
          ))}
        </select>
      );
    case "mudar_campo": {
      const campo = CAMPOS[entidade].find((f) => f.campo === p.campo);
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          <select
            className={SELECT}
            value={p.campo}
            onChange={(e) => onChange({ ...p, campo: e.target.value, valor: "" })}
          >
            <option value="">Campo</option>
            {CAMPOS_EDITAVEIS[entidade].map((c) => (
              <option key={c} value={c}>
                {CAMPOS[entidade].find((f) => f.campo === c)?.nome ?? c}
              </option>
            ))}
          </select>
          {campo?.tipo === "pessoa" ? (
            <select
              className={SELECT}
              value={p.valor}
              onChange={(e) => onChange({ ...p, valor: e.target.value })}
            >
              <option value="">—</option>
              {catalogo.pessoas.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome}
                </option>
              ))}
            </select>
          ) : campo?.tipo === "etapa" ? (
            <select
              className={SELECT}
              value={p.valor}
              onChange={(e) => onChange({ ...p, valor: e.target.value })}
            >
              <option value="">—</option>
              {(entidade === "lead" ? catalogo.etapasLead : catalogo.etapasNegocio).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome}
                </option>
              ))}
            </select>
          ) : (
            <Input
              className="h-8 text-[13px]"
              value={p.valor}
              onChange={(e) => onChange({ ...p, valor: e.target.value })}
              placeholder={campo?.opcoes?.join(", ") ?? "Novo valor"}
            />
          )}
        </div>
      );
    }
    case "adicionar_tag":
      return (
        <Input
          className="h-8 text-[13px]"
          value={p.tag}
          onChange={(e) => onChange({ ...p, tag: e.target.value })}
          placeholder="Tag"
        />
      );
    case "criar_negocio":
      return (
        <div className="grid gap-2 sm:grid-cols-[1fr_200px_200px]">
          <Input
            className="h-8 text-[13px]"
            value={p.nome}
            onChange={(e) => onChange({ ...p, nome: e.target.value })}
            placeholder="Nome do negócio"
          />
          <select
            className={SELECT}
            value={p.pipeline_id ?? ""}
            onChange={(e) => onChange({ ...p, pipeline_id: e.target.value || undefined })}
          >
            <option value="">Primeiro funil comercial</option>
            {catalogo.funis.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
          <SelectDestino
            value={p.para}
            catalogo={catalogo}
            onChange={(v) => onChange({ ...p, para: v })}
          />
        </div>
      );
    case "abrir_ticket":
      return (
        <div className="grid gap-2 sm:grid-cols-[1fr_140px]">
          <Input
            className="h-8 text-[13px]"
            value={p.titulo}
            onChange={(e) => onChange({ ...p, titulo: e.target.value })}
            placeholder="Título do ticket"
          />
          <select
            className={SELECT}
            value={p.prioridade}
            onChange={(e) => onChange({ ...p, prioridade: e.target.value as typeof p.prioridade })}
          >
            {["baixa", "normal", "alta", "urgente"].map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </div>
      );
    case "webhook":
      return (
        <Input
          className="h-8 text-[13px]"
          value={p.url}
          onChange={(e) => onChange({ ...p, url: e.target.value })}
          placeholder="https://…"
        />
      );
    case "se":
      return null;
  }
}

/* ----------------------------- Histórico ---------------------------- */

const LINK_DO_REGISTRO: Record<string, (id: string) => string> = {
  lead: (id) => `/lead/${id}`,
  negocio: (id) => `/negocio/${id}`,
  cliente: (id) => `/empresas/${id}`,
  ticket: () => "/cs-tickets",
};

function Historico({ automacao, onClose }: { automacao: Linha; onClose: () => void }) {
  const fn = useServerFn(execucoesDaAutomacao);
  const { data, isLoading } = useQuery({
    queryKey: ["automacao-execucoes", automacao.id],
    queryFn: () => fn({ data: { id: automacao.id } }),
    refetchInterval: 30_000,
  });
  const lista = (data ?? []) as Array<{
    id: string;
    entidade: string;
    registro_id: string;
    titulo: string | null;
    teste: boolean;
    status: string;
    proxima_em: string;
    log: Array<{ passo: number; tipo: string; ok: boolean; detalhe: string; em: string }>;
    erro: string | null;
    created_at: string;
  }>;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[760px]">
        <DialogHeader>
          <DialogTitle>Histórico · {automacao.nome}</DialogTitle>
          <DialogDescription>
            Os últimos 200 registros que entraram e o que foi feito com cada um.
          </DialogDescription>
        </DialogHeader>
        {isLoading && <p className="text-[13px] text-muted-foreground">Carregando…</p>}
        {!isLoading && lista.length === 0 && (
          <p className="text-[13px] text-muted-foreground">
            Ninguém entrou ainda. Com a automação em teste ou ligada, o Compass olha a cada 5
            minutos.
          </p>
        )}
        <ul className="space-y-2">
          {lista.map((e) => (
            <li key={e.id} className="rounded-md border p-2 text-[12px]">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={LINK_DO_REGISTRO[e.entidade]?.(e.registro_id) as never}
                  className="font-medium text-primary hover:underline"
                >
                  {e.titulo ?? e.registro_id}
                </Link>
                {e.teste && (
                  <Badge variant="outline" className="text-[10px]">
                    teste
                  </Badge>
                )}
                <Badge
                  variant="outline"
                  className={`text-[10px] ${
                    e.status === "erro"
                      ? "border-destructive/50 text-destructive"
                      : e.status === "concluida"
                        ? "border-emerald-500/50 text-emerald-700 dark:text-emerald-400"
                        : ""
                  }`}
                >
                  {e.status === "agendada"
                    ? `esperando até ${new Date(e.proxima_em).toLocaleString("pt-BR")}`
                    : e.status}
                </Badge>
                <span className="ml-auto text-[11px] text-muted-foreground">
                  {new Date(e.created_at).toLocaleString("pt-BR")}
                </span>
              </div>
              {e.log.length > 0 && (
                <ol className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                  {e.log.map((l, i) => (
                    <li key={i} className={l.ok ? "" : "text-destructive"}>
                      {l.passo + 1}. {l.detalhe}
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
