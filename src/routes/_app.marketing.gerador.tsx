import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Wand2, Plus, ArrowRight, Loader2, Search, X, Trash2, LayoutGrid } from "lucide-react";
import {
  listarGerador,
  salvarPlano,
  gerarPlano,
  excluirPlano,
} from "@/lib/marketing-gerador.functions";
import { planoVazio, briefingVazio, podeExcluirPlano } from "@/lib/marketing/modelo";
import { CompararCampanhas } from "@/components/marketing/resultados";
import { resumoDosPlanos } from "@/lib/marketing-resultados.functions";
import { taxa } from "@/lib/marketing/resultados";
import { Biblioteca } from "@/components/marketing/biblioteca";
import { Briefing, novaDemanda } from "@/components/marketing/briefing";
import { statusNome } from "@/components/marketing/campos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  AlternarVistaDoQuadro,
  TabelaDoQuadro,
  useVistaDoQuadro,
} from "@/components/quadros/vista-do-quadro";
import { useAuth } from "@/lib/use-auth";
import { abrirOuNovaAba } from "@/lib/abrir-aba";
export const Route = createFileRoute("/_app/marketing/gerador")({
  component: GeradorPage,
  head: () => ({
    meta: [
      { title: "Gerador de campanhas | Grou Compass" },
      {
        name: "description",
        content: "Demandas dos times, planos de campanha e biblioteca aprovada da Grou.",
      },
      { property: "og:title", content: "Gerador de campanhas | Grou Compass" },
      {
        property: "og:description",
        content: "Planejamento de campanhas, públicos e régua de comunicação da Grou.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});
function GeradorPage() {
  const listar = useServerFn(listarGerador);
  const salvar = useServerFn(salvarPlano);
  const gerar = useServerFn(gerarPlano);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [vista, setVista] = useVistaDoQuadro(
    user?.id ? `marketing-gerador:${user.id}` : "marketing-gerador:aguardando",
  );
  const { data, error, isLoading } = useQuery({
    queryKey: ["marketing-gerador"],
    queryFn: () => listar(),
  });
  const resumir = useServerFn(resumoDosPlanos);
  const { data: resumo } = useQuery({
    queryKey: ["marketing-gerador-resumo"],
    queryFn: () => resumir(),
  });
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState("");
  const [alvo, setAlvo] = useState<{ id: string; nome: string } | null>(null);
  const [nova, setNova] = useState(false);
  const excluirFn = useServerFn(excluirPlano);
  const excluir = useMutation({
    mutationFn: (id: string) => excluirFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Rascunho excluído.");
      setAlvo(null);
      qc.invalidateQueries({ queryKey: ["marketing-gerador"] });
      qc.invalidateQueries({ queryKey: ["marketing-gerador-resumo"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const [demanda, setDemanda] = useState(novaDemanda());
  const criar = useMutation({
    mutationFn: async (comIa: boolean) => {
      const salvo = await salvar({
        data: {
          id: demanda.id,
          versao: demanda.versao,
          nome: demanda.nome,
          origem: demanda.origem,
          solicitante: demanda.solicitante,
          briefing_texto: demanda.briefing_texto,
          inicio: demanda.inicio,
          fim: demanda.fim,
          briefing: {
            ...briefingVazio(),
            produtos: demanda.produtos,
            canais: demanda.canais,
            observacoes: demanda.observacoes,
          },
          perguntas: [],
          plano: planoVazio(),
        },
      });
      setDemanda((v) => ({ ...v, id: salvo.id, versao: salvo.updated_at }));
      if (comIa) {
        const r = await gerar({ data: { ...demanda, id: salvo.id, versao: salvo.updated_at } });
        await salvar({
          data: {
            id: salvo.id,
            versao: salvo.updated_at,
            nome: demanda.nome,
            origem: demanda.origem,
            solicitante: demanda.solicitante,
            briefing_texto: demanda.briefing_texto,
            inicio: demanda.inicio,
            fim: demanda.fim,
            ...r,
          },
        });
      }
      return salvo.id;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ["marketing-gerador"] });
      navigate({ to: "/marketing/gerador/$id", params: { id } });
    },
    onError: (e) => toast.error(e.message),
  });
  const filtrados = (data?.planos ?? []).filter(
    (p) =>
      (!status || p.status === status) &&
      `${p.nome} ${p.solicitante}`.toLowerCase().includes(busca.toLowerCase()),
  );
  const pedirExclusao = (plano: { id: string; nome: string }) => setAlvo(plano);
  return (
    <main className="mx-auto max-w-6xl space-y-7 p-4 sm:p-7">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <span className="text-xs font-semibold uppercase text-muted-foreground">Marketing</span>
          <h1 className="flex items-center gap-3 text-2xl font-semibold">
            <Wand2 className="h-6 w-6 text-primary" />
            Gerador de campanhas
          </h1>
        </div>
        <Button
          onClick={() => {
            setNova(true);
            setDemanda(novaDemanda());
          }}
        >
          <Plus className="mr-2 h-4 w-4" />
          Nova demanda
        </Button>
      </header>
      {nova && (
        <section className="space-y-5 border-y py-6">
          <div className="flex justify-between">
            <h2 className="text-lg font-semibold">Briefing</h2>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Fechar briefing"
              disabled={criar.isPending}
              onClick={() => setNova(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <Briefing valor={demanda} onChange={setDemanda} produtos={data?.produtos ?? []} />
          <div className="flex flex-wrap gap-3">
            <Button
              disabled={criar.isPending || !demanda.nome.trim() || !demanda.briefing_texto.trim()}
              onClick={() => criar.mutate(true)}
            >
              {criar.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="mr-2 h-4 w-4" />
              )}
              {criar.isPending ? "Preparando plano…" : "Gerar plano"}
            </Button>
            <Button
              variant="outline"
              disabled={criar.isPending || !demanda.nome.trim()}
              onClick={() => criar.mutate(false)}
            >
              Salvar briefing
            </Button>
          </div>
          {criar.isPending && (
            <p className="text-sm text-muted-foreground">
              O briefing está salvo. A IA está preparando públicos, datas e e-mails.
            </p>
          )}
        </section>
      )}
      <Tabs defaultValue="planos">
        <TabsList>
          <TabsTrigger value="planos">Planos</TabsTrigger>
          <TabsTrigger value="argumentos">Argumentos</TabsTrigger>
          <TabsTrigger value="comparar">Comparar</TabsTrigger>
        </TabsList>
        <TabsContent value="planos" className="mt-5 space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-48 flex-1">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                aria-label="Buscar planos"
                className="pl-9"
                placeholder="Buscar plano ou solicitante"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>
            <select
              aria-label="Filtrar planos por status"
              className="h-10 rounded-md border bg-background px-3 text-sm"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">Todos os status</option>
              {Object.entries(statusNome).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <AlternarVistaDoQuadro
              valor={vista}
              onChange={(proxima) => {
                if (user?.id) setVista(proxima);
              }}
              rotuloKanban="Cartões"
              iconeKanban={LayoutGrid}
              ariaLabel="Formato dos planos"
            />
          </div>
          {isLoading && <p className="py-8 text-muted-foreground">Carregando planos…</p>}
          {error && <p className="text-destructive">{error.message}</p>}
          {data && filtrados.length === 0 && (
            <p className="py-10 text-center text-muted-foreground">
              {data.planos.length ? "Nenhum plano neste filtro." : "Nenhum plano ainda."}
            </p>
          )}
          {data && filtrados.length > 0 && vista === "lista" && (
            <TabelaDoQuadro
              linhas={filtrados}
              className="surface-panel overflow-auto"
              vazio="Nenhum plano neste filtro."
              onAbrir={(p, e) =>
                abrirOuNovaAba(e, `/marketing/gerador/${p.id}`, () =>
                  navigate({ to: "/marketing/gerador/$id", params: { id: p.id } }),
                )
              }
              colunas={[
                { id: "nome", titulo: "Plano", valor: (p) => p.nome },
                {
                  id: "status",
                  titulo: "Status",
                  valor: (p) => statusNome[p.status] ?? p.status,
                },
                {
                  id: "solicitante",
                  titulo: "Solicitante",
                  valor: (p) => p.solicitante || "Demanda própria",
                },
                { id: "origem", titulo: "Origem", valor: (p) => p.origem.toUpperCase() },
                {
                  id: "periodo",
                  titulo: "Período",
                  valor: (p) => periodoDoPlano(p.inicio, p.fim),
                },
                {
                  id: "enviados",
                  titulo: "Enviados",
                  valor: (p) => resumo?.find((x) => x.plano_id === p.id)?.enviados ?? null,
                  render: (p) => {
                    const n = resumo?.find((x) => x.plano_id === p.id)?.enviados;
                    return n == null ? "—" : n.toLocaleString("pt-BR");
                  },
                },
                {
                  id: "acoes",
                  titulo: "Ações",
                  valor: () => "",
                  render: (p) =>
                    podeExcluirPlano(p.status) ? (
                      <BotaoExcluirRascunho
                        nome={p.nome}
                        pendente={excluir.isPending && excluir.variables === p.id}
                        onExcluir={() => pedirExclusao(p)}
                      />
                    ) : null,
                },
              ]}
            />
          )}
          {data && filtrados.length > 0 && vista !== "lista" && (
            <div className="divide-y border-y">
              {filtrados.map((p) => (
                <div key={p.id} className="flex items-center gap-4 py-5 hover:bg-muted/40">
                  <Link
                    to="/marketing/gerador/$id"
                    params={{ id: p.id }}
                    className="flex min-w-0 flex-1 items-center gap-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <h2 className="break-words font-semibold">{p.nome}</h2>
                      <p className="text-sm text-muted-foreground">
                        {p.origem.toUpperCase()} · {p.solicitante || "Demanda própria"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {p.inicio ?? "Período a definir"}
                        {p.fim ? ` a ${p.fim}` : ""}
                      </p>
                      {(() => {
                        const r = resumo?.find((x) => x.plano_id === p.id);
                        if (!r) return null;
                        const pc = (v: number) =>
                          `${(taxa(v, r.enviados) * 100).toFixed(1).replace(".", ",")}%`;
                        return (
                          <p className="text-xs">
                            {r.enviados.toLocaleString("pt-BR")} enviados · abertura{" "}
                            {pc(r.aberturas)} · clique {pc(r.cliques)} · {r.respostas} respostas ·{" "}
                            {r.negocios} negócios influenciados
                          </p>
                        );
                      })()}
                    </div>
                    <span
                      className={`text-xs font-semibold ${p.status === "publicado" ? "text-primary" : "text-muted-foreground"}`}
                    >
                      {statusNome[p.status]}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </Link>
                  {podeExcluirPlano(p.status) && (
                    <BotaoExcluirRascunho
                      nome={p.nome}
                      pendente={excluir.isPending && excluir.variables === p.id}
                      onExcluir={() => pedirExclusao(p)}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="comparar" className="mt-5">
          <CompararCampanhas />
        </TabsContent>
        <TabsContent value="argumentos" className="mt-5">
          {data && <Biblioteca dados={data} />}
        </TabsContent>
      </Tabs>
      <AlertDialog
        open={alvo != null}
        onOpenChange={(aberto) => {
          if (!aberto && !excluir.isPending) setAlvo(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir rascunho?</AlertDialogTitle>
            <AlertDialogDescription>
              O plano “{alvo?.nome}” será excluído. Essa ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluir.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={excluir.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (alvo) excluir.mutate(alvo.id);
              }}
            >
              {excluir.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

function dataBr(iso: string | null) {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

function periodoDoPlano(inicio: string | null, fim: string | null) {
  const a = dataBr(inicio);
  const b = dataBr(fim);
  if (!a) return "Período a definir";
  return b ? `${a} a ${b}` : a;
}

function BotaoExcluirRascunho({
  nome,
  pendente,
  onExcluir,
}: {
  nome: string;
  pendente: boolean;
  onExcluir: () => void;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="h-8 w-8 shrink-0 text-destructive hover:text-destructive"
      aria-label={`Excluir rascunho ${nome}`}
      title="Excluir rascunho"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!pendente) onExcluir();
      }}
      onAuxClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {pendente ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
    </Button>
  );
}
