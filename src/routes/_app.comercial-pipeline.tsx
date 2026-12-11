import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ROTULO_FASE_AGENDA, ehFaseAgenda } from "@/lib/comercial/agenda";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  FileCheck2,
  Flame,
  Snowflake,
  Sparkles,
  User as UserIcon,
  UserRound,
} from "lucide-react";
import { listComercialDeals } from "@/lib/comercial.functions";
import { interpretarFiltroDoPipeline } from "@/lib/comercial-filtros.functions";
import {
  CARDS_POR_LEVA,
  gruposPorTipo,
  recortarCards,
  textoDaListagem,
  type FunilLista,
} from "@/lib/comercial/pipeline-lista";
import { moeda } from "@/lib/comercial/metas";
import {
  chipsDoEstado,
  filtrarNegocios,
  filtrosVazios,
  removerChip,
  temFiltroEstruturado,
  type FiltrosPipeline,
} from "@/lib/comercial/filtros-pipeline";
import {
  interpretacaoVazia,
  parsearFiltroNatural,
  type ContextoFiltro,
} from "@/lib/comercial/filtros-pipeline-nl";
import { ChipsDosFiltros, FiltrosDoPipeline } from "@/components/comercial/filtros-pipeline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MultiSelectPessoas } from "@/components/crm/multi-select-pessoas";
import {
  chaveDaSelecao,
  listaDoFiltro,
  passaNaSelecao,
  valorParaSalvar,
} from "@/lib/filtro-multiplo";
import { EtapasVisiveis, useEtapasOcultas } from "@/components/kanban/etapas-ocultas";
import {
  AlternarVistaDoQuadro,
  TabelaDoQuadro,
  useVistaDoQuadro,
} from "@/components/quadros/vista-do-quadro";
import { NovoNegocioButton } from "@/components/comercial/novo-negocio";
import { BotaoMesclar } from "@/components/mescla/mesclar-dialog";
import { useAuth } from "@/lib/use-auth";
import {
  ultimaVisao,
  useSavedViews,
  ViewTabs,
  type SavedView,
} from "@/components/crm/list-controls";
import {
  FILTROS_DE_TIPO,
  passaNoFiltroDeTipo,
  tipoDoNegocio,
  type FiltroDeTipo,
} from "@/lib/comercial/tipo-do-negocio";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/comercial-pipeline")({
  component: () => <PipelinePage />,
  head: () => ({ meta: [{ title: "Pipeline comercial | Grou Compass" }] }),
});

type Deal = {
  id: string;
  nome: string | null;
  amount: number | null;
  pipeline_id?: string | null;
  stage_id: string | null;
  executivo_user_id: string | null;
  tipo_venda?: string | null;
  temperatura: string | null;
  reuniao_em: string | null;
  ordem_compra_em: string | null;
  proposta_aceita_em: string | null;
  fonte: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  proximo_passo?: string | null;
  proximo_passo_em?: string | null;
  congelado_ate?: string | null;
  congelado_motivo?: string | null;
  companies?: { id: string; nome: string | null } | null;
  /** Contato principal da negociação. Inativo continua no card, marcado. */
  contato?: {
    id: string;
    nome: string | null;
    cargo: string | null;
    ativo?: boolean | null;
  } | null;
};

type Stage = {
  id: string;
  pipeline_id: string;
  nome: string;
  slug: string;
  ordem: number;
  probabilidade: number;
  kind: string;
};

type Funil = FunilLista;

/**
 * Visão salva do pipeline, por pessoa. "eu" é quem está olhando: a mesma visão
 * padrão serve para cada comercial abrir no próprio pipeline.
 *
 * Funil e executivo aceitam vários (lista). Um só continua salvo como texto,
 * como nas visões antigas, que seguem valendo.
 */
type VisaoPipeline = {
  funil: string | string[];
  executivo: string | string[];
  tipo: FiltroDeTipo;
  fechados: boolean;
  filtros: FiltrosPipeline;
};
const VISOES_PADRAO: SavedView<VisaoPipeline>[] = [
  { id: "meu", label: "Meu pipeline", filters: { funil: "todos", executivo: "eu", tipo: "todos" } },
  {
    id: "meus-novos",
    label: "Meus novos",
    filters: { funil: "todos", executivo: "eu", tipo: "novo" },
  },
  {
    id: "minha-carteira",
    label: "Minha carteira",
    filters: { funil: "todos", executivo: "eu", tipo: "carteira" },
  },
  {
    id: "time",
    label: "Todo o time",
    filters: { funil: "todos", executivo: "todos", tipo: "todos" },
  },
];

