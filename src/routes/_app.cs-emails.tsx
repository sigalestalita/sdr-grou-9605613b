import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  Forward,
  Loader2,
  Mail,
  MailOpen,
  Paperclip,
  PenSquare,
  Reply,
  ReplyAll,
  Search,
  Send,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  abrirConversa,
  enviarEmailDaCaixa,
  listarCaixa,
  marcarConversa,
  type ConversaResumo,
  type EmailDaCaixa,
} from "@/lib/caixa-email.functions";
import { BarraFormatacao, useAtalhosDoCorpo } from "@/components/email-marketing/barra-formatacao";
import { useSubirImagem } from "@/components/email-marketing/editor-de-email";
import { htmlVazio, quandoDoConvite, respostaLegivel, type Convite } from "@/lib/cs/email-entrada";

export const Route = createFileRoute("/_app/cs-emails")({
  component: CaixaDeEmailPage,
  head: () => ({
    meta: [
      { title: "E-mails | Grou Compass" },
      {
        name: "description",
        content: "Sua caixa de e-mail no Compass: ler, responder, encaminhar e escrever.",
      },
    ],
  }),
});

type Pasta = "entrada" | "enviados" | "arquivados";
type Composicao = {
  modo: "novo" | "responder" | "encaminhar";
  para: string;
  cc: string;
  assunto: string;
  origemId?: string;
};

const quando = (iso: string) => {
  const d = new Date(iso);
  const hoje = new Date();
  return d.toDateString() === hoje.toDateString()
    ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
};
const comPrefixo = (prefixo: string, assunto: string | null) => {
  const a = (assunto ?? "").trim();
  return new RegExp(`^${prefixo}:`, "i").test(a) ? a : `${prefixo}: ${a}`;
};

