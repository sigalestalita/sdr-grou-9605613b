import { moedaComCentavos } from "@/lib/moeda-br";
import { opcaoForaDosAtivos } from "@/lib/catalogo/rotulo-item";

type ProdutoOpcao = { id: string; nome: string; preco_tabela: number | null };

/**
 * Escolha do catálogo no item do negócio. O produto vinculado continua
 * selecionado mesmo inativo ("Licença PDA 350 (inativo)"); os ativos seguem
 * na lista para trocar.
 */
export function SelectProdutoDoItem({
  productId,
  nome,
  ativo,
  grupos,
  onEscolher,
}: {
  productId: string | null;
  nome: string;
  ativo: boolean | null;
  grupos: Array<[string, ProdutoOpcao[]]>;
  onEscolher: (productId: string) => void;
}) {
  const estaNosAtivos = !!productId && grupos.some(([, ps]) => ps.some((p) => p.id === productId));
  const extra = opcaoForaDosAtivos({ productId, nome, ativo, estaNosAtivos });
  return (
    <select
      aria-label="Produto do item"
      className="h-8 w-full rounded-md border bg-background px-2 text-[12px]"
      value={productId ?? ""}
      onChange={(e) => {
        if (e.target.value) onEscolher(e.target.value);
      }}
    >
      {extra && <option value={extra.value}>{extra.label}</option>}
      {grupos.map(([g, ps]) => (
        <optgroup key={g} label={g}>
          {ps.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
              {p.preco_tabela != null ? ` — ${moedaComCentavos(p.preco_tabela)}` : ""}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
