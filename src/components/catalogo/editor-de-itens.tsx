import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Trash2 } from "lucide-react";
import { getItensNegocio, listarCatalogo, salvarItensNegocio } from "@/lib/catalogo.functions";
import {
  descontoItem,
  RECORRENCIA_LABEL,
  TIPO_LABEL,
  totalItem,
  totalItens,
  type DescontoTipo,
  type Recorrencia,
  type TipoItem,
} from "@/lib/catalogo/itens";
import {
  aplicarPrecoUnitario,
  itemAPartirDoValor,
  type LinhaEditavel,
} from "@/lib/comercial/fluxo-proposta";
import { moedaComCentavos } from "@/lib/moeda-br";
import { SelectProdutoDoItem } from "@/components/catalogo/select-produto-do-item";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Input } from "@/components/ui/input";

export type LinhaEditor = LinhaEditavel;

type ProdutoEditor = {
  id: string;
  nome: string;
  marca: string | null;
  tipo: TipoItem | null;
  preco_tabela: number | null;
  ativo: boolean;
};

const linhaVazia = (): LinhaEditor => ({
  product_id: null,
  nome: "",
  quantidade: 1,
  valor_unitario: 0,
  tipo: null,
  ativo: null,
  desconto_tipo: "pct",
  desconto: 0,
  recorrencia: "unico",
});

const chave = (l: LinhaEditor) => [
  l.product_id,
  l.nome,
  l.quantidade,
  l.valor_unitario,
  l.desconto_tipo,
  l.desconto,
  l.recorrencia,
];

function semMarca(itens: Array<LinhaEditor & { marca?: string | null }>): LinhaEditor[] {
  return itens.map(({ marca: _m, ...l }) => l);
}

/**
 * Itens do negócio, controlado: catálogo, quantidade, preço de tabela,
 * desconto, recorrência e total. O preço unitário segue
 * `podeMudarValorUnitario`: time Administrativo ou papel super_admin.
 */
export function EditorDeItens({
  linhas,
  onChange,
  editavel,
  podeAlterarPreco,
  mostrarAvisoPreco = false,
  produtos,
  valorAvulso = 0,
  mostrarTotal = true,
}: {
  linhas: LinhaEditor[];
  onChange: (linhas: LinhaEditor[]) => void;
  editavel: boolean;
  podeAlterarPreco: boolean;
  /** A pessoa já foi conferida e não altera preço. */
  mostrarAvisoPreco?: boolean;
  produtos: ProdutoEditor[];
  /** Negócio antigo com valor e sem itens: a linha avulsa só para quem pode mudar o preço. */
  valorAvulso?: number;
  /** A ficha já mostra o total junto dos impostos. */
  mostrarTotal?: boolean;
}) {
  const [busca, setBusca] = useState("");
  const ativos = useMemo(() => produtos.filter((p) => p.ativo), [produtos]);
  const grupos = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const m = new Map<string, ProdutoEditor[]>();
    for (const p of ativos) {
      const g = `${p.marca ?? "Sem marca"} · ${p.tipo ? TIPO_LABEL[p.tipo] : "sem tipo"}`;
      if (q && !`${g} ${p.nome}`.toLowerCase().includes(q)) continue;
      m.set(g, [...(m.get(g) ?? []), p]);
    }
    return [...m.entries()];
  }, [ativos, busca]);

  const muda = (idx: number, patch: Partial<LinhaEditor>) =>
    onChange(linhas.map((l, i) => (i === idx ? { ...l, ...patch } : l)));

  const escolher = (idx: number, productId: string) => {
    const p = ativos.find((x) => x.id === productId);
    if (!p) return;
    muda(idx, {
      product_id: p.id,
      nome: p.nome,
      tipo: p.tipo,
      ativo: true,
      valor_unitario: p.preco_tabela ?? 0,
    });
  };

  const avulso = itemAPartirDoValor(valorAvulso);

  return (
    <div className="space-y-2">
      {mostrarAvisoPreco && (
        <p className="text-[11px] text-muted-foreground">
          O valor unitário é o preço de tabela. Só o time Administrativo ou um admin altera esse
          preço; quantidade e desconto continuam editáveis.
        </p>
      )}
      {editavel && (
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar no catálogo"
          aria-label="Buscar no catálogo"
          className="h-8 text-[13px]"
        />
      )}
      {/* A busca mostra os produtos achados; um clique adiciona o item com o preço de tabela. */}
      {editavel && busca.trim() && (
        <ul className="max-h-56 space-y-0.5 overflow-y-auto rounded-md border p-1">
          {grupos.flatMap(([, ps]) => ps).length === 0 ? (
            <li className="px-2 py-1.5 text-[12px] text-muted-foreground">
              Nada no catálogo com “{busca.trim()}”.
            </li>
          ) : (
            grupos
              .flatMap(([g, ps]) => ps.map((p) => ({ g, p })))
              .slice(0, 12)
              .map(({ g, p }) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left text-[13px] hover:bg-muted"
                    onClick={() => {
                      const nova = linhaVazia();
                      onChange([
                        ...linhas,
                        {
                          ...nova,
                          product_id: p.id,
                          nome: p.nome,
                          tipo: p.tipo,
                          ativo: true,
                          valor_unitario: p.preco_tabela ?? 0,
                        },
                      ]);
                      setBusca("");
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{p.nome}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{g}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-[12px] text-muted-foreground">
                      {p.preco_tabela != null ? moedaComCentavos(p.preco_tabela) : "sem preço"}
                    </span>
                  </button>
                </li>
              ))
          )}
        </ul>
      )}
      {linhas.length === 0 && avulso && editavel && (
        <div className="space-y-1">
          {podeAlterarPreco ? (
            <button
              type="button"
              className="text-left text-[13px] text-muted-foreground hover:text-foreground"
              onClick={() => onChange([avulso])}
            >
              Criar item a partir do valor ({moedaComCentavos(valorAvulso)})
            </button>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Este negócio vale {moedaComCentavos(valorAvulso)} e ainda não tem itens. Escolha no
              catálogo — o preço de tabela fica travado.
            </p>
          )}
        </div>
      )}
      <ul className="space-y-2">
        {linhas.map((l, idx) => (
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
              <p className="text-[13px] font-medium">
                {l.nome}
                {l.ativo === false ? " (inativo)" : ""}
              </p>
            )}
            <div className="grid grid-cols-[4rem_1fr_auto_auto] items-center gap-1.5 text-[13px]">
              <Input
                type="number"
                min={0}
                className="h-8 text-[13px]"
                value={l.quantidade}
                disabled={!editavel}
                onChange={(e) => muda(idx, { quantidade: Number(e.target.value) || 0 })}
                title="Quantidade"
                aria-label="Quantidade"
              />
              <CurrencyInput
                className="h-8"
                value={l.valor_unitario}
                vazio="zero"
                disabled={!editavel || !podeAlterarPreco}
                onValueChange={(v) =>
                  muda(idx, {
                    valor_unitario: aplicarPrecoUnitario(
                      podeAlterarPreco,
                      l.valor_unitario,
                      v ?? 0,
                    ),
                  })
                }
                title={
                  podeAlterarPreco
                    ? "Valor unitário"
                    : "Preço de tabela. Só o time Administrativo ou um admin altera o valor unitário."
                }
              />
              <span className="min-w-[7rem] shrink-0 text-right text-[13px] tabular-nums">
                {moedaComCentavos(totalItem(l))}
              </span>
              {editavel ? (
                <button
                  type="button"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => onChange(linhas.filter((_, i) => i !== idx))}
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
                  className="h-7 w-20 text-[13px]"
                  value={l.desconto}
                  disabled={!editavel}
                  onChange={(e) => muda(idx, { desconto: Number(e.target.value) || 0 })}
                  title="Desconto em %"
                  aria-label="Desconto em %"
                />
              )}
              <select
                className="h-7 rounded-md border bg-background px-1 text-[13px]"
                value={l.desconto_tipo}
                disabled={!editavel}
                onChange={(e) => muda(idx, { desconto_tipo: e.target.value as DescontoTipo })}
                aria-label="Tipo de desconto"
              >
                <option value="pct">%</option>
                <option value="valor">R$</option>
              </select>
              <select
                className="h-7 rounded-md border bg-background px-1 text-[13px]"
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
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onChange([...linhas, linhaVazia()])}
        >
          <Plus className="mr-1 h-3.5 w-3.5" /> Adicionar item
        </Button>
      )}
      {mostrarTotal && linhas.length > 0 && (
        <div className="flex justify-between border-t pt-2 text-[13px]">
          <span className="text-muted-foreground">Total</span>
          <span className="tabular-nums">{moedaComCentavos(totalItens(linhas))}</span>
        </div>
      )}
    </div>
  );
}

