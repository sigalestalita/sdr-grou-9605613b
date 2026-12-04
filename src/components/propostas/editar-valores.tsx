import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Apresentacao, CampoDeValor } from "@/lib/propostas/render";
import { SlideComValores } from "@/components/propostas/slide-com-valores";
import { useMiniaturasDoAcervo } from "@/components/propostas/acervo-slides";

/**
 * Os slides de preço da apresentação, com cada valor editável no próprio
 * lugar. O que fica aqui é o que o cliente vê no link da proposta.
 */
export function EditarValoresDosSlides({
  apresentacao,
  ocupado,
  onSalvar,
  rotulo = "Salvar valores",
}: {
  apresentacao: Apresentacao;
  ocupado: boolean;
  onSalvar: (ap: Apresentacao) => void;
  rotulo?: string;
}) {
  const miniaturas = useMiniaturasDoAcervo();
  const [valores, setValores] = useState<Record<string, CampoDeValor[]>>(() =>
    structuredClone(apresentacao.valores ?? {}),
  );
  const indices = useMemo(
    () =>
      Object.keys(valores)
        .map(Number)
        .sort((a, b) => a - b),
    [valores],
  );
  const mudou = JSON.stringify(valores) !== JSON.stringify(apresentacao.valores ?? {});

  if (indices.length === 0)
    return (
      <p className="rounded-md bg-muted/60 px-3 py-2 text-[12.5px] text-muted-foreground">
        Nenhum slide com valores nesta apresentação.
      </p>
    );

  const editar = (slide: number, campo: number, texto: string) =>
    setValores((v) => ({
      ...v,
      [String(slide)]: v[String(slide)].map((c, k) => (k === campo ? { ...c, texto } : c)),
    }));

  return (
    <div className="space-y-3">
      <p className="text-[12px] text-muted-foreground">
        Clique no valor e escreva o desta proposta (ex.: “R$ 12.500,00”, “Sob consulta”). Vêm com o
        preço de tabela da apresentação.
      </p>
      <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
        {indices.map((i) => {
          const src = miniaturas.get(apresentacao.slides[i]) ?? apresentacao.slides[i];
          return (
            <div key={i} className="space-y-1">
              <p className="text-[11px] text-muted-foreground">Slide {i + 1}</p>
              <div className="relative aspect-video w-full overflow-hidden rounded-md border bg-muted">
                <SlideComValores
                  src={src}
                  alt={`Slide ${i + 1}`}
                  campos={valores[String(i)]}
                  onEditar={(k, t) => editar(i, k, t)}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          disabled={ocupado || !mudou}
          onClick={() => onSalvar({ ...apresentacao, valores })}
        >
          {ocupado ? "Salvando…" : rotulo}
        </Button>
      </div>
    </div>
  );
}
