import { Input } from "@/components/ui/input";
import type { NomeEditado } from "@/lib/propostas/render";

/**
 * Como cada item aparece para o cliente na proposta: o nome (no lugar do nome
 * do catálogo, que às vezes é interno, como "FF PREMIUM") e uma linha de
 * descrição. Em branco, vale o nome do catálogo e nenhuma descrição.
 */
export function NomesDosItens({
  linhas,
  valor,
  onChange,
}: {
  linhas: Array<{ nome: string }>;
  valor: Array<NomeEditado | null>;
  onChange: (v: Array<NomeEditado | null>) => void;
}) {
  const itens = linhas.map((l, idx) => ({ l, idx })).filter((x) => x.l.nome.trim());
  if (itens.length === 0) return null;

  const mudar = (idx: number, nome: string, patch: Partial<NomeEditado>) => {
    const novo = [...valor];
    while (novo.length < linhas.length) novo.push(null);
    const atual = novo[idx] ?? { nome, rotulo: null, descricao: null };
    const prox = { ...atual, ...patch, nome };
    novo[idx] = prox.rotulo || prox.descricao ? prox : null;
    onChange(novo);
  };

  return (
    <div className="space-y-2 rounded-md border p-2.5">
      <p className="text-[11px] font-medium">Como o cliente vê cada item</p>
      <p className="text-[11px] text-muted-foreground">
        Troque o nome do catálogo pelo nome que o cliente conhece e, se quiser, escreva uma linha de
        descrição. Aparece na tabela de valores e no slide de investimento. Em branco, vai o nome do
        catálogo.
      </p>
      {itens.map(({ l, idx }) => {
        const ed = valor[idx] ?? null;
        return (
          <div key={idx} className="space-y-1">
            <p className="truncate text-[11px] text-muted-foreground" title={l.nome}>
              No catálogo: {l.nome}
            </p>
            <Input
              className="h-7 text-[12px]"
              aria-label={`Nome de ${l.nome} na proposta`}
              placeholder={l.nome}
              maxLength={160}
              value={ed?.rotulo ?? ""}
              onChange={(e) => mudar(idx, l.nome, { rotulo: e.target.value || null })}
            />
            <Input
              className="h-7 text-[12px]"
              aria-label={`Descrição de ${l.nome} na proposta`}
              placeholder="Descrição (opcional): o que está incluído"
              maxLength={400}
              value={ed?.descricao ?? ""}
              onChange={(e) => mudar(idx, l.nome, { descricao: e.target.value || null })}
            />
          </div>
        );
      })}
    </div>
  );
}