/** Itens já gravados no negócio, com estado local e o mesmo salvar da ficha. */
export function useItensDoNegocio(dealId: string, editavel: boolean) {
  const qc = useQueryClient();
  const itensFn = useServerFn(getItensNegocio);
  const catalogoFn = useServerFn(listarCatalogo);
  const salvarFn = useServerFn(salvarItensNegocio);
  const q = useQuery({
    queryKey: ["itens-negocio", dealId],
    queryFn: () => itensFn({ data: { dealId } }),
    refetchOnWindowFocus: false,
  });
  const cat = useQuery({
    queryKey: ["catalogo"],
    queryFn: () => catalogoFn(),
    staleTime: 5 * 60_000,
    enabled: editavel,
  });
  const local = useRef(false);
  const [linhas, setLinhas] = useState<LinhaEditor[] | null>(null);

  useEffect(() => {
    if (!q.data || local.current) return;
    setLinhas(semMarca(q.data.itens));
  }, [q.data, q.dataUpdatedAt]);

  const editar = (ls: LinhaEditor[]) => {
    local.current = true;
    setLinhas(ls);
  };

  const atual = linhas ?? [];
  const gravadas = q.data ? semMarca(q.data.itens) : [];
  const sujo = !!q.data && JSON.stringify(atual.map(chave)) !== JSON.stringify(gravadas.map(chave));

  const salvarMut = useMutation({
    mutationFn: (valorImpostos: number | null) =>
      salvarFn({
        data: {
          dealId,
          itens: atual
            .filter((l) => l.nome.trim())
            .map(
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
          valorImpostos,
        },
      }),
    onSuccess: async () => {
      local.current = false;
      await qc.invalidateQueries({ queryKey: ["itens-negocio", dealId] });
      await qc.invalidateQueries({ queryKey: ["negocio", dealId] });
      await qc.invalidateQueries({ queryKey: ["dados-proposta", dealId] });
    },
  });

  return {
    pronto: !!q.data,
    qtdGravada: q.data?.itens.length ?? 0,
    dataUpdatedAt: q.dataUpdatedAt,
    linhas: atual,
    editar,
    sujo,
    salvar: (valorImpostos: number | null) => salvarMut.mutateAsync(valorImpostos),
    salvando: salvarMut.isPending,
    podeAlterarPreco: q.data?.podeAlterarPreco === true,
    produtos: cat.data?.produtos ?? [],
    catalogoPronto: !!cat.data,
    valor: q.data?.valor ?? 0,
    valorImpostos: q.data?.valorImpostos ?? null,
    retencaoPct: q.data?.retencaoPct ?? 0,
    calculoImpostos: q.data?.calculoImpostos ?? null,
  };
}
