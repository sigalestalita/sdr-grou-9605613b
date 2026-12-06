import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Calculator, Plus, Trash2 } from "lucide-react";
import { getItensNegocio, listarCatalogo, salvarItensNegocio } from "@/lib/catalogo.functions";
import {
  descontoItem,
  dividirNegocio,
  proposta,
  RECORRENCIA_LABEL,
  TIPO_LABEL,
  totalItem,
  type DescontoTipo,
  type Recorrencia,
  type TipoItem,
} from "@/lib/catalogo/itens";
import { centavosDeNumero, moedaComCentavos, numeroDeCentavos } from "@/lib/moeda-br";
import { CalculadoraImpostos } from "@/components/impostos/calculadora-impostos";
import { SelectProdutoDoItem } from "@/components/catalogo/select-produto-do-item";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Input } from "@/components/ui/input";
import { useCartaoVazio } from "@/components/ui/cartoes";

type Linha = {
  product_id: string | null;
  nome: string;
  quantidade: number;
  valor_unitario: number;
  tipo: TipoItem | null;
  /** false quando o produto do catálogo está inativo. */
  ativo: boolean | null;
  desconto_tipo: DescontoTipo;
  desconto: number;
  recorrencia: Recorrencia;
};

const chave = (l: Linha) => [
  l.product_id,
  l.nome,
  l.quantidade,
  l.valor_unitario,
  l.desconto_tipo,
  l.desconto,
  l.recorrencia,
];

/**
 * Itens da proposta. Escolher do catálogo traz o preço de tabela e o tipo
 * (produto/serviço); a soma vira o valor do negócio e a meta se divide sozinha.
 * Embaixo, a conta da proposta: total → impostos → valor final.
 */
