import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bot, ChevronDown, ChevronRight, ExternalLink, MessageCircle, Phone } from "lucide-react";
import { conversasWhatsappDaEmpresa } from "@/lib/empresa-whatsapp.functions";
import { ConversationView } from "@/components/whatsapp/conversation-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/*
 * Aba "WhatsApp" da ficha da empresa (cliente ou não): todas as conversas com
 * pessoas da empresa, de todos os números da Grou, separadas por contato e
 * por quem da Grou falou. Regra de quais conversas entram:
 * src/lib/empresa-whatsapp.functions.ts.
 */

const quando = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

export function ConversasWhatsappDaEmpresa({
  companyId,
  clientUid,
}: {
  companyId?: string | null;
  clientUid?: string | null;
}) {
  const fn = useServerFn(conversasWhatsappDaEmpresa);
  const { data, isLoading, error } = useQuery({
    queryKey: ["empresa-whatsapp", companyId ?? null, clientUid ?? null],
    queryFn: () =>
      fn({
        data: {
          ...(companyId ? { companyId } : {}),
          ...(clientUid ? { clientUid } : {}),
        },
      }),
    enabled: !!(companyId || clientUid),
    refetchInterval: 60_000,
  });
  const [contato, setContato] = useState("");
  const [pessoa, setPessoa] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  const conversas = useMemo(() => data?.conversas ?? [], [data]);
  const contatos = useMemo(
    () => [...new Set(conversas.map((c) => c.contato.nome))].sort((a, b) => a.localeCompare(b)),
    [conversas],
  );
  const pessoas = useMemo(
    () =>
      [
        ...new Set(
          conversas.flatMap((c) => [
            ...c.pessoasGrou,
            ...(c.numeroGrou?.dono ? [c.numeroGrou.dono] : []),
          ]),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [conversas],
  );
  const lista = conversas.filter(
    (c) =>
      (!contato || c.contato.nome === contato) &&
      (!pessoa || c.pessoasGrou.includes(pessoa) || c.numeroGrou?.dono === pessoa),
  );

  if (isLoading) return <p className="text-[13px] text-muted-foreground">Carregando conversas…</p>;
  if (error) return <p className="text-[13px] text-destructive">{error.message}</p>;
  if (!conversas.length)
    return (
      <p className="text-[13px] text-muted-foreground">
        Nenhuma conversa de WhatsApp com pessoas desta empresa, em nenhum número da Grou.
      </p>
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={contato}
          onChange={(e) => setContato(e.target.value)}
          className="h-8 rounded-md border bg-background px-2 text-xs"
          aria-label="Contato da empresa"
        >
          <option value="">Todos os contatos ({contatos.length})</option>
          {contatos.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={pessoa}
          onChange={(e) => setPessoa(e.target.value)}
          className="h-8 rounded-md border bg-background px-2 text-xs"
          aria-label="Pessoa da Grou"
        >
          <option value="">Todo o time da Grou</option>
          {pessoas.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <span className="ml-auto text-[11px] text-muted-foreground">
          {lista.length} {lista.length === 1 ? "conversa" : "conversas"}
        </span>
      </div>
      <ul className="space-y-2">
        {lista.map((c) => {
          const aberto = aberta === c.id;
          return (
            <li key={c.id} className="rounded-lg border">
              <button
                type="button"
                onClick={() => setAberta(aberto ? null : c.id)}
                className="flex w-full items-start gap-3 p-3 text-left hover:bg-muted/30"
                aria-expanded={aberto}
              >
                {aberto ? (
                  <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[13px] font-medium">{c.contato.nome}</span>
                    {c.contato.cargo && (
                      <span className="text-[11px] text-muted-foreground">{c.contato.cargo}</span>
                    )}
                    {c.contato.telefone && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Phone className="h-3 w-3" />
                        {c.contato.telefone}
                      </span>
                    )}
                  </span>
                  <span className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                    <MessageCircle className="h-3 w-3" />
                    {c.numeroGrou
                      ? c.numeroGrou.pessoal && c.numeroGrou.dono
                        ? `Número de ${c.numeroGrou.dono}`
                        : c.numeroGrou.nome
                      : "Número da Grou"}
                    {c.pessoasGrou.map((p) => (
                      <Badge key={p} variant="outline" className="h-4 px-1.5 text-[10px]">
                        {p}
                      </Badge>
                    ))}
                    {c.comIa && (
                      <Badge variant="outline" className="h-4 gap-0.5 px-1.5 text-[10px]">
                        <Bot className="h-2.5 w-2.5" /> IA
                      </Badge>
                    )}
                  </span>
                  {c.ultimaPrevia && (
                    <span className="block truncate text-[12px] text-muted-foreground">
                      {c.ultimaPrevia}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right text-[11px] text-muted-foreground">
                  {quando(c.ultimaEm)}
                  <span className="block">
                    {c.mensagens} msgs · {c.doCliente} do contato
                  </span>
                </span>
              </button>
              {aberto && (
                <div className="space-y-2 border-t p-2">
                  <div className="flex flex-wrap justify-end gap-2">
                    {c.leadId && (
                      <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                        <Link to="/lead/$id" params={{ id: c.leadId }}>
                          Ficha do lead
                        </Link>
                      </Button>
                    )}
                    <Button asChild variant="outline" size="sm" className="h-7 text-xs">
                      <Link
                        to="/whatsapp"
                        search={{ c: c.id, ...(c.contaId ? { conta: c.contaId } : {}) }}
                      >
                        <ExternalLink className="mr-1 h-3 w-3" /> Abrir na caixa
                      </Link>
                    </Button>
                  </div>
                  <div className="flex h-[460px] flex-col overflow-hidden rounded-md border bg-card">
                    <ConversationView conversationId={c.id} />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
