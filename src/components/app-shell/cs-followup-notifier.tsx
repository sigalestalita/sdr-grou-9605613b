import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { CalendarClock } from "lucide-react";
import { useAuth } from "@/lib/use-auth";
import { getCsFollowUpAgenda, rescheduleCsFollowUp } from "@/lib/cs-follow-ups.functions";
import { PREF, avisarNaTela, podeTocar, resumoDosAvisos, usePref } from "@/lib/avisos-na-tela";

function playChime() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.2, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
    gain.connect(ctx.destination);
    [660, 990].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = freq;
      osc.connect(gain);
      osc.start(now + i * 0.2);
      osc.stop(now + i * 0.2 + 0.18);
    });
    window.setTimeout(() => void ctx.close(), 1400);
  } catch {
    /* som é best-effort */
  }
}

/** Aviso na topbar quando chega a hora de um follow-up de CS do usuário logado. */
const AVISADOS_KEY = "cs-fup:avisados";

export function CsFollowUpNotifier() {
  const { user } = useAuth();
  const fn = useServerFn(getCsFollowUpAgenda);
  const adiarFn = useServerFn(rescheduleCsFollowUp);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const alerted = useRef<Set<string>>(new Set());
  const [sound] = usePref(PREF.somCs);

  const { data } = useQuery({
    queryKey: ["cs-fup-pulse", user?.id],
    queryFn: () => {
      const from = new Date();
      from.setDate(from.getDate() - 30);
      const to = new Date();
      to.setDate(to.getDate() + 1);
      return fn({ data: { from: from.toISOString(), to: to.toISOString() } });
    },
    enabled: !!user,
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
  });

  const mine = (data ? [...data.overdue, ...data.scheduled] : []).filter(
    (i) => !i.done && i.ownerId === data?.currentUserId,
  );
  const nowIso = new Date().toISOString();
  const due = mine.filter((i) => i.dueAt <= nowIso);

  useEffect(() => {
    /*
     * Cada follow-up avisa uma vez por dia neste navegador (15/12/2026): antes
     * o mesmo aviso voltava a cada recarga da página ("continua avisando").
     * "Adiar 7 dias" tira o aviso até a nova data (cliente pediu para depois).
     */
    const hoje = new Date().toLocaleDateString("en-CA");
    let jaAvisados: string[] = [];
    try {
      const salvo = JSON.parse(window.localStorage.getItem(AVISADOS_KEY) ?? "{}") as {
        dia?: string;
        chaves?: string[];
      };
      if (salvo.dia === hoje && Array.isArray(salvo.chaves)) jaAvisados = salvo.chaves;
    } catch {
      /* sem armazenamento: avisa de novo */
    }
    for (const k of jaAvisados) alerted.current.add(k);
    const fresh = due.filter((i) => !alerted.current.has(i.key));
    if (fresh.length === 0) return;
    for (const i of fresh) alerted.current.add(i.key);
    try {
      window.localStorage.setItem(
        AVISADOS_KEY,
        JSON.stringify({ dia: hoje, chaves: [...alerted.current].slice(-500) }),
      );
    } catch {
      /* best-effort */
    }
    if (sound && podeTocar("cs")) playChime();
    // Um balão só: com um follow-up dá para adiar ali mesmo; com vários, abre a agenda.
    const um = fresh.length === 1 ? fresh[0] : null;
    const podeAdiar =
      !!um && !!um.refId && ["tarefa", "reuniao", "alerta", "timeline"].includes(um.kind);
    const { titulo, descricao } = resumoDosAvisos(
      fresh.map((i) => ({ nome: i.clientName, detalhe: i.title })),
      {
        um: (nome) => `⏰ Follow-up de CS: ${nome}`,
        varios: (n) => `⏰ ${n} follow-ups de CS para agora`,
      },
    );
    avisarNaTela("cs-follow-ups", titulo, {
      descricao,
      acao: { label: "Abrir agenda", onClick: () => navigate({ to: "/tarefas" }) },
      ...(um && podeAdiar
        ? {
            cancelar: {
              label: "Adiar 7 dias",
              onClick: () => {
                adiarFn({
                  data: {
                    kind: um.kind,
                    refId: um.refId,
                    clientUid: um.clientUid,
                    title: um.title,
                    nextAt: new Date(Date.now() + 7 * 86400000).toISOString(),
                    notes: "Adiado 7 dias pelo aviso",
                  },
                })
                  .then(() => {
                    toast.success("Adiado 7 dias");
                    qc.invalidateQueries({ queryKey: ["cs-fup-pulse"] });
                  })
                  .catch((e) =>
                    toast.error(e instanceof Error ? e.message : "Não foi possível adiar"),
                  );
              },
            },
          }
        : {}),
    });
  }, [due, sound, navigate, adiarFn, qc]);

  const count = due.length;

  return (
    <button
      onClick={() => navigate({ to: "/tarefas" })}
      title={
        count > 0 ? `${count} follow-up(s) de CS na hora ou atrasado(s)` : "Follow-ups de CS em dia"
      }
      className={`relative flex h-8 items-center gap-1.5 rounded-md border px-2 text-[12px] transition-colors ${
        count > 0
          ? "animate-pulse border-amber-500/50 bg-amber-500/10 text-amber-500"
          : "border-border text-muted-foreground hover:text-foreground"
      }`}
    >
      <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.75} />
      {count > 0 && <span className="font-semibold">{count}</span>}
    </button>
  );
}