const STAGE_TONE: Record<string, string> = {
  won: "text-emerald-600 dark:text-emerald-400",
  lost: "text-muted-foreground",
};

const TEMP_TONE: Record<string, string> = {
  quente: "text-red-500",
  morno: "text-amber-500",
  frio: "text-sky-500",
};

/** Cor do tipo de venda quando os funis estão juntos na mesma coluna. */
const COR_TIPO: Record<string, string> = {
  "novos-negocios": "bg-sky-500",
  "up-sell-recompra": "bg-violet-500",
  "cross-sell-cliente": "bg-amber-500",
  indicacao: "bg-emerald-500",
};

/**
 * Kanban do funil comercial. A gestora pediu kanban em todas as áreas, e no
 * comercial ele é por pipeline, porque cada funil (novos negócios, cross sell,
 * up sell, indicação) tem jornada própria. "Todos" junta os funis de Vendas
 * e quebra cada coluna pelo tipo de venda.
 */
/**
 * `meuPipeline`: o item "Pipeline" do menu Comercial (pedido dos executivos,
 * 07/12/2026) — abre sempre na visão "Meu pipeline" (os negócios da pessoa em
 * todos os funis de Vendas) e no kanban, com a escolha de vista guardada à parte.
 */
export function PipelinePage({ meuPipeline = false }: { meuPipeline?: boolean } = {}) {
  const irParaNegocio = useNavigate();
  const [vista, setVista] = useVistaDoQuadro(meuPipeline ? "comercial-meu" : "comercial");
  const fn = useServerFn(listComercialDeals);
  const fnFiltro = useServerFn(interpretarFiltroDoPipeline);
  // Funis e executivos marcados; vazio = todos. `undefined` = a tela ainda não
  // escolheu funil (o servidor abre no primeiro).
  const [funisSel, setFunisSel] = useState<string[] | undefined>(undefined);
  const [executivosSel, setExecutivosSel] = useState<string[]>([]);
  // Um só vai para o servidor como antes; vários pedem "todos" e a tela filtra,
  // com a mesma regra de responsável do servidor.
  const pipelineId =
    funisSel === undefined ? undefined : funisSel.length === 1 ? funisSel[0] : "todos";
  const executivo = executivosSel.length === 1 ? executivosSel[0] : "todos";
  const [filtros, setFiltros] = useState<FiltrosPipeline>(filtrosVazios);
  // O funil sem as colunas de fechado esconde justamente a venda: quem procura
  // um negócio ganho no kanban não achava nada.
  const [mostrarFechados, setMostrarFechados] = useState(false);
  // Congelado = o cliente decide mais adiante: fora do funil até a data.
  const [mostrarCongelados, setMostrarCongelados] = useState(false);
  // Novo × carteira (up-sell, cross-sell): vale em qualquer funil.
  const [tipoNegocio, setTipoNegocio] = useState<FiltroDeTipo>("todos");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const chaveVista = `${chaveDaSelecao(funisSel ?? [])}|${chaveDaSelecao(executivosSel)}|${mostrarFechados}|${mostrarCongelados}|${tipoNegocio}|${JSON.stringify(filtros)}`;
  const { user } = useAuth();
  const visoes = useSavedViews<VisaoPipeline>("pipeline-comercial", VISOES_PADRAO);
  // Se as visões não chegarem (banco fora do ar), o quadro abre do mesmo jeito.
  const [semVisao, setSemVisao] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSemVisao(true), 4000);
    return () => clearTimeout(t);
  }, []);
  const [visaoId, setVisaoId] = useState("");
  const aplicarVisao = (v: SavedView<VisaoPipeline>) => {
    const f = v.filters;
    setVisaoId(v.id);
    setFunisSel(listaDoFiltro(f.funil));
    setExecutivosSel(
      listaDoFiltro(f.executivo)
        .map((id) => (id === "eu" ? (user?.id ?? "") : id))
        .filter(Boolean),
    );
    setTipoNegocio(f.tipo ?? "todos");
    setMostrarFechados(!!f.fechados);
    setFiltros({ ...filtrosVazios(), ...(f.filtros ?? {}) });
  };
  useEffect(() => {
    // Volta à última visão aberta; espera as visões carregarem para achá-la.
    const lembrada = ultimaVisao("pipeline-comercial");
    if (!visaoId && user?.id && lembrada) {
      const v = visoes.views.find((x) => x.id === lembrada);
      if (v) {
        aplicarVisao(v);
        return;
      }
      if (visoes.views.length === 0 && !semVisao) return;
    }
    if (!visaoId && user?.id && meuPipeline) {
      const minha =
        visoes.views.find((v) => v.id === "meu") ??
        visoes.views.find(
          (v) =>
            v.filters.executivo === "eu" &&
            (v.filters.funil ?? "todos") === "todos" &&
            (v.filters.tipo ?? "todos") === "todos",
        ) ??
        VISOES_PADRAO[0];
      aplicarVisao(minha);
      return;
    }
    if (!visaoId && user?.id && visoes.views[0]) aplicarVisao(visoes.views[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visaoId, user?.id, visoes.views, semVisao]);
  const estadoAtual = (): VisaoPipeline => ({
    funil: valorParaSalvar(funisSel ?? []),
    executivo: valorParaSalvar(executivosSel.map((id) => (id === user?.id ? "eu" : id))),
    tipo: tipoNegocio,
    fechados: mostrarFechados,
    filtros,
  });
  const visaoAtiva = visoes.views.find((v) => v.id === visaoId) ?? null;
  const normalizar = (f: Partial<VisaoPipeline>) =>
    JSON.stringify({
      funil: chaveDaSelecao(listaDoFiltro(f.funil)),
      executivo: chaveDaSelecao(listaDoFiltro(f.executivo)),
      tipo: f.tipo ?? "todos",
      fechados: !!f.fechados,
      filtros: { ...filtrosVazios(), ...(f.filtros ?? {}) },
    });
  const visaoMudou = visaoAtiva
    ? normalizar(estadoAtual()) !== normalizar(visaoAtiva.filters)
    : false;
  const comAviso = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar a visão");
    }
  };
  const [janela, setJanela] = useState<{ chave: string; levas: Record<string, number> }>({
    chave: "",
    levas: {},
  });

  const { data, isLoading } = useQuery({
    queryKey: [
      "comercial-pipeline",
      pipelineId,
      executivo,
      mostrarFechados,
      filtros.criadoDe,
      filtros.criadoAte,
      filtros.fechadoDe,
      filtros.fechadoAte,
    ],
    queryFn: () =>
      fn({
        data: {
          ...(pipelineId ? { pipelineId } : {}),
          ...(executivo !== "todos" ? { executivoId: executivo } : {}),
          ...(mostrarFechados ? { somenteAbertos: false } : {}),
          ...(filtros.criadoDe ? { criadoDe: filtros.criadoDe } : {}),
          ...(filtros.criadoAte ? { criadoAte: filtros.criadoAte } : {}),
          ...(filtros.fechadoDe ? { fechadoDe: filtros.fechadoDe } : {}),
          ...(filtros.fechadoAte ? { fechadoAte: filtros.fechadoAte } : {}),
        },
      }),
    staleTime: 30_000,
    // Espera a visão da pessoa: abrir em "todos" e logo trocar pesava à toa.
    enabled: !!visaoId || semVisao,
  });

  const funis = (data?.pipelines ?? []) as Funil[];
  const funilSelecionado = pipelineId ?? data?.pipelineId;
  const vendoTodos = funilSelecionado === "todos";
  const slugDoFunil = new Map(funis.map((p) => [p.id, p.slug]));
  const tipoDe = (d: Deal) =>
    tipoDoNegocio({ tipoVenda: d.tipo_venda, slugDoFunil: slugDoFunil.get(d.pipeline_id ?? "") });
  const passaTipo = (d: Deal) => passaNoFiltroDeTipo(tipoDe(d), tipoNegocio);
  const tipoAtivo = tipoNegocio !== "todos";
  const mostrarTipos = vendoTodos;

  // Fase Agenda (reunião marcada pela SDR): primeira coluna, fora do total.
  const etapasDaAgenda = new Set(
    ((data?.stages ?? []) as Stage[]).filter((s) => ehFaseAgenda(s.slug)).map((s) => s.id),
  );
  const naAgenda = (d: Deal) => !!d.stage_id && etapasDaAgenda.has(d.stage_id);
  const todasAsEtapas = ((data?.stages ?? []) as Stage[])
    .filter((s) => mostrarFechados || s.kind === "open")
    .map((s) => (ehFaseAgenda(s.slug) ? { ...s, nome: ROTULO_FASE_AGENDA } : s))
    .sort(
      (a, b) => Number(ehFaseAgenda(b.slug)) - Number(ehFaseAgenda(a.slug)) || a.ordem - b.ordem,
    );
  const quadro = `comercial:${(data?.stages?.[0] as Stage | undefined)?.pipeline_id ?? pipelineId ?? "padrao"}`;
  const { ocultas: etapasOcultas } = useEtapasOcultas(quadro);
  const stages = todasAsEtapas.filter((s) => !etapasOcultas.has(s.id));
  const todosDeals = useMemo(() => {
    const lista = (data?.deals ?? []) as Deal[];
    const variosFunis = (funisSel?.length ?? 0) > 1;
    const variosExecutivos = executivosSel.length > 1;
    if (!variosFunis && !variosExecutivos) return lista;
    return lista.filter(
      (d) =>
        (!variosFunis || (!!d.pipeline_id && funisSel!.includes(d.pipeline_id))) &&
        (!variosExecutivos || passaNaSelecao(d.executivo_user_id, executivosSel, "sem")),
    );
  }, [data?.deals, funisSel, executivosSel]);
  const semCongelar = mostrarCongelados ? todosDeals : todosDeals.filter((d) => !d.congelado_ate);
  const filtrados = filtrarNegocios(semCongelar, filtros);
  const visiveis = filtrados.filter(passaTipo);
  const baseDoQuadro = semCongelar.filter(passaTipo);
  const somaVisivel = visiveis
    .filter((d) => !naAgenda(d))
    .reduce((a, d) => a + Number(d.amount ?? 0), 0);
  const comFiltro = temFiltroEstruturado(filtros);
  const paraContar = filtrados;
  const congelados = todosDeals.filter(passaTipo).filter((d) => !!d.congelado_ate);
  const nomeDe = new Map(
    (data?.profiles ?? []).map(
      (p: { id: string; full_name: string | null; email: string | null }) => [
        p.id,
        p.full_name || p.email || p.id,
      ],
    ),
  );
  // Responsável = executivo da reunião ou, sem ele, o dono do negócio (o
  // servidor já devolve assim). A lista guarda quem já apareceu, para não
  // encolher quando se filtra um executivo.
  const [vistos, setVistos] = useState<string[]>([]);
  useEffect(() => {
    const novos = ((data?.deals ?? []) as Deal[])
      .map((d) => d.executivo_user_id)
      .filter(Boolean) as string[];
    setVistos((v) => (novos.every((id) => v.includes(id)) ? v : [...new Set([...v, ...novos])]));
  }, [data?.deals]);
  const executivos = vistos
    .filter((id) => id !== user?.id)
    .sort((a, b) => String(nomeDe.get(a) ?? a).localeCompare(String(nomeDe.get(b) ?? b)));

  const pessoas = useMemo(
    () =>
      (
        (data?.profiles ?? []) as Array<{
          id: string;
          full_name: string | null;
          email: string | null;
        }>
      ).map((p) => ({ id: p.id, nome: p.full_name || p.email || p.id })),
    [data?.profiles],
  );
  const etapasContexto = useMemo(
    () =>
      ((data?.stages ?? []) as Stage[])
        .slice()
        .sort((a, b) => a.ordem - b.ordem)
        .map((s) => ({ id: s.id, nome: s.nome, kind: s.kind })),
    [data?.stages],
  );
  const fontes = useMemo(() => {
    const s = new Set<string>();
    for (const d of todosDeals) {
      const f = d.fonte?.trim();
      if (f) s.add(f);
    }
    return [...s].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [todosDeals]);
  const temperaturasExtras = useMemo(() => {
    const conhecidas = new Set(["quente", "morno", "frio"]);
    const s = new Set<string>();
    for (const d of todosDeals) {
      const t = d.temperatura?.trim();
      if (t && !conhecidas.has(t)) s.add(t);
    }
    return [...s].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [todosDeals]);
  const contextoFiltro: ContextoFiltro = {
    executivos: pessoas,
    etapas: etapasContexto,
    fontes,
    meuId: user?.id ?? null,
  };
  const chips = chipsDoEstado({
    filtros,
    executivoIds: executivosSel,
    mostrarFechados,
    etapas: etapasContexto,
    nomeExecutivo: (id) => nomeDe.get(id) ?? pessoas.find((p) => p.id === id)?.nome ?? id,
  });

  function aplicarEstado(next: {
    filtros: FiltrosPipeline;
    executivoIds: string[];
    mostrarFechados: boolean;
  }) {
    setFiltros(next.filtros);
    setExecutivosSel(next.executivoIds);
    setMostrarFechados(next.mostrarFechados);
  }

  function limparFiltros() {
    aplicarEstado({ filtros: filtrosVazios(), executivoIds: [], mostrarFechados: false });
  }

  async function lerFrase(frase: string) {
    let lido;
    try {
      lido = await fnFiltro({
        data: {
          frase,
          executivos: pessoas,
          etapas: etapasContexto,
          fontes,
          meuId: user?.id ?? null,
        },
      });
    } catch {
      lido = { ...parsearFiltroNatural(frase, contextoFiltro), origem: "local" as const };
    }
    if (interpretacaoVazia(lido)) {
      return {
        ok: false,
        nota: "Não encontrei filtros nessa frase. Tente “quentes acima de 10 mil criados este mês”.",
      };
    }
    setFiltros(lido.filtros);
    if (lido.cabecalho.executivoIds) setExecutivosSel(lido.cabecalho.executivoIds);
    if (typeof lido.cabecalho.mostrarFechados === "boolean") {
      setMostrarFechados(lido.cabecalho.mostrarFechados);
    }
    const prefixo = lido.origem === "ia" ? "IA" : "Leitura local";
    return { ok: true, nota: lido.explicacao ? `${prefixo} · ${lido.explicacao}` : prefixo };
  }

  const nomeEscolhido = funis.find((p) => p.id === funilSelecionado)?.nome;
  const quantosFunis = funisSel?.length ?? 0;
  const onde =
    quantosFunis > 1
      ? `em ${quantosFunis} funis`
      : vendoTodos
        ? "nos funis de Vendas"
        : nomeEscolhido
          ? `em ${nomeEscolhido}`
          : "neste funil";
  const levas = janela.chave === chaveVista ? janela.levas : {};
  const carregarMais = (chave: string) =>
    setJanela((j) => {
      const atuais = j.chave === chaveVista ? j.levas : {};
      return {
        chave: chaveVista,
        levas: { ...atuais, [chave]: (atuais[chave] ?? CARDS_POR_LEVA) + CARDS_POR_LEVA },
      };
    });
  const stagesVisiveis = stages.filter((s) => {
    if (filtros.etapas.length > 0 && !filtros.etapas.includes(s.id)) return false;
    if (vendoTodos && tipoAtivo && !visiveis.some((d) => d.stage_id === s.id)) return false;
    return true;
  });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-col gap-2 border-b border-border px-4 py-3 lg:px-6">
        <ViewTabs
          views={visoes.views}
          activeId={visaoId}
          lembrarComo="pipeline-comercial"
          dirty={visaoMudou}
          onSelect={aplicarVisao}
          onCreate={() => {
            const nome = window.prompt("Nome da nova visão (com os filtros atuais)");
            if (!nome?.trim()) return;
            void comAviso(async () => {
              const id = await visoes.addView(nome.trim().slice(0, 60), estadoAtual());
              if (id) setVisaoId(id);
            }, "Visão criada");
          }}
          onRename={(id) => {
            const atual = visoes.views.find((v) => v.id === id);
            const nome = window.prompt("Novo nome da visão", atual?.label ?? "");
            if (!nome?.trim()) return;
            void comAviso(() => visoes.renameView(id, nome.trim().slice(0, 60)), "Visão renomeada");
          }}
          onSaveFilters={(id) =>
            void comAviso(() => visoes.updateView(id, estadoAtual()), "Filtros salvos na visão")
          }
          onDuplicate={(id) => {
            const v = visoes.views.find((x) => x.id === id);
            if (v)
              void comAviso(
                () => visoes.addView(`${v.label} (cópia)`.slice(0, 60), v.filters),
                "Visão duplicada",
              );
          }}
          onMove={(id, dir) => void comAviso(() => visoes.moveView(id, dir), "Visão movida")}
          onRemove={(id) => {
            const v = visoes.views.find((x) => x.id === id);
            if (!v || !window.confirm(`Excluir a visão "${v.label}"?`)) return;
            void comAviso(async () => {
              await visoes.removeView(id);
              const outra = visoes.views.find((x) => x.id !== id);
              if (visaoId === id && outra) aplicarVisao(outra);
            }, "Visão excluída");
          }}
          onRestore={() => {
            if (
              !window.confirm("Voltar às visões padrão? As suas visões do pipeline serão apagadas.")
            )
              return;
            void comAviso(async () => {
              await visoes.restoreDefaults();
              setVisaoId("");
            }, "Visões padrão restauradas");
          }}
        />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">Pipeline comercial</h1>
            <p className="text-[12px] text-muted-foreground">
              {comFiltro
                ? `${visiveis.length} de ${baseDoQuadro.length} ${mostrarFechados ? "negócios" : "negócios abertos"} · ${moeda(somaVisivel)}`
                : textoDaListagem({
                    quantidade: visiveis.length,
                    fechados: mostrarFechados,
                    onde,
                  })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AlternarVistaDoQuadro valor={vista} onChange={setVista} />
            <BotaoMesclar
              entidade="negocio"
              rotulo={marcados.size > 1 ? `Mesclar ${marcados.size}` : "Mesclar"}
              selecionados={visiveis
                .filter((d) => marcados.has(d.id))
                .map((d) => ({
                  id: d.id,
                  nome: d.nome ?? "Negócio",
                  detalhe: d.companies?.nome ?? undefined,
                }))}
            />
            <NovoNegocioButton />
            <MultiSelectPessoas
              className="w-52"
              aria-label="Funil"
              todos="Todos os funis de Vendas"
              plural="funis"
              buscar="Buscar funil…"
              opcoes={funis.map((p) => ({ id: p.id, nome: p.nome }))}
              value={
                funisSel ??
                (data?.pipelineId && data.pipelineId !== "todos" ? [data.pipelineId] : [])
              }
              onChange={setFunisSel}
            />
            <MultiSelectPessoas
              className="w-44"
              aria-label="Executivo"
              todos="Todos os executivos"
              plural="executivos"
              buscar="Buscar executivo…"
              icone={<UserIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
              especiais={[
                ...(user?.id ? [{ id: user.id, nome: "Só os meus" }] : []),
                { id: "sem", nome: "Sem responsável" },
              ]}
              opcoes={executivos.map((id) => ({ id, nome: String(nomeDe.get(id) ?? id) }))}
              nomeDe={(id) => nomeDe.get(id)}
              value={executivosSel}
              onChange={setExecutivosSel}
            />
            {/* O que aparece no quadro: escolha com o estado à vista, não um botão que inverte. */}
            <div
              role="radiogroup"
              aria-label="Negócios no quadro"
              className="flex h-8 items-center rounded-md border bg-background p-0.5 text-xs"
            >
              {(
                [
                  [false, "Só abertos"],
                  [true, "Com ganhos e perdas"],
                ] as const
              ).map(([v, rotulo]) => (
                <button
                  key={rotulo}
                  type="button"
                  role="radio"
                  aria-checked={mostrarFechados === v}
                  onClick={() => setMostrarFechados(v)}
                  className={`flex h-full items-center gap-1 rounded px-2.5 ${mostrarFechados === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {v && <CheckCircle2 className="h-3.5 w-3.5" />}
                  {rotulo}
                </button>
              ))}
            </div>
            {congelados.length > 0 && (
              <Button
                size="sm"
                variant={mostrarCongelados ? "default" : "outline"}
                className="h-8 text-xs"
                onClick={() => setMostrarCongelados((v) => !v)}
              >
                <Snowflake className="mr-1 h-3.5 w-3.5" />
                {mostrarCongelados
                  ? `Congelados à vista (${congelados.length})`
                  : `Ver congelados (${congelados.length})`}
              </Button>
            )}
            <FiltrosDoPipeline
              filtros={filtros}
              onFiltros={setFiltros}
              onMostrarFechados={setMostrarFechados}
              etapas={etapasContexto}
              fontes={fontes}
              temperaturasExtras={temperaturasExtras}
              quantidade={chips.length}
              resumo={`${visiveis.length} ${visiveis.length === 1 ? "negócio" : "negócios"} · ${moeda(somaVisivel)}`}
              onFrase={lerFrase}
              onLimpar={limparFiltros}
            />
            <EtapasVisiveis
              quadro={quadro}
              etapas={todasAsEtapas.map((s) => ({ id: s.id, nome: s.nome }))}
              contagem={(id) => visiveis.filter((d) => d.stage_id === id).length}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-muted-foreground">Tipo de negócio</span>
          {FILTROS_DE_TIPO.map((t) => {
            const n = paraContar.filter((d) => passaNoFiltroDeTipo(tipoDe(d), t.id)).length;
            return (
              <Button
                key={t.id}
                type="button"
                size="sm"
                variant={tipoNegocio === t.id ? "default" : "outline"}
                className="h-7 text-[11px]"
                title={t.dica}
                onClick={() => setTipoNegocio(t.id)}
              >
                {t.rotulo}
                <span className="ml-1 tabular-nums opacity-70">{n}</span>
              </Button>
            );
          })}
        </div>
        {data?.fechadosLimitados && (
          <p className="text-[11px] text-amber-700 dark:text-amber-400">
            Fechados: os {data.fechadosCarregados.toLocaleString("pt-BR")} mais recentes. Os
            negócios abertos estão todos.
          </p>
        )}
      </header>

      <ChipsDosFiltros
        chips={chips}
        onRemover={(id) =>
          aplicarEstado(removerChip({ filtros, executivoIds: executivosSel, mostrarFechados }, id))
        }
        onLimpar={limparFiltros}
      />

      {isLoading ? (
        <p className="p-6 text-[13px] text-muted-foreground">Carregando…</p>
      ) : stages.length === 0 ? (
        <p className="p-6 text-[13px] text-muted-foreground">
          Esse funil ainda não tem etapas configuradas.
        </p>
      ) : stagesVisiveis.length === 0 ? (
        <p className="p-6 text-[13px] text-muted-foreground">
          {filtros.etapas.length > 0 ? (
            <>
              Nenhuma etapa visível com esses filtros.{" "}
              <button
                type="button"
                className="text-primary hover:underline"
                onClick={limparFiltros}
              >
                Limpar filtros
              </button>
            </>
          ) : (
            <>Nenhum negócio {mostrarFechados ? "" : "aberto "}neste tipo de venda.</>
          )}
        </p>
      ) : vista === "lista" ? (
        <TabelaDoQuadro
          linhas={visiveis}
          vazio="Nenhum negócio neste filtro."
          onAbrir={(d) => irParaNegocio({ to: "/negocio/$id", params: { id: d.id } })}
          selecao={{
            marcados,
            onToggle: (d) =>
              setMarcados((atual) => {
                const proximo = new Set(atual);
                if (proximo.has(d.id)) proximo.delete(d.id);
                else proximo.add(d.id);
                return proximo;
              }),
          }}
          colunas={[
            { id: "nome", titulo: "Negócio", valor: (d) => d.nome },
            { id: "empresa", titulo: "Empresa", valor: (d) => d.companies?.nome ?? "" },
            {
              id: "etapa",
              titulo: "Etapa",
              valor: (d) => stages.find((s) => s.id === d.stage_id)?.nome ?? "",
            },
            {
              id: "valor",
              titulo: "Valor",
              valor: (d) => Number(d.amount ?? 0),
              render: (d) => (Number(d.amount ?? 0) > 0 ? moeda(Number(d.amount)) : "—"),
            },
            {
              id: "executivo",
              titulo: "Responsável",
              valor: (d) => (d.executivo_user_id ? (nomeDe.get(d.executivo_user_id) ?? "") : ""),
            },
            { id: "temperatura", titulo: "Temperatura", valor: (d) => d.temperatura },
          ]}
        />
      ) : (
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-4 lg:p-6">
          {stagesVisiveis.map((s) => (
            <Coluna
              key={s.id}
              stage={s}
              deals={visiveis.filter((d) => d.stage_id === s.id)}
              mostrarTipos={mostrarTipos}
              funis={funis}
              levas={levas}
              onMais={carregarMais}
              nomeDe={nomeDe}
            />
          ))}
        </div>
      )}

      <footer className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground lg:px-6">
        Clique no card para trabalhar o negócio. Venda só entra como ganha com a ordem de compra
        registrada. A conta e o valor de cada etapa usam todos os negócios, mesmo quando a coluna
        ainda não desenhou todos os cards.{" "}
        <Link to="/comercial" className="text-primary hover:underline">
          Ver funil e metas
        </Link>
      </footer>
    </div>
  );
}

function Coluna({
  stage,
  deals,
  mostrarTipos,
  funis,
  levas,
  onMais,
  nomeDe,
}: {
  stage: Stage;
  deals: Deal[];
  mostrarTipos: boolean;
  funis: Funil[];
  levas: Record<string, number>;
  onMais: (chave: string) => void;
  nomeDe: Map<string, string>;
}) {
  const total = deals.reduce((a, d) => a + Number(d.amount ?? 0), 0);
  const blocos = mostrarTipos
    ? gruposPorTipo(deals, funis)
    : [{ funil: null as Funil | null, deals }];

  return (
    <div className="flex w-[260px] shrink-0 flex-col">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <p
          className={`truncate text-[12px] font-semibold ${STAGE_TONE[stage.kind] ?? ""}`}
          title={stage.nome}
        >
          {stage.nome}
        </p>
        {/* Em ganho e perda a probabilidade não diz nada: já aconteceu. */}
        {ehFaseAgenda(stage.slug) ? (
          <Badge
            variant="outline"
            className="text-[9px]"
            title="Reunião marcada pela SDR: ainda não é oportunidade"
          >
            fora do total
          </Badge>
        ) : (
          stage.kind === "open" && (
            <Badge variant="outline" className="text-[9px]">
              {stage.probabilidade}%
            </Badge>
          )
        )}
      </div>
      <p className="mb-2 text-[11px] text-muted-foreground">
        {deals.length} · {moeda(total)}
      </p>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {deals.length === 0 && (
          <p className="rounded-md border border-dashed border-border p-3 text-center text-[11px] text-muted-foreground">
            vazio
          </p>
        )}
        {blocos.map((bloco) => {
          const chave = `${stage.id}:${bloco.funil?.id ?? "_"}`;
          const { visiveis, restantes } = recortarCards(
            bloco.deals,
            levas[chave] ?? CARDS_POR_LEVA,
          );
          const soma = bloco.deals.reduce((a, d) => a + Number(d.amount ?? 0), 0);
          return (
            <div
              key={chave}
              className={`space-y-2 ${bloco.funil ? "border-t border-border pt-2 first:border-0 first:pt-0" : ""}`}
            >
              {bloco.funil && (
                <div className="flex items-baseline justify-between gap-1">
                  <p
                    className="flex min-w-0 items-center gap-1 truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
                    title={bloco.funil.nome}
                  >
                    <span
                      className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${COR_TIPO[bloco.funil.slug] ?? "bg-muted-foreground"}`}
                    />
                    <span className="truncate">{bloco.funil.nome}</span>
                  </p>
                  <p className="shrink-0 text-[10px] text-muted-foreground">
                    {bloco.deals.length} · {moeda(soma)}
                  </p>
                </div>
              )}
              {visiveis.map((d) => (
                <Cartao
                  key={d.id}
                  deal={d}
                  nome={d.executivo_user_id ? nomeDe.get(d.executivo_user_id) : undefined}
                  cor={mostrarTipos ? COR_TIPO[bloco.funil?.slug ?? ""] : undefined}
                />
              ))}
              {restantes > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 w-full text-[11px]"
                  onClick={() => onMais(chave)}
                >
                  Carregar mais ({restantes})
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Cartao({ deal, nome, cor }: { deal: Deal; nome?: string; cor?: string }) {
  return (
    <Link
      to="/negocio/$id"
      params={{ id: deal.id }}
      className="surface-panel block space-y-1 p-2.5 transition-colors hover:border-primary/50"
    >
      {cor && <span className={`block h-0.5 w-6 rounded-full ${cor}`} />}
      <p className="truncate text-[12px] font-medium" title={deal.nome ?? ""}>
        {deal.nome || "Sem nome"}
      </p>
      {deal.companies?.nome && (
        <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
          <Building2 className="h-3 w-3 shrink-0" />
          {deal.companies.nome}
        </p>
      )}
      {deal.contato?.nome && (
        <p
          className="flex items-center gap-1 truncate text-[11px] text-muted-foreground"
          title={[
            deal.contato.nome,
            deal.contato.cargo,
            deal.contato.ativo === false ? "arquivado" : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        >
          <UserRound className="h-3 w-3 shrink-0" />
          {deal.contato.nome}
          {deal.contato.ativo === false ? " · arquivado" : ""}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-muted-foreground">
        {Number(deal.amount ?? 0) > 0 && (
          <span className="font-semibold text-foreground">{moeda(Number(deal.amount))}</span>
        )}
        {deal.temperatura && (
          <span className={`inline-flex items-center gap-0.5 ${TEMP_TONE[deal.temperatura] ?? ""}`}>
            <Flame className="h-3 w-3" />
            {deal.temperatura}
          </span>
        )}
        {deal.reuniao_em && (
          <span className="inline-flex items-center gap-0.5">
            <CalendarDays className="h-3 w-3" />
            {format(new Date(deal.reuniao_em), "dd/MM", { locale: ptBR })}
          </span>
        )}
        {/* O card que veio da carteira precisa se identificar:
            o executivo não pediu por ele, ele chegou. */}
        {deal.fonte === "Sinalização do CS" && (
          <span className="inline-flex items-center gap-0.5 text-violet-600 dark:text-violet-400">
            <Sparkles className="h-3 w-3" />
            do CS
          </span>
        )}
        {deal.congelado_ate && (
          <span
            className="inline-flex items-center gap-0.5 text-sky-600 dark:text-sky-400"
            title={deal.congelado_motivo ?? undefined}
          >
            <Snowflake className="h-3 w-3" />
            congelado até {format(new Date(`${deal.congelado_ate}T12:00:00`), "dd/MM/yy")}
          </span>
        )}
        {deal.ordem_compra_em && (
          <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
            <FileCheck2 className="h-3 w-3" />
            OC
          </span>
        )}
      </div>
      {nome && <p className="truncate text-[10px] text-muted-foreground">{nome}</p>}
    </Link>
  );
}
