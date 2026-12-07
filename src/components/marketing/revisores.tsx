import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Copy, Link2, Mail, Plus, Trash2, UserCheck } from "lucide-react";
import { pedirAprovacao, revisorAcao } from "@/lib/marketing-revisao.functions";
import type { revisoesDoPlano } from "@/lib/marketing-revisao.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Campo } from "./campos";

type Dados = Awaited<ReturnType<typeof revisoesDoPlano>>;
const situacao: Record<string, string> = {
  pendente: "Pendente",
  aprovou: "Aprovou",
  pediu_ajuste: "Pediu ajuste",
};
const eventoNome: Record<string, string> = {
  pedido: "Aprovação pedida",
  aprovou_peca: "Aprovou a peça",
  ajuste_peca: "Pediu ajuste na peça",
  aprovou_campanha: "Aprovou a campanha",
  peca_mudou: "Peça mudou depois da revisão",
  reenviado: "Link reenviado",
  novo_link: "Link novo gerado",
  revogado: "Link desativado",
};
const quando = (s: string | null) =>
  s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";
const copiar = async (t: string) => {
  await navigator.clipboard.writeText(t);
  toast.success("Link copiado. Pode mandar por WhatsApp.");
};

export function PainelRevisores({
  id,
  podePedir,
  pecas,
  dados,
  atualizar,
}: {
  id: string;
  podePedir: boolean;
  pecas: string[];
  dados: Dados | undefined;
  atualizar: () => Promise<void>;
}) {
  const pedir = useServerFn(pedirAprovacao);
  const acaoFn = useServerFn(revisorAcao);
  const [aberto, setAberto] = useState(false);
  const [linhas, setLinhas] = useState([{ nome: "", email: "" }]);
  const [validade, setValidade] = useState("");
  const [enviar, setEnviar] = useState(true);
  const [links, setLinks] = useState<Array<{ nome: string; link: string; enviado: boolean }>>([]);
  const criar = useMutation({
    mutationFn: () =>
      pedir({
        data: {
          plano_id: id,
          revisores: linhas.filter((l) => l.nome.trim() || l.email.trim()),
          expira_em: validade || null,
          enviar_email: enviar,
        },
      }),
    onSuccess: async (r) => {
      setLinks(r.links);
      setLinhas([{ nome: "", email: "" }]);
      await atualizar();
    },
    onError: (e) => toast.error(e.message),
  });
  const acao = useMutation({
    mutationFn: (v: {
      revisor_id: string;
      acao: "revogar" | "novo_link" | "validade";
      enviar_email?: boolean;
      expira_em?: string | null;
    }) => acaoFn({ data: { enviar_email: false, expira_em: null, ...v } }),
    onSuccess: async (r, v) => {
      if (r.link) {
        const nome = dados?.revisores.find((x) => x.id === v.revisor_id)?.nome ?? "";
        setLinks([{ nome, link: r.link, enviado: r.enviado }]);
        setAberto(true);
        if (v.enviar_email && r.enviado) toast.success(`Link novo enviado por e-mail para ${nome}`);
        else if (v.enviar_email)
          toast.error("O e-mail não saiu. Copie o link e mande por WhatsApp.");
      }
      await atualizar();
    },
    onError: (e) => toast.error(e.message),
  });
  const revisores = dados?.revisores ?? [];
  if (!podePedir && !revisores.length) return null;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-semibold">
            <UserCheck className="h-4 w-4 shrink-0" />
            Aprovação de quem pediu
          </h2>
          <p className="text-sm text-muted-foreground">{dados?.resumo ?? "Carregando…"}</p>
        </div>
        {podePedir && (
          <Button
            variant="outline"
            onClick={() => {
              setLinks([]);
              setAberto(true);
            }}
          >
            <Link2 className="mr-2 h-4 w-4" />
            Pedir aprovação
          </Button>
        )}
      </div>
      {!!dados?.avisosBase.length && (
        <div className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <div>
            A base mudou mais de 10% desde a aprovação:
            <ul className="list-disc pl-5">
              {dados.avisosBase.map((a) => (
                <li key={a.revisor + a.peca}>
                  {a.peca} (aprovado por {a.revisor}): {a.antes.toLocaleString("pt-BR")} →{" "}
                  {a.agora.toLocaleString("pt-BR")}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {revisores.length > 0 && (
        <ul className="divide-y text-sm">
          {revisores.map((r) => {
            const minhas = dados!.pecas.filter((p) => p.revisor_id === r.id);
            return (
              <li key={r.id} className="space-y-2 py-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {r.nome}{" "}
                      <span className="font-normal text-muted-foreground">· {r.email}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {r.revogado_em ? "Link desativado" : situacao[r.status]} · enviado{" "}
                      {quando(r.enviado_em)} · último acesso {quando(r.ultimo_acesso_em)} · vale até{" "}
                      {new Date(r.expira_em).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                  {podePedir && !r.revogado_em && (
                    <div className="flex shrink-0 gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Reenviar link por e-mail (os links já enviados continuam valendo)"
                        disabled={acao.isPending}
                        onClick={() =>
                          window.confirm(
                            `Reenviar o link para ${r.nome} (${r.email})? Os links já enviados continuam valendo, e comentários e aprovações continuam.`,
                          ) &&
                          acao.mutate({ revisor_id: r.id, acao: "novo_link", enviar_email: true })
                        }
                      >
                        <Mail className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Gerar link para copiar (os já enviados continuam valendo)"
                        disabled={acao.isPending}
                        onClick={() =>
                          window.confirm(
                            `Gerar um link para copiar para ${r.nome}? Os links já enviados continuam valendo; para bloquear, desative o revisor.`,
                          ) && acao.mutate({ revisor_id: r.id, acao: "novo_link" })
                        }
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                      <Input
                        type="date"
                        aria-label="Validade do link"
                        className="h-8 w-36"
                        defaultValue={new Date(r.expira_em).toLocaleDateString("en-CA", {
                          timeZone: "America/Sao_Paulo",
                        })}
                        onBlur={(e) =>
                          e.target.value &&
                          acao.mutate({
                            revisor_id: r.id,
                            acao: "validade",
                            expira_em: e.target.value,
                          })
                        }
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Desativar link"
                        disabled={acao.isPending}
                        onClick={() => acao.mutate({ revisor_id: r.id, acao: "revogar" })}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {pecas.map((c) => {
                    const p = minhas.find((x) => x.peca_chave === c);
                    const st = p?.status ?? "pendente";
                    return (
                      <span
                        key={c}
                        className={`rounded px-2 py-0.5 text-xs ${st === "aprovou" ? "bg-emerald-100 text-emerald-800" : st === "pediu_ajuste" ? "bg-amber-100 text-amber-900" : "bg-muted text-muted-foreground"}`}
                        title={p?.mudou_em ? `Mudou em ${quando(p.mudou_em)}` : undefined}
                      >
                        {c} · {situacao[st]}
                      </span>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!!dados?.eventos.length && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Histórico de decisões</summary>
          <ul className="mt-2 space-y-1">
            {dados.eventos.map((e) => (
              <li key={e.id} className="text-xs">
                {quando(e.created_at)} · {revisores.find((r) => r.id === e.revisor_id)?.nome ?? ""}{" "}
                · {eventoNome[e.tipo] ?? e.tipo}
                {e.peca_chave ? ` ${e.peca_chave}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{links.length ? "Links de revisão" : "Pedir aprovação"}</DialogTitle>
          </DialogHeader>
          {links.length ? (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Cada link é pessoal. Ele só aparece agora; depois, use "Reenviar por e-mail" ou gere
                outro (os já enviados continuam valendo).
              </p>
              {links.map((l) => (
                <div key={l.link} className="space-y-1">
                  <p className="font-medium">
                    {l.nome} {l.enviado ? "· e-mail enviado" : ""}
                  </p>
                  <div className="flex gap-2">
                    <Input readOnly value={l.link} onFocus={(e) => e.target.select()} />
                    <Button variant="outline" onClick={() => copiar(l.link)}>
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
              <DialogFooter>
                <Button onClick={() => setAberto(false)}>Pronto</Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-3">
              {linhas.map((l, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-2">
                  <Input
                    placeholder="Nome"
                    value={l.nome}
                    onChange={(e) =>
                      setLinhas(
                        linhas.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)),
                      )
                    }
                  />
                  <Input
                    placeholder="E-mail"
                    type="email"
                    value={l.email}
                    onChange={(e) =>
                      setLinhas(
                        linhas.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)),
                      )
                    }
                  />
                </div>
              ))}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setLinhas([...linhas, { nome: "", email: "" }])}
              >
                <Plus className="mr-2 h-4 w-4" />
                Outro revisor
              </Button>
              <Campo nome="Validade do link (padrão: dia da primeira peça)">
                <Input type="date" value={validade} onChange={(e) => setValidade(e.target.value)} />
              </Campo>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={enviar} onCheckedChange={(v) => setEnviar(v === true)} />
                Enviar o link por e-mail
              </label>
              <DialogFooter>
                <Button
                  disabled={criar.isPending || !linhas.some((l) => l.nome.trim() && l.email.trim())}
                  onClick={() => criar.mutate()}
                >
                  Criar links
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
