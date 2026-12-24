import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Send, Trash2 } from "lucide-react";
import { LinhaCondicao } from "@/components/automacoes/linha-condicao";
import { lerCatalogoDeCondicoes } from "@/lib/automacoes.functions";
import type { Condicao } from "@/lib/automacoes/modelo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  TIPOS_DE_VENDA,
  type CarteiraComercial,
  type NovoClienteCs,
  type RegraDeCs,
} from "@/lib/cs-types";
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
        Quando um negócio vira <b>ganho</b>, o Compass confere as regras próprias, na ordem. A
        primeira que bater decide se o cliente vai para o CS e com quem fica. Se nenhuma bater,
        consultoria vai para o <b>CS de consultorias</b> ({nome(consultoria)}) e as outras seguem a
        regra de escolha abaixo.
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

      <RegrasProprias
        regras={valor.regras ?? []}
        mudar={(regras) => mudar({ ...valor, regras })}
        profiles={profiles}
        nenhum="Não vai para o CS"
        carteira="A mesma pessoa da carteira comercial"
      />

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

const emRodizio = (r: RegraDeCs) =>
  r.modo !== "carteira" && (r.modo === "rodizio" || (r.rodizio?.length ?? 0) > 0);

/*
 * Regras próprias da Grou para escolher o CS (porte, faixa de funcionários,
 * segmento, UF, valor, produto, tipo de venda, executivo… qualquer campo do
 * negócio ou da empresa). Avaliadas na ordem; a primeira que bate escolhe.
 */
