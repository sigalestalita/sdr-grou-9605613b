import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BellRing, Plus, QrCode, Send, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  conectarNumeroDeAvisos,
  desconectarNumeroDeAvisos,
  enviarAvisoWhatsapp,
  lerAvisosWhatsapp,
  salvarDestinatariosDosAvisos,
} from "@/lib/avisos-whatsapp.functions";
import type { Destinatario } from "@/lib/avisos-whatsapp/modelo";

const NOME_DO_ESTADO: Record<string, { txt: string; cor: string }> = {
  nao_configurado: { txt: "Evolution não configurada", cor: "text-muted-foreground" },
  sem_instancia: { txt: "Número ainda não conectado", cor: "text-amber-600" },
  desconectado: { txt: "Desconectado", cor: "text-red-600" },
  conectando: { txt: "Conectando…", cor: "text-amber-600" },
  conectado: { txt: "Conectado", cor: "text-emerald-600" },
  erro: { txt: "Erro na Evolution", cor: "text-red-600" },
};

/**
 * Número de avisos internos (Evolution API no VPS da Grou): conectar pelo QR,
 * quem recebe e mandar um aviso. Só gestão.
 */
export function AvisosWhatsappCard() {
  const lerFn = useServerFn(lerAvisosWhatsapp);
  const qrFn = useServerFn(conectarNumeroDeAvisos);
  const sairFn = useServerFn(desconectarNumeroDeAvisos);
  const salvarFn = useServerFn(salvarDestinatariosDosAvisos);
  const enviarFn = useServerFn(enviarAvisoWhatsapp);
  const qc = useQueryClient();
  const [qr, setQr] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["avisos-whatsapp"],
    queryFn: () => lerFn(),
    refetchInterval: qr ? 4000 : false,
  });
  const d = q.data;
  const [lista, setLista] = useState<Destinatario[]>([]);
  const [texto, setTexto] = useState("");
  useEffect(() => {
    if (d) setLista(d.config.destinatarios);
  }, [d]);
  useEffect(() => {
    if (d?.estado.estado === "conectado" && qr) {
      setQr(null);
      toast.success("Número conectado");
    }
  }, [d, qr]);

  const conectar = useMutation({
    mutationFn: () => qrFn(),
    onSuccess: (r) => (r.qr ? setQr(r.qr) : toast.success("Já está conectado")),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  const sair = useMutation({
    mutationFn: () => sairFn(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["avisos-whatsapp"] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  const salvar = useMutation({
    mutationFn: () => salvarFn({ data: { destinatarios: lista } }),
    onSuccess: () => {
      toast.success("Lista salva");
      qc.invalidateQueries({ queryKey: ["avisos-whatsapp"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  const enviar = useMutation({
    mutationFn: (teste: boolean) =>
      enviarFn({
        data: { texto, equipes: null, userIds: teste && d ? [d.euId ?? ""].filter(Boolean) : null },
      }),
    onSuccess: (r) => {
      toast.success(`Enviado para ${r.enviados} de ${r.destinatarios}`);
      if (r.falhas.length) toast.error(`${r.falhas.length} falha(s): ${r.falhas[0].erro}`);
      qc.invalidateQueries({ queryKey: ["avisos-whatsapp"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  if (!d) return null;
  const est = NOME_DO_ESTADO[d.estado.estado] ?? NOME_DO_ESTADO.erro;
  const nomeDe = (id: string) => d.pessoas.find((p) => p.id === id)?.nome ?? "pessoa que saiu";
  const livres = d.pessoas.filter((p) => !lista.some((x) => x.user_id === p.id));
  const mudou = JSON.stringify(lista) !== JSON.stringify(d.config.destinatarios);

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <BellRing className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold">Avisos por WhatsApp (time interno)</h2>
        <span className={`ml-auto text-sm font-medium ${est.cor}`}>{est.txt}</span>
      </div>
      <p className="text-[13px] text-muted-foreground">
        Número dedicado, conectado na Evolution API (servidor da Grou), para mandar novidades do
        Compass e resumos ao time. Só para gente da Grou: nunca para lead ou cliente.
      </p>
      {d.estado.detalhe && <p className="text-[12px] text-destructive">{d.estado.detalhe}</p>}

      {d.estado.estado === "nao_configurado" ? (
        <p className="rounded-md border border-dashed p-3 text-[13px] text-muted-foreground">
          Falta cadastrar nos Secrets do Lovable Cloud: <code>EVOLUTION_API_URL</code> (ex.:
          https://whats.grougp.com) e <code>EVOLUTION_API_KEY</code> (a chave que o roteiro de
          instalação mostrou).
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {d.estado.estado !== "conectado" ? (
            <Button size="sm" onClick={() => conectar.mutate()} disabled={conectar.isPending}>
              <QrCode className="mr-1 h-4 w-4" /> {qr ? "Gerar outro QR code" : "Conectar número"}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={sair.isPending}
              onClick={() => window.confirm("Desconectar o número de avisos?") && sair.mutate()}
            >
              Desconectar
            </Button>
          )}
          <span className="text-[12px] text-muted-foreground">Conexão: {d.config.instancia}</span>
        </div>
      )}
      {qr && (
        <div className="flex flex-wrap items-center gap-4 rounded-lg border p-3">
          <img
            src={qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`}
            alt="QR code"
            className="h-52 w-52 bg-white p-2"
          />
          <p className="max-w-sm text-[13px] text-muted-foreground">
            No celular com o chip de avisos: WhatsApp → Aparelhos conectados → Conectar aparelho, e
            aponte para este código. Ele expira em cerca de 1 minuto; se vencer, gere outro.
          </p>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm font-semibold">Quem recebe</p>
        {lista.length === 0 && <p className="text-[12px] text-muted-foreground">Ninguém ainda.</p>}
        {lista.map((x, i) => (
          <div key={x.user_id} className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="w-56 truncate">{nomeDe(x.user_id)}</span>
            <Input
              className="h-8 w-48"
              placeholder="51 99999-9999"
              value={x.telefone}
              onChange={(e) =>
                setLista(lista.map((y, j) => (j === i ? { ...y, telefone: e.target.value } : y)))
              }
            />
            <label className="flex items-center gap-1 text-[12px]">
              <input
                type="checkbox"
                checked={x.ativo}
                onChange={(e) =>
                  setLista(lista.map((y, j) => (j === i ? { ...y, ativo: e.target.checked } : y)))
                }
              />
              recebe
            </label>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              onClick={() => setLista(lista.filter((_, j) => j !== i))}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="h-8 rounded-md border bg-background px-2 text-[13px]"
            value=""
            onChange={(e) =>
              e.target.value &&
              setLista([...lista, { user_id: e.target.value, telefone: "", ativo: true }])
            }
          >
            <option value="">+ adicionar pessoa…</option>
            {livres.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
          {mudou && (
            <Button size="sm" onClick={() => salvar.mutate()} disabled={salvar.isPending}>
              <Plus className="mr-1 h-4 w-4" /> Salvar lista
            </Button>
          )}
        </div>
      </div>

      {d.estado.estado === "conectado" && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Mandar um aviso</p>
          <Textarea
            rows={5}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Texto do aviso (aceita **negrito** e listas com -)"
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={
                !texto.trim() || enviar.isPending || !lista.some((x) => x.user_id === d.euId)
              }
              onClick={() => enviar.mutate(true)}
            >
              Testar só comigo
            </Button>
            <Button
              size="sm"
              disabled={!texto.trim() || enviar.isPending || mudou}
              onClick={() =>
                window.confirm(`Enviar para ${lista.filter((x) => x.ativo).length} pessoa(s)?`) &&
                enviar.mutate(false)
              }
            >
              <Send className="mr-1 h-4 w-4" /> Enviar para a lista
            </Button>
          </div>
        </div>
      )}

      {d.ultimos.length > 0 && (
        <div className="space-y-1">
          <p className="text-sm font-semibold">Últimos avisos</p>
          {d.ultimos.map((l, i) => (
            <div
              key={i}
              className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground"
            >
              <Badge variant={l.status === "ok" ? "secondary" : "destructive"}>{l.status}</Badge>
              <span>{new Date(l.created_at).toLocaleString("pt-BR")}</span>
              <span>
                · {l.enviados}/{l.destinatarios} · {l.inicio.slice(0, 80)}
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
