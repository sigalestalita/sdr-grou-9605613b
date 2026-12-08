import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Calculator } from "lucide-react";
import { dividirNegocio, impostoPorDentro, proposta, totalItem } from "@/lib/catalogo/itens";
import { centavosDeNumero, moedaComCentavos, numeroDeCentavos } from "@/lib/moeda-br";
import { CalculadoraImpostos } from "@/components/impostos/calculadora-impostos";
import { EditorDeItens, useItensDoNegocio } from "@/components/catalogo/editor-de-itens";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { useCartaoVazio } from "@/components/ui/cartoes";

/**
 * Itens da proposta. Escolher do catálogo traz o preço de tabela e o tipo
 * (produto/serviço); a soma vira o valor do negócio e a meta se divide sozinha.
 * Embaixo, a conta da proposta: total → impostos → valor final.
 */
export function ItensNegocio({ dealId, editavel }: { dealId: string; editavel: boolean }) {
  const itens = useItensDoNegocio(dealId, editavel);
  useCartaoVazio(itens.pronto ? itens.linhas.length === 0 : undefined);
  const [impostos, setImpostos] = useState<number | null>(null);
  const [calculando, setCalculando] = useState(false);
  useEffect(() => {
    if (!itens.pronto) return;
    setImpostos(itens.valorImpostos == null ? null : Number(itens.valorImpostos));
  }, [itens.pronto, itens.valorImpostos, itens.dataUpdatedAt]);

  const total = itens.linhas.reduce((s, i) => s + totalItem(i), 0);
  const conta = proposta(total, impostos);
  const divisao = dividirNegocio(itens.valor, itens.linhas);
  const sujo = itens.sujo || (impostos ?? null) !== (itens.valorImpostos ?? null);

  if (!itens.pronto) return null;

  return (
    <section id="itens-da-proposta" className="surface-panel space-y-3 p-4">
      <p className="section-label">Itens da proposta</p>
      {itens.linhas.length === 0 && (
        <p className="text-[13px] text-muted-foreground">
          Sem itens: o valor do negócio entra como “sem tipo” na meta. Adicione do catálogo para
          dividir em produto e serviço.
        </p>
      )}
      <EditorDeItens
        linhas={itens.linhas}
        onChange={itens.editar}
        editavel={editavel}
        podeAlterarPreco={itens.podeAlterarPreco}
        mostrarAvisoPreco={editavel && !itens.podeAlterarPreco}
        produtos={itens.produtos}
        valorAvulso={itens.linhas.length === 0 ? itens.valor : 0}
        mostrarTotal={false}
      />

      {itens.linhas.length > 0 && (
        <ContaDaProposta
          itens={itens}
          impostos={impostos}
          onImpostos={setImpostos}
          editavel={editavel}
          calcularBloqueado={sujo}
          onCalcular={() => setCalculando(true)}
          rodape={
            <div className="flex justify-between pt-1 text-[11px] text-muted-foreground">
              <span>Produto {moedaComCentavos(divisao.produto)}</span>
              <span>Serviço {moedaComCentavos(divisao.servico)}</span>
              {divisao.semTipo > 0 && <span>Sem tipo {moedaComCentavos(divisao.semTipo)}</span>}
            </div>
          }
        />
      )}

      {editavel && sujo && (
        <Button
          size="sm"
          disabled={itens.salvando || itens.linhas.some((l) => !l.nome.trim())}
          onClick={() =>
            itens
              .salvar(impostos == null ? null : conta.impostos)
              .then(() => toast.success("Itens salvos"))
              .catch((e) => toast.error(e instanceof Error ? e.message : "Erro"))
          }
        >
          {itens.salvando ? "Salvando…" : "Salvar itens"}
        </Button>
      )}
      {calculando && (
        <CalculadoraImpostos
          dealId={dealId}
          podeAlterarPreco={itens.podeAlterarPreco}
          onClose={() => setCalculando(false)}
        />
      )}
    </section>
  );
}

type ItensDoNegocio = ReturnType<typeof useItensDoNegocio>;

/**
 * A conta da proposta: valor dos serviços (líquido) + impostos = valor bruto
 * (nota fiscal), com o atalho do % da política e a calculadora de impostos.
 * Usada no card de itens do negócio e no gerador de proposta.
 */
export function ContaDaProposta({
  itens,
  impostos,
  onImpostos,
  editavel,
  calcularBloqueado,
  textoCalcular,
  onCalcular,
  rodape,
}: {
  itens: ItensDoNegocio;
  impostos: number | null;
  onImpostos: (v: number | null) => void;
  editavel: boolean;
  /** Itens com mudança não salva: a calculadora precisa deles gravados. */
  calcularBloqueado?: boolean;
  /** Rótulo do botão quando o clique salva antes de calcular. */
  textoCalcular?: string;
  onCalcular: () => void;
  rodape?: ReactNode;
}) {
  const total = itens.linhas.reduce((s, i) => s + totalItem(i), 0);
  const conta = proposta(total, impostos);
  return (
    <dl className="space-y-1 border-t pt-2 text-[13px]">
      <div className="flex justify-between">
        <dt className="text-muted-foreground">Valor dos serviços</dt>
        <dd className="tabular-nums">{moedaComCentavos(conta.total)}</dd>
      </div>
      <div className="flex items-center justify-between gap-2">
        <dt className="text-muted-foreground" title="Somados aos serviços: a nota sai com o bruto">
          + Impostos
        </dt>
        <dd className="flex items-center gap-1">
          {editavel && itens.retencaoPct > 0 && (
            <button
              type="button"
              className="text-[11px] text-muted-foreground hover:text-foreground"
              onClick={() =>
                onImpostos(
                  numeroDeCentavos(
                    centavosDeNumero(impostoPorDentro(conta.total, itens.retencaoPct)),
                  ),
                )
              }
            >
              {itens.retencaoPct.toLocaleString("pt-BR")}% da política
            </button>
          )}
          <CurrencyInput
            className="h-7 w-36"
            align="right"
            value={impostos}
            vazio="nulo"
            disabled={!editavel}
            onValueChange={onImpostos}
            title="Impostos somados aos serviços"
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
            disabled={calcularBloqueado}
            title={calcularBloqueado ? "Salve os itens antes de calcular" : undefined}
            onClick={onCalcular}
          >
            <Calculator className="mr-1.5 h-3.5 w-3.5" />{" "}
            {textoCalcular ?? "Calculadora de impostos"}
          </Button>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {calcularBloqueado
              ? "Salve os itens antes de calcular."
              : itens.calculoImpostos
                ? `Último cálculo em ${new Date(itens.calculoImpostos.em).toLocaleDateString("pt-BR")}: ${[
                    itens.calculoImpostos.tipoPessoa,
                    itens.calculoImpostos.regime,
                    itens.calculoImpostos.municipio,
                  ]
                    .filter(Boolean)
                    .join(" · ")}.`
                : "Impostos pelo CNPJ, regime e município do cliente, somados aos serviços (a Grou recebe os serviços inteiros)."}
          </p>
        </div>
      )}
      <div className="flex justify-between border-t pt-1">
        <dt className="text-muted-foreground">Valor bruto total (nota fiscal)</dt>
        <dd className="tabular-nums">{moedaComCentavos(conta.bruto)}</dd>
      </div>
      <div className="flex justify-between font-medium">
        <dt>Valor total líquido (serviços)</dt>
        <dd className="tabular-nums">{moedaComCentavos(conta.final)}</dd>
      </div>
      {rodape}
    </dl>
  );
}
