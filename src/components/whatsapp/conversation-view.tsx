import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { createPortal } from "react-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  listMessages,
  marcarComoLida,
  sendMessage,
  sendMediaFromStorage,
  sendTemplateToConversation,
  ocultarMensagemNoCrm,
  reagirMensagem,
} from "@/lib/whatsapp.functions";
import { agendarRevalidacaoDaCaixa } from "@/lib/whatsapp/caixa-ao-vivo.realtime";
import { deveMarcarComoLida, deveRolarParaOFim, estaNoFim } from "@/lib/whatsapp/leitura";
import { juntarMensagens, mensagensQueSairamDaJanela } from "@/lib/whatsapp/pagina-de-mensagens";
import { listTemplates } from "@/lib/whatsapp-templates.functions";
import {
  summarizeConversation,
  salvarResumoNoHistorico,
  suggestReply,
  classifyTemperature,
  getConversationAi,
  suggestApproachPlan,
} from "@/lib/whatsapp-ai.functions";
import { supabase } from "@/integrations/supabase/client";
import { BolhaMensagem, SeparadorDeDia } from "@/components/whatsapp/inbox/bolha";
import {
  chaveDoRemetente,
  eUltimaDoGrupo,
  exibirRemetente,
  mesmoDia,
  rotuloNovas,
} from "@/components/whatsapp/inbox/modelo";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";
import { useOwnerLabel } from "@/lib/use-owner-label";
import {
  Send,
  Clock,
  Sparkles,
  FileText,
  Thermometer,
  Loader2,
  Paperclip,
  Target,
  ChevronDown,
} from "lucide-react";

type Msg = {
  id: string;
  body: string | null;
  sender_type: string;
  message_type: string;
  media_mime?: string | null;
  status: string;
  /** Motivo da falha, como o WhatsApp devolveu (só quando status = failed). */
  error?: string | null;
  created_at: string;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  media_url: string | null;
  provider_message_id?: string | null;
  metadata?: {
    source?: string | null;
    template_name?: string | null;
    rendered_body?: string | null;
    reacoes?: Array<{ emoji: string; de: "cliente" | "time"; em: string }>;
    editada_em?: string | null;
    texto_original?: string | null;
    apagada_em?: string | null;
    figurinha?: boolean;
  } | null;
};

