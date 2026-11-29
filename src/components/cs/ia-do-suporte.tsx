import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bot, Ticket } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { getConfigIaCs, salvarConfigIaCs } from "@/lib/cs-ai.functions";
import { useCurrentRole } from "@/lib/use-role";

/*
 * Liga e desliga a IA do suporte (a IA do CS). É ela que cumpre o que a página
 * de Tickets promete: responde o pedido de suporte até onde o playbook cobre e
 * abre ticket para o que precisa de gente. Vale no número da Grou e, para
 * clientes, nos números pessoais do time (só em pedido de suporte).
 * Só a gestão muda; os outros veem o estado.
 */
export function IaDoSuporte() {
  const role = useCurrentRole();
  const lerFn = useServerFn(getConfigIaCs);
  const salvarFn = useServerFn(salvarConfigIaCs);
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["ia-cs-config"], queryFn: () => lerFn() });
  const salvar = useMutation({
    mutationFn: (v: { responder?: boolean; detectar?: boolean }) =>
      salvarFn({
        data: {
          ...data!.cfg,
          ...(v.responder !== undefined
            ? { enabled: v.responder, autoReplyEnabled: v.responder }
            : {}),
          ...(v.detectar !== undefined ? { detectarTickets: v.detectar } : {}),
        },
      }),
    onSuccess: (_r, v) => {
      toast.success(
        v.responder !== undefined
          ? v.responder
            ? "IA do suporte ligada"
            : "IA do suporte desligada"
          : v.detectar
            ? "Tickets automáticos ligados"
            : "Tickets automáticos desligados",
      );
      qc.invalidateQueries({ queryKey: ["ia-cs-config"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  if (!data) return null;
  const ligada = data.cfg.enabled && data.cfg.autoReplyEnabled;
  const detecta = data.cfg.detectarTickets !== false;
  return (
    <div className="divide-y rounded-lg border text-[13px]">
      <div className="flex flex-wrap items-center gap-3 p-3">
        <Ticket className="h-4 w-4 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">Tickets automáticos {detecta ? "ligados" : "desligados"}</p>
          <p className="text-[12px] text-muted-foreground">
            {detecta
              ? "Quando um cliente pede suporte no WhatsApp (número da Grou ou número pessoal do time), o ticket abre sozinho, no nome de quem cuida da conta. A IA só lê e classifica: não responde nada."
              : "Desligados: o ticket só nasce à mão (botão “Abrir ticket” na conversa ou na ficha) ou pela IA do suporte, se estiver ligada."}
          </p>
        </div>
        {role.canAccessAll && (
          <Switch
            checked={detecta}
            disabled={salvar.isPending}
            onCheckedChange={(v) => salvar.mutate({ detectar: v })}
            aria-label="Ligar os tickets automáticos"
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 p-3">
        <Bot className="h-4 w-4 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">IA do suporte {ligada ? "ligada" : "desligada"}</p>
          <p className="text-[12px] text-muted-foreground">
            {ligada
              ? "Responde pedido de suporte de cliente pelo playbook do CS e passa para uma pessoa quando não resolve. Nos números pessoais, só entra em suporte e sai se o dono escreveu nas últimas 24h."
              : "Desligada: ninguém responde automaticamente."}
            {data.blocosNoPlaybook === 0 &&
              " Sem playbook do CS: ela só reconhece o pedido e abre ticket."}
          </p>
        </div>
        {role.canAccessAll && (
          <Switch
            checked={ligada}
            disabled={salvar.isPending}
            onCheckedChange={(v) => salvar.mutate({ responder: v })}
            aria-label="Ligar a IA do suporte"
          />
        )}
      </div>
    </div>
  );
}
