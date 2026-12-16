import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/use-auth";
import { supabase } from "@/integrations/supabase/client";

import { useNavigate, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { Bell, BellOff, MessageSquare, MessageSquareOff, Volume2, VolumeX } from "lucide-react";
import { getInboxNotificationPulse } from "@/lib/inbox-alerts.functions";
import { conversasComNovidade } from "@/lib/whatsapp/aviso-do-inbox";
import { PREF, avisarNaTela, podeTocar, resumoDosAvisos, usePref } from "@/lib/avisos-na-tela";

const DESKTOP_KEY = "inbox:desktop";
const FALLBACK_TITLE = "Lidi · CRM Grou";

/** Bip curto (WebAudio) — não depende de arquivo de áudio. */
function playBeep() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.25, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    gain.connect(ctx.destination);
    [880, 1180].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      osc.connect(gain);
      osc.start(now + i * 0.18);
      osc.stop(now + i * 0.18 + 0.16);
    });
    window.setTimeout(() => void ctx.close(), 1200);
  } catch {
    /* som é best-effort */
  }
}

export function InboxNotifier() {
  const fn = useServerFn(getInboxNotificationPulse);
  const navigate = useNavigate();
  const [sound, setSound] = usePref(PREF.somWhatsapp);
  const [naTela, setNaTela] = usePref(PREF.tela);
  const naCaixa = useRouterState({ select: (st) => st.location.pathname.startsWith("/whatsapp") });
  const [desktop, setDesktop] = useState(false);
  const seen = useRef<Map<string, number> | null>(null);
  const flashTimer = useRef<number | null>(null);
  const baseTitle = useRef(FALLBACK_TITLE);

  useEffect(() => {
    setDesktop(window.localStorage.getItem(DESKTOP_KEY) === "1");
    baseTitle.current = document.title || FALLBACK_TITLE;
  }, []);

  const { user, session } = useAuth();
  const { data } = useQuery({
    queryKey: ["inbox-notification-pulse-v2", user?.id],
    queryFn: async () => {
      const empty = { conversations: [], totalUnread: 0, mineUnread: 0 };
      // Sem token válido no navegador o serverFn protegido responde 401 — nem chamamos.
      const { data: current } = await supabase.auth.getSession();
      if (!current.session?.access_token) return empty;
      try {
        return await fn();
      } catch (error) {
        console.warn("Não foi possível atualizar as notificações do inbox", error);
        return empty;
      }
    },
    enabled: !!user && !!session?.access_token,
    retry: false,
    refetchInterval: 12000,
    refetchIntervalInBackground: true,
  });

  const conversations = useMemo(() => data?.conversations ?? [], [data]);
  const totalUnread = data?.totalUnread ?? 0;

  // título da aba pisca com o número de não lidas
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (flashTimer.current) window.clearInterval(flashTimer.current);
    if (totalUnread <= 0) {
      document.title = baseTitle.current;
      return;
    }
    let on = true;
    document.title = `(${totalUnread}) 💬 Respostas no inbox`;
    flashTimer.current = window.setInterval(() => {
      on = !on;
      document.title = on ? `(${totalUnread}) 💬 Respostas no inbox` : baseTitle.current;
    }, 2000);
    return () => {
      if (flashTimer.current) window.clearInterval(flashTimer.current);
    };
  }, [totalUnread]);

  // detecta novidades e avisa (toast + som + notificação do sistema)
  useEffect(() => {
    if (!data) return;
    const current = new Map(conversations.map((c) => [c.id, c.unread]));
    if (seen.current === null) {
      seen.current = current; // primeira carga: só sincroniza, não alerta
      return;
    }
    const previouslySeen = seen.current;
    if (!previouslySeen) return;
    // Só mensagem nova do cliente avisa; mensagem enviada pela Grou não.
    const fresh = conversasComNovidade(previouslySeen, conversations);
    seen.current = current;
    if (fresh.length === 0) return;

    if (sound && podeTocar("whatsapp")) playBeep();

    // Um balão só, que se atualiza. Na própria caixa do WhatsApp a lista já mostra.
    if (!naCaixa) {
      const { titulo, descricao } = resumoDosAvisos(
        fresh.map((c) => ({
          nome: c.company ? `${c.leadName} · ${c.company}` : c.leadName,
          detalhe: c.preview ?? "Nova mensagem no WhatsApp",
        })),
        {
          um: (nome) => `💬 ${nome} respondeu`,
          varios: (n) => `💬 ${n} conversas com resposta nova`,
        },
      );
      const uma = fresh.length === 1 ? fresh[0] : null;
      avisarNaTela("whatsapp-respostas", titulo, {
        descricao,
        acao: {
          label: uma ? "Responder" : "Abrir",
          onClick: () =>
            navigate({ to: "/whatsapp", ...(uma ? { search: { c: uma.id } as never } : {}) }),
        },
      });
    }

    for (const c of fresh.slice(0, 3)) {
      const who = c.company ? `${c.leadName} · ${c.company}` : c.leadName;
      if (desktop && typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          const n = new Notification(`${who} respondeu`, {
            body: c.preview ?? "Nova mensagem no WhatsApp",
            tag: c.id,
          });
          n.onclick = () => {
            window.focus();
            navigate({ to: "/whatsapp", search: { c: c.id } as never });
          };
        } catch {
          /* ignore */
        }
      }
    }
  }, [data, conversations, sound, desktop, navigate, naCaixa]);

  function toggleSound() {
    const next = !sound;
    setSound(next);
    if (next) playBeep();
  }

  async function toggleDesktop() {
    if (desktop) {
      setDesktop(false);
      window.localStorage.setItem(DESKTOP_KEY, "0");
      return;
    }
    if (typeof Notification === "undefined") {
      toast.error("Este navegador não suporta notificações de sistema.");
      return;
    }
    const perm =
      Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm !== "granted") {
      toast.error("Permissão de notificação negada pelo navegador.");
      return;
    }
    setDesktop(true);
    window.localStorage.setItem(DESKTOP_KEY, "1");
    toast.success("Notificações do sistema ativadas.");
  }

  return (
    <div className="flex items-center gap-1">
      <button
        onClick={() => navigate({ to: "/whatsapp" })}
        title={totalUnread > 0 ? `${totalUnread} mensagem(ns) sem resposta` : "Inbox em dia"}
        className={`relative flex h-8 items-center gap-1.5 rounded-md border px-2 text-[12px] transition-colors ${
          totalUnread > 0
            ? "border-primary/50 bg-primary/10 text-primary animate-pulse"
            : "border-border text-muted-foreground hover:text-foreground"
        }`}
      >
        <Bell className="h-3.5 w-3.5" strokeWidth={1.75} />
        {totalUnread > 0 && <span className="font-semibold">{totalUnread}</span>}
      </button>
      <button
        onClick={toggleSound}
        title={sound ? "Som ligado — clique para desligar" : "Som desligado — clique para ligar"}
        className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:text-foreground"
      >
        {sound ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
      </button>
      <button
        onClick={() => setNaTela(!naTela)}
        title={
          naTela
            ? "Balão de aviso na tela ligado — clique para desligar"
            : "Balão de aviso na tela desligado — clique para ligar"
        }
        className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:text-foreground"
      >
        {naTela ? (
          <MessageSquare className="h-3.5 w-3.5" />
        ) : (
          <MessageSquareOff className="h-3.5 w-3.5" />
        )}
      </button>
      <button
        onClick={toggleDesktop}
        title={
          desktop
            ? "Notificações do sistema ativas — clique para desativar"
            : "Ativar notificações do sistema (mesmo com a aba em segundo plano)"
        }
        className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:text-foreground"
      >
        {desktop ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}
