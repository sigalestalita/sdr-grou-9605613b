import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { LayoutGrid, List, Loader2, Megaphone, Plus, Trash2 } from "lucide-react";
import { PainelDeAssinaturas } from "@/components/email-marketing/assinaturas";
import { apagarCampanha, listarCampanhas, salvarCampanha } from "@/lib/email-marketing.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { TabelaDoQuadro, useVistaDoQuadro } from "@/components/quadros/vista-do-quadro";
import { useAuth } from "@/lib/use-auth";

export const Route = createFileRoute("/_app/email-marketing/")({
  component: CampanhasPage,
});

const STATUS: Record<string, { rotulo: string; tom: string }> = {
  rascunho: { rotulo: "Rascunho", tom: "bg-muted text-muted-foreground" },
  agendada: {
    rotulo: "Agendada",
    tom: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200",
  },
  enviando: {
    rotulo: "Enviando",
    tom: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
  },
  pausada: {
    rotulo: "Pausada",
    tom: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200",
  },
  enviada: {
    rotulo: "Enviada",
    tom: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
  },
  cancelada: {
    rotulo: "Cancelada",
    tom: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-200",
  },
};

const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 1000) / 10}%` : "—");
const dataHora = (s: string | null) =>
  s
    ? new Date(s).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

function CampanhasPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [vista, setVista] = useVistaDoQuadro(
    user?.id ? `email-campanhas:${user.id}` : "email-campanhas:aguardando",
  );
  const listarFn = useServerFn(listarCampanhas);
  const salvarFn = useServerFn(salvarCampanha);
  const apagarFn = useServerFn(apagarCampanha);
  const [status, setStatus] = useState("");
  const [busca, setBusca] = useState("");
  const [alvo, setAlvo] = useState<{ id: string; nome: string } | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["email-mkt", "campanhas"],
    queryFn: () => listarFn(),
    refetchInterval: (q) =>
      (q.state.data ?? []).some((c) => c.status === "enviando") ? 30_000 : false,
  });

  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return (data ?? []).filter(
      (c) =>
        (!status || c.status === status) &&
        (!b || c.nome.toLowerCase().includes(b) || c.assunto.toLowerCase().includes(b)),
    );
  }, [data, status, busca]);

  const nova = useMutation({
    mutationFn: () =>
      salvarFn({
        data: {
          id: null,
          nome: "Nova campanha",
          segmento_id: null,
          assunto: "",
          preheader: null,
          corpo: "",
          formato: "texto",
          remetente_nome: "Grou",
          remetente_email: "marketing@grougp.com.br",
          responder_para: "marketing@grougp.com.br",
          responder_para_modo: "fixo",
          responder_para_usuario_id: null,
        },
      }),
    onSuccess: (r) => navigate({ to: "/email-marketing/campanha/$id", params: { id: r.id } }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao criar campanha"),
  });

  const excluir = useMutation({
    mutationFn: (id: string) => apagarFn({ data: { id, somenteRascunho: true } }),
    onSuccess: () => {
      toast.success("Rascunho excluído.");
      setAlvo(null);
      qc.invalidateQueries({ queryKey: ["email-mkt", "campanhas"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível excluir."),
  });

  return (
    <div className="mx-auto max-w-[1200px] space-y-4 p-4 lg:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome ou assunto"
          className="h-9 w-full text-[13px] sm:w-64"
        />
        <div className="flex flex-wrap gap-1.5">
          {["", ...Object.keys(STATUS)].map((s) => (
            <button
              key={s || "todas"}
              type="button"
              onClick={() => setStatus(s)}
              className={`rounded-full border px-3 py-1 text-[12px] ${status === s ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}
            >
              {s ? STATUS[s].rotulo : "Todas"}
            </button>
          ))}
        </div>
        <AlternarFormato
          valor={vista}
          onChange={(proxima) => {
            if (user?.id) setVista(proxima);
          }}
        />
        <Button
          size="sm"
          className="ml-auto"
          onClick={() => nova.mutate()}
          disabled={nova.isPending}
        >
          {nova.isPending ? (
            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Plus className="mr-1 h-3.5 w-3.5" />
          )}
          Nova campanha
        </Button>
      </div>

      {isLoading ? (
        <p className="text-[13px] text-muted-foreground">Carregando…</p>
      ) : error ? (
        <p className="text-[13px] text-destructive">
          {error instanceof Error ? error.message : "Erro ao carregar campanhas"}
        </p>
      ) : lista.length === 0 ? (
        <div className="surface-panel flex flex-col items-center gap-2 p-8 text-center text-[13px] text-muted-foreground">
          <Megaphone className="h-6 w-6" />
          {data?.length
            ? "Nenhuma campanha com esse filtro."
            : "Nenhuma campanha ainda. Crie a primeira em “Nova campanha”."}
        </div>
      ) : vista === "lista" ? (
        <div className="-mx-4">
          <TabelaDoQuadro
            linhas={lista}
            vazio="Nenhuma campanha com esse filtro."
            onAbrir={(c) => navigate({ to: "/email-marketing/campanha/$id", params: { id: c.id } })}
            colunas={[
              { id: "nome", titulo: "Campanha", valor: (c) => c.nome },
              {
                id: "status",
                titulo: "Status",
                valor: (c) => (STATUS[c.status] ?? STATUS.rascunho).rotulo,
              },
              {
                id: "agendada",
                titulo: "Agendada para",
                valor: (c) => c.agendada_para ?? "",
                render: (c) => dataHora(c.agendada_para) ?? "—",
              },
              {
                id: "segmento",
                titulo: "Segmentação",
                valor: (c) => c.segmento ?? "",
                render: (c) => c.segmento || "Sem segmentação",
              },
              {
                id: "enviados",
                titulo: "Enviados",
                valor: (c) => c.metricas.enviados,
                render: (c) => c.metricas.enviados.toLocaleString("pt-BR"),
              },
              {
                id: "abertura",
                titulo: "Abertura",
                valor: (c) =>
                  c.metricas.enviados > 0 ? c.metricas.aberturas / c.metricas.enviados : null,
                render: (c) => pct(c.metricas.aberturas, c.metricas.enviados),
              },
              {
                id: "acoes",
                titulo: "Ações",
                valor: () => "",
                render: (c) =>
                  c.status === "rascunho" ? (
                    <BotaoExcluirRascunho
                      nome={c.nome}
                      pendente={excluir.isPending && excluir.variables === c.id}
                      onExcluir={() => setAlvo({ id: c.id, nome: c.nome })}
                    />
                  ) : null,
              },
            ]}
          />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {lista.map((c) => {
            const st = STATUS[c.status] ?? STATUS.rascunho;
            const m = c.metricas;
            const quando =
              c.status === "agendada" && c.agendada_para
                ? `Agendada para ${dataHora(c.agendada_para)}`
                : c.concluida_em
                  ? `Concluída em ${dataHora(c.concluida_em)}`
                  : c.iniciada_em
                    ? `Iniciada em ${dataHora(c.iniciada_em)}`
                    : `Editada em ${dataHora(c.updated_at)}`;
            return (
              <div
                key={c.id}
                className="surface-panel flex items-start gap-2 p-4 transition-colors hover:border-primary/50"
              >
                <Link
                  to="/email-marketing/campanha/$id"
                  params={{ id: c.id }}
                  className="flex min-w-0 flex-1 flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{c.nome}</p>
                      <p className="truncate text-[12px] text-muted-foreground">
                        {c.assunto || "Sem assunto"}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.tom}`}
                    >
                      {st.rotulo}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <Numero
                      rotulo="Destinatários"
                      valor={c.destinatarios.toLocaleString("pt-BR")}
                    />
                    <Numero
                      rotulo="Enviados"
                      valor={m.enviados.toLocaleString("pt-BR")}
                      extra={
                        m.pendentes ? `${m.pendentes.toLocaleString("pt-BR")} na fila` : undefined
                      }
                    />
                    <Numero rotulo="Abertura" valor={pct(m.aberturas, m.enviados)} />
                    <Numero rotulo="Cliques" valor={m.cliques.toLocaleString("pt-BR")} />
                    <Numero rotulo="Descadastros" valor={m.descadastros.toLocaleString("pt-BR")} />
                    <Numero rotulo="Falhas" valor={m.falhas.toLocaleString("pt-BR")} />
                  </div>
                  <p className="mt-auto text-[11px] text-muted-foreground">{quando}</p>
                </Link>
                {c.status === "rascunho" && (
                  <BotaoExcluirRascunho
                    nome={c.nome}
                    pendente={excluir.isPending && excluir.variables === c.id}
                    onExcluir={() => setAlvo({ id: c.id, nome: c.nome })}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
      <PainelDeAssinaturas />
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
              A campanha “{alvo?.nome}” será excluída. Essa ação não pode ser desfeita.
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
    </div>
  );
}

function AlternarFormato({
  valor,
  onChange,
}: {
  valor: "kanban" | "lista";
  onChange: (vista: "kanban" | "lista") => void;
}) {
  return (
    <div
      className="inline-flex rounded-md border p-0.5"
      role="group"
      aria-label="Formato das campanhas"
    >
      <Button
        type="button"
        size="sm"
        variant={valor === "kanban" ? "secondary" : "ghost"}
        className="h-7 px-2 text-xs"
        onClick={() => onChange("kanban")}
      >
        <LayoutGrid className="mr-1 h-3.5 w-3.5" /> Cartões
      </Button>
      <Button
        type="button"
        size="sm"
        variant={valor === "lista" ? "secondary" : "ghost"}
        className="h-7 px-2 text-xs"
        onClick={() => onChange("lista")}
      >
        <List className="mr-1 h-3.5 w-3.5" /> Lista
      </Button>
    </div>
  );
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
      className="h-7 w-7 shrink-0 text-destructive hover:text-destructive"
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

function Numero({ rotulo, valor, extra }: { rotulo: string; valor: string; extra?: string }) {
  return (
    <div className="rounded-md bg-muted/50 px-1 py-1.5">
      <p className="text-[15px] font-semibold tabular-nums">{valor}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{rotulo}</p>
      {extra && <p className="text-[10px] text-muted-foreground">{extra}</p>}
    </div>
  );
}
