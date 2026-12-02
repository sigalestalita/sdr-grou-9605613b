import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Goal, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CartaoOkr } from "@/components/okrs/painel-okrs";
import {
  apagarOkr,
  lerOkrs,
  resultadosDasOkrs,
  salvarOkr,
  valoresDoCampo,
} from "@/lib/okrs.functions";
import { novoId, trimestreDe, type Kr, type Okr } from "@/lib/okrs/modelo";

export const Route = createFileRoute("/_app/okrs")({
  component: OkrsPage,
  head: () => ({ meta: [{ title: "OKRs · Compass" }] }),
});

type Dados = Awaited<ReturnType<typeof lerOkrs>>;
const sel = "h-8 rounded-md border bg-background px-2 text-[13px]";

function OkrsPage() {
  const lerFn = useServerFn(lerOkrs);
  const resFn = useServerFn(resultadosDasOkrs);
  const q = useQuery({ queryKey: ["okrs"], queryFn: () => lerFn() });
  const [equipe, setEquipe] = useState<string>("todas");
  const [verInativas, setVerInativas] = useState(false);
  const [editando, setEditando] = useState<Okr | null>(null);
  const res = useQuery({
    queryKey: ["okrs-resultados", "todas", verInativas],
    queryFn: () => resFn({ data: { equipes: null, ids: null, incluirInativas: verInativas } }),
    staleTime: 60_000,
  });
  const d = q.data;
  const nomeDe = useMemo(() => {
    const m = new Map((d?.pessoas ?? []).map((p) => [p.id, p.nome]));
    return (id: string | null) => (id ? (m.get(id) ?? "pessoa que saiu") : "—");
  }, [d]);
  const nomeDaEquipe = (slug: string) => d?.equipes.find((e) => e.slug === slug)?.nome ?? slug;

  if (q.isLoading) return <p className="p-8 text-sm text-muted-foreground">Carregando…</p>;
  if (!d) return <p className="p-8 text-sm text-destructive">Não foi possível carregar as OKRs.</p>;

  const lista = d.okrs.filter(
    (o) => (equipe === "todas" || o.equipe === equipe) && (verInativas || o.ativa),
  );
  const podeCriar = d.equipesQueEdito.length > 0;

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 p-4 lg:p-8">
      <header className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Goal className="h-6 w-6 text-primary" /> OKRs dos times
          </h1>
          <p className="text-[13px] text-muted-foreground">
            Objetivos do período e os resultados-chave que medem cada um. O número de cada KR sai do
            CRM (mesmas métricas dos Relatórios) ou é lançado por quem responde por ele. Aparece no
            Início de cada pessoa do time e da gestão.
          </p>
        </div>
        {podeCriar && (
          <Button
            onClick={() =>
              setEditando({
                id: novoId(),
                equipe:
                  equipe !== "todas" && d.equipesQueEdito.includes(equipe)
                    ? equipe
                    : d.equipesQueEdito[0],
                objetivo: "",
                descricao: "",
                responsavel_id: d.euId,
                ...trimestreDe(new Date()),
                ativa: true,
                krs: [],
              })
            }
          >
            <Plus className="mr-1 h-4 w-4" /> Nova OKR
          </Button>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-1.5">
        {[{ slug: "todas", nome: "Todos os times" }, ...d.equipes].map((e) => (
          <button
            key={e.slug}
            type="button"
            onClick={() => setEquipe(e.slug)}
            className={`rounded-full border px-3 py-1 text-[12px] ${
              equipe === e.slug
                ? "border-primary bg-primary text-primary-foreground"
                : "hover:bg-muted"
            }`}
          >
            {e.nome}
            {e.slug !== "todas" && (
              <span className="ml-1 opacity-70">
                {d.okrs.filter((o) => o.equipe === e.slug && o.ativa).length}
              </span>
            )}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-1 text-[12px] text-muted-foreground">
          <input
            type="checkbox"
            checked={verInativas}
            onChange={(e) => setVerInativas(e.target.checked)}
          />
          mostrar encerradas
        </label>
      </div>

      {lista.length === 0 && (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          Nenhuma OKR {equipe === "todas" ? "" : `de ${nomeDaEquipe(equipe)} `}ainda.
          {podeCriar
            ? " Use “Nova OKR” para criar a primeira."
            : " A gestão do time cria e mantém as OKRs."}
        </p>
      )}

      <div className="space-y-4">
        {lista.map((o) => {
          const edita = d.equipesQueEdito.includes(o.equipe);
          return (
            <div key={o.id} className="space-y-1">
              <CartaoOkr
                okr={o}
                res={res.data?.find((r) => r.id === o.id)}
                nomeDe={nomeDe}
                nomeDaEquipe={nomeDaEquipe(o.equipe)}
                euId={d.euId}
                podeEditar={edita}
              />
              {edita && (
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() => setEditando(structuredClone(o))}
                  >
                    <Pencil className="mr-1 h-3.5 w-3.5" /> Editar
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {res.isFetching && (
        <p className="text-[12px] text-muted-foreground">Calculando os números do CRM…</p>
      )}

      {editando && <EditorOkr dados={d} inicial={editando} fechar={() => setEditando(null)} />}
    </div>
  );
}

function EditorOkr({ dados, inicial, fechar }: { dados: Dados; inicial: Okr; fechar: () => void }) {
  const [o, setO] = useState<Okr>(inicial);
  const salvarFn = useServerFn(salvarOkr);
  const apagarFn = useServerFn(apagarOkr);
  const qc = useQueryClient();
  const existe = dados.okrs.some((x) => x.id === o.id);
  const depois = () => {
    qc.invalidateQueries({ queryKey: ["okrs"] });
    qc.invalidateQueries({ queryKey: ["okrs-resultados"] });
    fechar();
  };
  const salvar = useMutation({
    mutationFn: () => salvarFn({ data: { okr: o } }),
    onSuccess: () => {
      toast.success("OKR salva");
      depois();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao salvar"),
  });
  const apagar = useMutation({
    mutationFn: () => apagarFn({ data: { id: o.id } }),
    onSuccess: () => {
      toast.success("OKR apagada");
      depois();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao apagar"),
  });
  const trocarKr = (i: number, kr: Kr) =>
    setO({ ...o, krs: o.krs.map((k, j) => (j === i ? kr : k)) });
  const problemas = [
    !o.objetivo.trim() && "Escreva o objetivo.",
    o.de > o.ate && "O fim do período vem antes do início.",
    o.krs.some((k) => !k.nome.trim()) && "Todo KR precisa de nome.",
    o.krs.some((k) => !Number.isFinite(k.alvo)) && "Todo KR precisa de meta.",
  ].filter(Boolean) as string[];

  return (
    <Dialog open onOpenChange={(v) => !v && fechar()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{existe ? "Editar OKR" : "Nova OKR"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-[12px]">
              <span className="text-muted-foreground">Time</span>
              <select
                className={`${sel} w-full`}
                value={o.equipe}
                onChange={(e) => setO({ ...o, equipe: e.target.value })}
              >
                {dados.equipes
                  .filter((e) => dados.equipesQueEdito.includes(e.slug))
                  .map((e) => (
                    <option key={e.slug} value={e.slug}>
                      {e.nome}
                    </option>
                  ))}
              </select>
            </label>
            <label className="space-y-1 text-[12px]">
              <span className="text-muted-foreground">Responsável pelo objetivo</span>
              <select
                className={`${sel} w-full`}
                value={o.responsavel_id ?? ""}
                onChange={(e) => setO({ ...o, responsavel_id: e.target.value || null })}
              >
                <option value="">—</option>
                {dados.pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block space-y-1 text-[12px]">
            <span className="text-muted-foreground">Objetivo</span>
            <Input
              value={o.objetivo}
              placeholder="Ex.: Reter e expandir a base de clientes"
              onChange={(e) => setO({ ...o, objetivo: e.target.value })}
            />
          </label>
          <label className="block space-y-1 text-[12px]">
            <span className="text-muted-foreground">Descrição (opcional)</span>
            <Textarea
              rows={2}
              value={o.descricao}
              onChange={(e) => setO({ ...o, descricao: e.target.value })}
            />
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-[12px]">
              <span className="text-muted-foreground">De</span>
              <Input
                type="date"
                className="h-8 w-40"
                value={o.de}
                onChange={(e) => setO({ ...o, de: e.target.value })}
              />
            </label>
            <label className="space-y-1 text-[12px]">
              <span className="text-muted-foreground">Até</span>
              <Input
                type="date"
                className="h-8 w-40"
                value={o.ate}
                onChange={(e) => setO({ ...o, ate: e.target.value })}
              />
            </label>
            <button
              type="button"
              className="h-8 text-[12px] text-primary hover:underline"
              onClick={() => setO({ ...o, ...trimestreDe(new Date()) })}
            >
              trimestre atual
            </button>
            <label className="ml-auto flex h-8 items-center gap-1 text-[12px]">
              <input
                type="checkbox"
                checked={o.ativa}
                onChange={(e) => setO({ ...o, ativa: e.target.checked })}
              />
              ativa (aparece no Início)
            </label>
          </div>

          <div className="space-y-2 pt-2">
            <div className="flex items-center">
              <p className="text-sm font-semibold">Resultados-chave</p>
              <Button
                size="sm"
                variant="outline"
                className="ml-auto h-7"
                disabled={o.krs.length >= 10}
                onClick={() =>
                  setO({
                    ...o,
                    krs: [
                      ...o.krs,
                      {
                        id: novoId(),
                        nome: "",
                        responsavel_id: null,
                        fonte: {
                          tipo: "crm",
                          base: "negocios",
                          metrica: "valor_total",
                          data_campo: "closed_at",
                          filtros: [{ campo: "status", operador: "igual", valor: "Ganho" }],
                        },
                        inicio: 0,
                        alvo: 0,
                        sentido: "maior",
                        formato: "moeda",
                      },
                    ],
                  })
                }
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> KR
              </Button>
            </div>
            {o.krs.length === 0 && (
              <p className="text-[12px] text-muted-foreground">
                Adicione de 2 a 5 resultados-chave. Ex.: “Vendas novas de Licença PDA: R$ 300 mil”,
                “Clientes na sinaleira verde: 80”, “NPS: 60 (lançado à mão)”.
              </p>
            )}
            {o.krs.map((kr, i) => (
              <EditorKr
                key={kr.id}
                kr={kr}
                dados={dados}
                mudar={(k) => trocarKr(i, k)}
                remover={() => setO({ ...o, krs: o.krs.filter((_, j) => j !== i) })}
              />
            ))}
          </div>

          {problemas.length > 0 && (
            <ul className="text-[12px] text-amber-600">
              {problemas.map((p) => (
                <li key={p}>• {p}</li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-2 pt-2">
            {existe && (
              <Button
                variant="ghost"
                className="text-destructive"
                disabled={apagar.isPending}
                onClick={() => {
                  if (window.confirm("Apagar esta OKR? Isso não pode ser desfeito."))
                    apagar.mutate();
                }}
              >
                <Trash2 className="mr-1 h-4 w-4" /> Apagar
              </Button>
            )}
            <div className="ml-auto flex gap-2">
              <Button variant="outline" onClick={fechar}>
                Cancelar
              </Button>
              <Button
                disabled={problemas.length > 0 || salvar.isPending}
                onClick={() => salvar.mutate()}
              >
                Salvar
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EditorKr({
  kr,
  dados,
  mudar,
  remover,
}: {
  kr: Kr;
  dados: Dados;
  mudar: (k: Kr) => void;
  remover: () => void;
}) {
  const valoresFn = useServerFn(valoresDoCampo);
  const [valores, setValores] = useState<Record<string, string[]>>({});
  const baseId = kr.fonte.tipo === "crm" ? kr.fonte.base : null;
  const base = baseId ? dados.catalogo.find((b) => b.id === baseId) : null;
  const num = (s: string) => (s.trim() === "" ? 0 : Number(s.replace(",", ".")));
  const carregarValores = async (campo: string) => {
    if (kr.fonte.tipo !== "crm" || valores[`${kr.fonte.base}.${campo}`]) return;
    try {
      const r = await valoresFn({ data: { base: kr.fonte.base, campo } });
      setValores((v) => ({
        ...v,
        [`${(kr.fonte as { base: string }).base}.${campo}`]: r.map((x) => x.valor),
      }));
    } catch {
      /* sem sugestões; o campo continua livre */
    }
  };

  return (
    <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="h-8 min-w-[220px] flex-1"
          placeholder="Nome do resultado-chave"
          value={kr.nome}
          onChange={(e) => mudar({ ...kr, nome: e.target.value })}
        />
        <select
          className={sel}
          value={kr.responsavel_id ?? ""}
          onChange={(e) => mudar({ ...kr, responsavel_id: e.target.value || null })}
          title="Quem responde por este KR"
        >
          <option value="">Responsável…</option>
          {dados.pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={remover}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-muted-foreground">De onde vem o número:</span>
        <select
          className={sel}
          value={kr.fonte.tipo}
          onChange={(e) =>
            mudar(
              e.target.value === "manual"
                ? {
                    ...kr,
                    fonte: {
                      tipo: "manual",
                      valor: null,
                      atualizado_em: null,
                      atualizado_por: null,
                    },
                    formato: "numero",
                  }
                : {
                    ...kr,
                    fonte: {
                      tipo: "crm",
                      base: "negocios",
                      metrica: "quantidade",
                      data_campo: "closed_at",
                      filtros: [],
                    },
                    formato: "numero",
                  },
            )
          }
        >
          <option value="crm">Do CRM (automático)</option>
          <option value="manual">Lançado à mão</option>
        </select>
        {kr.fonte.tipo === "crm" && base && (
          <>
            <select
              className={sel}
              value={kr.fonte.base}
              onChange={(e) => {
                const b = dados.catalogo.find((x) => x.id === e.target.value)!;
                mudar({
                  ...kr,
                  fonte: {
                    tipo: "crm",
                    base: b.id as typeof kr.fonte.base,
                    metrica: b.metricas[0].id,
                    data_campo: b.datas[0]?.id ?? null,
                    filtros: [],
                  },
                });
              }}
            >
              {dados.catalogo.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nome}
                </option>
              ))}
            </select>
            <select
              className={sel}
              value={kr.fonte.metrica}
              onChange={(e) =>
                kr.fonte.tipo === "crm" &&
                mudar({ ...kr, fonte: { ...kr.fonte, metrica: e.target.value } })
              }
            >
              {base.metricas.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
            <select
              className={sel}
              value={kr.fonte.data_campo ?? ""}
              onChange={(e) =>
                kr.fonte.tipo === "crm" &&
                mudar({ ...kr, fonte: { ...kr.fonte, data_campo: e.target.value || null } })
              }
              title="Qual data conta dentro do período da OKR"
            >
              {base.datas.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome} no período
                </option>
              ))}
              <option value="">Situação atual (sem data)</option>
            </select>
          </>
        )}
        {kr.fonte.tipo === "manual" && (
          <select
            className={sel}
            value={kr.formato}
            onChange={(e) => mudar({ ...kr, formato: e.target.value as Kr["formato"] })}
          >
            <option value="numero">Número</option>
            <option value="moeda">Valor (R$)</option>
            <option value="percentual">Percentual</option>
            <option value="decimal">Decimal</option>
          </select>
        )}
      </div>

      {kr.fonte.tipo === "crm" && base && (
        <div className="space-y-1.5">
          {kr.fonte.filtros.map((f, i) => {
            const fonte = kr.fonte as Extract<Kr["fonte"], { tipo: "crm" }>;
            const trocar = (nf: typeof f) =>
              mudar({
                ...kr,
                fonte: { ...fonte, filtros: fonte.filtros.map((x, j) => (j === i ? nf : x)) },
              });
            const lista = valores[`${fonte.base}.${f.campo}`] ?? [];
            const idLista = `okr-${kr.id}-${i}`;
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 text-[12px]">
                <span className="text-muted-foreground">onde</span>
                <select
                  className={sel}
                  value={f.campo}
                  onChange={(e) => trocar({ ...f, campo: e.target.value, valor: "" })}
                >
                  {base.dimensoes.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nome}
                    </option>
                  ))}
                </select>
                <select
                  className={sel}
                  value={f.operador}
                  onChange={(e) => trocar({ ...f, operador: e.target.value as typeof f.operador })}
                >
                  <option value="igual">é</option>
                  <option value="diferente">não é</option>
                  <option value="contem">contém</option>
                </select>
                <Input
                  className="h-8 w-56"
                  list={idLista}
                  value={f.valor}
                  onFocus={() => carregarValores(f.campo)}
                  onChange={(e) => trocar({ ...f, valor: e.target.value })}
                  placeholder="valor"
                />
                <datalist id={idLista}>
                  {lista.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  onClick={() =>
                    mudar({
                      ...kr,
                      fonte: { ...fonte, filtros: fonte.filtros.filter((_, j) => j !== i) },
                    })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            );
          })}
          {kr.fonte.filtros.length < 6 && (
            <button
              type="button"
              className="text-[12px] text-primary hover:underline"
              onClick={() =>
                kr.fonte.tipo === "crm" &&
                mudar({
                  ...kr,
                  fonte: {
                    ...kr.fonte,
                    filtros: [
                      ...kr.fonte.filtros,
                      { campo: base.dimensoes[0].id, operador: "igual", valor: "" },
                    ],
                  },
                })
              }
            >
              + filtro (todos precisam bater)
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <select
          className={sel}
          value={kr.sentido}
          onChange={(e) => mudar({ ...kr, sentido: e.target.value as Kr["sentido"] })}
        >
          <option value="maior">Subir até</option>
          <option value="menor">Baixar até</option>
        </select>
        <span className="text-muted-foreground">meta</span>
        <Input
          className="h-8 w-32"
          inputMode="decimal"
          defaultValue={kr.alvo ? String(kr.alvo) : ""}
          onChange={(e) => mudar({ ...kr, alvo: num(e.target.value) })}
        />
        <span className="text-muted-foreground">partindo de</span>
        <Input
          className="h-8 w-28"
          inputMode="decimal"
          defaultValue={kr.inicio ? String(kr.inicio) : ""}
          placeholder="0"
          onChange={(e) => mudar({ ...kr, inicio: num(e.target.value) })}
        />
      </div>
    </div>
  );
}