function CaixaDeEmailPage() {
  const listarFn = useServerFn(listarCaixa);
  const [caixa, setCaixa] = useState<"minha" | "clientes">("minha");
  const [pasta, setPasta] = useState<Pasta>("entrada");
  const [busca, setBusca] = useState("");
  const [q, setQ] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  const [compondo, setCompondo] = useState<Composicao | null>(null);
  // Caixa de outra pessoa compartilhada comigo (vazio = a minha).
  const [dono, setDono] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setQ(busca.trim()), 350);
    return () => clearTimeout(t);
  }, [busca]);

  const { data, isLoading, error } = useQuery({
    queryKey: ["caixa-email", caixa, pasta, q, dono],
    queryFn: () =>
      listarFn({
        data: {
          caixa,
          pasta,
          q: q || undefined,
          dono: caixa === "minha" && dono ? dono : undefined,
        },
      }),
    refetchInterval: 60_000,
  });
  const conversas = data?.conversas ?? [];
  const atual = conversas.find((c) => c.threadKey === aberta) ?? null;

  return (
    <div className="mx-auto max-w-[1400px] space-y-3 p-4 lg:p-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <Mail className="h-5 w-5" /> E-mails
          </h1>
          <p className="text-[12px] text-muted-foreground">
            {data?.caixaDeOutro && data.minhaCaixa
              ? `Caixa de ${data.minhaCaixa} (só leitura). `
              : data?.minhaCaixa
                ? `Sua caixa: ${data.minhaCaixa}. Os e-mails chegam pela cópia da caixa; o que você envia daqui sai com o seu endereço.`
                : "Sua caixa ainda não está ligada ao Compass."}{" "}
            <Link to="/cs-integracoes" className="text-primary underline">
              Configurar
            </Link>
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => setCompondo({ modo: "novo", para: "", cc: "", assunto: "" })}
        >
          <PenSquare className="mr-1 h-3.5 w-3.5" /> Novo e-mail
        </Button>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-full bg-muted p-1 text-[12px]">
          {(
            [
              ["minha", "Minha caixa"],
              ["clientes", "De clientes (time)"],
            ] as const
          ).map(([v, r]) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setCaixa(v);
                setAberta(null);
              }}
              className={`rounded-full px-3 py-1 ${caixa === v ? "bg-card font-semibold shadow-sm" : "text-muted-foreground"}`}
            >
              {r}
            </button>
          ))}
        </div>
        {caixa === "minha" && (data?.outrasCaixas?.length ?? 0) > 0 && (
          <select
            aria-label="Ver a caixa de"
            value={dono}
            onChange={(e) => {
              setDono(e.target.value);
              setAberta(null);
            }}
            className="h-8 rounded-full border bg-card px-3 text-[12px]"
          >
            <option value="">Minha caixa</option>
            {data?.outrasCaixas.map((c) => (
              <option key={c.id} value={c.id}>
                Caixa de {c.nome}
              </option>
            ))}
          </select>
        )}
        <div className="flex rounded-full bg-muted p-1 text-[12px]">
          {(
            [
              ["entrada", `Entrada${data?.naoLidos ? ` (${data.naoLidos})` : ""}`],
              ["enviados", "Enviados"],
              ["arquivados", "Arquivados"],
            ] as const
          ).map(([v, r]) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setPasta(v);
                setAberta(null);
              }}
              className={`rounded-full px-3 py-1 ${pasta === v ? "bg-card font-semibold shadow-sm" : "text-muted-foreground"}`}
            >
              {r}
            </button>
          ))}
        </div>
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            className="h-9 pl-8 text-[13px]"
            placeholder="Buscar assunto, remetente ou trecho"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[400px_1fr]">
        {/* Lista */}
        <div className="surface-panel max-h-[calc(100vh-240px)] min-h-[300px] overflow-y-auto p-1">
          {isLoading && <p className="p-3 text-[12px] text-muted-foreground">Carregando…</p>}
          {error && (
            <p className="p-3 text-[12px] text-destructive">
              {error instanceof Error ? error.message : "Erro"}
            </p>
          )}
          {!isLoading && conversas.length === 0 && (
            <p className="p-3 text-[12px] text-muted-foreground">
              {caixa === "minha"
                ? "Nada por aqui. Os e-mails aparecem quando a sua caixa estiver copiando para o Compass."
                : "Nenhum e-mail de cliente."}
            </p>
          )}
          {conversas.map((c) => (
            <ItemConversa
              key={c.threadKey}
              c={c}
              ativa={c.threadKey === aberta}
              onClick={() => setAberta(c.threadKey)}
            />
          ))}
        </div>

        {/* Leitura */}
        <div className="surface-panel min-h-[300px] p-0">
          {atual ? (
            <Conversa
              key={atual.threadKey}
              resumo={atual}
              minhaCaixa={data?.minhaCaixa ?? null}
              podeMexer={caixa === "minha" && !data?.caixaDeOutro}
              onCompor={setCompondo}
              onArquivada={() => setAberta(null)}
            />
          ) : (
            <div className="flex h-full min-h-[300px] items-center justify-center text-[13px] text-muted-foreground">
              Escolha um e-mail para ler
            </div>
          )}
        </div>
      </div>

      {compondo && <Compor inicial={compondo} onClose={() => setCompondo(null)} />}
    </div>
  );
}

function ItemConversa({
  c,
  ativa,
  onClick,
}: {
  c: ConversaResumo;
  ativa: boolean;
  onClick: () => void;
}) {
  const u = c.ultimo;
  const quem =
    u.direcao === "outbound" ? `Para: ${u.para.join(", ")}` : u.deNome || u.de || "Sem remetente";
  const naoLida = c.naoLidos > 0;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`block w-full rounded-md px-3 py-2 text-left transition-colors ${
        ativa ? "bg-primary/10" : "hover:bg-muted/60"
      }`}
    >
      <div className="flex items-center gap-2">
        {naoLida && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
        <span className={`min-w-0 flex-1 truncate text-[13px] ${naoLida ? "font-semibold" : ""}`}>
          {quem}
        </span>
        {c.total > 1 && <span className="text-[11px] text-muted-foreground">{c.total}</span>}
        <span className="shrink-0 text-[11px] text-muted-foreground">{quando(u.em)}</span>
      </div>
      <p className={`truncate text-[12.5px] ${naoLida ? "font-semibold" : ""}`}>
        {u.assunto || "(sem assunto)"}
      </p>
      <div className="flex items-center gap-1.5">
        <p className="min-w-0 flex-1 truncate text-[11.5px] text-muted-foreground">{u.trecho}</p>
        {u.anexos.length > 0 && <Paperclip className="h-3 w-3 text-muted-foreground" />}
        {c.cliente && (
          <Badge variant="outline" className="max-w-[120px] truncate text-[10px]">
            {c.cliente}
          </Badge>
        )}
      </div>
    </button>
  );
}

