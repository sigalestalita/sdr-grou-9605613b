/*
 * Comemoração de venda: quem registra a venda ganha a festa em tela cheia
 * (confete, fanfarra e palmas); quem estiver com o Compass aberto vê o aviso
 * com confete e pode aplaudir, e o aplauso chega a quem vendeu.
 *
 * O aviso entre as pessoas usa o canal de broadcast do realtime (nada é
 * gravado no banco). Montado uma vez no layout do app.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { toast } from "sonner";
import { PartyPopper, Volume2, VolumeX, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import { moedaComCentavos } from "@/lib/moeda-br";
import { soltarConfete } from "@/lib/comemoracao/confete";
import { tocarComemoracao, tocarComemoracaoDoTime, tocarPalmas } from "@/lib/comemoracao/som";
import type { Comemoracao } from "@/lib/comercial-negocio.functions";
import { Button } from "@/components/ui/button";

const EVENTO_LOCAL = "compass:venda";
const CHAVE_SOM = "compass:comemoracao-som";

/** Chame depois de registrar a venda: festa aqui e aviso para o time. */
export function comemorarVenda(c: Comemoracao) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<Comemoracao>(EVENTO_LOCAL, { detail: c }));
}

function somLigado() {
  try {
    return localStorage.getItem(CHAVE_SOM) !== "off";
  } catch {
    return true;
  }
}

const ordinal = (n: number) => `${n}ª`;

/**
 * Venda do time com o Compass em outra aba: notificação do computador, se a
 * pessoa já permitiu (a mesma permissão dos avisos de WhatsApp no sino).
 */