export function ItensNegocio({ dealId, editavel }: { dealId: string; editavel: boolean }) {
  const qc = useQueryClient();
  const itensFn = useServerFn(getItensNegocio);
  const catalogoFn = useServerFn(listarCatalogo);
  const salvarFn = useServerFn(salvarItensNegocio);

  const { data, dataUpdatedAt } = useQuery({
    queryKey: ["itens-negocio", dealId],
    queryFn: () => itensFn({ data: { dealId } }),
    refetchOnWindowFocus: false,
  });
  const { data: catalogo } = useQuery({
    queryKey: ["catalogo"],
    queryFn: () => catalogoFn(),
    staleTime: 5 * 60_000,
    enabled: editavel,
  });

  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  useCartaoVazio(data ? data.itens.length === 0 : undefined);
  const [impostos, setImpostos] = useState<number | null>(null);
  const [calculando, setCalculando] = useState(false);
  // Recomeça do servidor a cada dado novo (inclusive depois de salvar), e não
  // do cache antigo — senão um segundo "salvar" regravaria a lista anterior.
  useEffect(() => {
    if (!data) return;
    setLinhas(data.itens.map(({ marca: _m, ...l }) => l));
    setImpostos(data.valorImpostos == null ? null : Number(data.valorImpostos));
  }, [data, dataUpdatedAt]);

  const atual: Linha[] = linhas ?? [];
  const total = atual.reduce((s, i) => s + totalItem(i), 0);
  const conta = proposta(total, impostos);
  const divisao = dividirNegocio(data?.valor ?? 0, atual);
  const sujo =
    !!data &&
    (JSON.stringify(atual.map(chave)) !== JSON.stringify(data.itens.map(chave)) ||
      (impostos ?? null) !== (data.valorImpostos ?? null));

  const ativos = useMemo(() => (catalogo?.produtos ?? []).filter((p) => p.ativo), [catalogo]);
  const grupos = useMemo(() => {
    const m = new Map<string, typeof ativos>();
    for (const p of ativos) {
      const k = `${p.marca ?? "Sem marca"} · ${p.tipo ? TIPO_LABEL[p.tipo] : "sem tipo"}`;
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return [...m.entries()];
  }, [ativos]);

  const salvar = useMutation({
    mutationFn: () =>
      salvarFn({
        data: {
          dealId,
          itens: atual.map(
            ({
              product_id,
              nome,
              quantidade,
              valor_unitario,
              desconto_tipo,
              desconto,
              recorrencia,
            }) => ({
              product_id,
              nome,
              quantidade,
              valor_unitario,
              desconto_tipo,
              desconto,
              recorrencia,
            }),
          ),
          valorImpostos: impostos == null ? null : conta.impostos,
        },
      }),
    onSuccess: () => {
      toast.success("Itens salvos");
      qc.invalidateQueries({ queryKey: ["itens-negocio", dealId] });
      qc.invalidateQueries({ queryKey: ["negocio", dealId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const muda = (idx: number, patch: Partial<Linha>) =>
    setLinhas(atual.map((l, i) => (i === idx ? { ...l, ...patch } : l)));

  const escolher = (idx: number, productId: string) => {
    const p = ativos.find((x) => x.id === productId);
    if (!p) return;
    muda(idx, {
      product_id: p.id,
      nome: p.nome,
      tipo: p.tipo,
      ativo: true,
      valor_unitario: p.preco_tabela ?? atual[idx]?.valor_unitario ?? 0,
    });
  };

  if (!data) return null;

  return (
    <section className="surface-panel space-y-3 p-4">
      <p className="section-label">Itens da proposta</p>
      {editavel && data.podeAlterarPreco === false && (
        <p className="text-[11px] text-muted-foreground">
          O valor unitário é o preço de tabela. Só o time Administrativo ou um admin altera esse
          preço; quantidade e desconto continuam editáveis.
        </p>
      )}
      {atual.length === 0 && (
        <p className="text-[12px] text-muted-foreground">
          Sem itens: o valor do negócio entra como “sem tipo” na meta. Adicione do catálogo para
          dividir em produto e serviço.
        </p>
      )}
      <ul className="space-y-2">
        {atual.map((l, idx) => (
          <li key={idx} className="space-y-1 rounded-md border p-2">
            {editavel ? (
              <SelectProdutoDoItem
                productId={l.product_id}
                nome={l.nome}
                ativo={l.ativo}
                grupos={grupos}
                onEscolher={(id) => escolher(idx, id)}
              />
            ) : (
              <p className="text-[12px] font-medium">
                {l.nome}
                {l.ativo === false ? " (inativo)" : ""}
              </p>
            )}
            <div className="grid grid-cols-[4rem_1fr_auto_auto] items-center gap-1.5 text-[12px]">
              <Input
                type="number"
                min={0}
                className="h-8"
                value={l.quantidade}
                disabled={!editavel}
                onChange={(e) => muda(idx, { quantidade: Number(e.target.value) || 0 })}
                title="Quantidade"
              />
              <CurrencyInput
                className="h-8"
                value={l.valor_unitario}
                vazio="zero"
                disabled={!editavel || !data.podeAlterarPreco}
                onValueChange={(v) => muda(idx, { valor_unitario: v ?? 0 })}
                title={
                  data.podeAlterarPreco
                    ? "Valor unitário"
                    : "Preço de tabela. Só o time Administrativo ou um admin altera o valor unitário."
                }
              />
              <span className="min-w-[7rem] shrink-0 text-right tabular-nums">
                {moedaComCentavos(totalItem(l))}
              </span>
              {editavel ? (
                <button
                  type="button"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => setLinhas(atual.filter((_, i) => i !== idx))}
                  title="Remover"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : (
                <span />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              <span>Desconto</span>
              {l.desconto_tipo === "valor" ? (
                <CurrencyInput
                  className="h-7 w-32"
                  value={l.desconto}
                  vazio="zero"
                  disabled={!editavel}
                  onValueChange={(v) => muda(idx, { desconto: v ?? 0 })}
                  title="Desconto em R$"
                />
              ) : (
                <Input
                  type="number"
                  min={0}
                  className="h-7 w-20"
                  value={l.desconto}
                  disabled={!editavel}
                  onChange={(e) => muda(idx, { desconto: Number(e.target.value) || 0 })}
                  title="Desconto em %"
                />
              )}
              <select
                className="h-7 rounded-md border bg-background px-1"
                value={l.desconto_tipo}
                disabled={!editavel}
                onChange={(e) => muda(idx, { desconto_tipo: e.target.value as DescontoTipo })}
                aria-label="Tipo de desconto"
              >
                <option value="pct">%</option>
                <option value="valor">R$</option>
              </select>
              <select
                className="h-7 rounded-md border bg-background px-1"
                value={l.recorrencia}
                disabled={!editavel}
                onChange={(e) => muda(idx, { recorrencia: e.target.value as Recorrencia })}
                aria-label="Recorrência"
              >
                {(Object.keys(RECORRENCIA_LABEL) as Recorrencia[]).map((r) => (
                  <option key={r} value={r}>
                    {RECORRENCIA_LABEL[r]}
                  </option>
                ))}
              </select>
              {descontoItem(l) > 0 && <span>−{moedaComCentavos(descontoItem(l))}</span>}
              <span className="ml-auto">
                {l.tipo ? TIPO_LABEL[l.tipo] : "Sem tipo — o ADM classifica no catálogo"}
              </span>
            </div>
          </li>
        ))}
      </ul>
      {editavel && (
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            setLinhas([
              ...atual,
              {
                product_id: null,
                nome: "",
                quantidade: 1,
                valor_unitario: 0,
                tipo: null,
                ativo: null,
                desconto_tipo: "pct",
                desconto: 0,
                recorrencia: "unico",
              },
            ])
          }
        >
          <Plus className="mr-1 h-3.5 w-3.5" /> Adicionar item
        </Button>
      )}

      {atual.length > 0 && (
        <dl className="space-y-1 border-t pt-2 text-[12px]">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Valor total</dt>
            <dd className="tabular-nums">{moedaComCentavos(conta.total)}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-muted-foreground">Impostos retidos</dt>
            <dd className="flex items-center gap-1">
              {editavel && data.retencaoPct > 0 && (
                <button
                  type="button"
                  className="text-[11px] text-primary hover:underline"
                  onClick={() =>
                    setImpostos(
                      numeroDeCentavos(centavosDeNumero((conta.total * data.retencaoPct) / 100)),
                    )
                  }
                >
                  {data.retencaoPct.toLocaleString("pt-BR")}% da política
                </button>
              )}
              <CurrencyInput
                className="h-7 w-36"
                align="right"
                value={impostos}
                vazio="nulo"
                disabled={!editavel}
                onValueChange={setImpostos}
                title="Impostos retidos"
                placeholder="0,00"
              />
            </dd>
          </div>
          {editavel && (
            <div className="space-y-1 rounded-md border border-dashed px-2.5 py-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 w-full"
                disabled={sujo}
                title={sujo ? "Salve os itens antes de calcular" : undefined}
                onClick={() => setCalculando(true)}
              >
                <Calculator className="mr-1.5 h-3.5 w-3.5" /> Calculadora de impostos
              </Button>
              <p className="text-[10.5px] leading-snug text-muted-foreground">
                {sujo
                  ? "Salve os itens antes de calcular."
                  : data.calculoImpostos
                    ? `Último cálculo em ${new Date(data.calculoImpostos.em).toLocaleDateString("pt-BR")}: ${[
                        data.calculoImpostos.tipoPessoa,
                        data.calculoImpostos.regime,
                        data.calculoImpostos.municipio,
                      ]
                        .filter(Boolean)
                        .join(" · ")}.`
                    : "Retenções pelo CNPJ, regime e município do cliente; ou parta do valor líquido que ele quer pagar."}
              </p>
            </div>
          )}
          <div className="flex justify-between font-medium">
            <dt>Valor final</dt>
            <dd className="tabular-nums">{moedaComCentavos(conta.final)}</dd>
          </div>
          <div className="flex justify-between pt-1 text-[11px] text-muted-foreground">
            <span>Produto {moedaComCentavos(divisao.produto)}</span>
            <span>Serviço {moedaComCentavos(divisao.servico)}</span>
            {divisao.semTipo > 0 && <span>Sem tipo {moedaComCentavos(divisao.semTipo)}</span>}
          </div>
        </dl>
      )}

      {editavel && sujo && (
        <Button
          size="sm"
          disabled={salvar.isPending || atual.some((l) => !l.nome.trim())}
          onClick={() => salvar.mutate()}
        >
          {salvar.isPending ? "Salvando…" : "Salvar itens"}
        </Button>
      )}
      {calculando && (
        <CalculadoraImpostos
          dealId={dealId}
          podeAlterarPreco={!!data.podeAlterarPreco}
          onClose={() => setCalculando(false)}
        />
      )}
    </section>
  );
}