function Conversa({
  resumo,
  minhaCaixa,
  podeMexer,
  onCompor,
  onArquivada,
}: {
  resumo: ConversaResumo;
  minhaCaixa: string | null;
  podeMexer: boolean;
  onCompor: (c: Composicao) => void;
  onArquivada: () => void;
}) {
  const qc = useQueryClient();
  const abrirFn = useServerFn(abrirConversa);
  const marcarFn = useServerFn(marcarConversa);
  const { data, isLoading } = useQuery({
    queryKey: ["conversa-email", resumo.threadKey],
    queryFn: () => abrirFn({ data: { threadKey: resumo.threadKey } }),
  });
  useEffect(() => {
    if (data) void qc.invalidateQueries({ queryKey: ["caixa-email"] });
  }, [data, qc]);
  const marcar = useMutation({
    mutationFn: (acao: "arquivar" | "desarquivar" | "nao_lida") =>
      marcarFn({ data: { threadKey: resumo.threadKey, acao } }),
    onSuccess: (_r, acao) => {
      void qc.invalidateQueries({ queryKey: ["caixa-email"] });
      if (acao !== "nao_lida") onArquivada();
      toast.success(
        acao === "arquivar"
          ? "Arquivada"
          : acao === "desarquivar"
            ? "De volta à entrada"
            : "Marcada como não lida",
      );
    },
  });
  const emails = data?.emails ?? [];
  const ultimo = emails[emails.length - 1] ?? null;
  const eu = (minhaCaixa ?? "").toLowerCase();

  const responder = (todos: boolean) => {
    if (!ultimo) return;
    // Responde a quem escreveu por último (ou, se fui eu, a quem eu escrevi).
    const ultimoRecebido = [...emails].reverse().find((e) => e.direcao === "inbound") ?? ultimo;
    const base =
      ultimoRecebido.direcao === "inbound" ? [ultimoRecebido.de ?? ""] : ultimoRecebido.para;
    const outros = todos
      ? [...ultimoRecebido.para, ...ultimoRecebido.cc].filter(
          (x) => x && x.toLowerCase() !== eu && !base.includes(x),
        )
      : [];
    onCompor({
      modo: "responder",
      para: base.filter(Boolean).join(", "),
      cc: outros.join(", "),
      assunto: comPrefixo("Re", ultimoRecebido.assunto),
      origemId: ultimoRecebido.id,
    });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b p-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">{resumo.ultimo.assunto || "(sem assunto)"}</h2>
          {resumo.clientUid && (
            <Link
              to="/empresas/$uid"
              params={{ uid: resumo.clientUid }}
              className="text-[12px] text-primary hover:underline"
            >
              {resumo.cliente ?? "Abrir cliente"} →
            </Link>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" className="h-8" onClick={() => responder(false)}>
            <Reply className="mr-1 h-3.5 w-3.5" /> Responder
          </Button>
          <Button size="sm" variant="outline" className="h-8" onClick={() => responder(true)}>
            <ReplyAll className="mr-1 h-3.5 w-3.5" /> Todos
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            disabled={!ultimo}
            onClick={() =>
              ultimo &&
              onCompor({
                modo: "encaminhar",
                para: "",
                cc: "",
                assunto: comPrefixo("Enc", ultimo.assunto),
                origemId: ultimo.id,
              })
            }
          >
            <Forward className="mr-1 h-3.5 w-3.5" /> Encaminhar
          </Button>
          {podeMexer && (
            <>
              <Button
                size="sm"
                variant="ghost"
                className="h-8"
                title={resumo.ultimo.arquivado ? "Voltar para a entrada" : "Arquivar"}
                onClick={() => marcar.mutate(resumo.ultimo.arquivado ? "desarquivar" : "arquivar")}
              >
                {resumo.ultimo.arquivado ? (
                  <ArchiveRestore className="h-4 w-4" />
                ) : (
                  <Archive className="h-4 w-4" />
                )}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-8"
                title="Marcar como não lida"
                onClick={() => marcar.mutate("nao_lida")}
              >
                <MailOpen className="h-4 w-4" />
              </Button>
            </>
          )}
        </div>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {isLoading && <p className="text-[12px] text-muted-foreground">Carregando…</p>}
        {emails.map((e, i) => (
          <Mensagem key={e.id} e={e} aberta={i === emails.length - 1} />
        ))}
      </div>
    </div>
  );
}

function Mensagem({ e, aberta: inicial }: { e: EmailDaCaixa; aberta: boolean }) {
  const [aberta, setAberta] = useState(inicial);
  return (
    <div className="rounded-lg border bg-background">
      <button
        type="button"
        onClick={() => setAberta((v) => !v)}
        className="flex w-full items-start gap-2 p-2.5 text-left"
      >
        <span
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
            e.direcao === "outbound" ? "bg-primary text-primary-foreground" : "bg-muted"
          }`}
        >
          {(e.deNome || e.de || "?").slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium">
            {e.deNome || e.de}
            {e.deNome && e.de && (
              <span className="font-normal text-muted-foreground"> &lt;{e.de}&gt;</span>
            )}
          </span>
          <span className="block truncate text-[11.5px] text-muted-foreground">
            {aberta
              ? `para ${e.para.join(", ")}${e.cc.length ? ` · cc ${e.cc.join(", ")}` : ""}`
              : e.trecho}
          </span>
        </span>
        <span className="shrink-0 text-[11px] text-muted-foreground">
          {new Date(e.em).toLocaleString("pt-BR", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })}
          {e.peloCompass && <span className="block">enviado pelo Compass</span>}
        </span>
      </button>
      {aberta && (
        <div className="border-t p-2.5">
          {e.convite && <CartaoDoConvite c={e.convite} />}
          {!htmlVazio(e.html) ? (
            <CorpoHtml html={e.html as string} />
          ) : e.convite ? null : (e.texto ?? e.trecho ?? "").trim() ? (
            <pre className="whitespace-pre-wrap font-sans text-[13px]">{e.texto ?? e.trecho}</pre>
          ) : (
            <p className="text-[12.5px] italic text-muted-foreground">
              Este e-mail chegou sem texto no corpo
              {e.anexos.length ? " (o conteúdo está nos anexos)." : "."}
            </p>
          )}
          {e.anexos.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center gap-1 text-[11.5px] text-muted-foreground">
              <Paperclip className="h-3 w-3" /> {e.anexos.join(" · ")} (os arquivos ficam no e-mail
              original, no Outlook)
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Convite de agenda (Outlook manda o "Atualizado"/"Cancelado" só com o .ics, sem corpo). */
function CartaoDoConvite({ c }: { c: Convite }) {
  const quando = quandoDoConvite(c);
  const tipo =
    c.metodo === "CANCEL"
      ? "Reunião cancelada"
      : c.metodo === "REPLY"
        ? "Resposta ao convite"
        : "Convite de reunião";
  return (
    <div
      className={`mb-2 rounded-md border p-3 text-[13px] ${
        c.metodo === "CANCEL" ? "border-destructive/40 bg-destructive/5" : "bg-muted/40"
      }`}
    >
      <p className="flex items-center gap-1.5 text-[11.5px] font-medium uppercase tracking-wide text-muted-foreground">
        <CalendarDays className="h-3.5 w-3.5" /> {tipo}
      </p>
      <p className="mt-1 font-semibold">{c.titulo ?? "(sem título)"}</p>
      {quando && <p className="mt-1">{quando}</p>}
      {c.local && <p className="text-muted-foreground">{c.local}</p>}
      {c.organizador && (
        <p className="mt-1 text-[12px] text-muted-foreground">Organizador: {c.organizador}</p>
      )}
      {c.participantes.length > 0 && (
        <p className="mt-1 text-[12px] text-muted-foreground">
          Participantes:{" "}
          {c.participantes
            .map((p) => {
              const r = respostaLegivel(p.resposta);
              return `${p.nome ?? p.email}${r && r !== "sem resposta" ? ` (${r})` : ""}`;
            })
            .join(", ")}
        </p>
      )}
      {c.descricao && (
        <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap border-t pt-2 font-sans text-[12.5px]">
          {c.descricao}
        </pre>
      )}
    </div>
  );
}

/** HTML do e-mail isolado (sem scripts), com links abrindo em outra aba e altura do conteúdo. */
function CorpoHtml({ html }: { html: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [altura, setAltura] = useState(200);
  const doc = useMemo(
    () =>
      `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{margin:0;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:14px;color:#111827;word-break:break-word}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`,
    [html],
  );
  return (
    <iframe
      ref={ref}
      title="Conteúdo do e-mail"
      srcDoc={doc}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      className="w-full border-0"
      style={{ height: altura }}
      onLoad={() => {
        const h = ref.current?.contentDocument?.body?.scrollHeight;
        if (h) setAltura(Math.min(h + 24, 4000));
      }}
    />
  );
}

const separar = (s: string) =>
  s
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter(Boolean);

function Compor({ inicial, onClose }: { inicial: Composicao; onClose: () => void }) {
  const qc = useQueryClient();
  const enviarFn = useServerFn(enviarEmailDaCaixa);
  const [para, setPara] = useState(inicial.para);
  const [cc, setCc] = useState(inicial.cc);
  const [mostrarCc, setMostrarCc] = useState(!!inicial.cc);
  const [assunto, setAssunto] = useState(inicial.assunto);
  const [corpo, setCorpo] = useState("");
  const corpoRef = useRef<HTMLTextAreaElement>(null);
  const { subir, subindo } = useSubirImagem();
  const editor = { ref: corpoRef, valor: corpo, onChange: setCorpo };
  const atalhos = useAtalhosDoCorpo(editor, subir);
  const enviar = useMutation({
    mutationFn: () =>
      enviarFn({
        data: {
          para: separar(para),
          cc: separar(cc),
          assunto,
          corpo,
          origemId: inicial.origemId,
          modo: inicial.modo,
        },
      }),
    onSuccess: () => {
      toast.success("E-mail enviado");
      void qc.invalidateQueries({ queryKey: ["caixa-email"] });
      void qc.invalidateQueries({ queryKey: ["conversa-email"] });
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao enviar"),
  });
  const titulo =
    inicial.modo === "responder"
      ? "Responder"
      : inicial.modo === "encaminhar"
        ? "Encaminhar"
        : "Novo e-mail";
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-[760px]">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>
            Sai com o seu endereço. A resposta volta para a sua caixa.
            {inicial.modo !== "novo" && " A mensagem original vai citada embaixo."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="w-14 text-[12px] text-muted-foreground">Para</span>
            <Input
              className="h-8 text-[13px]"
              value={para}
              onChange={(e) => setPara(e.target.value)}
              placeholder="email@cliente.com, outro@cliente.com"
              autoFocus={inicial.modo !== "responder"}
            />
            {!mostrarCc && (
              <button
                type="button"
                className="text-[12px] text-primary"
                onClick={() => setMostrarCc(true)}
              >
                Cc
              </button>
            )}
          </div>
          {mostrarCc && (
            <div className="flex items-center gap-2">
              <span className="w-14 text-[12px] text-muted-foreground">Cc</span>
              <Input
                className="h-8 text-[13px]"
                value={cc}
                onChange={(e) => setCc(e.target.value)}
              />
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="w-14 text-[12px] text-muted-foreground">Assunto</span>
            <Input
              className="h-8 text-[13px]"
              value={assunto}
              onChange={(e) => setAssunto(e.target.value)}
            />
          </div>
          <BarraFormatacao editor={editor} subirImagem={subir} subindo={subindo} />
          <Textarea
            ref={corpoRef}
            rows={12}
            value={corpo}
            onChange={(e) => setCorpo(e.target.value)}
            {...atalhos}
            autoFocus={inicial.modo === "responder"}
            placeholder="Escreva aqui… (negrito, link, botão e imagem pela barra acima)"
            className="rounded-t-none text-[13px] leading-relaxed"
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Descartar
          </Button>
          <Button
            disabled={enviar.isPending || !separar(para).length || !assunto.trim() || !corpo.trim()}
            onClick={() => enviar.mutate()}
          >
            {enviar.isPending ? (
              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="mr-1 h-3.5 w-3.5" />
            )}
            Enviar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
