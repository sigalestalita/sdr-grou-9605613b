import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Voltar } from "@/components/voltar";
import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowLeft,
  AlertTriangle,
  CalendarClock,
  Copy,
  Loader2,
  Pause,
  Play,
  Save,
  Send,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  acaoCampanha,
  apagarCampanha,
  duplicarCampanha,
  enviarTesteCampanha,
  listarPessoasParaResponder,
  listarSegmentos,
  preverResponderPara,
  salvarCampanha,
  verCampanha,
  type CampanhaCompleta,
  type CampanhaEditavel,
  type EnvioDaCampanha,
} from "@/lib/email-marketing.functions";
import { avisosDoConteudo } from "@/lib/email-marketing/render";
import { RESPONDER_PARA_PADRAO } from "@/lib/email-marketing/responder-para";
import { useAuth } from "@/lib/use-auth";
import { useAssinaturaNaPrevia } from "@/lib/email-marketing/assinatura-na-previa";
import {
  Campo,
  ConteudoDoEmail,
  PreviaDoEmail,
} from "@/components/email-marketing/editor-de-email";
import {
  QuemRecebeReengajamento,
  ReengajarBotao,
  ROTULO_CRITERIO,
  useContagemReengajamento,
} from "@/components/email-marketing/reengajamento";
import { Card } from "@/components/ui/card";
import { CompartilharResultados } from "@/components/marketing/compartilhar-resultados";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/_app/email-marketing/campanha/$id")({
  component: CampanhaPage,
  head: () => ({ meta: [{ title: "Campanha de e-mail | Grou Compass" }] }),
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
const STATUS_ENVIO: Record<string, string> = {
  pendente: "Na fila",
  enviado: "Enviado",
  falhou: "Falhou",
  suprimido: "Suprimido",
};
const EDITAVEIS = ["rascunho", "agendada", "pausada"];
const SELECT = "h-9 w-full rounded-md border bg-background px-2 text-[13px]";
const REMETENTE_OK = /^[^@\s]+@grougp\.com\.br$/i;
const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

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
    : "—";
const erro = (e: unknown) => toast.error(e instanceof Error ? e.message : "Erro");

/** "AAAA-MM-DDTHH:mm" no fuso local (para o input datetime-local). */
function localInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

type Form = Omit<CampanhaEditavel, "id">;

function formDe(c: CampanhaCompleta): Form {
  return {
    nome: c.nome ?? "",
    segmento_id: c.segmento_id ?? null,
    assunto: c.assunto ?? "",
    preheader: c.preheader ?? null,
    corpo: c.corpo ?? "",
    formato: c.formato === "html" ? "html" : "texto",
    remetente_nome: c.remetente_nome || "Grou",
    remetente_email: c.remetente_email || "marketing@grougp.com.br",
    responder_para: c.responder_para ?? null,
    responder_para_modo:
      c.responder_para_modo === "executivo" || c.responder_para_modo === "pessoa"
        ? c.responder_para_modo
        : "fixo",
    responder_para_usuario_id: c.responder_para_usuario_id ?? null,
    imagem_topo: c.imagem_topo ?? null,
    origem_campanha_id: c.origem_campanha_id ?? null,
    reengajar: c.reengajar ?? null,
    reengajar_ate: c.reengajar_ate ?? null,
    sem_assinatura: c.sem_assinatura === true,
  };
}

