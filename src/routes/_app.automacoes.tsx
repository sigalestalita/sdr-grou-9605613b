import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Bot,
  History,
  LayoutTemplate,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Workflow,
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
  excluirAutomacao,
  execucoesDaAutomacao,
  listarAutomacoes,
  montarAutomacaoComIa,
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
  OPERADORES,
  PASSOS,
  TIPOS_GATILHO,
  TIPOS_PASSO,
  VARIAVEIS,
  problemasDaAutomacao,
  resumoDoGatilho,
  type Automacao,
  type Condicao,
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
                <b>Faz:</b> {a.passos.map((p) => PASSOS[p.tipo].nome).join(" → ")}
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

function passoVazio(tipo: TipoPasso): Passo {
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
  }
}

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
  const [a, setA] = useState<Automacao>(inicial.automacao);
  const [explicacao, setExplicacao] = useState(inicial.explicacao ?? "");
  const [ajuste, setAjuste] = useState("");
  const ent = a.gatilho.entidade;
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
      setA(r.automacao);
      setExplicacao(r.explicacao);
      setAjuste("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const etapasDaEntidade =
    ent === "lead"
      ? catalogo.etapasLead.map((e) => ({ id: e.id, nome: e.nome }))
      : catalogo.etapasNegocio.map((e) => ({
          id: e.id,
          nome: `${e.nome} · ${catalogo.funis.find((f) => f.id === e.funil)?.nome ?? ""}`,
        }));

  const setPasso = (i: number, p: Passo) =>
    setA({ ...a, passos: a.passos.map((x, j) => (j === i ? p : x)) });
  const mover = (i: number, d: -1 | 1) => {
    const ps = [...a.passos];
    const [x] = ps.splice(i, 1);
    ps.splice(i + d, 0, x);
    setA({ ...a, passos: ps });
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[820px]">
        <DialogHeader>
          <DialogTitle>{inicial.id ? "Editar automação" : "Nova automação"}</DialogTitle>
          <DialogDescription>
            Variáveis nos textos: {VARIAVEIS.map((v) => `{{${v.chave}}}`).join(" ")}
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

        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-[1fr_140px]">
            <Input
              value={a.nome}
              onChange={(e) => setA({ ...a, nome: e.target.value })}
              placeholder="Nome da automação"
            />
            <Input
              type="number"
              min={1}
              max={5000}
              value={a.limite_diario}
              onChange={(e) =>
                setA({ ...a, limite_diario: Math.max(1, Number(e.target.value) || 1) })
              }
              title="Máximo de registros por dia"
            />
          </div>
          <Input
            value={a.descricao ?? ""}
            onChange={(e) => setA({ ...a, descricao: e.target.value })}
            placeholder="Para que serve (opcional)"
          />

          {/* Gatilho */}
          <section className="space-y-2 rounded-lg border p-3">
            <p className="text-[12px] font-semibold">1. Quando</p>
            <div className="grid gap-2 sm:grid-cols-2">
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
            <p className="text-[11px] text-muted-foreground">{GATILHOS[a.gatilho.tipo].ajuda}</p>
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
            {a.gatilho.tipo === "etapa" && (
              <div className="max-h-44 space-y-0.5 overflow-y-auto rounded-md border p-2">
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

          {/* Condições */}
          <section className="space-y-2 rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-semibold">2. Se (todas valem)</p>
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
                <Plus className="mr-1 h-3 w-3" /> Condição
              </Button>
            </div>
            {a.condicoes.length === 0 && (
              <p className="text-[11px] text-muted-foreground">Sem condição: vale para todos.</p>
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
                onRemove={() => setA({ ...a, condicoes: a.condicoes.filter((_x, j) => j !== i) })}
              />
            ))}
          </section>

          {/* Passos */}
          <section className="space-y-2 rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-semibold">3. Faça, em ordem</p>
              <select
                className="h-7 rounded-md border bg-background px-2 text-[12px]"
                value=""
                onChange={(e) => {
                  if (!e.target.value) return;
                  setA({ ...a, passos: [...a.passos, passoVazio(e.target.value as TipoPasso)] });
                }}
              >
                <option value="">+ Adicionar passo</option>
                {TIPOS_PASSO.filter((t) => PASSOS[t].entidades.includes(ent)).map((t) => (
                  <option key={t} value={t}>
                    {PASSOS[t].nome}
                  </option>
                ))}
              </select>
            </div>
            {a.passos.map((p, i) => (
              <div key={i} className="space-y-2 rounded-md border bg-muted/20 p-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-muted-foreground">{i + 1}.</span>
                  <span className="text-[12px] font-medium">{PASSOS[p.tipo].nome}</span>
                  <span className="truncate text-[11px] text-muted-foreground">
                    {PASSOS[p.tipo].ajuda}
                  </span>
                  <div className="ml-auto flex gap-0.5">
                    <button
                      type="button"
                      disabled={i === 0}
                      onClick={() => mover(i, -1)}
                      className="p-1 disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={i === a.passos.length - 1}
                      onClick={() => mover(i, 1)}
                      className="p-1 disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setA({ ...a, passos: a.passos.filter((_x, j) => j !== i) })}
                      className="p-1 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <CamposDoPasso
                  p={p}
                  entidade={ent}
                  catalogo={catalogo}
                  onChange={(n) => setPasso(i, n)}
                />
              </div>
            ))}
          </section>

          {/* Ajuste com IA */}
          <section className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-2">
            <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
            <Input
              className="h-8 min-w-[240px] flex-1 text-[12px]"
              value={ajuste}
              onChange={(e) => setAjuste(e.target.value)}
              placeholder="Pedir ajuste à IA: “mude o prazo para 5 dias e avise também a gestão”"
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
        </div>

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
  const campo = CAMPOS[entidade].find((f) => f.campo === c.campo);
  const semValor = c.op === "vazio" || c.op === "preenchido";
  return (
    <div className="grid grid-cols-[1fr_1fr_1.3fr_auto] items-center gap-2">
      <select
        className={SELECT}
        value={c.campo}
        onChange={(e) => onChange({ ...c, campo: e.target.value, valor: "" })}
      >
        {CAMPOS[entidade].map((f) => (
          <option key={f.campo} value={f.campo}>
            {f.nome}
          </option>
        ))}
      </select>
      <select
        className={SELECT}
        value={c.op}
        onChange={(e) => onChange({ ...c, op: e.target.value as Condicao["op"] })}
      >
        {OPERADORES.map((o) => (
          <option key={o} value={o}>
            {NOME_OPERADOR[o]}
          </option>
        ))}
      </select>
      {semValor ? (
        <span />
      ) : campo?.tipo === "pessoa" ? (
        <select
          className={SELECT}
          value={String(c.valor ?? "")}
          onChange={(e) => onChange({ ...c, valor: e.target.value })}
        >
          <option value="">—</option>
          {catalogo.pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      ) : campo?.tipo === "etapa" ? (
        <select
          className={SELECT}
          value={String(c.valor ?? "")}
          onChange={(e) => onChange({ ...c, valor: e.target.value })}
        >
          <option value="">—</option>
          {(entidade === "lead" ? catalogo.etapasLead : catalogo.etapasNegocio).map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome}
            </option>
          ))}
        </select>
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
                  : campo?.tipo === "numero"
                    ? Number(e.target.value)
                    : e.target.value,
            })
          }
          placeholder={
            campo?.opcoes ? campo.opcoes.join(", ") : c.op === "em" ? "valor1, valor2" : "valor"
          }
        />
      )}
      <button
        type="button"
        onClick={onRemove}
        className="p-1 text-muted-foreground hover:text-destructive"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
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
      return (
        <div className="space-y-1.5">
          <div className="grid gap-2 sm:grid-cols-2">
            <SelectDestino
              comContato
              value={p.para}
              catalogo={catalogo}
              onChange={(v) => onChange({ ...p, para: v })}
            />
            <select
              className={SELECT}
              value={p.remetente}
              onChange={(e) =>
                onChange({ ...p, remetente: e.target.value as "responsavel" | "grou" })
              }
            >
              <option value="responsavel">Assinado por quem cuida (e-mail dela)</option>
              <option value="grou">Assinado pela Grou (marketing@)</option>
            </select>
          </div>
          <Input
            className="h-8 text-[13px]"
            value={p.assunto}
            onChange={(e) => onChange({ ...p, assunto: e.target.value })}
            placeholder="Assunto"
          />
          <Textarea
            rows={5}
            className="text-[13px]"
            value={p.corpo}
            onChange={(e) => onChange({ ...p, corpo: e.target.value })}
            placeholder="Texto do e-mail"
          />
        </div>
      );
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
