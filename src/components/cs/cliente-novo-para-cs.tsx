import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TIPOS_DE_VENDA, type NovoClienteCs } from "@/lib/cs-types";
import { enviarGanhosPendentesAoCs, enviosDeClienteNovo } from "@/lib/cs.functions";

type Profile = { id: string; full_name: string | null; email: string | null };

const ROTULO_REGRA: Record<NovoClienteCs["regra"], string> = {
  rodizio: "Rodízio: um para cada CS da roleta, na ordem",
  menor_carteira: "Menor carteira: quem tem menos clientes ativos",
  fixo: "CS fixo: sempre a mesma pessoa",
};

/*
 * Venda ganha → cliente no CS (Configurações CS → Roteamento).
 * A regra roda no banco (gatilho deals_envia_para_cs → cs_enviar_cliente_ganho),
 * então vale para venda ganha no Compass, pela assistente e vinda do RD.
 * Tudo aqui é editável porque a regra muda com o tempo; salva com o botão da aba.
 */
export function ClienteNovoParaCs({
  valor,
  mudar,
  profiles,
  roleta,
  consultoria,
}: {
  valor: NovoClienteCs;
  mudar: (v: NovoClienteCs) => void;
  profiles: Profile[];
  roleta: string[];
  consultoria: string | null;
}) {
  const qc = useQueryClient();
  const enviosFn = useServerFn(enviosDeClienteNovo);
  const pendentesFn = useServerFn(enviarGanhosPendentesAoCs);
  const [dias, setDias] = useState(30);
  const envios = useQuery({ queryKey: ["envios-cliente-novo"], queryFn: () => enviosFn() });
  const pendentes = useMutation({
    mutationFn: () => pendentesFn({ data: { dias } }),
    onSuccess: (r) => {
      toast.success(
        r.enviados
          ? `${r.enviados} cliente(s) enviado(s) ao CS`
          : "Nenhuma venda pendente (ou a regra está desligada: salve antes)",
      );
      qc.invalidateQueries({ queryKey: ["envios-cliente-novo"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  const nome = (id: string | null) => {
    const p = profiles.find((x) => x.id === id);
    return p ? p.full_name || p.email : "—";
  };
  const alternar = (campo: "tipos_venda" | "manter_cs_em", v: string) =>
    mudar({
      ...valor,
      [campo]: valor[campo].includes(v)
        ? valor[campo].filter((x) => x !== v)
        : [...valor[campo], v],
    });

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold">Cliente novo (venda ganha) → CS</p>
        <label className="ml-auto flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={valor.ativo}
            onChange={(e) => mudar({ ...valor, ativo: e.target.checked })}
          />
          {valor.ativo ? "Ligado" : "Desligado"}
        </label>
      </div>
      <p className="max-w-[80ch] text-[12.5px] text-muted-foreground">
        Quando um negócio vira <b>ganho</b> (no Compass ou vindo do RD), o Compass cria ou reativa a
        ficha do cliente no CS e escolhe o CS por esta regra. Consultoria vai para o{" "}
        <b>CS de consultorias</b> ({nome(consultoria)}). Se depois alguém criar o card no funil [CS]
        do RD com outro dono, vale o do RD.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Regra de escolha</span>
          <select
            value={valor.regra}
            onChange={(e) => mudar({ ...valor, regra: e.target.value as NovoClienteCs["regra"] })}
            className="h-9 w-full rounded-md border bg-background px-2 text-sm"
          >
            {(Object.keys(ROTULO_REGRA) as NovoClienteCs["regra"][]).map((k) => (
              <option key={k} value={k}>
                {ROTULO_REGRA[k]}
              </option>
            ))}
          </select>
          {valor.regra !== "fixo" && (
            <span className="block text-[11px] text-muted-foreground">
              Entre quem está na <b>Roleta de CS</b> acima:{" "}
              {roleta.length ? roleta.map(nome).join(", ") : "ninguém ainda"}.
            </span>
          )}
        </label>
        {valor.regra === "fixo" ? (
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">CS fixo</span>
            <select
              value={valor.cs_fixo ?? ""}
              onChange={(e) => mudar({ ...valor, cs_fixo: e.target.value || null })}
              className="h-9 w-full rounded-md border bg-background px-2 text-sm"
            >
              <option value="">—</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name || p.email}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Etapa em que o cliente entra</span>
            <select
              value={valor.etapa_inicial}
              onChange={(e) =>
                mudar({ ...valor, etapa_inicial: e.target.value as NovoClienteCs["etapa_inicial"] })
              }
              className="h-9 w-full rounded-md border bg-background px-2 text-sm"
            >
              <option value="onboarding">Onboarding</option>
              <option value="ativacao">Ativação/Adoção</option>
              <option value="renovacao">Renovação</option>
            </select>
          </label>
        )}
      </div>

      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">Tipos de venda que viram cliente novo no CS</p>
        <div className="flex flex-wrap gap-1">
          {TIPOS_DE_VENDA.map((t) => (
            <button
              key={t.valor}
              type="button"
              onClick={() => alternar("tipos_venda", t.valor)}
              className={`rounded-full border px-2 py-0.5 text-[11px] ${
                valor.tipos_venda.includes(t.valor)
                  ? "border-primary bg-primary text-primary-foreground"
                  : "hover:bg-muted"
              }`}
            >
              {t.rotulo}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">
          Tipos de venda que mantêm o CS atual (quando o cliente já tem ficha com CS)
        </p>
        <div className="flex flex-wrap gap-1">
          {TIPOS_DE_VENDA.map((t) => (
            <button
              key={t.valor}
              type="button"
              onClick={() => alternar("manter_cs_em", t.valor)}
              className={`rounded-full border px-2 py-0.5 text-[11px] ${
                valor.manter_cs_em.includes(t.valor)
                  ? "border-primary bg-primary text-primary-foreground"
                  : "hover:bg-muted"
              }`}
            >
              {t.rotulo}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {valor.regra === "fixo" && (
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Etapa em que entra</span>
            <select
              value={valor.etapa_inicial}
              onChange={(e) =>
                mudar({ ...valor, etapa_inicial: e.target.value as NovoClienteCs["etapa_inicial"] })
              }
              className="h-9 w-full rounded-md border bg-background px-2 text-sm"
            >
              <option value="onboarding">Onboarding</option>
              <option value="ativacao">Ativação/Adoção</option>
              <option value="renovacao">Renovação</option>
            </select>
          </label>
        )}
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Valor mínimo da venda (R$)</span>
          <Input
            type="number"
            min={0}
            value={valor.valor_minimo}
            onChange={(e) => mudar({ ...valor, valor_minimo: Number(e.target.value) || 0 })}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">
            Só vendas fechadas nos últimos (dias)
          </span>
          <Input
            type="number"
            min={1}
            max={365}
            value={valor.janela_dias}
            onChange={(e) => mudar({ ...valor, janela_dias: Number(e.target.value) || 30 })}
          />
        </label>
        <label className="flex items-center gap-2 pt-5 text-xs">
          <input
            type="checkbox"
            checked={valor.pular_ausentes}
            onChange={(e) => mudar({ ...valor, pular_ausentes: e.target.checked })}
          />
          Pular quem está ausente hoje
        </label>
        <label className="flex items-center gap-2 pt-5 text-xs">
          <input
            type="checkbox"
            checked={valor.avisar_gestao}
            onChange={(e) => mudar({ ...valor, avisar_gestao: e.target.checked })}
          />
          Avisar a gestão no sino
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
        <span className="text-muted-foreground">Vendas ganhas que ficaram sem CS nos últimos</span>
        <Input
          type="number"
          min={1}
          max={365}
          className="h-8 w-20"
          value={dias}
          onChange={(e) => setDias(Number(e.target.value) || 30)}
        />
        <span className="text-muted-foreground">dias:</span>
        <Button
          size="sm"
          variant="outline"
          disabled={pendentes.isPending}
          onClick={() => pendentes.mutate()}
        >
          <Send className="mr-1 h-3.5 w-3.5" /> Enviar ao CS com a regra salva
        </Button>
      </div>

      {(envios.data?.envios ?? []).length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium">Últimos envios</p>
          <div className="divide-y rounded-md border text-xs">
            {(envios.data?.envios ?? []).map((e, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
                <span className="text-muted-foreground">
                  {new Date(e.em).toLocaleString("pt-BR")}
                </span>
                <span className="font-medium">{e.empresa ?? "—"}</span>
                <Badge variant={e.status === "ok" ? "secondary" : "outline"}>
                  {e.cs ?? "sem CS"}
                </Badge>
                <span className="text-muted-foreground">
                  {[e.acao, e.regra, e.tipoVenda].filter(Boolean).join(" · ")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