function CampanhaPage() {
  const { id } = Route.useParams();
  const fn = useServerFn(verCampanha);
  const { data, isLoading, error } = useQuery({
    queryKey: ["email-mkt", "campanha", id],
    queryFn: () => fn({ data: { id } }),
    refetchInterval: (q) => (q.state.data?.campanha.status === "enviando" ? 30_000 : false),
  });

  if (isLoading) return <p className="p-6 text-[13px] text-muted-foreground">Carregando…</p>;
  if (error || !data)
    return (
      <div className="space-y-3 p-6">
        <p className="text-[13px] text-destructive">
          {error instanceof Error ? error.message : "Campanha não encontrada"}
        </p>
        <Link to="/email-marketing" className="text-[13px] underline">
          Voltar às campanhas
        </Link>
      </div>
    );

  const c = data.campanha;
  const st = STATUS[c.status] ?? STATUS.rascunho;
  return (
    <div className="mx-auto max-w-[1400px] space-y-4 p-4 lg:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <Voltar
          to="/email-marketing"
          className="flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Voltar
        </Voltar>
        <span className="text-muted-foreground">/</span>
        <h2 className="min-w-0 truncate text-lg font-semibold">{c.nome}</h2>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.tom}`}>
          {st.rotulo}
        </span>
        {c.status === "agendada" && c.agendada_para && (
          <span className="text-[12px] text-muted-foreground">
            para {dataHora(c.agendada_para)}
          </span>
        )}
      </div>
      {EDITAVEIS.includes(c.status) ? (
        <Editor key={c.id} campanha={c} />
      ) : (
        <Painel campanha={c} metricas={data.metricas} envios={data.envios} />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ editor
function Editor({ campanha }: { campanha: CampanhaCompleta }) {
  const id = campanha.id;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const salvarFn = useServerFn(salvarCampanha);
  const acaoFn = useServerFn(acaoCampanha);
  const testeFn = useServerFn(enviarTesteCampanha);
  const apagarFn = useServerFn(apagarCampanha);
  const duplicarFn = useServerFn(duplicarCampanha);
  const segmentosFn = useServerFn(listarSegmentos);

  const [form, setForm] = useState<Form>(() => formDe(campanha));
  const [salvo, setSalvo] = useState(() => JSON.stringify(formDe(campanha)));
  const sujo = JSON.stringify(form) !== salvo;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const [testeAberto, setTesteAberto] = useState(false);
  const [testePara, setTestePara] = useState("");
  const [agendarAberto, setAgendarAberto] = useState(false);
  const [revisaoAberta, setRevisaoAberta] = useState(false);
  // Versão do conteúdo no último teste: avisa se mudou depois dele.
  const versaoConteudo = JSON.stringify([
    form.assunto,
    form.preheader,
    form.corpo,
    form.formato,
    form.imagem_topo,
    form.remetente_nome,
    form.remetente_email,
    form.responder_para,
    form.responder_para_modo,
    form.responder_para_usuario_id,
  ]);
  const [testadoEm, setTestadoEm] = useState<string | null>(null);
  const testadoAtual = testadoEm === versaoConteudo;
  const avisos = useMemo(
    () =>
      avisosDoConteudo({
        assunto: form.assunto,
        preheader: form.preheader,
        corpo: form.corpo,
        formato: form.formato,
      }),
    [form.assunto, form.preheader, form.corpo, form.formato],
  );
  const bloqueios = avisos.filter((a) => a.nivel === "erro");
  const [quando, setQuando] = useState(() =>
    localInput(
      campanha.agendada_para
        ? new Date(campanha.agendada_para)
        : new Date(Date.now() + 60 * 60 * 1000),
    ),
  );

  const { data: segmentos } = useQuery({
    queryKey: ["email-mkt", "segmentos"],
    queryFn: () => segmentosFn(),
  });
  const segmento = segmentos?.find((s) => s.id === form.segmento_id) ?? null;
  // Reengajamento: a lista vem de outra campanha (quem não abriu/clicou).
  const reengajando = form.reengajar != null;
  const { data: contagemReeng } = useContagemReengajamento(
    form.origem_campanha_id,
    form.reengajar,
    form.reengajar_ate,
  );
  const temDestino = reengajando ? !!form.origem_campanha_id : !!form.segmento_id;
  const preverFn = useServerFn(preverResponderPara);
  const pessoasFn = useServerFn(listarPessoasParaResponder);
  const { data: pessoas } = useQuery({
    queryKey: ["email-mkt", "pessoas-responder"],
    queryFn: () => pessoasFn(),
    enabled: form.responder_para_modo === "pessoa",
    staleTime: 60_000,
  });
  const pessoaEscolhida = (pessoas ?? []).find((p) => p.id === form.responder_para_usuario_id);
  const assinaturaPrevia = useAssinaturaNaPrevia({
    modo: form.responder_para_modo,
    fixo: form.responder_para,
    usuarioId: form.responder_para_usuario_id,
    remetente: form.remetente_email,
    semAssinatura: form.sem_assinatura === true,
  });
  const prever = useQuery({
    queryKey: [
      "email-mkt",
      "responder-para",
      form.segmento_id,
      form.origem_campanha_id,
      form.reengajar,
      form.reengajar_ate,
    ],
    queryFn: () =>
      preverFn({
        data: {
          segmento_id: form.segmento_id,
          origem_campanha_id: form.origem_campanha_id,
          reengajar: form.reengajar,
          reengajar_ate: form.reengajar_ate,
        },
      }),
    enabled: form.responder_para_modo === "executivo" && temDestino,
    staleTime: 60_000,
  });

  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["email-mkt", "campanha", id] });
    qc.invalidateQueries({ queryKey: ["email-mkt", "campanhas"] });
    qc.invalidateQueries({ queryKey: ["email-mkt", "situacao"] });
  };

  const validar = (): string | null => {
    if (!form.nome.trim()) return "Dê um nome à campanha";
    if (!form.remetente_nome.trim()) return "Informe o nome do remetente";
    if (!REMETENTE_OK.test(form.remetente_email.trim()))
      return "O remetente precisa ser um e-mail @grougp.com.br";
    if (form.responder_para && !EMAIL_OK.test(form.responder_para.trim()))
      return "“Responder para” não é um e-mail válido";
    if (form.responder_para_modo === "pessoa" && !form.responder_para_usuario_id)
      return "Escolha a pessoa que recebe as respostas";
    return null;
  };

  const salvarAgora = async () => {
    const msg = validar();
    if (msg) throw new Error(msg);
    const dados: CampanhaEditavel = {
      id,
      ...form,
      nome: form.nome.trim(),
      remetente_nome: form.remetente_nome.trim(),
      remetente_email: form.remetente_email.trim(),
      preheader: form.preheader?.trim() ? form.preheader : null,
      responder_para: form.responder_para?.trim() ? form.responder_para.trim() : null,
      imagem_topo: form.imagem_topo?.trim() ? form.imagem_topo.trim() : null,
    };
    await salvarFn({ data: dados });
    setSalvo(JSON.stringify(form));
  };

  const salvar = useMutation({
    mutationFn: salvarAgora,
    onSuccess: () => {
      toast.success("Campanha salva");
      atualizar();
    },
    onError: erro,
  });

  const exigeConteudo = () => {
    if (!form.assunto.trim()) throw new Error("Escreva o assunto");
    if (!form.corpo.trim()) throw new Error("Escreva o corpo do e-mail");
  };

  const destinosTeste = testePara
    .split(/[\s,;]+/)
    .map((e) => e.trim())
    .filter(Boolean);
  const teste = useMutation({
    mutationFn: async () => {
      if (!destinosTeste.length) throw new Error("Informe um e-mail");
      const invalido = destinosTeste.find((e) => !EMAIL_OK.test(e));
      if (invalido) throw new Error(`E-mail inválido: ${invalido}`);
      if (destinosTeste.length > 5) throw new Error("Até 5 e-mails por teste");
      exigeConteudo();
      await salvarAgora();
      const respostas: string[] = [];
      for (const para of destinosTeste) {
        const r = await testeFn({ data: { id, para } });
        if (r.responder_para) respostas.push(r.responder_para);
      }
      return [...new Set(respostas)];
    },
    onSuccess: (respostas) => {
      const paraQuem =
        (form.responder_para_modo === "executivo" || form.responder_para_modo === "pessoa") &&
        respostas.length
          ? ` A resposta vai para ${respostas.join(", ")}.`
          : "";
      toast.success(
        (destinosTeste.length === 1
          ? `Teste enviado para ${destinosTeste[0]}`
          : `Teste enviado para ${destinosTeste.length} e-mails`) + paraQuem,
      );
      setTestadoEm(versaoConteudo);
      setTesteAberto(false);
    },
    onError: erro,
  });

  const acao = useMutation({
    mutationFn: async (p: {
      acao: "enviar" | "agendar" | "retomar" | "cancelar" | "voltar_rascunho";
      quando?: string;
    }) => {
      if (p.acao === "enviar" || p.acao === "agendar" || p.acao === "retomar") {
        if (!temDestino)
          throw new Error(
            reengajando ? "Escolha a campanha a reengajar" : "Escolha uma segmentação",
          );
        exigeConteudo();
        await salvarAgora();
      }
      return acaoFn({ data: { id, ...p } });
    },
    onSuccess: (_r, p) => {
      toast.success(
        p.acao === "enviar"
          ? "Envio iniciado"
          : p.acao === "agendar"
            ? "Campanha agendada"
            : p.acao === "retomar"
              ? "Envio retomado"
              : p.acao === "cancelar"
                ? "Campanha cancelada"
                : "Voltou a rascunho",
      );
      setAgendarAberto(false);
      atualizar();
    },
    onError: erro,
  });

  const apagar = useMutation({
    mutationFn: () => apagarFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Campanha apagada");
      qc.invalidateQueries({ queryKey: ["email-mkt", "campanhas"] });
      navigate({ to: "/email-marketing" });
    },
    onError: erro,
  });

  const duplicar = useMutation({
    mutationFn: () => duplicarFn({ data: { id } }),
    onSuccess: (r) => {
      toast.success("Cópia criada");
      qc.invalidateQueries({ queryKey: ["email-mkt", "campanhas"] });
      navigate({ to: "/email-marketing/campanha/$id", params: { id: r.id } });
    },
    onError: erro,
  });

  const ocupado = salvar.isPending || teste.isPending || acao.isPending || apagar.isPending;
  const status = campanha.status;
  const contagem = reengajando
    ? (contagemReeng?.total ?? null)
    : (segmento?.ultima_contagem ?? null);

  const enviarAgora = () => {
    if (!temDestino)
      return toast.error(
        reengajando ? "Escolha a campanha a reengajar" : "Escolha uma segmentação",
      );
    setRevisaoAberta(true);
  };
  const confirmarEnvio = () => {
    setRevisaoAberta(false);
    acao.mutate({ acao: status === "pausada" ? "retomar" : "enviar" });
  };

  const agendar = () => {
    const d = new Date(quando);
    if (Number.isNaN(d.getTime())) return toast.error("Data inválida");
    if (d.getTime() < Date.now()) return toast.error("Escolha uma data futura");
    if (bloqueios.length) return toast.error(bloqueios[0].texto);
    acao.mutate({ acao: "agendar", quando: d.toISOString() });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
      <div className="min-w-0 space-y-4">
        {/* 1. Nome e segmentação */}
        <Secao n={1} titulo="Nome e segmentação">
          <Campo rotulo="Nome da campanha (interno)">
            <Input
              value={form.nome}
              onChange={(e) => set("nome", e.target.value)}
              maxLength={160}
              className="text-[13px]"
            />
          </Campo>
          <Campo rotulo="Quem recebe">
            <div className="mb-2 flex gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    reengajar: null,
                    origem_campanha_id: null,
                    reengajar_ate: null,
                  }))
                }
                className={`rounded-full border px-3 py-1 text-[12px] ${!reengajando ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
              >
                Uma segmentação
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    reengajar: f.reengajar ?? "nao_abriu",
                    segmento_id: null,
                  }))
                }
                className={`rounded-full border px-3 py-1 text-[12px] ${reengajando ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}
              >
                Reengajar outra campanha
              </button>
            </div>
            {reengajando ? (
              <QuemRecebeReengajamento
                campanhaId={id}
                origem={form.origem_campanha_id ?? null}
                criterio={form.reengajar ?? "nao_abriu"}
                ate={form.reengajar_ate ?? null}
                onChange={(v) => setForm((f) => ({ ...f, ...v }))}
              />
            ) : (
              <>
                <select
                  className={SELECT}
                  value={form.segmento_id ?? ""}
                  onChange={(e) => set("segmento_id", e.target.value || null)}
                >
                  <option value="">Escolha uma segmentação…</option>
                  {(segmentos ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                      {s.ultima_contagem != null
                        ? ` (${s.ultima_contagem.toLocaleString("pt-BR")})`
                        : ""}
                    </option>
                  ))}
                </select>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>
                    {segmento
                      ? `${(segmento.ultima_contagem ?? 0).toLocaleString("pt-BR")} contatos na última contagem${segmento.contado_em ? ` (${dataHora(segmento.contado_em)})` : ""}`
                      : "A lista final é montada na hora do envio."}
                  </span>
                  <Link to="/email-marketing/segmentos" className="text-primary hover:underline">
                    Criar segmentação
                  </Link>
                </div>
              </>
            )}
          </Campo>
        </Secao>

        {/* 2. Remetente */}
        <Secao n={2} titulo="Remetente">
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="Nome">
              <Input
                value={form.remetente_nome}
                onChange={(e) => set("remetente_nome", e.target.value)}
                maxLength={80}
                className="text-[13px]"
              />
            </Campo>
            <Campo
              rotulo="E-mail"
              erro={
                form.remetente_email && !REMETENTE_OK.test(form.remetente_email.trim())
                  ? "Precisa terminar em @grougp.com.br"
                  : undefined
              }
            >
              <Input
                type="email"
                value={form.remetente_email}
                onChange={(e) => set("remetente_email", e.target.value)}
                placeholder="marketing@grougp.com.br"
                className="text-[13px]"
              />
            </Campo>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-[12px] font-medium text-muted-foreground">
              Respostas vão para
            </legend>
            <div className="flex flex-wrap gap-4 text-[13px]">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`responder-${id}`}
                  checked={form.responder_para_modo === "fixo"}
                  onChange={() => set("responder_para_modo", "fixo")}
                />
                Fixo
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`responder-${id}`}
                  checked={form.responder_para_modo === "executivo"}
                  onChange={() => set("responder_para_modo", "executivo")}
                />
                Executivo dono do cliente
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`responder-${id}`}
                  checked={form.responder_para_modo === "pessoa"}
                  onChange={() => set("responder_para_modo", "pessoa")}
                />
                Uma pessoa
              </label>
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={form.sem_assinatura === true}
              onChange={(e) => set("sem_assinatura", e.target.checked)}
            />
            Enviar sem assinatura
            <span className="text-[11px] text-muted-foreground">
              (o rodapé de descadastro continua)
            </span>
          </label>
          <Campo
            rotulo={
              form.responder_para_modo === "executivo"
                ? "Se não achar o executivo (opcional)"
                : form.responder_para_modo === "pessoa"
                  ? "Se a pessoa não tiver e-mail (opcional)"
                  : "Responder para (opcional)"
            }
          >
            <Input
              type="email"
              value={form.responder_para ?? ""}
              onChange={(e) => set("responder_para", e.target.value || null)}
              placeholder={`Se vazio, as respostas vão para ${RESPONDER_PARA_PADRAO}`}
              className="text-[13px]"
            />
          </Campo>
          {form.responder_para_modo === "pessoa" && (
            <Campo rotulo="Quem recebe a resposta">
              <select
                className={SELECT}
                value={form.responder_para_usuario_id ?? ""}
                onChange={(e) => set("responder_para_usuario_id", e.target.value || null)}
              >
                <option value="">Escolha uma pessoa</option>
                {(pessoas ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome} · {p.email}
                  </option>
                ))}
              </select>
              <span className="block text-[12px] text-muted-foreground">
                O e-mail é lido na hora do envio. Se a pessoa não tiver e-mail, a resposta cai no
                endereço fixo.
              </span>
            </Campo>
          )}
          {form.responder_para_modo === "executivo" && (
            <p className="text-[12px] text-muted-foreground">
              Na hora do envio, cada pessoa responde para o e-mail de quem é dono da empresa dela no
              Compass. Sem dono ou sem e-mail, a resposta cai no endereço fixo. O remetente não
              muda.
              {!temDestino ? (
                " Escolha a segmentação para ver a contagem."
              ) : prever.isLoading ? (
                " Contando… uma segmentação grande pode levar alguns segundos."
              ) : prever.isError ? (
                " Não deu para contar agora. O envio usa a mesma regra na hora."
              ) : prever.data ? (
                <>
                  {" "}
                  <span className="font-medium text-foreground">
                    {prever.data.comExecutivo.toLocaleString("pt-BR")}
                  </span>{" "}
                  respondem para o executivo e{" "}
                  <span className="font-medium text-foreground">
                    {prever.data.fallback.toLocaleString("pt-BR")}
                  </span>{" "}
                  caem no endereço fixo
                  {prever.data.total
                    ? ` (${prever.data.total.toLocaleString("pt-BR")} no total)`
                    : ""}
                  .
                </>
              ) : null}
            </p>
          )}
        </Secao>

        {/* 3. Conteúdo */}
        <Secao n={3} titulo="Conteúdo">
          <ConteudoDoEmail valor={form} onChange={(p) => setForm((f) => ({ ...f, ...p }))} />
        </Secao>

        {/* 4. Revisar e enviar */}
        <Secao n={4} titulo="Revisar e enviar">
          <ul className="space-y-1 text-[12px] text-muted-foreground">
            <Item ok={temDestino}>
              {reengajando
                ? form.origem_campanha_id
                  ? `Reengajamento: ${ROTULO_CRITERIO[form.reengajar ?? "nao_abriu"].toLowerCase()} (${(contagem ?? 0).toLocaleString("pt-BR")})`
                  : "Sem campanha de origem escolhida"
                : segmento
                  ? `Segmentação: ${segmento.nome} (${(segmento.ultima_contagem ?? 0).toLocaleString("pt-BR")})`
                  : "Sem segmentação escolhida"}
            </Item>
            <Item ok={!!form.assunto.trim()}>
              {form.assunto.trim() ? `Assunto: ${form.assunto}` : "Sem assunto"}
            </Item>
            <Item ok={!!form.corpo.trim()}>
              {form.corpo.trim() ? "Corpo escrito" : "Corpo vazio"}
            </Item>
            <Item ok={REMETENTE_OK.test(form.remetente_email.trim())}>
              De: {form.remetente_nome} &lt;{form.remetente_email}&gt;
            </Item>
            <Item ok={form.responder_para_modo !== "pessoa" || !!form.responder_para_usuario_id}>
              {form.responder_para_modo === "executivo"
                ? `Respostas: executivo dono do cliente (senão ${form.responder_para || RESPONDER_PARA_PADRAO})`
                : form.responder_para_modo === "pessoa"
                  ? pessoaEscolhida
                    ? `Respostas: ${pessoaEscolhida.nome} (${pessoaEscolhida.email})`
                    : "Respostas: escolha uma pessoa"
                  : `Responder para: ${form.responder_para || RESPONDER_PARA_PADRAO}`}
            </Item>
            <Item ok={testadoAtual}>
              {testadoAtual
                ? "Teste enviado com esta versão"
                : testadoEm
                  ? "Mudou depois do último teste: vale mandar outro"
                  : "Ainda sem teste: mande um para ver no seu e-mail"}
            </Item>
          </ul>
          <ListaAvisos
            avisos={avisos.filter((a) => a.texto !== "Sem assunto" && a.texto !== "Corpo vazio")}
          />
          {status === "pausada" && (
            <p className="rounded-md bg-orange-50 p-2 text-[12px] text-orange-800 dark:bg-orange-900/30 dark:text-orange-200">
              Envio pausado. Ao retomar, a fila continua de onde parou.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => salvar.mutate()} disabled={ocupado}>
              {salvar.isPending ? (
                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="mr-1 h-3.5 w-3.5" />
              )}
              Salvar
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={ocupado}
              onClick={() => {
                setTestePara((t) => t || user?.email || "");
                setTesteAberto(true);
              }}
            >
              <Send className="mr-1 h-3.5 w-3.5" /> Enviar teste
            </Button>
            {status === "pausada" ? (
              <Button size="sm" onClick={enviarAgora} disabled={ocupado}>
                <Play className="mr-1 h-3.5 w-3.5" /> Retomar
              </Button>
            ) : (
              <>
                <Button size="sm" onClick={enviarAgora} disabled={ocupado}>
                  {acao.isPending && acao.variables?.acao === "enviar" ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="mr-1 h-3.5 w-3.5" />
                  )}
                  Enviar agora
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAgendarAberto((v) => !v)}
                  disabled={ocupado}
                >
                  <CalendarClock className="mr-1 h-3.5 w-3.5" />
                  {status === "agendada" ? "Reagendar" : "Agendar"}
                </Button>
              </>
            )}
            {status === "agendada" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => acao.mutate({ acao: "voltar_rascunho" })}
                disabled={ocupado}
              >
                <Undo2 className="mr-1 h-3.5 w-3.5" /> Voltar a rascunho
              </Button>
            )}
            {(status === "agendada" || status === "pausada") && (
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                disabled={ocupado}
                onClick={() => {
                  if (window.confirm("Cancelar esta campanha? Os e-mails na fila não saem."))
                    acao.mutate({ acao: "cancelar" });
                }}
              >
                <X className="mr-1 h-3.5 w-3.5" /> Cancelar
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              disabled={ocupado || duplicar.isPending}
              onClick={() => duplicar.mutate()}
            >
              <Copy className="mr-1 h-3.5 w-3.5" /> Duplicar
            </Button>
            {status === "rascunho" && (
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                disabled={ocupado}
                onClick={() => {
                  if (window.confirm("Apagar este rascunho?")) apagar.mutate();
                }}
              >
                <Trash2 className="mr-1 h-3.5 w-3.5" /> Apagar
              </Button>
            )}
          </div>
          {agendarAberto && (
            <div className="flex flex-wrap items-end gap-2 rounded-md border p-3">
              <Campo rotulo="Enviar em">
                <Input
                  type="datetime-local"
                  value={quando}
                  min={localInput(new Date())}
                  onChange={(e) => setQuando(e.target.value)}
                  className="w-auto text-[13px]"
                />
              </Campo>
              <Button size="sm" onClick={agendar} disabled={ocupado}>
                {acao.isPending && acao.variables?.acao === "agendar" ? (
                  <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CalendarClock className="mr-1 h-3.5 w-3.5" />
                )}
                Confirmar agendamento
              </Button>
            </div>
          )}
          {sujo && <p className="text-[11px] text-amber-600">Há alterações não salvas.</p>}
          <p className="text-[11px] text-muted-foreground">
            Teste, envio e agendamento salvam a campanha antes.
          </p>
        </Secao>
      </div>

      <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">
        <PreviaDoEmail
          email={form}
          assinatura={assinaturaPrevia.pacote}
          observacao={assinaturaPrevia.observacao}
        />
      </div>

      <Dialog open={revisaoAberta} onOpenChange={setRevisaoAberta}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {status === "pausada" ? "Retomar o envio" : "Revisar e disparar"}
            </DialogTitle>
            <DialogDescription>
              Confira antes: depois de sair, o e-mail não volta.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 text-[13px]">
            <dt className="text-muted-foreground">Para</dt>
            <dd className="font-medium">
              {contagem != null ? `${contagem.toLocaleString("pt-BR")} pessoa(s)` : "Toda a lista"}{" "}
              <span className="font-normal text-muted-foreground">
                {reengajando
                  ? `que ${form.reengajar === "nao_abriu" ? "não abriram" : "não clicaram"} a campanha de origem`
                  : `da segmentação “${segmento?.nome ?? ""}”`}
              </span>
            </dd>
            <dt className="text-muted-foreground">De</dt>
            <dd className="truncate">
              {form.remetente_nome} &lt;{form.remetente_email}&gt;
            </dd>
            <dt className="text-muted-foreground">Responder</dt>
            <dd className="truncate">
              {form.responder_para_modo === "executivo"
                ? "Executivo dono do cliente"
                : form.responder_para_modo === "pessoa"
                  ? (pessoaEscolhida?.nome ?? "Uma pessoa")
                  : form.responder_para || RESPONDER_PARA_PADRAO}
            </dd>
            <dt className="text-muted-foreground">Assunto</dt>
            <dd className="font-medium">{form.assunto}</dd>
            {form.preheader && (
              <>
                <dt className="text-muted-foreground">Pré-cabeçalho</dt>
                <dd>{form.preheader}</dd>
              </>
            )}
          </dl>
          <ul className="space-y-1 text-[12px] text-muted-foreground">
            <Item ok={testadoAtual}>
              {testadoAtual
                ? "Você mandou um teste desta versão"
                : "Sem teste desta versão: recomendo mandar um antes"}
            </Item>
            <Item ok>Descadastrados ficam de fora; o envio sai em lotes, a cada minuto</Item>
          </ul>
          <ListaAvisos avisos={avisos} />
          <DialogFooter className="gap-2 sm:gap-0">
            {!testadoAtual && (
              <Button
                variant="outline"
                onClick={() => {
                  setRevisaoAberta(false);
                  setTestePara((t) => t || user?.email || "");
                  setTesteAberto(true);
                }}
              >
                <Send className="mr-1 h-3.5 w-3.5" /> Mandar teste antes
              </Button>
            )}
            <Button onClick={confirmarEnvio} disabled={bloqueios.length > 0 || acao.isPending}>
              <Send className="mr-1 h-3.5 w-3.5" />
              {status === "pausada"
                ? "Retomar envio"
                : contagem != null
                  ? `Enviar para ${contagem.toLocaleString("pt-BR")}`
                  : "Enviar agora"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={testeAberto} onOpenChange={setTesteAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Enviar teste</DialogTitle>
            <DialogDescription>
              O teste usa seus dados nas variáveis e não conta nas métricas. Para mandar a mais de
              uma pessoa, separe os e-mails por vírgula (até 5).
              {form.responder_para_modo === "executivo"
                ? " A resposta do teste vai para o dono da empresa desse e-mail, se ele for um contato do Compass; senão, para o endereço fixo."
                : form.responder_para_modo === "pessoa"
                  ? " A resposta do teste vai para a pessoa escolhida; se ela não tiver e-mail, para o endereço fixo."
                  : ""}
            </DialogDescription>
          </DialogHeader>
          <Input
            value={testePara}
            onChange={(e) => setTestePara(e.target.value)}
            placeholder="seu@email.com, colega@grougp.com.br"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") teste.mutate();
            }}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setTesteAberto(false)}>
              Cancelar
            </Button>
            <Button onClick={() => teste.mutate()} disabled={teste.isPending}>
              {teste.isPending ? (
                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="mr-1 h-3.5 w-3.5" />
              )}
              Enviar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------- acompanhamento
type Metricas = {
  enviados: number;
  pendentes: number;
  falhas: number;
  suprimidos: number;
  aberturas: number;
  cliques: number;
  descadastros: number;
};

function Painel({
  campanha: c,
  metricas: m,
  envios,
}: {
  campanha: CampanhaCompleta;
  metricas: Metricas;
  envios: EnvioDaCampanha[];
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const acaoFn = useServerFn(acaoCampanha);
  const duplicarFn = useServerFn(duplicarCampanha);
  const [filtro, setFiltro] = useState("");
  const assinaturaPrevia = useAssinaturaNaPrevia({
    modo:
      c.responder_para_modo === "executivo" || c.responder_para_modo === "pessoa"
        ? c.responder_para_modo
        : "fixo",
    fixo: c.responder_para,
    usuarioId: c.responder_para_usuario_id,
    remetente: c.remetente_email,
  });

  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["email-mkt", "campanha", c.id] });
    qc.invalidateQueries({ queryKey: ["email-mkt", "campanhas"] });
  };
  const acao = useMutation({
    mutationFn: (a: "pausar" | "cancelar") => acaoFn({ data: { id: c.id, acao: a } }),
    onSuccess: (_r, a) => {
      toast.success(a === "pausar" ? "Envio pausado" : "Campanha cancelada");
      atualizar();
    },
    onError: erro,
  });
  const duplicar = useMutation({
    mutationFn: () => duplicarFn({ data: { id: c.id } }),
    onSuccess: (r) => {
      toast.success("Cópia criada");
      qc.invalidateQueries({ queryKey: ["email-mkt", "campanhas"] });
      navigate({ to: "/email-marketing/campanha/$id", params: { id: r.id } });
    },
    onError: erro,
  });

  const processados = m.enviados + m.falhas + m.suprimidos;
  const total = Math.max(c.destinatarios || 0, processados + m.pendentes);
  const progresso = total > 0 ? Math.min(100, Math.round((processados / total) * 100)) : 0;
  const lista = useMemo(() => {
    const b = filtro.trim().toLowerCase();
    if (!b) return envios;
    return envios.filter((e) =>
      [e.email, e.nome ?? "", e.empresa ?? ""].some((v) => v.toLowerCase().includes(b)),
    );
  }, [envios, filtro]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {c.status === "enviando" && (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={acao.isPending}
              onClick={() => acao.mutate("pausar")}
            >
              <Pause className="mr-1 h-3.5 w-3.5" /> Pausar
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive hover:text-destructive"
              disabled={acao.isPending}
              onClick={() => {
                if (window.confirm("Cancelar o envio? Os e-mails na fila não saem."))
                  acao.mutate("cancelar");
              }}
            >
              <X className="mr-1 h-3.5 w-3.5" /> Cancelar
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={duplicar.isPending}
          onClick={() => duplicar.mutate()}
        >
          <Copy className="mr-1 h-3.5 w-3.5" /> Duplicar
        </Button>
        <ReengajarBotao campanhaId={c.id} enviados={m.enviados} />
        {m.enviados > 0 && (
          <CompartilharResultados tipo="campanha" titulo={c.nome} email_ids={[c.id]} />
        )}
        <span className="text-[12px] text-muted-foreground">
          Início {dataHora(c.iniciada_em)}
          {c.concluida_em ? ` · fim ${dataHora(c.concluida_em)}` : ""}
          {c.status === "enviando" ? " · atualiza a cada 30 s" : ""}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        <Metrica rotulo="Destinatários" valor={c.destinatarios} />
        <Metrica rotulo="Enviados" valor={m.enviados} />
        <Metrica rotulo="Na fila" valor={m.pendentes} />
        <Metrica rotulo="Aberturas" valor={m.aberturas} extra={pct(m.aberturas, m.enviados)} />
        <Metrica rotulo="Cliques" valor={m.cliques} extra={pct(m.cliques, m.enviados)} />
        <Metrica
          rotulo="Descadastros"
          valor={m.descadastros}
          extra={pct(m.descadastros, m.enviados)}
        />
        <Metrica rotulo="Falhas" valor={m.falhas} />
        <Metrica rotulo="Suprimidos" valor={m.suprimidos} />
      </div>

      <div>
        <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
          <span>
            {processados.toLocaleString("pt-BR")} de {total.toLocaleString("pt-BR")} processados
          </span>
          <span>{progresso}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${progresso}%` }}
          />
        </div>
        {m.pendentes > 0 && c.status === "enviando" && (
          <p className="mt-1 text-[11px] text-muted-foreground">
            A fila sai em lotes a cada minuto; se o provedor de e-mail barrar por cota, o restante
            continua na fila e sai em seguida.
          </p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
        <Card className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
            <p className="section-label">Últimos envios ({envios.length})</p>
            <Input
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              placeholder="Filtrar"
              className="h-8 w-40 text-[12px]"
            />
          </div>
          <div className="max-h-[640px] overflow-auto">
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-card">
                <tr className="border-b text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2">Contato</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Enviado</th>
                  <th className="px-3 py-2">Abriu</th>
                  <th className="px-3 py-2">Clicou</th>
                  <th className="px-3 py-2">Descad.</th>
                </tr>
              </thead>
              <tbody>
                {lista.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                      Nenhum envio.
                    </td>
                  </tr>
                ) : (
                  lista.map((e, i) => (
                    <tr key={`${e.email}-${i}`} className="border-b last:border-0 align-top">
                      <td className="px-3 py-1.5">
                        {e.lead_id ? (
                          <Link
                            to="/lead/$id"
                            params={{ id: e.lead_id }}
                            className="font-medium hover:underline"
                          >
                            {e.nome || e.email}
                          </Link>
                        ) : (
                          <span className="font-medium">{e.nome || e.email}</span>
                        )}
                        <span className="block text-[11px] text-muted-foreground">
                          {e.email}
                          {e.empresa ? ` · ${e.empresa}` : ""}
                        </span>
                      </td>
                      <td className="px-3 py-1.5">
                        <span
                          className={
                            e.status === "falhou"
                              ? "text-destructive"
                              : e.status === "suprimido"
                                ? "text-muted-foreground"
                                : ""
                          }
                          title={e.erro ?? undefined}
                        >
                          {STATUS_ENVIO[e.status] ?? e.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-muted-foreground">
                        {e.enviado_em ? dataHora(e.enviado_em) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5">
                        {e.aberto_em ? dataHora(e.aberto_em) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5">
                        {e.clicado_em ? dataHora(e.clicado_em) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5">
                        {e.descadastrou_em ? dataHora(e.descadastrou_em) : "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="min-w-0">
          <PreviaDoEmail
            email={formDe(c)}
            titulo="E-mail enviado"
            assinatura={assinaturaPrevia.pacote}
            observacao={assinaturaPrevia.observacao}
          />
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ peças
function Secao({ n, titulo, children }: { n: number; titulo: string; children: ReactNode }) {
  return (
    <Card className="space-y-3 p-4">
      <h3 className="flex items-center gap-2 text-[14px] font-semibold">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">
          {n}
        </span>
        {titulo}
      </h3>
      {children}
    </Card>
  );
}

function ListaAvisos({ avisos }: { avisos: { nivel: "erro" | "atencao"; texto: string }[] }) {
  if (!avisos.length) return null;
  return (
    <ul className="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-[12px]">
      {avisos.map((a) => (
        <li
          key={a.texto}
          className={`flex items-start gap-1.5 ${a.nivel === "erro" ? "text-destructive" : "text-amber-700 dark:text-amber-300"}`}
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {a.texto}
        </li>
      ))}
    </ul>
  );
}

function Item({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className="flex items-start gap-1.5">
      <span className={ok ? "text-emerald-600" : "text-amber-600"}>{ok ? "✓" : "•"}</span>
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

function Metrica({ rotulo, valor, extra }: { rotulo: string; valor: number; extra?: string }) {
  return (
    <div className="surface-panel p-3">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{rotulo}</p>
      <p className="text-xl font-semibold tabular-nums">{valor.toLocaleString("pt-BR")}</p>
      {extra && <p className="text-[11px] text-muted-foreground">{extra}</p>}
    </div>
  );
}
