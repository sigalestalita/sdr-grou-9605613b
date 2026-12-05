import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Copy, RefreshCw, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { statusDelegacaoGoogle } from "@/lib/google-agenda.functions";
import { logsDaAgendaGoogle, syncCsCalendly } from "@/lib/cs-integrations.functions";

/*
 * Agenda do time inteiro pelo Google Workspace (só a gestão vê). Mostra se a
 * chave da conta de serviço está no Compass e o ID do cliente + escopo que o
 * admin autoriza no Admin Console. Nada aqui é secreto.
 */
export function DelegacaoGoogle() {
  const fn = useServerFn(statusDelegacaoGoogle);
  const { data } = useQuery({ queryKey: ["delegacao-google"], queryFn: () => fn() });
  if (!data) return null;
  const copiar = (t: string) =>
    navigator.clipboard.writeText(t).then(() => toast.success("Copiado"));
  return (
    <Card className="space-y-2 p-4">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold">Google Workspace: agenda do time inteiro</h2>
        {data.configurada ? (
          <Badge variant="secondary">Chave no Compass</Badge>
        ) : (
          <Badge variant="outline">Não configurada</Badge>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Com a delegação em todo o domínio, o Compass lê a Google Agenda de cada pessoa do CS (só
        leitura), com título e convidados. Se o Google recusar a delegação, cada pessoa conecta a
        própria conta no cartão acima — ou cola o endereço iCal secreto. A sincronização usa essa
        reserva sozinha.
      </p>
      {data.chaveInvalida && (
        <p className="text-xs text-destructive">
          O secret GOOGLE_SERVICE_ACCOUNT_JSON está preenchido, mas não é a chave JSON da conta de
          serviço. Cole o arquivo .json inteiro.
        </p>
      )}
      {!data.configurada ? (
        <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
          <li>
            Google Cloud Console → IAM e administrador → Contas de serviço → criar conta → Chaves →
            Adicionar chave → JSON. Ative a Google Calendar API no projeto.
          </li>
          <li>
            Lovable Cloud → Secrets: crie <code>GOOGLE_SERVICE_ACCOUNT_JSON</code> com o conteúdo
            inteiro do arquivo .json (nunca cole a chave no chat).
          </li>
          <li>
            Admin Console → Segurança → Acesso e controle de dados → Controles de API → Delegação em
            todo o domínio → Adicionar: o ID do cliente (aparece aqui depois do passo 2) e o escopo
            abaixo.
          </li>
        </ol>
      ) : (
        <div className="space-y-1.5 text-xs">
          <p className="text-muted-foreground">
            No Admin Console → Segurança → Acesso e controle de dados → Controles de API → Delegação
            em todo o domínio → Adicionar:
          </p>
          {data.clientId && (
            <div className="flex items-center gap-2">
              <span className="w-24 shrink-0 text-muted-foreground">ID do cliente</span>
              <code className="truncate">{data.clientId}</code>
              <Button size="sm" variant="ghost" onClick={() => copiar(data.clientId!)}>
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="w-24 shrink-0 text-muted-foreground">Escopo</span>
            <code className="truncate">{data.escopo}</code>
            <Button size="sm" variant="ghost" onClick={() => copiar(data.escopo)}>
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
          <p className="text-muted-foreground">
            Depois, clique em Sincronizar na Agenda do CS. Se o Google recusar, o motivo aparece na
            agenda de cada pessoa.
          </p>
        </div>
      )}
      <SincronizacoesPorColaborador />
    </Card>
  );
}

const ROTULO_FONTE: Record<string, string> = {
  delegacao: "Workspace",
  oauth: "conexão própria",
  ics: "endereço iCal",
  nenhuma: "—",
};

/** Última sincronização de cada colaborador autorizado do CS (log por pessoa). */
function SincronizacoesPorColaborador() {
  const qc = useQueryClient();
  const logsFn = useServerFn(logsDaAgendaGoogle);
  const syncFn = useServerFn(syncCsCalendly);
  const { data } = useQuery({ queryKey: ["agenda-google-logs"], queryFn: () => logsFn() });
  const sync = useMutation({
    mutationFn: (userId: string) => syncFn({ data: { userId } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["agenda-google-logs"] });
      qc.invalidateQueries({ queryKey: ["cs-integrations"] });
      if (r.failures.length) toast.error(r.failures[0]);
      else toast.success(`${r.events} eventos sincronizados`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao sincronizar"),
  });
  const lista = data?.colaboradores ?? [];
  if (!lista.length) return null;
  return (
    <div className="space-y-1.5 border-t pt-2">
      <p className="text-xs font-medium">Sincronizações por colaborador</p>
      <div className="divide-y text-xs">
        {lista.map((c) => {
          const u = c.logs[0];
          return (
            <div key={c.userId} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="min-w-36 flex-1 truncate">{c.nome}</span>
              {u ? (
                <>
                  <Badge
                    variant={
                      u.status === "ok"
                        ? "secondary"
                        : u.status === "erro"
                          ? "destructive"
                          : "outline"
                    }
                  >
                    {u.status === "ok" ? "OK" : u.status === "erro" ? "Erro" : "Provisório"} ·{" "}
                    {ROTULO_FONTE[u.fonte] ?? u.fonte}
                  </Badge>
                  <span className="text-muted-foreground">
                    {new Date(u.em).toLocaleString("pt-BR")} · {u.origem}
                    {u.status !== "erro" &&
                      ` · ${u.eventos} eventos${u.privados ? ` (${u.privados} particulares)` : ""}${u.vinculados ? ` · ${u.vinculados} ligados ao CRM` : ""}${u.substituidos ? ` · ${u.substituidos} “Busy” atualizados` : ""}`}
                  </span>
                </>
              ) : (
                <span className="text-muted-foreground">nunca sincronizada</span>
              )}
              <Button
                size="sm"
                variant="ghost"
                disabled={sync.isPending}
                onClick={() => sync.mutate(c.userId)}
                title="Sincronizar agora"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${sync.isPending && sync.variables === c.userId ? "animate-spin" : ""}`}
                />
              </Button>
              {u?.erro && <p className="w-full text-destructive">{u.erro}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
