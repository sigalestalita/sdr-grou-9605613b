import { useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import { getInboxNotificationPulse } from "@/lib/inbox-alerts.functions";
import { getCsFollowUpAgenda, rescheduleCsFollowUp } from "@/lib/cs-follow-ups.functions";
import { listarNotificacoes, marcarNotificacoes } from "@/lib/notificacoes.functions";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PREF, usePref } from "@/lib/avisos-na-tela";

/**
 * Um sino só, com as três listas que antes eram botões separados.
 * Os componentes antigos continuam montados (escondidos) para o som, o título
 * da aba e os toasts. Aqui é só a leitura, nas mesmas chaves de consulta.
 */
export function SinosUnificados({ mostraCs }: { mostraCs: boolean }) {
  const navigate = useNavigate();
  const { user, session } = useAuth();
  const qc = useQueryClient();
  const inboxFn = useServerFn(getInboxNotificationPulse);
  const fupFn = useServerFn(getCsFollowUpAgenda);
  const listFn = useServerFn(listarNotificacoes);
  const marcarFn = useServerFn(marcarNotificacoes);
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState<"whatsapp" | "cs" | "avisos">("avisos");
  const [naTela, setNaTela] = usePref(PREF.tela);
  const [somWa, setSomWa] = usePref(PREF.somWhatsapp);
  const [somCs, setSomCs] = usePref(PREF.somCs);
  const comSom = somWa || (mostraCs && somCs);

  const inbox = useQuery({
    queryKey: ["inbox-notification-pulse-v2", user?.id],
    queryFn: async () => {
      const empty = { conversations: [], totalUnread: 0, mineUnread: 0 };
      const { data: current } = await supabase.auth.getSession();
      if (!current.session?.access_token) return empty;
      try {
        return await inboxFn();
      } catch {
        return empty;
      }
    },
    enabled: !!user && !!session?.access_token,
    refetchInterval: 12000,
  });
  const fup = useQuery({
    queryKey: ["cs-fup-pulse", user?.id],
    queryFn: () => {
      const from = new Date();
      from.setDate(from.getDate() - 30);
      const to = new Date();
      to.setDate(to.getDate() + 1);
      return fupFn({ data: { from: from.toISOString(), to: to.toISOString() } });
    },
    enabled: !!user && mostraCs,
    refetchInterval: 60_000,
  });
  const avisos = useQuery({
    queryKey: ["notificacoes"],
    queryFn: () => listFn(),
    refetchInterval: 60_000,
  });
  const marcar = useMutation({
    mutationFn: (v: { id?: string; todas?: boolean }) => marcarFn({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notificacoes"] }),
  });

  const naoLidasWa = inbox.data?.totalUnread ?? 0;
  const agora = new Date().toISOString();
  const followups = (fup.data ? [...fup.data.overdue, ...fup.data.scheduled] : []).filter(
    (i) => !i.done && i.ownerId === fup.data?.currentUserId && i.dueAt <= agora,
  );
  const naoLidasAvisos = avisos.data?.naoLidas ?? 0;
  const total = naoLidasWa + followups.length + naoLidasAvisos;

  // Adiar um follow-up (cliente pediu para falar depois): some do sino até a data.
  const adiarFn = useServerFn(rescheduleCsFollowUp);
  const adiar = useMutation({
    mutationFn: (v: { item: (typeof followups)[number]; dias: number }) =>
      adiarFn({
        data: {
          kind: v.item.kind,
          refId: v.item.refId,
          clientUid: v.item.clientUid,
          title: v.item.title,
          nextAt: new Date(Date.now() + v.dias * 86400000).toISOString(),
          notes: `Adiado ${v.dias} dias pelo sino de avisos`,
        },
      }),
    onSuccess: (_r, v) => {
      toast.success(`Adiado ${v.dias} dias`);
      qc.invalidateQueries({ queryKey: ["cs-fup-pulse"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível adiar"),
  });
  const podeAdiar = (i: (typeof followups)[number]) =>
    !!i.refId && ["tarefa", "reuniao", "alerta", "timeline"].includes(i.kind);

  const ir = (to: string) => {
    setAberto(false);
    if (to.startsWith("/")) navigate({ to });
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={total ? `${total} avisos` : "Avisos"}
          className="relative grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Bell className="h-4 w-4" strokeWidth={1.75} />
          {total > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {total > 9 ? "9+" : total}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex border-b">
          <Aba
            nome="Avisos"
            n={naoLidasAvisos}
            ativa={aba === "avisos"}
            onClick={() => setAba("avisos")}
          />
          <Aba
            nome="WhatsApp"
            n={naoLidasWa}
            ativa={aba === "whatsapp"}
            onClick={() => setAba("whatsapp")}
          />
          {mostraCs && (
            <Aba nome="CS" n={followups.length} ativa={aba === "cs"} onClick={() => setAba("cs")} />
          )}
        </div>
        <div className="max-h-80 overflow-y-auto">
          {aba === "avisos" && (
            <Lista
              vazio="Nada por aqui."
              itens={(avisos.data?.itens ?? []).map((n) => ({
                id: n.id,
                titulo: n.titulo,
                detalhe: n.corpo,
                lida: !!n.lida_em,
                onClick: () => {
                  if (!n.lida_em) marcar.mutate({ id: n.id });
                  if (n.link) ir(n.link);
                  else setAberto(false);
                },
              }))}
            />
          )}
          {aba === "whatsapp" && (
            <Lista
              vazio="Inbox em dia."
              itens={(inbox.data?.conversations ?? []).map((c) => ({
                id: c.id,
                titulo: c.company ? `${c.leadName} · ${c.company}` : c.leadName,
                detalhe: c.unread > 0 ? `${c.unread} sem resposta` : null,
                lida: c.unread === 0,
                onClick: () => ir("/whatsapp"),
              }))}
            />
          )}
          {aba === "cs" && (
            <Lista
              vazio="Follow-ups em dia."
              itens={followups.map((i) => ({
                id: i.key,
                titulo: i.clientName,
                detalhe: i.title,
                lida: false,
                onClick: () => {
                  setAberto(false);
                  if (i.clientUid) navigate({ to: "/empresas/$uid", params: { uid: i.clientUid } });
                  else navigate({ to: "/tarefas" });
                },
                adiar: podeAdiar(i) ? (dias: number) => adiar.mutate({ item: i, dias }) : undefined,
              }))}
            />
          )}
        </div>
        {/* Como a pessoa quer ser avisada (vale neste navegador). */}
        <div className="flex items-center gap-3 border-t px-3 py-2 text-[11px] text-muted-foreground">
          <span>Avisar com</span>
          <Liga nome="balão na tela" ligado={naTela} onClick={() => setNaTela(!naTela)} />
          <Liga
            nome="som"
            ligado={comSom}
            onClick={() => {
              setSomWa(!comSom);
              setSomCs(!comSom);
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Liga({ nome, ligado, onClick }: { nome: string; ligado: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      onClick={onClick}
      className={`rounded-full border px-2 py-0.5 ${
        ligado ? "border-primary/50 bg-primary/10 text-foreground" : "line-through"
      }`}
    >
      {nome}
    </button>
  );
}

function Aba({
  nome,
  n,
  ativa,
  onClick,
}: {
  nome: string;
  n: number;
  ativa: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 px-2 py-2 text-[12px] ${ativa ? "font-semibold text-foreground" : "text-muted-foreground"}`}
    >
      {nome}
      {n > 0 ? ` ${n}` : ""}
    </button>
  );
}

function Lista({
  itens,
  vazio,
}: {
  vazio: string;
  itens: {
    id: string;
    titulo: string;
    detalhe?: string | null;
    lida: boolean;
    onClick: () => void;
    adiar?: (dias: number) => void;
  }[];
}) {
  if (itens.length === 0) {
    return <p className="px-3 py-6 text-center text-[12px] text-muted-foreground">{vazio}</p>;
  }
  return (
    <ul>
      {itens.slice(0, 30).map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={item.onClick}
            className={`w-full px-3 py-2 text-left text-[12px] hover:bg-muted ${item.adiar ? "" : "border-b"} ${
              item.lida ? "text-muted-foreground" : ""
            }`}
          >
            <p className={item.lida ? "" : "font-medium"}>{item.titulo}</p>
            {item.detalhe && <p className="line-clamp-2 text-muted-foreground">{item.detalhe}</p>}
          </button>
          {item.adiar && (
            <p className="-mt-1 flex gap-2 border-b px-3 pb-1.5 text-[11px] text-muted-foreground">
              Adiar:
              {[7, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  className="underline hover:text-foreground"
                  onClick={() => item.adiar?.(d)}
                >
                  {d} dias
                </button>
              ))}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