export function ConversationView({
  conversationId,
  variante = "classica",
  ancoraIa = null,
}: {
  conversationId: string;
  /**
   * "minimal" é a caixa nova: bolha recebida neutra, remetente só na troca,
   * rolagem que não pula se a pessoa está lendo o histórico.
   * A caixa atual fica na variante clássica.
   */
  variante?: "classica" | "minimal";
  /** Elemento do cabeçalho onde o menu de IA é encaixado, na variante minimal. */
  ancoraIa?: HTMLElement | null;
}) {
  const listFn = useServerFn(listMessages);
  const marcarFn = useServerFn(marcarComoLida);
  const sendFn = useServerFn(sendMessage);
  const sendMediaFn = useServerFn(sendMediaFromStorage);
  const aiGet = useServerFn(getConversationAi);
  const aiSummarize = useServerFn(summarizeConversation);
  const salvarResumoFn = useServerFn(salvarResumoNoHistorico);
  const aiSuggest = useServerFn(suggestReply);
  const aiClassify = useServerFn(classifyTemperature);
  const aiPlan = useServerFn(suggestApproachPlan);
  const qc = useQueryClient();
  const ocultarFn = useServerFn(ocultarMensagemNoCrm);
  /*
   * Esconder é da vista daqui, não do WhatsApp: a API da Meta não apaga
   * mensagem entregue. Some do histórico para a conversa não confundir quem
   * for atender, e o registro continua no banco.
   */
  const reagirFn = useServerFn(reagirMensagem);
  const reagir = useMutation({
    mutationFn: (v: { messageId: string; emoji: string }) => reagirFn({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa-messages", conversationId] }),
    onError: (e) =>
      toast.error(
        e instanceof Error
          ? `Não deu para reagir: ${e.message}`
          : "Não deu para reagir (fora da janela de 24h, o WhatsApp não aceita)",
      ),
  });
  const ocultar = useMutation({
    mutationFn: (messageId: string) => ocultarFn({ data: { messageId, oculta: true } }),
    onSuccess: () => {
      toast.success("Mensagem escondida do histórico. Ela continua no celular do lead.");
      qc.invalidateQueries({ queryKey: ["wa-messages", conversationId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não deu para esconder"),
  });
  const [text, setText] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const prevCount = useRef(0);
  const [novas, setNovas] = useState(0);
  const [foraDoFim, setForaDoFim] = useState(false);
  const [uploading, setUploading] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["wa-messages", conversationId],
    queryFn: () => listFn({ data: { conversationId } }),
  });

  const [antigas, setAntigas] = useState<Msg[]>([]);
  const [cursor, setCursor] = useState<{ em: string; id: string } | null>(null);
  const [temMais, setTemMais] = useState(false);
  const [carregandoAntigas, setCarregandoAntigas] = useState(false);
  const noFim = useRef(true);
  const jaRolou = useRef(false);
  const alturaAntes = useRef<number | null>(null);
  const paginou = useRef(false);
  const recentesVistas = useRef<Msg[]>([]);
  const conversaAtual = useRef(conversationId);
  conversaAtual.current = conversationId;
  const [leituraTick, setLeituraTick] = useState(0);
  const marcarRef = useRef(marcarFn);
  marcarRef.current = marcarFn;
  const [conversaVista, setConversaVista] = useState(conversationId);
  if (conversaVista !== conversationId) {
    setConversaVista(conversationId);
    setAntigas([]);
    setCursor(null);
    setTemMais(false);
    setCarregandoAntigas(false);
    paginou.current = false;
    recentesVistas.current = [];
    noFim.current = true;
    jaRolou.current = false;
    alturaAntes.current = null;
    prevCount.current = 0;
    setNovas(0);
    setForaDoFim(false);
  }

  const recentes = data?.messages as Msg[] | undefined;
  if (recentes && recentes !== recentesVistas.current) {
    const caidas = mensagensQueSairamDaJanela(recentesVistas.current, recentes);
    recentesVistas.current = recentes;
    if (caidas.length > 0) setAntigas((prev) => juntarMensagens(prev, caidas));
  }

  useEffect(() => {
    // Depois de "carregar anteriores" o cursor é o da página antiga, não o da janela nova.
    if (!data || paginou.current) return;
    setCursor(data.antes);
    setTemMais(data.temMais);
  }, [data]);

  const mensagens = useMemo(() => juntarMensagens(antigas, recentes ?? []), [antigas, recentes]);
  const maisNovaId = mensagens.at(-1)?.id ?? null;

  async function carregarAnteriores() {
    if (!cursor || carregandoAntigas) return;
    const id = conversationId;
    alturaAntes.current = scrollRef.current?.scrollHeight ?? null;
    setCarregandoAntigas(true);
    try {
      const pagina = await listFn({
        data: { conversationId: id, antes: cursor.em, antesId: cursor.id },
      });
      if (conversaAtual.current !== id) {
        alturaAntes.current = null;
        return;
      }
      paginou.current = true;
      setAntigas((prev) => juntarMensagens(prev, pagina.messages as Msg[]));
      setCursor(pagina.antes);
      setTemMais(pagina.temMais);
    } catch (e) {
      alturaAntes.current = null;
      toast.error(e instanceof Error ? e.message : "Não deu para carregar as mensagens anteriores");
    } finally {
      setCarregandoAntigas(false);
    }
  }

  const { data: ai } = useQuery({
    queryKey: ["wa-ai", conversationId],
    queryFn: () => aiGet({ data: { conversationId } }),
  });

  // Realtime
  useEffect(() => {
    const channel = supabase
      .channel(`wa-conv-${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "whatsapp_messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["wa-messages", conversationId] });
          agendarRevalidacaoDaCaixa(qc);
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId, qc]);

  /*
   * Desce na abertura e quando a pessoa já está no fim. "Carregar anteriores"
   * preserva o ponto da leitura. Na caixa nova, o que chegou enquanto ela lia
   * vira o contador "N novas".
   */
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const carregouAnteriores = alturaAntes.current != null;
    const primeiraCarga = !jaRolou.current;
    const rolar = deveRolarParaOFim({
      primeiraCarga,
      estavaNoFim: noFim.current,
      carregouAnteriores,
    });
    const delta = mensagens.length - prevCount.current;
    prevCount.current = mensagens.length;
    if (rolar) {
      el.scrollTop = el.scrollHeight;
    } else if (carregouAnteriores && alturaAntes.current != null) {
      el.scrollTop += el.scrollHeight - alturaAntes.current;
    } else if (variante === "minimal" && delta > 0) {
      setNovas((v) => v + delta);
    }
    alturaAntes.current = null;
    jaRolou.current = true;
    noFim.current = estaNoFim(el.scrollTop, el.scrollHeight, el.clientHeight);
    if (variante === "minimal") {
      if (noFim.current) setNovas(0);
      setForaDoFim(!noFim.current);
    }
  }, [mensagens, variante]);

  useEffect(() => {
    const acordar = () => setLeituraTick((n) => n + 1);
    document.addEventListener("visibilitychange", acordar);
    window.addEventListener("focus", acordar);
    return () => {
      document.removeEventListener("visibilitychange", acordar);
      window.removeEventListener("focus", acordar);
    };
  }, []);

  useEffect(() => {
    if (!maisNovaId) return;
    const t = window.setTimeout(() => {
      const el = scrollRef.current;
      const noFimAgora = el
        ? estaNoFim(el.scrollTop, el.scrollHeight, el.clientHeight)
        : noFim.current;
      if (
        !deveMarcarComoLida({
          visivel: document.visibilityState === "visible",
          focado: document.hasFocus(),
          noFim: noFimAgora,
        })
      ) {
        return;
      }
      void marcarRef.current({ data: { conversationId } }).catch(() => {});
    }, 500);
    return () => window.clearTimeout(t);
  }, [conversationId, maisNovaId, leituraTick]);

  function irAoFim() {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    noFim.current = true;
    setForaDoFim(false);
    setNovas(0);
    setLeituraTick((n) => n + 1);
  }

  const send = useMutation({
    mutationFn: (body: string) => sendFn({ data: { conversationId, body, messageType: "text" } }),
    onSuccess: () => {
      setText("");
      noFim.current = true;
      qc.invalidateQueries({ queryKey: ["wa-messages", conversationId] });
      agendarRevalidacaoDaCaixa(qc);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao enviar"),
  });

  const summarize = useMutation({
    mutationFn: () => aiSummarize({ data: { conversationId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa-ai", conversationId] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao resumir"),
  });

  const salvarResumo = useMutation({
    mutationFn: () => salvarResumoFn({ data: { conversationId } }),
    onSuccess: (r) => toast.success(`Resumo salvo: ${r.destinos.join(" e ")}`),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não deu para salvar"),
  });

  const classify = useMutation({
    mutationFn: () => aiClassify({ data: { conversationId } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["wa-ai", conversationId] });
      toast.success(`Temperatura: ${r.temperature}`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao classificar"),
  });

  const suggest = useMutation({
    mutationFn: () => aiSuggest({ data: { conversationId } }),
    onSuccess: (r) => {
      setText(r.reply);
      toast.success("Sugestão pronta no campo de mensagem.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao sugerir"),
  });

  const plan = useMutation({
    mutationFn: () => aiPlan({ data: { conversationId } }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao gerar plano"),
  });

  async function handleFile(file: File) {
    if (!file) return;
    if (file.size > 16 * 1024 * 1024) {
      toast.error("Arquivo maior que 16MB.");
      return;
    }
    setUploading(true);
    try {
      const ext = file.name.includes(".") ? file.name.split(".").pop() : "";
      const path = `conversations/${conversationId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext ? "." + ext : ""}`;
      const { error: upErr } = await supabase.storage
        .from("whatsapp-media")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) throw upErr;
      await sendMediaFn({
        data: {
          conversationId,
          storagePath: path,
          mime: file.type || "application/octet-stream",
          caption: text.trim() || undefined,
        },
      });
      setText("");
      noFim.current = true;
      qc.invalidateQueries({ queryKey: ["wa-messages", conversationId] });
      agendarRevalidacaoDaCaixa(qc);
      toast.success("Anexo enviado.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao enviar anexo");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  // Enquanto carrega, não trava o campo — só bloqueia quando o servidor
  // confirma que a janela de 24h está fechada.
  const canSendFreeText = data?.window ? data.window.canSendFreeText : true;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const v = text.trim();
    if (!v || !canSendFreeText) return;
    send.mutate(v);
  }

  const propsIa = {
    ai: ai ?? null,
    summarizing: summarize.isPending,
    salvandoResumo: salvarResumo.isPending,
    onSalvarResumo: () => salvarResumo.mutate(),
    classifying: classify.isPending,
    planning: plan.isPending,
    plan: plan.data ?? null,
    onSummarize: () => summarize.mutate(),
    onClassify: () => classify.mutate(),
    onPlan: () => plan.mutate(),
    onUsePlanMessage: (m: string) => setText(m),
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {variante === "classica" && <AiToolbar {...propsIa} />}
      {variante === "minimal" && ancoraIa && createPortal(<MenuDeIa {...propsIa} />, ancoraIa)}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          onScroll={() => {
            const el = scrollRef.current;
            if (!el) return;
            const fim = estaNoFim(el.scrollTop, el.scrollHeight, el.clientHeight);
            if (fim === noFim.current) return;
            noFim.current = fim;
            if (variante === "minimal") {
              setForaDoFim(!fim);
              if (fim) setNovas(0);
            }
            if (fim) setLeituraTick((n) => n + 1);
          }}
          className={`h-full overflow-y-auto bg-muted/20 px-4 py-3 ${variante === "minimal" ? "" : "space-y-2"}`}
        >
          {isLoading && <p className="text-xs text-muted-foreground text-center">Carregando…</p>}
          {temMais && (
            <p className="text-center">
              <button
                type="button"
                className="text-xs text-muted-foreground underline-offset-2 hover:underline disabled:opacity-60"
                disabled={carregandoAntigas || !cursor}
                onClick={() => void carregarAnteriores()}
              >
                {carregandoAntigas ? "Carregando…" : "Carregar mensagens anteriores"}
              </button>
            </p>
          )}
          {!isLoading && mensagens.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-8">
              Nenhuma mensagem ainda. Envie a primeira para iniciar a conversa.
            </p>
          )}
          {mensagens.map((msg, i) => {
            const prev = i > 0 ? mensagens[i - 1] : null;
            const next = i < mensagens.length - 1 ? mensagens[i + 1] : null;
            const mudouDia = !prev || !mesmoDia(prev.created_at, msg.created_at);
            const proximoOutroDia = !next || !mesmoDia(msg.created_at, next.created_at);
            const minimal = variante === "minimal";
            const chave = chaveDoRemetente(msg.sender_type);
            return (
              <Fragment key={msg.id}>
                {mudouDia && <SeparadorDeDia iso={msg.created_at} variante={variante} />}
                <BolhaMensagem
                  m={msg}
                  leadName={data?.lead?.name ?? null}
                  variante={variante}
                  mostrarRemetente={
                    minimal
                      ? exibirRemetente({
                          remetente: chave,
                          anterior: prev ? chaveDoRemetente(prev.sender_type) : null,
                          mudouDeDia: mudouDia,
                        })
                      : true
                  }
                  ultimaDoGrupo={
                    minimal
                      ? eUltimaDoGrupo({
                          remetente: chave,
                          proximo: next ? chaveDoRemetente(next.sender_type) : null,
                          proximoEmOutroDia: proximoOutroDia,
                        })
                      : true
                  }
                  onOcultar={() => ocultar.mutate(msg.id)}
                  onReagir={
                    msg.provider_message_id
                      ? (emoji) => reagir.mutate({ messageId: msg.id, emoji })
                      : undefined
                  }
                />
              </Fragment>
            );
          })}
        </div>
        {variante === "minimal" && foraDoFim && (
          <button
            type="button"
            onClick={irAoFim}
            className="absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center rounded-full border border-border bg-card px-3 py-1 text-[11px] font-medium text-foreground shadow-sm hover:bg-accent"
          >
            {rotuloNovas(novas)}
            <ChevronDown className="ml-1 h-3 w-3" />
          </button>
        )}
      </div>
      <WindowBar
        window={data?.window ?? null}
        conversationId={conversationId}
        onSent={() => {
          noFim.current = true;
          qc.invalidateQueries({ queryKey: ["wa-messages", conversationId] });
          agendarRevalidacaoDaCaixa(qc);
        }}
      />
      <form
        onSubmit={onSubmit}
        className={`flex items-end gap-2 border-t p-3 ${variante === "minimal" ? "border-border bg-background" : "border-white/5"}`}
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          title="Sugerir resposta com IA"
          onClick={() => suggest.mutate()}
          disabled={suggest.isPending || send.isPending}
        >
          {suggest.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
        </Button>
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          title="Anexar arquivo (imagem, vídeo, áudio, documento)"
          onClick={() => fileRef.current?.click()}
          disabled={uploading || send.isPending}
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Paperclip className="h-4 w-4" />
          )}
        </Button>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onSubmit(e);
            }
          }}
          placeholder={
            canSendFreeText
              ? "Digite uma mensagem ou anexe um arquivo (Enter envia, Shift+Enter quebra linha)"
              : "Janela de 24h fechada — envie um template aprovado pelo botão acima"
          }
          className="min-h-[44px] max-h-[160px] resize-none"
          disabled={send.isPending || uploading || !canSendFreeText}
        />
        <Button
          type="submit"
          disabled={send.isPending || uploading || !text.trim() || !canSendFreeText}
          size="sm"
        >
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}

type Win = {
  state: "aberta" | "fechando" | "fechada" | "sem_contato";
  canSendFreeText: boolean;
  label: string;
  hint: string;
};

const WIN_TONE: Record<Win["state"], string> = {
  aberta: "border-emerald-500/30 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400",
  fechando: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  fechada: "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400",
  sem_contato: "border-border bg-muted/40 text-muted-foreground",
};

/**
 * Estado da janela de 24h do WhatsApp, logo acima do campo de mensagem, com o
 * atalho para mandar um template aprovado quando ela está fechada.
 */
function WindowBar({
  window: win,
  conversationId,
  onSent,
}: {
  window: Win | null;
  conversationId: string;
  onSent: () => void;
}) {
  const listFn = useServerFn(listTemplates);
  const sendTemplateFn = useServerFn(sendTemplateToConversation);
  const [open, setOpen] = useState(false);

  const { data: tpl } = useQuery({
    queryKey: ["wa-templates-approved"],
    queryFn: () => listFn(),
    staleTime: 5 * 60_000,
  });
  const approved = (tpl?.templates ?? []).filter(
    (t: { status?: string | null }) => t.status === "approved",
  ) as Array<{ id: string; name: string; body: string | null; category: string | null }>;

  const sendTemplate = useMutation({
    mutationFn: (templateId: string) => sendTemplateFn({ data: { conversationId, templateId } }),
    onSuccess: () => {
      toast.success("Template enviado");
      setOpen(false);
      onSent();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao enviar template"),
  });

  if (!win) return null;
  const urgent = win.state === "fechada" || win.state === "sem_contato";

  return (
    <div
      className={`flex items-center gap-2 border-t px-3 py-2 text-[11px] ${WIN_TONE[win.state]}`}
    >
      <Clock className="h-3.5 w-3.5 shrink-0" />
      <span className="font-semibold">{win.label}</span>
      <span className="hidden min-w-0 flex-1 truncate opacity-80 sm:block">{win.hint}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            size="sm"
            variant={urgent ? "default" : "outline"}
            className="ml-auto h-7 shrink-0 text-[11px]"
          >
            <FileText className="mr-1 h-3.5 w-3.5" />
            Enviar template
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-96 p-0">
          <div className="border-b px-3 py-2">
            <p className="text-xs font-semibold">Templates aprovados na Meta</p>
            <p className="text-[11px] text-muted-foreground">
              São os únicos que saem com a janela fechada. As variáveis são preenchidas com os dados
              do lead.
            </p>
          </div>
          {approved.length === 0 ? (
            <p className="px-3 py-4 text-[11px] text-muted-foreground">
              Nenhum template aprovado ainda. Crie e envie para aprovação na aba Templates.
            </p>
          ) : (
            <ul className="max-h-72 overflow-y-auto py-1">
              {approved.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    disabled={sendTemplate.isPending}
                    onClick={() => sendTemplate.mutate(t.id)}
                    className="w-full px-3 py-2 text-left transition-colors hover:bg-muted disabled:opacity-50"
                  >
                    <p className="flex items-center gap-1.5 text-xs font-medium">
                      {t.name}
                      {t.category && (
                        <Badge variant="outline" className="text-[9px]">
                          {t.category}
                        </Badge>
                      )}
                    </p>
                    {t.body && (
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                        {t.body}
                      </p>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

type AiState = {
  ai_summary: string | null;
  ai_summary_at: string | null;
  temperature: string | null;
  temperature_reason: string | null;
  temperature_at: string | null;
} | null;

function AiToolbar({
  ai,
  summarizing,
  salvandoResumo,
  onSalvarResumo,
  classifying,
  planning,
  plan,
  onSummarize,
  onClassify,
  onPlan,
  onUsePlanMessage,
}: {
  ai: AiState;
  summarizing: boolean;
  salvandoResumo: boolean;
  onSalvarResumo: () => void;
  classifying: boolean;
  planning: boolean;
  plan: {
    diagnosis: string;
    options: Array<{
      strategy: string;
      rationale: string;
      message: string;
      expected_conversion: "alta" | "média" | "baixa";
    }>;
  } | null;
  onSummarize: () => void;
  onClassify: () => void;
  onPlan: () => void;
  onUsePlanMessage: (m: string) => void;
}) {
  const ownerLabel = useOwnerLabel();
  const tempColor =
    ai?.temperature === "quente"
      ? "border-red-500/40 text-red-300 bg-red-500/10"
      : ai?.temperature === "morno"
        ? "border-amber-500/40 text-amber-300 bg-amber-500/10"
        : ai?.temperature === "frio"
          ? "border-sky-500/40 text-sky-300 bg-sky-500/10"
          : "border-white/10 text-muted-foreground";
  return (
    <div className="px-3 py-2 border-b border-white/5 flex items-center gap-2 bg-background/40">
      <span className="text-[10px] uppercase tracking-wide text-muted-foreground flex items-center gap-1 shrink-0">
        <Sparkles className="h-3 w-3" /> IA
      </span>

      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-7 text-xs gap-1">
            <FileText className="h-3.5 w-3.5" /> Resumo
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-96" align="start">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium">Resumo da conversa</p>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 text-[11px]"
                onClick={onSummarize}
                disabled={summarizing}
              >
                {summarizing ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : ai?.ai_summary ? (
                  "Atualizar"
                ) : (
                  "Gerar"
                )}
              </Button>
            </div>
            {ai?.ai_summary ? (
              <>
                <p className="text-xs whitespace-pre-wrap text-foreground">{ai.ai_summary}</p>
                {ai.ai_summary_at && (
                  <p className="text-[10px] text-muted-foreground">
                    Gerado em {new Date(ai.ai_summary_at).toLocaleString("pt-BR")}
                  </p>
                )}
                {/* Vai para a ficha do cliente e para o lead: quem abre a empresa lê ali. */}
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 w-full text-[11px]"
                  onClick={onSalvarResumo}
                  disabled={salvandoResumo || summarizing}
                >
                  {salvandoResumo ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    "Salvar no histórico da empresa"
                  )}
                </Button>
              </>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Sem resumo ainda. Clique em <strong>Gerar</strong>.
              </p>
            )}
          </div>
        </PopoverContent>
      </Popover>

      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className={`h-7 text-xs gap-1 ${tempColor}`}>
            <Thermometer className="h-3.5 w-3.5" />
            {ai?.temperature ?? "Classificar"}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-80" align="start">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium">Temperatura do lead</p>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 text-[11px]"
                onClick={onClassify}
                disabled={classifying}
              >
                {classifying ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : ai?.temperature ? (
                  "Reclassificar"
                ) : (
                  "Classificar"
                )}
              </Button>
            </div>
            {ai?.temperature ? (
              <>
                <Badge variant="outline" className={`text-[10px] ${tempColor}`}>
                  {ai.temperature}
                </Badge>
                {ai.temperature_reason && (
                  <p className="text-xs text-muted-foreground">{ai.temperature_reason}</p>
                )}
                {ai.temperature_at && (
                  <p className="text-[10px] text-muted-foreground">
                    Avaliado em {new Date(ai.temperature_at).toLocaleString("pt-BR")}
                  </p>
                )}
              </>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                A IA vai analisar a conversa e indicar se o lead está quente, morno ou frio.
              </p>
            )}
          </div>
        </PopoverContent>
      </Popover>

      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-7 text-xs gap-1">
            <Target className="h-3.5 w-3.5" /> Plano
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[420px]" align="start">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium">Plano de abordagem ({ownerLabel} sênior)</p>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 text-[11px]"
                onClick={onPlan}
                disabled={planning}
              >
                {planning ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : plan ? (
                  "Atualizar"
                ) : (
                  "Gerar"
                )}
              </Button>
            </div>
            {!plan && (
              <p className="text-[11px] text-muted-foreground">
                Gera 3 próximos passos com táticas distintas, ordenados por probabilidade de
                conversão.
              </p>
            )}
            {plan && (
              <>
                <p className="text-[11px] text-muted-foreground italic">{plan.diagnosis}</p>
                <div className="space-y-2">
                  {plan.options.map((opt, i) => (
                    <div key={i} className="rounded-md border border-white/10 p-2 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium">
                          {i + 1}. {opt.strategy}
                        </p>
                        <Badge variant="outline" className="text-[10px]">
                          {opt.expected_conversion}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">{opt.rationale}</p>
                      <p className="text-xs whitespace-pre-wrap bg-muted/30 rounded p-1.5">
                        {opt.message}
                      </p>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 text-[11px] w-full"
                        onClick={() => onUsePlanMessage(opt.message)}
                      >
                        Usar esta mensagem
                      </Button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** As mesmas ferramentas da barra, num ícone do cabeçalho da caixa nova. */
function MenuDeIa(props: ComponentProps<typeof AiToolbar>) {
  const {
    ai,
    summarizing,
    salvandoResumo,
    onSalvarResumo,
    classifying,
    planning,
    plan,
    onSummarize,
    onClassify,
    onPlan,
    onUsePlanMessage,
  } = props;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground"
          aria-label="Ferramentas de IA"
        >
          <Sparkles className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[70vh] w-96 space-y-4 overflow-y-auto">
        <section className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium">Resumo</p>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 text-[11px]"
              onClick={onSummarize}
              disabled={summarizing}
            >
              {summarizing ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : ai?.ai_summary ? (
                "Atualizar"
              ) : (
                "Gerar"
              )}
            </Button>
          </div>
          <p className="whitespace-pre-wrap text-xs text-muted-foreground">
            {ai?.ai_summary ?? "Ainda sem resumo."}
          </p>
          {ai?.ai_summary && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 w-full text-[11px]"
              onClick={onSalvarResumo}
              disabled={salvandoResumo || summarizing}
            >
              {salvandoResumo ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                "Salvar no histórico da empresa"
              )}
            </Button>
          )}
        </section>
        <section className="space-y-1.5 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium">Temperatura</p>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 text-[11px]"
              onClick={onClassify}
              disabled={classifying}
            >
              {classifying ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : ai?.temperature ? (
                "Reclassificar"
              ) : (
                "Classificar"
              )}
            </Button>
          </div>
          {ai?.temperature ? (
            <>
              <Badge variant="outline" className="text-[10px]">
                {ai.temperature}
              </Badge>
              {ai.temperature_reason && (
                <p className="text-xs text-muted-foreground">{ai.temperature_reason}</p>
              )}
            </>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              A IA indica se o lead está quente, morno ou frio.
            </p>
          )}
        </section>
        <section className="space-y-1.5 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium">Plano de abordagem</p>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 text-[11px]"
              onClick={onPlan}
              disabled={planning}
            >
              {planning ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : plan ? (
                "Atualizar"
              ) : (
                "Gerar"
              )}
            </Button>
          </div>
          {!plan && (
            <p className="text-[11px] text-muted-foreground">
              Três próximos passos, do mais provável ao menos.
            </p>
          )}
          {plan?.options.map((opt, i) => (
            <div key={i} className="space-y-1 rounded-md border border-border p-2">
              <p className="text-xs font-medium">
                {i + 1}. {opt.strategy}
              </p>
              <p className="whitespace-pre-wrap rounded bg-muted/40 p-1.5 text-xs">{opt.message}</p>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 w-full text-[11px]"
                onClick={() => onUsePlanMessage(opt.message)}
              >
                Usar esta mensagem
              </Button>
            </div>
          ))}
        </section>
      </PopoverContent>
    </Popover>
  );
}