export function RegrasProprias({
  regras,
  mudar,
  profiles,
  quem = "CS",
  ajuda,
  nenhum,
  carteira,
}: {
  regras: RegraDeCs[];
  mudar: (r: RegraDeCs[]) => void;
  profiles: Profile[];
  /** O que a regra escolhe: "CS" ou "Dono". */
  quem?: string;
  ajuda?: string;
  /** Rótulo da opção "não escolhe ninguém" (ex.: "Não vai para o CS"). Sem ele, a opção não aparece. */
  nenhum?: string;
  /** Rótulo da opção "mesma pessoa da carteira" (só no CS). Sem ele, a opção não aparece. */
  carteira?: string;
}) {
  const catFn = useServerFn(lerCatalogoDeCondicoes);
  const cat = useQuery({
    queryKey: ["catalogo-condicoes"],
    queryFn: () => catFn(),
    staleTime: 300_000,
  });
  const trocar = (i: number, r: RegraDeCs) => mudar(regras.map((x, j) => (j === i ? r : x)));
  const mover = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= regras.length) return;
    const n = [...regras];
    [n[i], n[j]] = [n[j], n[i]];
    mudar(n);
  };
  return (
    <div className="space-y-2 rounded-md border bg-muted/20 p-2.5">
      <div className="flex items-center gap-2">
        <p className="text-xs font-medium">Regras próprias (antes da regra padrão)</p>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto h-7"
          onClick={() =>
            mudar([
              ...regras,
              {
                nome: `Regra ${regras.length + 1}`,
                ativa: true,
                condicoes: [{ campo: "empresa.num_funcionarios", op: "maior", valor: "500" }],
                cs: null,
              },
            ])
          }
        >
          <Plus className="mr-1 h-3.5 w-3.5" /> Regra
        </Button>
      </div>
      {regras.length === 0 && (
        <p className="text-[12px] text-muted-foreground">
          {ajuda ??
            'Nenhuma. Ex.: "Mais de 500 funcionários → Marcela", "UF = SP → Isac", "Produto contém Certificação → Tais". A primeira regra que bater escolhe o CS; se nenhuma bater, vale a consultoria e depois a regra padrão abaixo.'}
        </p>
      )}
      {regras.map((r, i) => (
        <div
          key={i}
          className={`space-y-2 rounded-md border bg-background p-2 ${r.ativa ? "" : "opacity-60"}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-muted-foreground">{i + 1}.</span>
            <Input
              className="h-8 w-48"
              value={r.nome}
              onChange={(e) => trocar(i, { ...r, nome: e.target.value })}
            />
            <span className="text-[12px] text-muted-foreground">→ {quem}</span>
            <select
              value={
                r.modo === "nenhum" && nenhum
                  ? "__nenhum"
                  : r.modo === "carteira"
                    ? "__carteira"
                    : emRodizio(r)
                      ? "__rodizio"
                      : (r.cs ?? "")
              }
              onChange={(e) =>
                e.target.value === "__nenhum"
                  ? trocar(i, { ...r, modo: "nenhum", cs: null, rodizio: [] })
                  : e.target.value === "__carteira"
                    ? trocar(i, { ...r, modo: "carteira", cs: null, rodizio: r.rodizio ?? [] })
                    : e.target.value === "__rodizio"
                      ? trocar(i, {
                          ...r,
                          modo: "rodizio",
                          cs: null,
                          rodizio: r.rodizio ?? [],
                          cursor: 0,
                        })
                      : trocar(i, { ...r, modo: "cs", cs: e.target.value || null, rodizio: [] })
              }
              className="h-8 rounded-md border bg-background px-2 text-[13px]"
            >
              <option value="">escolha…</option>
              <option value="__rodizio">Rodízio entre…</option>
              {carteira && <option value="__carteira">{carteira}</option>}
              {nenhum && <option value="__nenhum">{nenhum}</option>}
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name || p.email}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-[12px]">
              <input
                type="checkbox"
                checked={r.ativa}
                onChange={(e) => trocar(i, { ...r, ativa: e.target.checked })}
              />
              ativa
            </label>
            <div className="ml-auto flex gap-1">
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => mover(i, -1)}>
                <ArrowUp className="h-3.5 w-3.5" />
              </Button>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => mover(i, 1)}>
                <ArrowDown className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                onClick={() => mudar(regras.filter((_, j) => j !== i))}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
          {r.modo !== "nenhum" && (emRodizio(r) || r.modo === "carteira") && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[11px] text-muted-foreground">
                {r.modo === "carteira"
                  ? "Só se o dono for (vazio = qualquer um):"
                  : "Rodízio entre:"}
              </span>
              {profiles.map((p) => {
                const on = (r.rodizio ?? []).includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      trocar(i, {
                        ...r,
                        rodizio: on
                          ? (r.rodizio ?? []).filter((x) => x !== p.id)
                          : [...(r.rodizio ?? []), p.id],
                      })
                    }
                    className={`rounded-full border px-2 py-0.5 text-[11px] ${
                      on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                    }`}
                  >
                    {p.full_name || p.email}
                  </button>
                );
              })}
            </div>
          )}
          {cat.data ? (
            <div className="space-y-1.5">
              {r.condicoes.map((c, k) => (
                <LinhaCondicao
                  key={k}
                  c={c as Condicao}
                  entidade="negocio"
                  catalogo={cat.data}
                  onChange={(nc) =>
                    trocar(i, {
                      ...r,
                      condicoes: r.condicoes.map((x, z) =>
                        z === k ? (nc as RegraDeCs["condicoes"][number]) : x,
                      ),
                    })
                  }
                  onRemove={() =>
                    trocar(i, { ...r, condicoes: r.condicoes.filter((_, z) => z !== k) })
                  }
                />
              ))}
              <button
                type="button"
                className="text-[11px] text-primary hover:underline"
                onClick={() =>
                  trocar(i, {
                    ...r,
                    condicoes: [...r.condicoes, { campo: "empresa.porte", op: "igual", valor: "" }],
                  })
                }
              >
                + condição (todas precisam bater)
              </button>
              {((r.modo !== "nenhum" &&
                r.modo !== "carteira" &&
                !r.cs &&
                !(r.rodizio ?? []).length) ||
                r.condicoes.length === 0) && (
                <p className="text-[11px] text-warning">
                  Regra sem {quem} ou sem condição não é usada.
                </p>
              )}
            </div>
          ) : (
            <p className="text-[12px] text-muted-foreground">Carregando campos…</p>
          )}
        </div>
      ))}
    </div>
  );
}

/*
 * Venda ganha → dono da carteira comercial (Gestão da Carteira Comercial).
 * Regra no banco: carteira_definir_dono, chamada pelo mesmo gatilho da venda
 * ganha, antes do CS. Conta que já tem dono fica com ele.
 */
export function DonoDaCarteira({
  valor,
  mudar,
  profiles,
}: {
  valor: CarteiraComercial;
  mudar: (v: CarteiraComercial) => void;
  profiles: Profile[];
}) {
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold">Dono da carteira comercial (venda ganha)</p>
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
        Quando um negócio com valor vira <b>ganho</b> e a conta ainda não tem dono na Gestão da
        Carteira Comercial, o Compass escolhe o dono: primeiro pelas regras abaixo, na ordem; se
        nenhuma bater, pelo padrão. Conta que já tem dono fica com ele (upsell, cross-sell,
        recompra). SDR nunca conta como quem vendeu.
      </p>
      <RegrasProprias
        regras={valor.regras}
        mudar={(regras) => mudar({ ...valor, regras })}
        profiles={profiles}
        quem="Dono"
        nenhum="Fica sem dono (gestão define)"
        ajuda='Nenhuma. Ex.: "Mais de 200 funcionários → rodízio Tais e Maicon", "Consultoria → Mariana". Se nenhuma bater, vale o padrão abaixo.'
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Se nenhuma regra bater</span>
          <select
            value={valor.padrao}
            onChange={(e) =>
              mudar({ ...valor, padrao: e.target.value as CarteiraComercial["padrao"] })
            }
            className="h-9 w-full rounded-md border bg-background px-2 text-sm"
          >
            <option value="vendedor">Fica com quem vendeu</option>
            <option value="sem_dono">Fica sem dono (a gestão define)</option>
          </select>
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
    </div>
  );
}