function avisarNoComputador(c: Comemoracao) {
  try {
    if (document.visibilityState === "visible") return;
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const n = new Notification(`🎉 ${c.vendedor.split(" ")[0]} fechou ${c.empresa ?? c.negocio}!`, {
      body: [
        c.valor > 0 ? moedaComCentavos(c.valor) : null,
        `${ordinal(c.vendasNoMes)} venda no mês · time com ${c.vendasDoTimeNoMes}`,
      ]
        .filter(Boolean)
        .join(" · "),
      tag: `venda-${c.dealId}`,
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    /* navegador sem notificação: fica o card quando a pessoa voltar */
  }
}

export function ComemoracaoGlobal() {
  const { user } = useAuth();
  const canal = useRef<RealtimeChannel | null>(null);
  const [minha, setMinha] = useState<Comemoracao | null>(null);
  const [doTime, setDoTime] = useState<Comemoracao | null>(null);
  const [aplaudiu, setAplaudiu] = useState(false);
  const [som, setSom] = useState(true);
  const meuNome =
    (user?.user_metadata?.full_name as string | undefined) || user?.email?.split("@")[0] || "";

  useEffect(() => setSom(somLigado()), []);

  // Canal do time: vendas dos outros e aplausos para mim.
  useEffect(() => {
    if (!user) return;
    const ch = supabase.channel("compass-comemoracoes", {
      config: { broadcast: { self: false } },
    });
    ch.on("broadcast", { event: "venda" }, ({ payload }) => {
      const c = payload as Comemoracao;
      if (!c?.dealId || c.vendedorId === user.id) return;
      setAplaudiu(false);
      setDoTime(c);
      soltarConfete({ leve: true });
      if (somLigado()) tocarComemoracaoDoTime();
      avisarNoComputador(c);
    });
    ch.on("broadcast", { event: "palmas" }, ({ payload }) => {
      const p = payload as { para: string; de: string; empresa: string | null };
      if (p?.para !== user.id) return;
      if (somLigado()) tocarPalmas();
      toast(`👏 ${p.de} aplaudiu sua venda${p.empresa ? ` (${p.empresa})` : ""}!`);
    });
    ch.subscribe();
    canal.current = ch;
    return () => {
      canal.current = null;
      void supabase.removeChannel(ch);
    };
  }, [user]);

  // A minha venda: festa em tela cheia e aviso ao time.
  useEffect(() => {
    const aoVender = (e: Event) => {
      const c = (e as CustomEvent<Comemoracao>).detail;
      setMinha(c);
      soltarConfete();
      if (somLigado()) tocarComemoracao();
      void canal.current?.send({ type: "broadcast", event: "venda", payload: c });
    };
    window.addEventListener(EVENTO_LOCAL, aoVender);
    return () => window.removeEventListener(EVENTO_LOCAL, aoVender);
  }, []);

  // O aviso do time some sozinho 15 s depois de ser visto. Com o Compass em
  // outra aba, o som tocava e o card sumia antes de a pessoa voltar (21/12/2026):
  // agora a contagem só começa com a aba visível.
  useEffect(() => {
    if (!doTime) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const contar = () => {
      if (document.visibilityState !== "visible" || t) return;
      t = setTimeout(() => setDoTime(null), 15000);
    };
    contar();
    document.addEventListener("visibilitychange", contar);
    return () => {
      document.removeEventListener("visibilitychange", contar);
      if (t) clearTimeout(t);
    };
  }, [doTime]);

  const alternarSom = () => {
    const novo = !som;
    setSom(novo);
    try {
      localStorage.setItem(CHAVE_SOM, novo ? "on" : "off");
    } catch {
      /* sem armazenamento: vale só nesta aba */
    }
  };

  const aplaudir = () => {
    if (!doTime || aplaudiu) return;
    setAplaudiu(true);
    if (somLigado()) tocarPalmas();
    void canal.current?.send({
      type: "broadcast",
      event: "palmas",
      payload: { para: doTime.vendedorId, de: meuNome || "Alguém", empresa: doTime.empresa },
    });
  };

  // No body: dentro do cabeçalho, o "fixed" ficava preso a ele e atrás da página.
  if (typeof document === "undefined" || (!minha && !doTime)) return null;
  return createPortal(
    <>
      {minha && (
        <div
          className="fixed inset-0 z-[9998] grid place-items-center bg-black/40 p-4 backdrop-blur-sm"
          onClick={() => setMinha(null)}
        >
          <div
            className="w-full max-w-md animate-in zoom-in-90 fade-in rounded-2xl bg-card p-7 text-center shadow-2xl duration-300"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto grid h-16 w-16 animate-bounce place-items-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-900/40">
              <PartyPopper className="h-8 w-8" />
            </div>
            <p className="mt-4 text-[13px] font-semibold uppercase tracking-[0.2em] text-amber-600">
              Venda fechada!
            </p>
            <p className="mt-1 text-[22px] font-bold leading-tight">
              {minha.empresa ?? minha.negocio}
            </p>
            {minha.valor > 0 && (
              <p className="mt-1 text-[28px] font-extrabold tabular-nums text-primary">
                {moedaComCentavos(minha.valor)}
              </p>
            )}
            <p className="mt-3 text-[13px] text-muted-foreground">
              {ordinal(minha.vendasNoMes)} venda de {minha.vendedor.split(" ")[0]} no mês ·{" "}
              {moedaComCentavos(minha.totalNoMes)} no mês
            </p>
            <p className="text-[12px] text-muted-foreground">
              O time já soma {minha.vendasDoTimeNoMes}{" "}
              {minha.vendasDoTimeNoMes === 1 ? "venda" : "vendas"} neste mês. Todo mundo foi avisado
              🎉
            </p>
            <Button className="mt-5 w-full" onClick={() => setMinha(null)}>
              Bora pra próxima!
            </Button>
            <button
              type="button"
              onClick={alternarSom}
              className="mt-3 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              {som ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
              {som ? "Som das comemorações ligado" : "Som das comemorações desligado"}
            </button>
          </div>
        </div>
      )}

      {doTime && (
        <div className="fixed left-1/2 top-4 z-[9997] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 animate-in slide-in-from-top-4 fade-in rounded-xl border border-amber-300 bg-card p-4 shadow-xl duration-300">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-900/40">
              <PartyPopper className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold">
                {doTime.vendedor.split(" ")[0]} fechou {doTime.empresa ?? doTime.negocio}!
              </p>
              <p className="text-[12px] text-muted-foreground">
                {doTime.valor > 0 ? `${moedaComCentavos(doTime.valor)} · ` : ""}
                {ordinal(doTime.vendasNoMes)} venda dele(a) no mês · time com{" "}
                {doTime.vendasDoTimeNoMes} no mês
              </p>
              <div className="mt-2 flex items-center gap-2">
                <Button size="sm" className="h-7" disabled={aplaudiu} onClick={aplaudir}>
                  {aplaudiu ? "Aplaudido 👏" : "👏 Aplaudir"}
                </Button>
                <button
                  type="button"
                  onClick={alternarSom}
                  className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                  title={som ? "Silenciar comemorações" : "Ligar o som das comemorações"}
                >
                  {som ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  {som ? "Silenciar" : "Ligar som"}
                </button>
              </div>
            </div>
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setDoTime(null)}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
