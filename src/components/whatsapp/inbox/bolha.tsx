import { AlertCircle, Check, CheckCheck, Clock, EyeOff, SmilePlus } from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { explainWhatsappError } from "@/lib/whatsapp/send-error";
import { cn } from "@/lib/utils";
import { rotuloDoRemetente } from "./modelo";

const EMOJIS_RAPIDOS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export type VarianteDaConversa = "classica" | "minimal";

export type MensagemVisual = {
  id: string;
  body: string | null;
  sender_type: string;
  message_type: string;
  media_mime?: string | null;
  status: string;
  error?: string | null;
  created_at: string;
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

const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function rotuloDoDia(iso: string) {
  const d = new Date(iso);
  const dias = Math.round((inicioDoDia(new Date()) - inicioDoDia(d)) / 86400000);
  if (dias === 0) return "Hoje";
  if (dias === 1) return "Ontem";
  return d.toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function SeparadorDeDia({
  iso,
  variante = "classica",
}: {
  iso: string;
  variante?: VarianteDaConversa;
}) {
  if (variante === "minimal") {
    return (
      <div className="flex justify-center py-3">
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-medium capitalize text-muted-foreground">
          {rotuloDoDia(iso)}
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 py-1">
      <span className="h-px flex-1 bg-border" />
      <span className="rounded-full bg-card px-2.5 py-0.5 text-[10px] font-medium capitalize text-muted-foreground ring-1 ring-border">
        {rotuloDoDia(iso)}
      </span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

function StatusIcon({ status, clara }: { status: string; clara?: boolean }) {
  if (status === "sending") return <Clock className="h-3 w-3" />;
  if (status === "sent") return <Check className="h-3 w-3" />;
  if (status === "delivered") return <CheckCheck className="h-3 w-3" />;
  if (status === "read")
    return <CheckCheck className={cn("h-3 w-3", clara ? "text-sky-200" : "text-blue-300")} />;
  if (status === "failed") return <AlertCircle className="h-3 w-3 text-red-300" />;
  return null;
}

function FailureNote({ error }: { error?: string | null }) {
  const f = explainWhatsappError(error);
  return (
    <div className="mt-1.5 rounded-lg bg-red-950/30 px-2 py-1.5 text-[11px] leading-snug text-red-50 ring-1 ring-red-300/40">
      <p className="flex items-center gap-1 font-semibold">
        <AlertCircle className="h-3 w-3 shrink-0" />
        Não entregue · {f.title}
        {f.scope === "conta" && (
          <span className="rounded-full bg-red-100/20 px-1.5 py-px text-[9px] font-medium uppercase tracking-wide">
            afeta a conta toda
          </span>
        )}
      </p>
      <p className="mt-0.5 opacity-90">{f.action}</p>
      {error && (
        <p className="mt-0.5 truncate font-mono text-[10px] opacity-60" title={error}>
          {f.code ? `#${f.code} · ` : ""}
          {error}
        </p>
      )}
    </div>
  );
}

export function BolhaMensagem({
  m,
  leadName,
  variante = "classica",
  mostrarRemetente = true,
  ultimaDoGrupo = true,
  onOcultar,
  onReagir,
}: {
  m: MensagemVisual;
  leadName?: string | null;
  variante?: VarianteDaConversa;
  mostrarRemetente?: boolean;
  ultimaDoGrupo?: boolean;
  onOcultar?: () => void;
  onReagir?: (emoji: string) => void;
}) {
  const [reacaoAberta, setReacaoAberta] = useState(false);
  const nossa =
    m.sender_type === "sdr" ||
    m.sender_type === "bot" ||
    m.sender_type === "automation" ||
    m.sender_type === "agent";
  const minimal = variante === "minimal";
  const templateFallback =
    m.message_type === "template"
      ? (m.body ??
        m.metadata?.rendered_body ??
        (m.metadata?.template_name ? `[HSM] ${m.metadata.template_name}` : null))
      : null;
  const displayBody = templateFallback ?? m.body;
  const isAudio = m.message_type === "audio" || m.media_mime?.startsWith("audio/");
  const isImagem = m.message_type === "image" || !!m.media_mime?.startsWith("image/");
  const isVideo = m.message_type === "video" || !!m.media_mime?.startsWith("video/");
  const figurinha = !!m.metadata?.figurinha;
  const reacoes = m.metadata?.reacoes ?? [];
  const minhaReacao = reacoes.find((r) => r.de === "time")?.emoji ?? null;
  const senderLabel = rotuloDoRemetente(m.sender_type, leadName);
  const podeEsconder = !!onOcultar && m.sender_type !== "lead";
  const tomHora = nossa ? "text-primary-foreground/70" : "text-muted-foreground";

  return (
    <div
      className={cn(
        "group flex gap-1",
        nossa ? "justify-end" : "justify-start",
        minimal ? (ultimaDoGrupo ? "mt-1.5 items-end" : "mt-0.5 items-end") : "items-center",
      )}
    >
      {podeEsconder && nossa && (
        <button
          type="button"
          onClick={() => {
            if (
              confirm(
                "Esconder esta mensagem do histórico do CRM?\n\nEla continua no celular do lead — o WhatsApp não permite apagar mensagem já entregue.",
              )
            )
              onOcultar?.();
          }}
          title="Esconder do histórico do CRM"
          className="text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
        >
          <EyeOff className="h-3.5 w-3.5" />
        </button>
      )}
      <div
        className={cn(
          "max-w-[78%] px-3 py-2 text-sm",
          minimal ? "py-1.5" : "rounded-2xl shadow-sm",
          nossa
            ? "bg-primary text-primary-foreground"
            : minimal
              ? "bg-muted text-foreground"
              : "border border-white/5 bg-card",
          minimal
            ? nossa
              ? ultimaDoGrupo
                ? "rounded-2xl rounded-br-sm"
                : "rounded-2xl"
              : ultimaDoGrupo
                ? "rounded-2xl rounded-bl-sm"
                : "rounded-2xl"
            : nossa
              ? "rounded-br-sm"
              : "rounded-bl-sm",
        )}
      >
        {mostrarRemetente && (
          <div
            className={cn(
              "mb-1 text-[10px]",
              minimal ? "font-medium" : "uppercase tracking-wide",
              tomHora,
            )}
          >
            {senderLabel}
          </div>
        )}
        {m.media_url ? (
          isAudio ? (
            <audio controls preload="metadata" className="mb-2 h-10 w-full max-w-[280px]">
              <source src={m.media_url} type={m.media_mime ?? undefined} />
              Seu navegador não suporta reprodução de áudio.
            </audio>
          ) : isImagem ? (
            <a href={m.media_url} target="_blank" rel="noreferrer" className="mb-1 block">
              <img
                src={m.media_url}
                alt={figurinha ? "Figurinha" : "Imagem"}
                loading="lazy"
                className={`rounded-lg object-contain ${figurinha ? "h-28 w-28" : "max-h-72 max-w-[260px]"}`}
              />
            </a>
          ) : isVideo ? (
            <video
              controls
              preload="metadata"
              className="mb-1 max-h-72 max-w-[280px] rounded-lg"
              src={m.media_url}
            />
          ) : (
            <a
              href={m.media_url}
              target="_blank"
              rel="noreferrer"
              className="mb-1 block text-xs underline opacity-80"
            >
              Anexo
            </a>
          )
        ) : isAudio ? (
          <div
            className={cn(
              "mb-2 flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs",
              nossa
                ? "border-primary-foreground/20 text-primary-foreground/80"
                : "border-white/10 text-muted-foreground",
            )}
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>Áudio recebido sem arquivo disponível</span>
          </div>
        ) : null}
        {displayBody && (
          <p
            className={cn(
              "whitespace-pre-wrap break-words",
              m.metadata?.apagada_em && "line-through opacity-60",
            )}
          >
            {displayBody}
          </p>
        )}
        {m.metadata?.apagada_em && (
          <p className="mt-0.5 text-[10px] italic opacity-70">Apagada por quem enviou</p>
        )}
        <div
          className={cn(
            "mt-1 flex items-center gap-1 text-[10px]",
            minimal && "justify-end",
            tomHora,
          )}
        >
          <span title={new Date(m.created_at).toLocaleString("pt-BR")}>
            {new Date(m.created_at).toLocaleTimeString("pt-BR", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          {m.metadata?.editada_em && (
            <span
              className="italic"
              title={m.metadata.texto_original ? `Antes: ${m.metadata.texto_original}` : "Editada"}
            >
              · editada
            </span>
          )}
          {nossa && <StatusIcon status={m.status} clara={minimal} />}
        </div>
        {nossa && m.status === "failed" && <FailureNote error={m.error} />}
        {reacoes.length > 0 && (
          <div className={cn("-mb-1 mt-1 flex gap-1", nossa ? "justify-end" : "justify-start")}>
            {reacoes.map((r) => (
              <span
                key={`${r.de}-${r.emoji}`}
                title={r.de === "time" ? "Reação do time" : "Reação do cliente"}
                className="rounded-full bg-background/90 px-1.5 text-[13px] leading-5 text-foreground shadow ring-1 ring-border"
              >
                {r.emoji}
              </span>
            ))}
          </div>
        )}
      </div>
      {onReagir && (
        <Popover open={reacaoAberta} onOpenChange={setReacaoAberta}>
          <PopoverTrigger asChild>
            <button
              type="button"
              title="Reagir"
              className={cn(
                "text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100",
                nossa && "order-first",
              )}
            >
              <SmilePlus className="h-3.5 w-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="flex w-auto gap-1 p-1.5" side="top">
            {EMOJIS_RAPIDOS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => {
                  onReagir(minhaReacao === e ? "" : e);
                  setReacaoAberta(false);
                }}
                className={cn(
                  "rounded-md px-1.5 py-1 text-lg hover:bg-muted",
                  minhaReacao === e && "bg-muted",
                )}
              >
                {e}
              </button>
            ))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
