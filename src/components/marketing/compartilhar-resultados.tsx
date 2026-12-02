import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check, Copy, Link2, Loader2, Lock, Share2 } from "lucide-react";
import {
  criarRelatorio,
  listarRelatorios,
  revogarRelatorio,
} from "@/lib/relatorio-compartilhado.functions";
import type { Marca } from "@/lib/marketing/relatorio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/*
 * Botão "Compartilhar resultados": cria um link público (sem login) com os
 * números da campanha, do plano ou da comparação. Só agregados, sem contatos.
 */
type Props = {
  tipo: "campanha" | "plano" | "comparacao";
  titulo: string;
  email_ids?: string[];
  whatsapp_ids?: string[];
  plano_id?: string | null;
  size?: "sm" | "default";
  variant?: "outline" | "ghost" | "default";
};

const VALIDADES = [
  { v: 7, rotulo: "7 dias" },
  { v: 30, rotulo: "30 dias" },
  { v: 90, rotulo: "90 dias" },
  { v: 0, rotulo: "Sem prazo" },
] as const;
const MARCAS: { v: Marca; rotulo: string }[] = [
  { v: "grou", rotulo: "Grou" },
  { v: "lumi", rotulo: "Lumi" },
  { v: "neutra", rotulo: "Sem marca" },
];
const estadoNome = { ok: "Ativo", revogado: "Desativado", expirado: "Expirado", invalido: "" };
const dataCurta = (s: string | null) =>
  s ? new Date(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "";

function Opcoes<T extends string | number>({
  valor,
  opcoes,
  onChange,
}: {
  valor: T;
  opcoes: readonly { v: T; rotulo: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {opcoes.map((o) => (
        <Button
          key={String(o.v)}
          type="button"
          size="sm"
          variant={valor === o.v ? "default" : "outline"}
          onClick={() => onChange(o.v)}
        >
          {o.rotulo}
        </Button>
      ))}
    </div>
  );
}

export function CompartilharResultados({
  tipo,
  titulo,
  email_ids = [],
  whatsapp_ids = [],
  plano_id = null,
  size = "sm",
  variant = "outline",
}: Props) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState(titulo);
  const [marca, setMarca] = useState<Marca>(/lumi/i.test(titulo) ? "lumi" : "grou");
  const [validade, setValidade] = useState<0 | 7 | 30 | 90>(30);
  const [foto, setFoto] = useState(false);
  const [comSenha, setComSenha] = useState(false);
  const [senha, setSenha] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  const qc = useQueryClient();
  const criar = useServerFn(criarRelatorio);
  const listar = useServerFn(listarRelatorios);
  const revogar = useServerFn(revogarRelatorio);
  const filtro = plano_id ? { plano_id } : { email_id: email_ids[0] };
  const chave = ["relatorios-compartilhados", filtro];
  const existentes = useQuery({
    queryKey: chave,
    queryFn: () => listar({ data: filtro }),
    enabled: aberto && !!(filtro.plano_id || filtro.email_id),
  });

  const gerar = useMutation({
    mutationFn: () =>
      criar({
        data: {
          tipo,
          titulo: nome.trim() || titulo,
          plano_id,
          email_ids,
          whatsapp_ids,
          marca,
          modo: foto ? "foto" : "ao_vivo",
          validade_dias: validade,
          senha: comSenha ? senha.trim() : "",
        },
      }),
    onSuccess: (r) => {
      setLink(`${window.location.origin}/relatorio/${r.token}`);
      qc.invalidateQueries({ queryKey: chave });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const desativar = useMutation({
    mutationFn: (id: string) => revogar({ data: { id } }),
    onSuccess: () => {
      toast.success("Link desativado.");
      qc.invalidateQueries({ queryKey: chave });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const copiar = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      toast.message("Copie o link do campo acima.");
    }
  };
  const fechar = (v: boolean) => {
    setAberto(v);
    if (!v) {
      setLink(null);
      setSenha("");
    }
  };

  return (
    <>
      <Button size={size} variant={variant} onClick={() => setAberto(true)}>
        <Share2 className="mr-1 h-3.5 w-3.5" /> Compartilhar
      </Button>
      <Dialog open={aberto} onOpenChange={fechar}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Compartilhar resultados</DialogTitle>
            <DialogDescription>
              Gera um link que qualquer pessoa abre sem login, inclusive quem é de fora da Grou. O
              relatório mostra só números e o conteúdo enviado, nunca nomes, e-mails ou telefones
              de contatos.
            </DialogDescription>
          </DialogHeader>

          {link ? (
            <div className="space-y-3">
              <Label>Link do relatório</Label>
              <div className="flex gap-2">
                <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
                <Button onClick={copiar} variant="outline">
                  {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Copie agora: por segurança o link não é guardado e não aparece de novo. Se perder,
                gere outro e desative este.
                {comSenha && " Mande a senha por outro canal."}
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" asChild>
                  <a href={link} target="_blank" rel="noreferrer">
                    Abrir
                  </a>
                </Button>
                <Button onClick={() => fechar(false)}>Pronto</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1">
                <Label>Título</Label>
                <Input value={nome} maxLength={160} onChange={(e) => setNome(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Marca do relatório</Label>
                <Opcoes valor={marca} opcoes={MARCAS} onChange={setMarca} />
              </div>
              <div className="space-y-1">
                <Label>Validade do link</Label>
                <Opcoes valor={validade} opcoes={VALIDADES} onChange={setValidade} />
              </div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Label>Congelar os números de agora</Label>
                  <p className="text-xs text-muted-foreground">
                    Desligado, o link mostra os números ao vivo.
                  </p>
                </div>
                <Switch checked={foto} onCheckedChange={setFoto} />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <Label>Pedir senha</Label>
                  <Switch checked={comSenha} onCheckedChange={setComSenha} />
                </div>
                {comSenha && (
                  <Input
                    type="text"
                    placeholder="Senha para abrir o relatório"
                    value={senha}
                    maxLength={60}
                    onChange={(e) => setSenha(e.target.value)}
                  />
                )}
              </div>
              <Button
                className="w-full"
                disabled={gerar.isPending || (comSenha && senha.trim().length < 4)}
                onClick={() => gerar.mutate()}
              >
                {gerar.isPending ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Link2 className="mr-1 h-4 w-4" />
                )}
                Gerar link
              </Button>
            </div>
          )}

          {(existentes.data?.length ?? 0) > 0 && (
            <div className="space-y-2 border-t pt-3">
              <div className="text-xs font-medium text-muted-foreground">Links já criados</div>
              <ul className="max-h-44 space-y-1 overflow-y-auto text-xs">
                {existentes.data!.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">
                      {l.com_senha && <Lock className="mr-1 inline h-3 w-3" />}
                      {l.titulo} · {dataCurta(l.created_at)} · {l.acessos} acessos ·{" "}
                      {estadoNome[l.estado]}
                      {l.expira_em && l.estado === "ok" ? ` até ${dataCurta(l.expira_em)}` : ""}
                    </span>
                    {l.estado === "ok" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 shrink-0 px-2 text-destructive hover:text-destructive"
                        disabled={desativar.isPending}
                        onClick={() => desativar.mutate(l.id)}
                      >
                        Desativar
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
