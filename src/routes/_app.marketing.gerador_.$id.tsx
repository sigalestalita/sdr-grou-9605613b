import { createFileRoute, Link } from "@tanstack/react-router";
import { Voltar } from "@/components/voltar";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowLeft,
  Save,
  Check,
  Upload,
  Plus,
  Trash2,
  Wand2,
  AlertTriangle,
  Mail,
  MessageCircle,
  ListChecks,
  Loader2,
} from "lucide-react";
import { z } from "zod";
import {
  verPlano,
  listarGerador,
  salvarPlano,
  gerarPlano,
  checarPlanoSalvo,
  mudarStatusPlano,
  publicarPlano,
} from "@/lib/marketing-gerador.functions";
import {
  BriefingSchema,
  SalvarPlanoSchema,
  PecaSchema,
  checarPlano,
  briefingVazio,
  type Plano,
} from "@/lib/marketing/modelo";
import { RegrasSchema } from "@/lib/email-marketing/regras";
import { Campo, SELECT, statusNome } from "@/components/marketing/campos";
import { Briefing } from "@/components/marketing/briefing";
import { Comentarios } from "@/components/marketing/comentarios";
import { PainelRevisores } from "@/components/marketing/revisores";
import { revisoesDoPlano } from "@/lib/marketing-revisao.functions";
import {
  WhatsAppDaPeca,
  TarefaDaPeca,
  NutricaoDoPlano,
} from "@/components/marketing/etapa2-editores";
import { checarEtapa2, comentariosBloqueiam } from "@/lib/marketing/etapa2";
import { RegrasPublico } from "@/components/marketing/publico";
import { ConteudoDoEmail, PreviaDoEmail } from "@/components/email-marketing/editor-de-email";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ResultadosDoPlano } from "@/components/marketing/resultados";
import { VisaoGeralDoPlano } from "@/components/marketing/visao-geral";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
export const Route = createFileRoute("/_app/marketing/gerador_/$id")({
  component: PlanoPage,
  head: () => ({
    meta: [
      { title: "Plano de campanha | Grou Compass" },
      {
        name: "description",
        content: "Briefing, públicos, régua de e-mails e revisão do plano de campanha da Grou.",
      },
      { property: "og:title", content: "Plano de campanha | Grou Compass" },
      {
        property: "og:description",
        content: "Revisão e aprovação de campanha com criação segura de rascunhos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});
type Edicao = z.infer<typeof SalvarPlanoSchema>;
const linhas = (s: string) => s.split("\n");
function PlanoPage() {
  const { id } = Route.useParams();
  const ver = useServerFn(verPlano);
  const catalogo = useServerFn(listarGerador);
  const salvarFn = useServerFn(salvarPlano);
  const gerarFn = useServerFn(gerarPlano);
  const conferir = useServerFn(checarPlanoSalvo);
  const statusFn = useServerFn(mudarStatusPlano);
  const publicarFn = useServerFn(publicarPlano);
  const qc = useQueryClient();
  const { data, error } = useQuery({
    queryKey: ["marketing-plano", id],
    queryFn: () => ver({ data: { id } }),
  });
  const { data: opcoes } = useQuery({ queryKey: ["marketing-gerador"], queryFn: () => catalogo() });
  const verRevisoes = useServerFn(revisoesDoPlano);
  const revisoes = useQuery({
    queryKey: ["marketing-revisoes", id],
    queryFn: () => verRevisoes({ data: { plano_id: id } }),
  });
  const [ed, setEd] = useState<Edicao | null>(null);
  const [dirty, setDirty] = useState(false);
  const [selecionada, setSelecionada] = useState(0);
  const [devolucao, setDevolucao] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [aba, setAba] = useState("geral");
  useEffect(() => {
    if (data && !dirty)
      setEd({
        id: data.id,
        versao: data.updated_at,
        nome: data.nome,
        origem: SalvarPlanoSchema.shape.origem.parse(data.origem),
        solicitante: data.solicitante,
        briefing_texto: data.briefing_texto,
        briefing: BriefingSchema.safeParse(data.briefing).success
          ? BriefingSchema.parse(data.briefing)
          : briefingVazio(),
        perguntas: z.array(z.string()).parse(data.perguntas),
        plano: data.plano,
        inicio: data.inicio,
        fim: data.fim,
      });
  }, [data]);
  const muda = (patch: Partial<Edicao>) => {
    setEd((e) => (e ? { ...e, ...patch } : e));
    setDirty(true);
  };
  const plano = (patch: Partial<Plano>) => {
    if (ed) muda({ plano: { ...ed.plano, ...patch } });
  };
  const {
    data: checks,
    error: checkError,
    isFetching,
  } = useQuery({
    queryKey: ["marketing-checks", id, data?.updated_at],
    queryFn: () => conferir({ data: { id } }),
    enabled: !!data,
    staleTime: 30000,
  });
  const referencias = z
    .object({ referencias_whatsapp: z.array(z.string()).default([]) })
    .safeParse(data?.criados);
  const refs = referencias.success ? referencias.data.referencias_whatsapp : [];
  const locais = useMemo(
    () =>
      ed
        ? [
            ...checarPlano(ed.plano, ed.inicio, ed.fim, ed.nome),
            ...checarEtapa2(ed.plano, [], undefined, refs),
          ]
        : [],
    [ed, data?.criados],
  );
  const avisos = dirty ? locais : (checks?.avisos ?? locais);
  const salvarAtual = async () => {
    if (!ed) throw new Error("Plano não carregado");
    const r = await salvarFn({ data: SalvarPlanoSchema.parse(ed) });
    setEd((e) => (e ? { ...e, versao: r.updated_at } : e));
    setDirty(false);
    return r;
  };
  const atualizar = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["marketing-plano", id] }),
      qc.invalidateQueries({ queryKey: ["marketing-revisoes", id] }),
      qc.invalidateQueries({ queryKey: ["marketing-gerador"] }),
      qc.invalidateQueries({ queryKey: ["marketing-checks", id] }),
      qc.invalidateQueries({ queryKey: ["email-mkt"] }),
    ]);
  };
  const acao = useMutation({
    mutationFn: async (
      tipo: "salvar" | "revisao" | "aprovar" | "publicar" | "arquivar" | "gerar" | "devolver",
    ) => {
      if (!ed) throw new Error("Plano não carregado");
      if (tipo === "publicar") {
        if (dirty) throw new Error("Salve e aprove as alterações antes de publicar.");
        return publicarFn({ data: { id } });
      }
      const r = dirty || tipo === "salvar" ? await salvarAtual() : { updated_at: ed.versao };
      if (tipo === "gerar") {
        const gerado = await gerarFn({
          data: {
            id,
            versao: r.updated_at,
            nome: ed.nome,
            origem: ed.origem,
            solicitante: ed.solicitante,
            briefing_texto: ed.briefing_texto,
            inicio: ed.inicio,
            fim: ed.fim,
            produtos: ed.briefing.produtos,
            canais: ed.briefing.canais,
            observacoes: ed.briefing.observacoes,
          },
        });
        muda(gerado);
        return;
      }
      if (tipo !== "salvar") {
        if (!r.updated_at) throw new Error("Atualize a página.");
        return statusFn({
          data: {
            id,
            versao: r.updated_at,
            status:
              tipo === "aprovar"
                ? "aprovado"
                : tipo === "arquivar"
                  ? "arquivado"
                  : tipo === "devolver"
                    ? "rascunho"
                    : "em_revisao",
            comentario: tipo === "devolver" ? motivo : "",
          },
        });
      }
    },
    onSuccess: async (_r, tipo) => {
      if (tipo !== "gerar") await atualizar();
      if (tipo === "devolver") {
        setDevolucao(false);
        setMotivo("");
      }
      const resultado = z.object({ pulados: z.array(z.unknown()) }).safeParse(_r);
      toast.success(
        tipo === "publicar"
          ? `Campanhas criadas ou atualizadas em rascunho.${resultado.success && resultado.data.pulados.length ? ` ${resultado.data.pulados.length} registros preservados por já estarem em uso.` : ""}`
          : tipo === "gerar"
            ? "Plano gerado. Revise e salve."
            : "Plano atualizado.",
      );
    },
    onError: (e) => toast.error(e.message),
  });
  const mapas = z
    .object({
      campanhas: z.record(z.string()).default({}),
      segmentos: z.record(z.string()).default({}),
      templates: z.record(z.string()).default({}),
      whatsapp: z.record(z.string()).default({}),
      automacoes: z.record(z.string()).default({}),
      pendencias: z.array(z.object({ chave: z.string(), motivo: z.string() })).default([]),
    })
    .safeParse(data?.criados);
  if (error) return <main className="p-6 text-destructive">{error.message}</main>;
  if (!ed || !data) return <main className="p-6 text-muted-foreground">Carregando plano…</main>;
  const editavel =
    data.gestor || ["rascunho", "em_revisao", "aprovado_solicitantes"].includes(data.status);
  const peca = ed.plano.regua[selecionada];
  const patchPeca = (patch: Partial<z.infer<typeof PecaSchema>>) =>
    plano({ regua: ed.plano.regua.map((p, i) => (i === selecionada ? { ...p, ...patch } : p)) });
  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-7">
      <Voltar
        to="/marketing/gerador"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Voltar
      </Voltar>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="text-xs uppercase text-muted-foreground">
            {ed.origem} · {ed.solicitante || "Demanda própria"}
          </p>
          <h1 className="break-words text-2xl font-semibold">{ed.nome}</h1>
          <p className="text-sm text-primary">
            {statusNome[data.status]}
            {dirty ? " · Alterações não salvas" : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {editavel && (
            <>
              <Button
                variant="outline"
                disabled={acao.isPending}
                onClick={() => acao.mutate("salvar")}
              >
                <Save className="mr-2 h-4 w-4" />
                Salvar
              </Button>
              <Button
                variant="outline"
                disabled={acao.isPending}
                onClick={() => acao.mutate("revisao")}
                hidden={data.status !== "rascunho"}
              >
                Enviar à revisão
              </Button>
            </>
          )}
          {data.gestor && (
            <>
              <Button
                variant="outline"
                disabled={
                  acao.isPending ||
                  !["em_revisao", "aprovado_solicitantes"].includes(data.status) ||
                  comentariosBloqueiam(data.comentarios) ||
                  avisos.some((a) => a.nivel === "erro") ||
                  !!checkError ||
                  isFetching
                }
                onClick={() => acao.mutate("aprovar")}
              >
                <Check className="mr-2 h-4 w-4" />
                Aprovar
              </Button>
              {data.status === "em_revisao" && (
                <Button
                  variant="outline"
                  disabled={acao.isPending || dirty}
                  onClick={() => setDevolucao(true)}
                >
                  Devolver com comentário
                </Button>
              )}
              <Button
                disabled={
                  acao.isPending || dirty || !["aprovado", "publicado"].includes(data.status)
                }
                onClick={() => acao.mutate("publicar")}
              >
                <Upload className="mr-2 h-4 w-4" />
                {data.status === "publicado" ? "Republicar rascunhos" : "Publicar rascunhos"}
              </Button>
              <Button
                variant="ghost"
                disabled={acao.isPending}
                onClick={() => acao.mutate("arquivar")}
              >
                Arquivar
              </Button>
            </>
          )}
        </div>
      </header>
      <PainelRevisores
        id={id}
        podePedir={data.gestor || data.criado_por === data.eu}
        pecas={ed.plano.regua.map((p) => p.chave)}
        dados={revisoes.data}
        atualizar={atualizar}
      />
      {acao.isPending && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Processando…
        </p>
      )}
      {(avisos.length > 0 || checkError) && (
        <details open className="border-y py-4">
          <summary className="flex cursor-pointer items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4" />
            Checagens · {avisos.filter((a) => a.nivel === "erro").length} erros ·{" "}
            {avisos.filter((a) => a.nivel === "atencao").length} avisos
          </summary>
          {dirty && (
            <p className="mt-2 text-sm text-muted-foreground">
              Salve para atualizar a checagem de cansaço da base.
            </p>
          )}
          {checkError && (
            <p className="mt-2 text-sm text-destructive">
              Não foi possível conferir os públicos: {checkError.message}
            </p>
          )}
          <ul className="mt-3 max-h-64 space-y-2 overflow-auto text-sm">
            {avisos.map((a, i) => (
              <li
                key={i}
                className={`break-words ${a.nivel === "erro" ? "text-destructive" : "text-muted-foreground"}`}
              >
                <strong>{a.peca ? `${a.peca}: ` : ""}</strong>
                {a.texto}
              </li>
            ))}
          </ul>
        </details>
      )}
      {mapas.success &&
        (Object.keys(mapas.data.campanhas).length > 0 ||
          Object.keys(mapas.data.whatsapp).length > 0 ||
          Object.keys(mapas.data.automacoes).length > 0) && (
          <section className="space-y-3 border-y py-4">
            <h2 className="font-semibold">Registros vinculados</h2>
            <div className="flex flex-wrap gap-3">
              {Object.entries(mapas.data.campanhas).map(([chave, cid]) => (
                <Button key={chave} variant="outline" size="sm" asChild>
                  <Link to="/email-marketing/campanha/$id" params={{ id: cid }}>
                    <Mail className="mr-2 h-4 w-4" />
                    {chave}
                  </Link>
                </Button>
              ))}
              {Object.entries(mapas.data.segmentos).map(([chave, sid]) => (
                <Button key={chave} variant="outline" size="sm" asChild>
                  <Link to="/email-marketing/segmentos" search={{ s: sid }}>
                    Público · {chave}
                  </Link>
                </Button>
              ))}
              {Object.entries(mapas.data.whatsapp).map(([chave, cid]) => (
                <Button key={chave} variant="outline" size="sm" asChild>
                  <Link to="/whatsapp/campanhas/$id" params={{ id: cid }}>
                    <MessageCircle className="mr-2 h-4 w-4" />
                    {chave}
                  </Link>
                </Button>
              ))}
              {Object.entries(mapas.data.automacoes).map(([chave]) => (
                <Button key={chave} variant="outline" size="sm" asChild>
                  <Link to="/automacoes">
                    <ListChecks className="mr-2 h-4 w-4" />
                    {chave} · Automação
                  </Link>
                </Button>
              ))}
            </div>
            {Object.keys(mapas.data.templates).length > 0 && (
              <p className="text-sm text-muted-foreground">
                WhatsApp: {Object.keys(mapas.data.templates).join(", ")} · templates existentes
                vinculados
              </p>
            )}
            {mapas.data.pendencias.map((p) => (
              <p key={p.chave} className="text-sm text-muted-foreground">
                {p.chave} · {p.motivo}
              </p>
            ))}
          </section>
        )}
      <Tabs value={aba} onValueChange={setAba}>
        <TabsList className="max-w-full overflow-auto">
          <TabsTrigger value="geral">Visão geral</TabsTrigger>
          <TabsTrigger value="plano">Plano</TabsTrigger>
          <TabsTrigger value="publicos">Públicos</TabsTrigger>
          <TabsTrigger value="regua">Régua</TabsTrigger>
          <TabsTrigger value="nutricao">Nutrição</TabsTrigger>
          <TabsTrigger value="briefing">Briefing</TabsTrigger>
          <TabsTrigger value="resultados">Resultados</TabsTrigger>
        </TabsList>
        <TabsContent value="geral" className="mt-5">
          <VisaoGeralDoPlano
            id={id}
            plano={ed.plano}
            nome={ed.nome}
            inicio={ed.inicio}
            fim={ed.fim}
            status={data.status}
            gestor={data.gestor}
            dirty={dirty}
            briefing={ed.briefing_texto}
            revisao={
              revisoes.data
                ? {
                    resumo: revisoes.data.resumo,
                    aprovaram: (() => {
                      const ativos = revisoes.data.revisores.filter((r) => !r.revogado_em);
                      return ativos.length > 0 && ativos.every((r) => r.status === "aprovou");
                    })(),
                  }
                : null
            }
            contagens={checks?.contagens}
            pessoas={data.pessoas}
            abrirPeca={(chave) => {
              const i = ed.plano.regua.findIndex((p) => p.chave === chave);
              if (i >= 0) setSelecionada(i);
              setAba("regua");
            }}
            irPara={setAba}
          />
        </TabsContent>
        <TabsContent value="plano" className="mt-5">
          <fieldset disabled={!editavel || acao.isPending} className="space-y-5">
            <Campo nome="Objetivo">
              <Textarea
                value={ed.plano.objetivo}
                onChange={(e) => plano({ objetivo: e.target.value })}
              />
            </Campo>
            <Campo nome="Mensagem central">
              <Textarea
                value={ed.plano.mensagem_central}
                onChange={(e) => plano({ mensagem_central: e.target.value })}
              />
            </Campo>
            <div className="grid gap-5 lg:grid-cols-2">
              <Campo nome="Ganchos">
                <Textarea
                  rows={5}
                  value={ed.plano.ganchos.join("\n")}
                  onChange={(e) => plano({ ganchos: linhas(e.target.value) })}
                />
              </Campo>
              <Campo nome="Riscos">
                <Textarea
                  rows={5}
                  value={ed.plano.riscos.join("\n")}
                  onChange={(e) => plano({ riscos: linhas(e.target.value) })}
                />
              </Campo>
            </div>
            <h2 className="font-semibold">Metas</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {Object.entries(ed.plano.metas).map(([k, v]) => (
                <Campo key={k} nome={k}>
                  <Input
                    value={v}
                    onChange={(e) => plano({ metas: { ...ed.plano.metas, [k]: e.target.value } })}
                  />
                </Campo>
              ))}
            </div>
            <h2 className="font-semibold">Remetente e atendimento</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo nome="Nome do remetente">
                <Input
                  value={ed.plano.remetente_nome}
                  onChange={(e) => plano({ remetente_nome: e.target.value })}
                />
              </Campo>
              <Campo nome="E-mail do remetente">
                <Input
                  value={ed.plano.remetente_email}
                  onChange={(e) => plano({ remetente_email: e.target.value })}
                />
              </Campo>
              <Campo nome="Responder para">
                <Input
                  value={ed.plano.responder_para}
                  onChange={(e) => plano({ responder_para: e.target.value })}
                />
              </Campo>
            </div>
          </fieldset>
        </TabsContent>
        <TabsContent value="publicos" className="mt-5">
          <fieldset disabled={!editavel || acao.isPending} className="divide-y">
            {ed.plano.publicos.map((p, i) => (
              <section key={i} className="space-y-4 py-5">
                <div className="flex gap-3">
                  <Campo nome="Chave">
                    <Input
                      value={p.chave}
                      onChange={(e) =>
                        plano({
                          publicos: ed.plano.publicos.map((x, j) =>
                            j === i ? { ...x, chave: e.target.value } : x,
                          ),
                        })
                      }
                    />
                  </Campo>
                  <div className="flex-1">
                    <Campo nome="Nome do público">
                      <Input
                        value={p.nome}
                        onChange={(e) =>
                          plano({
                            publicos: ed.plano.publicos.map((x, j) =>
                              j === i ? { ...x, nome: e.target.value } : x,
                            ),
                          })
                        }
                      />
                    </Campo>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Remover público"
                    aria-label="Remover público"
                    onClick={() => plano({ publicos: ed.plano.publicos.filter((_, j) => i !== j) })}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <Campo nome="Justificativa">
                  <Textarea
                    value={p.justificativa}
                    onChange={(e) =>
                      plano({
                        publicos: ed.plano.publicos.map((x, j) =>
                          j === i ? { ...x, justificativa: e.target.value } : x,
                        ),
                      })
                    }
                  />
                </Campo>
                <RegrasPublico
                  valor={p.regras}
                  onChange={(regras) =>
                    plano({
                      publicos: ed.plano.publicos.map((x, j) => (j === i ? { ...x, regras } : x)),
                    })
                  }
                />
              </section>
            ))}
            <Button
              className="mt-5"
              variant="outline"
              onClick={() =>
                plano({
                  publicos: [
                    ...ed.plano.publicos,
                    {
                      chave: `publico_${crypto.randomUUID().slice(0, 8)}`,
                      nome: "Novo público",
                      justificativa: "",
                      regras: RegrasSchema.parse({}),
                    },
                  ],
                })
              }
            >
              <Plus className="mr-2 h-4 w-4" />
              Adicionar público
            </Button>
          </fieldset>
        </TabsContent>
        <TabsContent value="regua" className="mt-5">
          <div className="grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)]">
            <aside className="space-y-2">
              {ed.plano.regua.map((p, i) => {
                const Icon =
                  p.canal === "email" ? Mail : p.canal === "whatsapp" ? MessageCircle : ListChecks;
                return (
                  <Button
                    key={i}
                    variant={i === selecionada ? "secondary" : "ghost"}
                    className="h-auto w-full justify-start gap-2 whitespace-normal py-3 text-left"
                    onClick={() => setSelecionada(i)}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>
                      <strong>{p.chave}</strong> · {p.data}
                      <span className="mt-1 block text-xs font-normal">
                        {p.assunto || p.objetivo_da_peca}
                      </span>
                    </span>
                  </Button>
                );
              })}
              {editavel && (
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    plano({
                      regua: [
                        ...ed.plano.regua,
                        PecaSchema.parse({
                          chave: `E_${crypto.randomUUID().slice(0, 8)}`,
                          data: ed.inicio ?? new Date().toISOString().slice(0, 10),
                          hora: "09:00",
                          canal: "email",
                          publico: ed.plano.publicos[0]?.chave ?? null,
                          reengajar: null,
                          assunto: "",
                          preheader: "",
                          corpo: "",
                          objetivo_da_peca: "",
                        }),
                      ],
                    });
                    setSelecionada(ed.plano.regua.length);
                  }}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Adicionar peça
                </Button>
              )}
            </aside>
            <div className="min-w-0">
              {peca ? (
                <fieldset disabled={!editavel || acao.isPending} className="space-y-5">
                  <div className="grid gap-3 sm:grid-cols-4">
                    <Campo nome="Chave">
                      <Input
                        value={peca.chave}
                        onChange={(e) => patchPeca({ chave: e.target.value })}
                      />
                    </Campo>
                    <Campo nome="Data">
                      <Input
                        type="date"
                        value={peca.data}
                        onChange={(e) => patchPeca({ data: e.target.value })}
                      />
                    </Campo>
                    <Campo nome="Hora · Brasília">
                      <Input
                        type="time"
                        value={peca.hora}
                        onChange={(e) => patchPeca({ hora: e.target.value })}
                      />
                    </Campo>
                    <Campo nome="Canal">
                      <select
                        className={SELECT}
                        value={peca.canal}
                        onChange={(e) =>
                          patchPeca({ canal: PecaSchema.shape.canal.parse(e.target.value) })
                        }
                      >
                        <option value="email">E-mail</option>
                        <option value="whatsapp">WhatsApp</option>
                        <option value="tarefa">Tarefa</option>
                      </select>
                    </Campo>
                  </div>
                  {peca.canal !== "tarefa" && (
                    <Campo nome="Destinatários">
                      <select
                        className={SELECT}
                        value={peca.reengajar ? `re:${peca.reengajar.de}` : (peca.publico ?? "")}
                        onChange={(e) => {
                          const v = e.target.value;
                          patchPeca(
                            v.startsWith("re:")
                              ? {
                                  publico: null,
                                  reengajar: { de: v.slice(3), criterio: "nao_abriu" },
                                }
                              : { publico: v || null, reengajar: null },
                          );
                        }}
                      >
                        <option value="">Selecionar público</option>
                        {ed.plano.publicos.map((p) => (
                          <option key={p.chave} value={p.chave}>
                            {p.nome}
                          </option>
                        ))}
                        {ed.plano.regua
                          .filter(
                            (p) =>
                              peca.canal === "email" &&
                              p.canal === "email" &&
                              p.chave !== peca.chave,
                          )
                          .map((p) => (
                            <option key={p.chave} value={`re:${p.chave}`}>
                              Reengajar · {p.chave}
                            </option>
                          ))}
                      </select>
                    </Campo>
                  )}
                  {peca.reengajar && (
                    <Campo nome="Critério">
                      <select
                        className={SELECT}
                        value={peca.reengajar.criterio}
                        onChange={(e) => {
                          if (peca.reengajar)
                            patchPeca({
                              reengajar: {
                                ...peca.reengajar,
                                criterio:
                                  e.target.value === "nao_clicou" ? "nao_clicou" : "nao_abriu",
                              },
                            });
                        }}
                      >
                        <option value="nao_abriu">Não abriu</option>
                        <option value="nao_clicou">Não clicou</option>
                      </select>
                    </Campo>
                  )}
                  <Campo nome="Objetivo da peça">
                    <Input
                      value={peca.objetivo_da_peca}
                      onChange={(e) => patchPeca({ objetivo_da_peca: e.target.value })}
                    />
                  </Campo>
                  {peca.canal === "email" ? (
                    <>
                      <ConteudoDoEmail
                        valor={{
                          assunto: peca.assunto,
                          preheader: peca.preheader,
                          corpo: peca.corpo,
                          formato: peca.formato,
                          imagem_topo: peca.imagem_topo,
                        }}
                        onChange={(patch) =>
                          patchPeca({ ...patch, preheader: patch.preheader ?? peca.preheader })
                        }
                      />
                      <PreviaDoEmail
                        email={{
                          ...peca,
                          remetente_nome: ed.plano.remetente_nome,
                          remetente_email: ed.plano.remetente_email,
                        }}
                      />
                    </>
                  ) : peca.canal === "whatsapp" ? (
                    <WhatsAppDaPeca
                      peca={peca}
                      mudar={patchPeca}
                      template={data.templates.find(
                        (t) => t.id === (mapas.success ? mapas.data.templates[peca.chave] : null),
                      )}
                      gestor={data.gestor}
                      dirty={dirty}
                      referencia={refs.includes(peca.chave)}
                      argumentos={opcoes?.argumentos ?? []}
                      atualizar={atualizar}
                    />
                  ) : (
                    <TarefaDaPeca
                      peca={peca}
                      mudar={patchPeca}
                      pecas={ed.plano.regua}
                      pessoas={data.pessoas}
                    />
                  )}
                  <Button
                    variant="ghost"
                    onClick={() => {
                      plano({ regua: ed.plano.regua.filter((_, i) => i !== selecionada) });
                      setSelecionada(0);
                    }}
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Remover peça
                  </Button>
                </fieldset>
              ) : (
                <p className="py-8 text-muted-foreground">Selecione ou adicione uma peça.</p>
              )}
            </div>
          </div>
        </TabsContent>
        <TabsContent value="nutricao" className="mt-5">
          <NutricaoDoPlano plano={ed.plano} mudar={plano} editavel={editavel && !acao.isPending} />
        </TabsContent>
        <TabsContent value="resultados" className="mt-5">
          <ResultadosDoPlano id={id} publicado={data.status === "publicado"} nome={data.nome} />
        </TabsContent>
        <TabsContent value="briefing" className="mt-5">
          <fieldset disabled={!editavel || acao.isPending} className="space-y-5">
            <Briefing
              valor={{
                id,
                versao: ed.versao,
                nome: ed.nome,
                origem: ed.origem,
                solicitante: ed.solicitante,
                briefing_texto: ed.briefing_texto,
                inicio: ed.inicio,
                fim: ed.fim,
                produtos: ed.briefing.produtos,
                canais: ed.briefing.canais,
                observacoes: ed.briefing.observacoes,
              }}
              onChange={(v) =>
                muda({
                  nome: v.nome,
                  origem: v.origem,
                  solicitante: v.solicitante,
                  briefing_texto: v.briefing_texto,
                  inicio: v.inicio,
                  fim: v.fim,
                  briefing: {
                    ...ed.briefing,
                    produtos: v.produtos,
                    canais: v.canais,
                    observacoes: v.observacoes,
                  },
                })
              }
              produtos={opcoes?.produtos ?? []}
            />
            <Button
              onClick={() => acao.mutate("gerar")}
              disabled={acao.isPending || !ed.briefing_texto.trim()}
            >
              <Wand2 className="mr-2 h-4 w-4" />
              Gerar plano
            </Button>
            <div className="grid gap-4 sm:grid-cols-2">
              {(["objetivo", "oferta", "publico", "periodo", "atendimento"] as const).map((k) => (
                <Campo key={k} nome={k}>
                  <Textarea
                    value={ed.briefing[k]}
                    onChange={(e) => muda({ briefing: { ...ed.briefing, [k]: e.target.value } })}
                  />
                </Campo>
              ))}
            </div>
          </fieldset>
        </TabsContent>
      </Tabs>
      <Comentarios
        id={id}
        comentarios={data.comentarios}
        pessoas={data.pessoas}
        revisores={revisoes.data?.revisores ?? []}
        pecas={ed.plano.regua.map((p) => p.chave)}
        atualizar={atualizar}
      />
      <Dialog open={devolucao} onOpenChange={setDevolucao}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Devolver para ajustes</DialogTitle>
          </DialogHeader>
          <Campo nome="Motivo da devolução">
            <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={5000} />
          </Campo>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDevolucao(false)}>
              Cancelar
            </Button>
            <Button
              disabled={acao.isPending || !motivo.trim()}
              onClick={() => acao.mutate("devolver")}
            >
              Devolver plano
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
