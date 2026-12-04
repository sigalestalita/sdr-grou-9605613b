import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Copy, ExternalLink, Mail, MessageCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { contatosParaModelo, registrarContatoDoCard } from "@/lib/cs-cadence-kanban.functions";
import type { CsCadenceRow } from "@/lib/cs-cadence.functions";
import { contractMonth } from "@/lib/cs/masterclass";
import {
  GRUPO_LABEL,
  MODELOS,
  camposEmAberto,
  modelosSugeridos,
  preencherModelo,
  type ModeloDeContato,
} from "@/lib/cs/modelos-de-contato";

const CANAL_LABEL: Record<string, string> = {
  whatsapp: "WhatsApp",
  email: "E-mail",
  linkedin: "LinkedIn",
};

function linkDoWhatsapp(numero: string, texto: string) {
  let d = numero.replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`;
}

/**
 * Modelos do Playbook CS v4 no card do Kanban: os indicados para o momento do
 * cliente (cor, semanas, carência, foco) e todos os outros; escolhe o
 * contato, ajusta o texto e abre no WhatsApp/e-mail ou copia. "Marcar como
 * enviado" registra o contato na ficha e conclui o card.
 */
export function ModelosDoCard({
  row,
  weekStart,
  weekday,
  aberto,
  onFechar,
}: {
  row: CsCadenceRow | null;
  weekStart: string;
  weekday: number;
  aberto: boolean;
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  const contatosFn = useServerFn(contatosParaModelo);
  const registrarFn = useServerFn(registrarContatoDoCard);
  const contatosQ = useQuery({
    queryKey: ["cs-contatos-modelo", row?.clientUid],
    queryFn: () => contatosFn({ data: { clientUid: row!.clientUid } }),
    enabled: aberto && !!row,
  });

  const sugestoes = useMemo(
    () =>
      row
        ? modelosSugeridos({
            cor: row.plan.color,
            semanasNaCor: row.plan.weeksInColor,
            emCarencia: row.plan.inGrace,
            urgencia: row.plan.urgency,
            tagUso: row.tagUso,
            mesDoContrato: contractMonth(row.contractStart),
          })
        : [],
    [row],
  );
  const [modelo, setModelo] = useState<ModeloDeContato | null>(null);
  const [contatoId, setContatoId] = useState<string>("");
  const [texto, setTexto] = useState("");
  const [assunto, setAssunto] = useState("");
  const [verTodos, setVerTodos] = useState(false);

  useEffect(() => {
    if (aberto) {
      setModelo(sugestoes[0]?.modelo ?? null);
      setVerTodos(false);
    }
  }, [aberto, sugestoes]);

  const contatos = useMemo(() => contatosQ.data ?? [], [contatosQ.data]);
  const contato = contatos.find((c) => c.id === contatoId) ?? null;
  useEffect(() => {
    if (!modelo) return;
    const preferido =
      contatos.find((c) => (modelo.canal === "email" ? c.email : c.whatsapp) && c.analistaPda) ??
      contatos.find((c) => (modelo.canal === "email" ? c.email : c.whatsapp)) ??
      contatos[0];
    if (!contatoId || !contatos.some((c) => c.id === contatoId)) setContatoId(preferido?.id ?? "");
  }, [modelo, contatos, contatoId]);
  useEffect(() => {
    if (!modelo) return;
    setTexto(preencherModelo(modelo.texto, { nome: contato?.nome, cs: row?.ownerName }));
    setAssunto(preencherModelo(modelo.assunto ?? "", { nome: contato?.nome, cs: row?.ownerName }));
  }, [modelo, contato?.nome, row?.ownerName]);

  const enviado = useMutation({
    mutationFn: () =>
      registrarFn({
        data: {
          clientUid: row!.clientUid,
          weekStart,
          weekday,
          canal:
            modelo?.canal === "email"
              ? "email"
              : modelo?.canal === "whatsapp"
                ? "whatsapp"
                : "observacao",
          texto: `${modelo?.titulo ?? "Modelo do playbook"}${contato ? ` → ${contato.nome}` : ""}\n\n${texto}`,
          ownerId: row!.ownerId,
          title: row!.plan.action,
          urgency: row!.plan.urgency,
          color: row!.plan.color,
        },
      }),
    onSuccess: (r) => {
      toast.success(r.concluiu ? "Contato registrado e card concluído" : "Anotado no card");
      qc.invalidateQueries({ queryKey: ["cs-cadence-tasks", weekStart] });
      qc.invalidateQueries({ queryKey: ["cs-cadence"] });
      onFechar();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const pendentes = camposEmAberto(texto + assunto);
  const grupos = useMemo(() => {
    const m = new Map<string, ModeloDeContato[]>();
    for (const x of MODELOS) m.set(String(x.grupo), [...(m.get(String(x.grupo)) ?? []), x]);
    return [...m.entries()];
  }, []);

  const itemDaLista = (x: ModeloDeContato, motivo?: string) => (
    <button
      key={x.id}
      type="button"
      onClick={() => setModelo(x)}
      className={`w-full rounded-md border px-2 py-1.5 text-left text-xs transition-colors ${
        modelo?.id === x.id ? "border-primary bg-primary/10" : "border-border hover:bg-muted"
      }`}
    >
      <div className="font-medium">{x.titulo}</div>
      <div className="text-[10px] text-muted-foreground">
        {CANAL_LABEL[String(x.canal)] ?? x.canal}
        {motivo ? ` · ${motivo}` : ""}
      </div>
    </button>
  );

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Modelos do playbook · {row?.clientName}</DialogTitle>
          <DialogDescription>
            Indicados pelo Playbook CS v4 para o momento do cliente. Escolha o contato, complete os
            campos entre colchetes e envie.
          </DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Indicados agora
            </div>
            {sugestoes.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhum modelo indicado.</p>
            ) : (
              sugestoes.map((s) => itemDaLista(s.modelo, s.motivo))
            )}
            <button
              type="button"
              onClick={() => setVerTodos((v) => !v)}
              className="pt-2 text-xs font-medium text-primary hover:underline"
            >
              {verTodos ? "Esconder os outros" : `Ver todos os ${MODELOS.length} modelos`}
            </button>
            {verTodos &&
              grupos.map(([g, lista]) => (
                <div key={g} className="space-y-1 pt-2">
                  <div className="text-[11px] font-semibold text-muted-foreground">
                    {GRUPO_LABEL[g] ?? g}
                  </div>
                  {lista.map((x) => itemDaLista(x))}
                </div>
              ))}
          </div>

          {modelo ? (
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm"
                  value={contatoId}
                  onChange={(e) => setContatoId(e.target.value)}
                >
                  {contatos.length === 0 && <option value="">Sem contatos cadastrados</option>}
                  {contatos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                      {c.cargo ? ` · ${c.cargo}` : ""}
                      {c.analistaPda ? " · analista PDA" : ""}
                      {modelo.canal === "email"
                        ? c.email
                          ? ""
                          : " · sem e-mail"
                        : c.whatsapp
                          ? ""
                          : " · sem WhatsApp"}
                    </option>
                  ))}
                </select>
                <span className="rounded border border-border px-2 py-1 text-xs text-muted-foreground">
                  {CANAL_LABEL[String(modelo.canal)] ?? modelo.canal}
                </span>
              </div>
              {modelo.canal === "email" && (
                <Input
                  value={assunto}
                  onChange={(e) => setAssunto(e.target.value)}
                  placeholder="Assunto"
                />
              )}
              <Textarea rows={12} value={texto} onChange={(e) => setTexto(e.target.value)} />
              {pendentes.length > 0 && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  Complete antes de enviar: {pendentes.join(", ")}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(modelo.canal === "email" ? `${assunto}\n\n${texto}` : texto)
                      .then(() => toast.success("Texto copiado"))
                  }
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" /> Copiar
                </Button>
                {modelo.canal === "whatsapp" && contato?.whatsapp && (
                  <Button size="sm" variant="outline" asChild>
                    <a
                      href={linkDoWhatsapp(contato.whatsapp, texto)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MessageCircle className="mr-1.5 h-3.5 w-3.5" /> Abrir no WhatsApp
                    </a>
                  </Button>
                )}
                {modelo.canal === "email" && contato?.email && (
                  <Button size="sm" variant="outline" asChild>
                    <a
                      href={`mailto:${contato.email}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto)}`}
                    >
                      <Mail className="mr-1.5 h-3.5 w-3.5" /> Abrir e-mail
                    </a>
                  </Button>
                )}
                {modelo.canal === "linkedin" && (
                  <Button size="sm" variant="outline" asChild>
                    <a href="https://www.linkedin.com/messaging/" target="_blank" rel="noreferrer">
                      <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Abrir LinkedIn
                    </a>
                  </Button>
                )}
                <Button
                  size="sm"
                  className="ml-auto"
                  disabled={enviado.isPending || !row}
                  onClick={() => enviado.mutate()}
                >
                  {modelo.canal === "linkedin" ? "Anotar no card" : "Marcar como enviado"}
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                "Marcar como enviado" registra o contato na ficha do cliente e conclui o card. Se o
                seu WhatsApp está espelhado no Compass, o envio também é reconhecido sozinho.
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Escolha um modelo.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
