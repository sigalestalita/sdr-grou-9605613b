import {
  ConstrutorDeRegras,
  EmpresasEscolhidas,
} from "@/components/email-marketing/construtor-de-regras";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Download,
  FileUp,
  Filter,
  List,
  Loader2,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  apagarSegmento,
  buscarEmpresasSegmento,
  exportarSegmento,
  importarListaDeEmails,
  listarSegmentos,
  opcoesDeSegmentacao,
  previaSegmento,
  salvarSegmento,
  valoresDoCampo,
  type Regras,
} from "@/lib/email-marketing.functions";
import { CAMPOS_SEGMENTO, OPERADORES } from "@/lib/email-marketing/campos";
import { lerListaDeEmails, MAX_CONTATOS_NA_LISTA } from "@/lib/email-marketing/lista";
import { downloadCsv } from "@/lib/export-csv";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";

export const Route = createFileRoute("/_app/email-marketing/segmentos")({
  // ?s=<id> abre a segmentação (link que a assistente manda depois de criar).
  validateSearch: (s: Record<string, unknown>): { s?: string } =>
    typeof s.s === "string" && /^[0-9a-f-]{36}$/i.test(s.s) ? { s: s.s } : {},
  component: SegmentosPage,
  head: () => ({
    meta: [
      { title: "Segmentações | Grou Compass" },
      {
        name: "description",
        content: "Públicos e regras de segmentação do e-mail marketing da Grou.",
      },
      { property: "og:title", content: "Segmentações | Grou Compass" },
      { property: "og:description", content: "Listas e públicos de campanhas do Compass." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

const REGRAS_VAZIAS: Regras = {
  base: "todos",
  origens: [],
  tipos: [],
  etapas: [],
  prioridades: [],
  responsaveis: [],
  carteiras: [],
  lista: null,
  sinaleiras: [],
  cliente: "",
  campanha_contem: "",
  conversao_contem: "",
  email_contem: "",
  converteu_desde: "",
  criado_desde: "",
  criado_ate: "",
  empresas: [],
  excluir_empresas: [],
  excluir_nomes: [],
  excluir_emails: [],
  excluir_segmentos: [],
  condicoes: [],
  grupos: [],
};
const SELECT = "h-9 w-full rounded-md border bg-background px-2 text-[13px]";

type Edicao = {
  id: string | null;
  /** "lista": segmentação por lista subida (planilha/colagem), sem regras. */
  tipo: "regras" | "lista";
  nome: string;
  descricao: string;
  regras: Regras;
};
const NOVA: Edicao = { id: null, tipo: "regras", nome: "", descricao: "", regras: REGRAS_VAZIAS };
const NOVA_LISTA: Edicao = { ...NOVA, tipo: "lista" };
type ListaEmEdicao = { texto: string; modo: "substituir" | "adicionar" };
const LISTA_VAZIA: ListaEmEdicao = { texto: "", modo: "adicionar" };

function SegmentosPage() {
  const qc = useQueryClient();
  const listarFn = useServerFn(listarSegmentos);
  const opcoesFn = useServerFn(opcoesDeSegmentacao);
  const salvarFn = useServerFn(salvarSegmento);
  const importarFn = useServerFn(importarListaDeEmails);
  const exportarFn = useServerFn(exportarSegmento);
  const apagarFn = useServerFn(apagarSegmento);

  const { data: segmentos, isLoading } = useQuery({
    queryKey: ["email-mkt", "segmentos"],
    queryFn: () => listarFn(),
  });
  const { data: opcoes } = useQuery({
    queryKey: ["email-mkt", "opcoes-segmentacao"],
    queryFn: () => opcoesFn(),
    staleTime: 5 * 60_000,
  });

  const [ed, setEdicao] = useState<Edicao>(NOVA);
  const [lista, setLista] = useState<ListaEmEdicao>(LISTA_VAZIA);
  const leitura = useMemo(() => lerListaDeEmails(lista.texto), [lista.texto]);
  // Trocar de segmentação descarta a lista colada e não salva.
  const setEd: typeof setEdicao = (v) => {
    setEdicao(v);
    if (typeof v !== "function") setLista(LISTA_VAZIA);
  };
  const setRegra = <K extends keyof Regras>(k: K, v: Regras[K]) =>
    setEd((e) => ({ ...e, regras: { ...e.regras, [k]: v } }));

  const abrir = (id: string) => {
    const s = segmentos?.find((x) => x.id === id);
    if (!s) return;
    setEd({
      id: s.id,
      tipo: s.regras?.lista ? "lista" : "regras",
      nome: s.nome,
      descricao: s.descricao ?? "",
      regras: { ...REGRAS_VAZIAS, ...(s.regras ?? {}) },
    });
  };

  const { s: abrirId } = Route.useSearch();
  const [abertoPeloLink, setAbertoPeloLink] = useState<string | null>(null);
  useEffect(() => {
    if (!abrirId || abertoPeloLink === abrirId || !segmentos) return;
    setAbertoPeloLink(abrirId);
    abrir(abrirId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirId, segmentos]);

  const salvar = useMutation({
    mutationFn: () => {
      if (!ed.nome.trim()) throw new Error("Dê um nome à segmentação");
      if (ed.tipo === "lista") {
        if (!ed.id && !leitura.contatos.length)
          throw new Error("Cole a lista ou escolha o arquivo antes de salvar");
        if (leitura.contatos.length > MAX_CONTATOS_NA_LISTA)
          throw new Error(
            `A lista passa de ${MAX_CONTATOS_NA_LISTA.toLocaleString("pt-BR")} e-mails; divida em partes`,
          );
        return importarFn({
          data: {
            id: ed.id,
            nome: ed.nome.trim(),
            descricao: ed.descricao.trim() || null,
            modo: lista.modo,
            contatos: leitura.contatos,
          },
        });
      }
      return salvarFn({
        data: {
          id: ed.id,
          nome: ed.nome.trim(),
          descricao: ed.descricao.trim() || null,
          regras: ed.regras,
        },
      });
    },
    onSuccess: (r) => {
      toast.success(`Segmentação salva · ${r.total.toLocaleString("pt-BR")} contatos`);
      setEdicao((e) => ({
        ...e,
        id: r.id,
        regras: e.tipo === "lista" ? { ...REGRAS_VAZIAS, lista: r.id } : e.regras,
      }));
      setLista(LISTA_VAZIA);
      qc.invalidateQueries({ queryKey: ["email-mkt", "previa-segmento"] });
      qc.invalidateQueries({ queryKey: ["email-mkt", "segmentos"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  // Baixa quem entra (todos, não só a amostra), já sem descadastrados.
  const baixar = useMutation({
    mutationFn: async () => {
      const lidosSemSalvar = ed.tipo === "lista" && (!ed.id || lista.texto.trim());
      if (lidosSemSalvar) return leitura.contatos;
      const regras = ed.tipo === "lista" ? { ...REGRAS_VAZIAS, lista: ed.id } : ed.regras;
      return exportarFn({ data: { regras } });
    },
    onSuccess: (linhas) => {
      if (!linhas.length) {
        toast.info("Ninguém nesta segmentação para baixar");
        return;
      }
      const nome =
        (ed.nome.trim() || "segmentacao")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^\w-]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .toLowerCase() || "segmentacao";
      downloadCsv(
        `${nome}-${new Date().toISOString().slice(0, 10)}.csv`,
        linhas.map((l) => ({ "E-mail": l.email, Nome: l.nome ?? "", Empresa: l.empresa ?? "" })),
        ["E-mail", "Nome", "Empresa"],
      );
      toast.success(`${linhas.length.toLocaleString("pt-BR")} contatos baixados`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao baixar"),
  });

  const apagar = useMutation({
    mutationFn: (id: string) => apagarFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Segmentação apagada");
      setEd(NOVA);
      qc.invalidateQueries({ queryKey: ["email-mkt", "segmentos"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  return (
    <div className="mx-auto grid max-w-[1400px] gap-4 p-4 lg:grid-cols-[260px_minmax(0,1fr)] lg:p-6">
      {/* Lista */}
      <Card className="h-fit overflow-hidden">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="section-label">Segmentações</p>
          <div className="flex gap-0.5">
            <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setEd(NOVA)}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Nova
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2"
              onClick={() => setEd(NOVA_LISTA)}
              title="Subir uma lista de e-mails (planilha ou colagem)"
            >
              <Upload className="mr-1 h-3.5 w-3.5" /> Lista
            </Button>
          </div>
        </div>
        <div className="max-h-[260px] overflow-y-auto lg:max-h-[calc(100vh-200px)]">
          {isLoading ? (
            <p className="p-3 text-[12px] text-muted-foreground">Carregando…</p>
          ) : !segmentos?.length ? (
            <p className="p-3 text-[12px] text-muted-foreground">
              Nenhuma ainda. Monte as regras ao lado e salve.
            </p>
          ) : (
            segmentos.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => abrir(s.id)}
                className={`flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left text-[13px] last:border-0 hover:bg-muted/50 ${ed.id === s.id ? "bg-primary/10" : ""}`}
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-1 truncate font-medium">
                    {s.regras?.lista && (
                      <List className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="Lista" />
                    )}
                    <span className="truncate">{s.nome}</span>
                  </span>
                  {s.descricao && (
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {s.descricao}
                    </span>
                  )}
                </span>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] tabular-nums">
                  {s.ultima_contagem != null ? s.ultima_contagem.toLocaleString("pt-BR") : "—"}
                </span>
              </button>
            ))
          )}
        </div>
      </Card>

      {/* Editor */}
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                {ed.tipo === "lista" ? (
                  <List className="h-4 w-4" />
                ) : (
                  <Filter className="h-4 w-4" />
                )}{" "}
                {ed.tipo === "lista"
                  ? ed.id
                    ? "Editar lista"
                    : "Nova lista de e-mails"
                  : ed.id
                    ? "Editar segmentação"
                    : "Nova segmentação"}
              </h2>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => salvar.mutate()} disabled={salvar.isPending}>
                  {salvar.isPending ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="mr-1 h-3.5 w-3.5" />
                  )}
                  Salvar
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEd(NOVA)}>
                  <Plus className="mr-1 h-3.5 w-3.5" /> Nova
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => baixar.mutate()}
                  disabled={baixar.isPending}
                  title="Baixar todos os contatos desta segmentação em CSV (abre no Excel)"
                >
                  {baixar.isPending ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="mr-1 h-3.5 w-3.5" />
                  )}
                  Baixar lista
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEd(NOVA_LISTA)}>
                  <Upload className="mr-1 h-3.5 w-3.5" /> Subir lista
                </Button>
                {ed.id && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    disabled={apagar.isPending}
                    onClick={() => {
                      if (ed.id && window.confirm(`Apagar a segmentação “${ed.nome}”?`))
                        apagar.mutate(ed.id);
                    }}
                  >
                    <Trash2 className="mr-1 h-3.5 w-3.5" /> Apagar
                  </Button>
                )}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Nome">
                <Input
                  value={ed.nome}
                  onChange={(e) => setEd({ ...ed, nome: e.target.value })}
                  maxLength={160}
                  placeholder={
                    ed.tipo === "lista"
                      ? "Ex.: Clientes do Maicon — convite evento"
                      : "Ex.: Leads de evento, últimos 6 meses"
                  }
                  className="text-[13px]"
                />
              </Campo>
              <Campo rotulo="Descrição (opcional)">
                <Input
                  value={ed.descricao}
                  onChange={(e) => setEd({ ...ed, descricao: e.target.value })}
                  maxLength={500}
                  className="text-[13px]"
                />
              </Campo>
            </div>
          </Card>

          {ed.tipo === "lista" ? (
            <ListaDeEmails
              existente={!!ed.id}
              lista={lista}
              onChange={setLista}
              leitura={leitura}
            />
          ) : (
            <>
              <Card className="space-y-3 p-4">
                <div>
                  <p className="section-label">Quem entra</p>
                  <p className="text-[12px] text-muted-foreground">
                    Monte as regras escolhendo o campo em cada linha (cliente, etapa, origem,
                    carteira, cargo, segmento…). Dentro de um grupo todas precisam valer. Para quem
                    bate em uma coisa <strong>ou</strong> outra, como no RD, use “Adicionar grupo
                    (OU)”.
                  </p>
                </div>
                <ConstrutorDeRegras
                  regras={ed.regras}
                  onChange={(r) => setEd((e) => ({ ...e, regras: r }))}
                />
              </Card>

              <Card className="space-y-3 p-4">
                <div>
                  <p className="section-label">Tirar da lista</p>
                  <p className="text-[12px] text-muted-foreground">
                    Quem bater em qualquer uma destas sai, mesmo cumprindo as regras acima. Ex.: os
                    clientes do Maicon, menos a Sicredi.
                  </p>
                </div>
                <TirarDaLista
                  regras={ed.regras}
                  setRegra={setRegra}
                  segmentos={(segmentos ?? [])
                    .filter((x) => x.id !== ed.id)
                    .map((x) => ({ id: x.id, nome: x.nome }))}
                />
              </Card>
            </>
          )}
        </div>

        <div className="min-w-0 xl:sticky xl:top-4 xl:self-start">
          {ed.tipo === "lista" && (!ed.id || lista.texto.trim()) ? (
            <PreviaDaLista leitura={leitura} />
          ) : ed.tipo === "lista" && ed.id ? (
            <PreviaSegmento regras={{ ...REGRAS_VAZIAS, lista: ed.id }} />
          ) : (
            <PreviaSegmento regras={ed.regras} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Exclusões: empresas escolhidas, nome de empresa contendo, e-mails/domínios e outras segmentações. */
function TirarDaLista({
  regras,
  setRegra,
  segmentos,
}: {
  regras: Regras;
  setRegra: <K extends keyof Regras>(k: K, v: Regras[K]) => void;
  segmentos: Array<{ id: string; nome: string }>;
}) {
  const [nome, setNome] = useState("");
  const [emailsTexto, setEmailsTexto] = useState(regras.excluir_emails.join("\n"));
  // Abrir outra segmentação troca a lista de e-mails do campo.
  const chaveEmails = regras.excluir_emails.join("\n");
  useEffect(() => setEmailsTexto(chaveEmails), [chaveEmails]);
  const addNome = () => {
    const t = nome.trim();
    if (t.length < 2) return;
    if (!regras.excluir_nomes.some((x) => x.toLowerCase() === t.toLowerCase()))
      setRegra("excluir_nomes", [...regras.excluir_nomes, t].slice(0, 30));
    setNome("");
  };
  const lerEmails = (texto: string) =>
    [
      ...new Set(
        texto
          .split(/[\s,;]+/)
          .map((x) => x.trim().toLowerCase())
          .filter((x) => x.length >= 3),
      ),
    ].slice(0, 2000);
  const chip =
    "inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-[12px] text-destructive";
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <p className="text-[12px] font-medium">Empresas</p>
        <EmpresasEscolhidas
          valor={regras.excluir_empresas}
          onChange={(v) => setRegra("excluir_empresas", v)}
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-[12px] font-medium">Empresas com o nome contendo</p>
        {regras.excluir_nomes.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {regras.excluir_nomes.map((n) => (
              <span key={n} className={chip}>
                {n}
                <button
                  type="button"
                  title="Tirar"
                  onClick={() =>
                    setRegra(
                      "excluir_nomes",
                      regras.excluir_nomes.filter((x) => x !== n),
                    )
                  }
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <Input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addNome();
              }
            }}
            placeholder="Ex.: sicredi (pega todas as cooperativas)"
            className="text-[13px]"
          />
          <Button type="button" size="sm" variant="outline" onClick={addNome}>
            Tirar
          </Button>
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-[12px] font-medium">E-mails ou domínios</p>
        <textarea
          value={emailsTexto}
          onChange={(e) => setEmailsTexto(e.target.value)}
          onBlur={() => setRegra("excluir_emails", lerEmails(emailsTexto))}
          rows={3}
          placeholder={"fulano@empresa.com.br\n@sicredi.com.br"}
          className="w-full rounded-md border bg-background px-3 py-2 text-[13px]"
        />
        <p className="text-[11px] text-muted-foreground">
          Um por linha (ou separados por vírgula). Domínio com ou sem @ tira também os subdomínios.
          {regras.excluir_emails.length > 0 && ` ${regras.excluir_emails.length} na lista.`}
        </p>
      </div>

      {segmentos.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[12px] font-medium">Quem está nestas segmentações</p>
          <div className="max-h-40 overflow-y-auto rounded-md border">
            {segmentos.map((sg) => (
              <label
                key={sg.id}
                className="flex cursor-pointer items-center gap-2 border-b px-2 py-1.5 text-[13px] last:border-0 hover:bg-muted/50"
              >
                <Checkbox
                  checked={regras.excluir_segmentos.includes(sg.id)}
                  onCheckedChange={(v) =>
                    setRegra(
                      "excluir_segmentos",
                      v
                        ? [...regras.excluir_segmentos, sg.id]
                        : regras.excluir_segmentos.filter((x) => x !== sg.id),
                    )
                  }
                />
                <span className="min-w-0 flex-1 truncate">{sg.nome}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function PreviaSegmento({ regras }: { regras: Regras }) {
  const fn = useServerFn(previaSegmento);
  const chave = JSON.stringify(regras);
  const [atrasada, setAtrasada] = useState(chave);
  useEffect(() => {
    const t = setTimeout(() => setAtrasada(chave), 600);
    return () => clearTimeout(t);
  }, [chave]);
  const { data, isFetching, error } = useQuery({
    queryKey: ["email-mkt", "previa-segmento", atrasada],
    queryFn: () => fn({ data: { regras: JSON.parse(atrasada) as Regras } }),
    placeholderData: keepPreviousData,
  });
  const calculando = isFetching || atrasada !== chave;

  return (
    <Card className="overflow-hidden">
      <div className="border-b p-4">
        <p className="section-label flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" /> Quem entra
          {calculando && <Loader2 className="h-3 w-3 animate-spin" />}
        </p>
        {error ? (
          <p className="mt-1 text-[12px] text-destructive">
            {error instanceof Error ? error.message : "Erro na prévia"}
          </p>
        ) : (
          <>
            <p
              className={`mt-1 text-3xl font-semibold tabular-nums ${calculando ? "opacity-60" : ""}`}
            >
              {data ? data.total.toLocaleString("pt-BR") : "…"}
            </p>
            <p className="text-[11px] text-muted-foreground">
              contatos com e-mail, já sem descadastrados
            </p>
          </>
        )}
      </div>
      <div className="max-h-[420px] overflow-y-auto">
        {data?.amostra.length ? (
          data.amostra.map((a) => (
            <div key={a.email} className="border-b px-4 py-2 text-[12px] last:border-0">
              <p className="truncate font-medium">{a.nome || a.email}</p>
              <p className="truncate text-muted-foreground">
                {a.email}
                {a.empresa ? ` · ${a.empresa}` : ""}
              </p>
            </div>
          ))
        ) : data ? (
          <p className="p-4 text-[12px] text-muted-foreground">Ninguém com essas regras.</p>
        ) : null}
        {data && data.total > data.amostra.length && (
          <p className="px-4 py-2 text-[11px] text-muted-foreground">
            Amostra de {data.amostra.length} de {data.total.toLocaleString("pt-BR")}.
          </p>
        )}
      </div>
    </Card>
  );
}

/** Lê .csv/.txt em UTF-8; se não for, em Windows-1252 (CSV salvo pelo Excel). */
async function lerArquivoDeTexto(f: File): Promise<string> {
  const bytes = await f.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function ListaDeEmails({
  existente,
  lista,
  onChange,
  leitura,
}: {
  existente: boolean;
  lista: ListaEmEdicao;
  onChange: (v: ListaEmEdicao) => void;
  leitura: ReturnType<typeof lerListaDeEmails>;
}) {
  const [arquivo, setArquivo] = useState<string | null>(null);
  const abrirArquivo = async (f: File | undefined) => {
    if (!f) return;
    if (/\.(xlsx?|ods|numbers)$/i.test(f.name)) {
      toast.error(
        "Planilha do Excel: selecione as colunas na planilha, copie e cole aqui — ou salve como CSV.",
      );
      return;
    }
    if (f.size > 8 * 1024 * 1024) {
      toast.error("Arquivo grande demais (máx. 8 MB)");
      return;
    }
    setArquivo(f.name);
    onChange({ ...lista, texto: await lerArquivoDeTexto(f) });
  };
  const n = leitura.contatos.length;
  return (
    <Card className="space-y-3 p-4">
      <div>
        <p className="section-label">Lista de e-mails</p>
        <p className="text-[12px] text-muted-foreground">
          Copie as colunas da planilha (e-mail, e se tiver, nome e empresa) e cole abaixo, ou
          escolha um arquivo .csv. Com cabeçalho, as colunas são achadas pelo nome. Descadastrados
          ficam de fora no envio.
        </p>
      </div>
      <textarea
        value={lista.texto}
        onChange={(e) => {
          setArquivo(null);
          onChange({ ...lista, texto: e.target.value });
        }}
        rows={10}
        spellCheck={false}
        placeholder={"E-mail\tNome\tEmpresa\nana@empresa.com.br\tAna Souza\tEmpresa X\n…"}
        className="w-full rounded-md border bg-background p-2 font-mono text-[12px]"
      />
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border px-3 text-[12px] font-medium hover:bg-muted/50">
          <FileUp className="h-3.5 w-3.5" /> Escolher arquivo .csv
          <input
            type="file"
            accept=".csv,.txt,.tsv,text/csv,text/plain,.xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              void abrirArquivo(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {arquivo && <span className="text-[12px] text-muted-foreground">{arquivo}</span>}
        {lista.texto && (
          <button
            type="button"
            className="text-[12px] text-muted-foreground hover:underline"
            onClick={() => {
              setArquivo(null);
              onChange({ ...lista, texto: "" });
            }}
          >
            limpar
          </button>
        )}
      </div>
      {existente && (
        <div className="flex flex-wrap gap-4 text-[12px]">
          <label className="flex items-center gap-1.5">
            <input
              type="radio"
              checked={lista.modo === "adicionar"}
              onChange={() => onChange({ ...lista, modo: "adicionar" })}
            />
            Juntar à lista que já existe
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="radio"
              checked={lista.modo === "substituir"}
              onChange={() => onChange({ ...lista, modo: "substituir" })}
            />
            Trocar a lista inteira por esta
          </label>
        </div>
      )}
      {lista.texto.trim() && (
        <p className="text-[12px]">
          <span className="font-medium">{n.toLocaleString("pt-BR")} e-mails</span> prontos
          {leitura.repetidos > 0 && ` · ${leitura.repetidos} repetidos (entram uma vez)`}
          {leitura.invalidas.length > 0 && (
            <span className="text-destructive">
              {" "}
              · {leitura.invalidas.length} linhas sem e-mail válido
            </span>
          )}
          {n > MAX_CONTATOS_NA_LISTA && (
            <span className="text-destructive">
              {" "}
              · passa do máximo de {MAX_CONTATOS_NA_LISTA.toLocaleString("pt-BR")}
            </span>
          )}
          . Clique em Salvar para {existente ? "atualizar a lista" : "criar a segmentação"}.
        </p>
      )}
      {leitura.invalidas.length > 0 && (
        <details className="text-[11px] text-muted-foreground">
          <summary className="cursor-pointer">Ver linhas ignoradas</summary>
          <ul className="mt-1 max-h-32 overflow-y-auto font-mono">
            {leitura.invalidas.slice(0, 50).map((l, i) => (
              <li key={i} className="truncate">
                {l}
              </li>
            ))}
          </ul>
        </details>
      )}
      {existente && !lista.texto.trim() && (
        <p className="text-[12px] text-muted-foreground">
          Para mudar quem está na lista, cole ou escolha outra lista acima. Para só renomear, mude o
          nome e salve.
        </p>
      )}
    </Card>
  );
}

function PreviaDaLista({ leitura }: { leitura: ReturnType<typeof lerListaDeEmails> }) {
  const amostra = leitura.contatos.slice(0, 15);
  return (
    <Card className="overflow-hidden">
      <div className="border-b p-4">
        <p className="section-label flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" /> Na lista
        </p>
        <p className="mt-1 text-3xl font-semibold tabular-nums">
          {leitura.contatos.length.toLocaleString("pt-BR")}
        </p>
        <p className="text-[11px] text-muted-foreground">
          e-mails lidos (ainda não salvos; descadastrados saem ao salvar)
        </p>
      </div>
      <div className="max-h-[420px] overflow-y-auto">
        {amostra.length ? (
          amostra.map((a) => (
            <div key={a.email} className="border-b px-4 py-2 text-[12px] last:border-0">
              <p className="truncate font-medium">{a.nome || a.email}</p>
              <p className="truncate text-muted-foreground">
                {a.email}
                {a.empresa ? ` · ${a.empresa}` : ""}
              </p>
            </div>
          ))
        ) : (
          <p className="p-4 text-[12px] text-muted-foreground">
            Cole a lista ou escolha um arquivo.
          </p>
        )}
        {leitura.contatos.length > amostra.length && (
          <p className="px-4 py-2 text-[11px] text-muted-foreground">
            Amostra de {amostra.length} de {leitura.contatos.length.toLocaleString("pt-BR")}.
          </p>
        )}
      </div>
    </Card>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-[12px] font-medium text-muted-foreground">{rotulo}</span>
      {children}
    </label>
  );
}
