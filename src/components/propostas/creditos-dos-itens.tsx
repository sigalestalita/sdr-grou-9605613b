import { useState } from "react";
import { Input } from "@/components/ui/input";
import { totalItem, type ItemNegocio } from "@/lib/catalogo/itens";
import { creditosDoItem, moedaBr, type CreditoEditado } from "@/lib/propostas/render";

type LinhaMinima = Pick<
  ItemNegocio,
  "nome" | "quantidade" | "valor_unitario" | "desconto_tipo" | "desconto"
>;

const numero = (s: string): number | null => {
  const t = s.trim().replace(/\./g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * Créditos PDA de cada item da proposta: quantos créditos e o valor por
 * crédito que aparecem embaixo do item. Em branco, vale o automático (o
 * número do nome do produto e subtotal ÷ créditos).
 */
export function CreditosDosItens({
  linhas,
  valor,
  onChange,
}: {
  linhas: LinhaMinima[];
  valor: Array<CreditoEditado | null>;
  onChange: (v: Array<CreditoEditado | null>) => void;
}) {
  const [todos, setTodos] = useState(false);
  const itens = linhas
    .map((l, idx) => {
      const auto = creditosDoItem(l.nome, Number(l.quantidade) || 0);
      const subtotal = totalItem(l as ItemNegocio);
      return { l, idx, auto, subtotal, ed: valor[idx] ?? null };
    })
    .filter((x) => x.l.nome.trim());
  const visiveis = todos ? itens : itens.filter((x) => x.auto || x.ed);
  if (itens.length === 0) return null;

  const mudar = (idx: number, nome: string, patch: Partial<CreditoEditado>) => {
    const novo = [...valor];
    while (novo.length < linhas.length) novo.push(null);
    const atual = novo[idx] ?? { nome, creditos: null, valorCredito: null };
    const prox = { ...atual, ...patch, nome };
    novo[idx] = prox.creditos == null && prox.valorCredito == null ? null : prox;
    onChange(novo);
  };

  return (
    <div className="space-y-1.5 rounded-md border p-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium">Créditos PDA na proposta</p>
        {itens.some((x) => !x.auto && !x.ed) && (
          <button
            type="button"
            className="text-[11px] text-muted-foreground underline"
            onClick={() => setTodos((v) => !v)}
          >
            {todos ? "Só os de crédito" : "Mostrar todos os itens"}
          </button>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Aparece embaixo do item: "N créditos · R$ X por crédito". Em branco, usa o automático.
      </p>
      {visiveis.length === 0 ? (
        <p className="text-[11.5px] text-muted-foreground">Nenhum item de licença ou recarga.</p>
      ) : (
        visiveis.map(({ l, idx, auto, subtotal, ed }) => {
          const creditos = ed?.creditos ?? auto;
          const autoValor = creditos && subtotal > 0 ? subtotal / creditos : null;
          return (
            <div key={idx} className="grid grid-cols-[1fr_88px_110px] items-center gap-2">
              <span className="truncate text-[12px]" title={l.nome}>
                {l.nome}
              </span>
              <Input
                inputMode="numeric"
                className="h-7 text-[12px]"
                aria-label={`Créditos de ${l.nome}`}
                placeholder={auto ? String(auto) : "créditos"}
                key={`c-${idx}-${l.nome}`}
                defaultValue={ed?.creditos != null ? String(ed.creditos) : ""}
                onBlur={(e) => {
                  const n = numero(e.target.value);
                  mudar(idx, l.nome, { creditos: n && n > 0 ? Math.round(n) : null });
                }}
              />
              <Input
                inputMode="decimal"
                className="h-7 text-[12px]"
                aria-label={`Valor por crédito de ${l.nome}`}
                placeholder={autoValor != null ? moedaBr(autoValor) : "R$ por crédito"}
                key={`v-${idx}-${l.nome}`}
                defaultValue={
                  ed?.valorCredito != null ? String(ed.valorCredito).replace(".", ",") : ""
                }
                onBlur={(e) => mudar(idx, l.nome, { valorCredito: numero(e.target.value) })}
              />
            </div>
          );
        })
      )}
    </div>
  );
}
