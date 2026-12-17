import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Apresentacao, CampoDeValor } from "@/lib/propostas/render";
import { SlideComValores } from "@/components/propostas/slide-com-valores";
import { useMiniaturasDoAcervo } from "@/components/propostas/acervo-slides";
import { tabelaDoSlide, type RecorteDoSlide } from "@/lib/propostas/recorte-slide";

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
  const [recortes, setRecortes] = useState<Record<string, RecorteDoSlide>>(() =>
    structuredClone(apresentacao.recortes ?? {}),
  );
  const indices = useMemo(
    () =>
      Object.keys(valores)
        .map(Number)
        .sort((a, b) => a - b),
    [valores],
  );
  const mudou =
    JSON.stringify(valores) !== JSON.stringify(apresentacao.valores ?? {}) ||
    JSON.stringify(recortes) !== JSON.stringify(apresentacao.recortes ?? {});
  const alternar = (slide: number, tipo: "linhas" | "colunas", indice: number) =>
    setRecortes((r) => {
      const atual = r[String(slide)] ?? { linhas: [], colunas: [] };
      const lista = atual[tipo].includes(indice)
        ? atual[tipo].filter((x) => x !== indice)
        : [...atual[tipo], indice].sort((a, b) => a - b);
      const novo = { ...atual, [tipo]: lista };
      const resto = { ...r };
      if (novo.linhas.length === 0 && novo.colunas.length === 0) delete resto[String(slide)];
      else resto[String(slide)] = novo;
      return resto;
    });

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
                  recorte={recortes[String(i)]}
                  onEditar={(k, t) => editar(i, k, t)}
                />
              </div>
              <RecorteDaTabela
                campos={valores[String(i)]}
                recorte={recortes[String(i)]}
                onAlternar={(tipo, k) => alternar(i, tipo, k)}
              />
            </div>
          );
        })}
      </div>
      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          disabled={ocupado || !mudou}
          onClick={() => {
            const { recortes: _antes, ...resto } = apresentacao;
            onSalvar(
              Object.keys(recortes).length
                ? { ...resto, valores, recortes }
                : { ...resto, valores },
            );
          }}
        >
          {ocupado ? "Salvando…" : rotulo}
        </Button>
      </div>
    </div>
  );
}

/**
 * Linhas e colunas da tabela do slide de preço que vão para a proposta
 * (ex.: só as licenças de 30, 50 e 100, sem o parcelamento). Clicar esconde ou
 * mostra; o slide acima já aparece como o cliente vai ver.
 */
function RecorteDaTabela({
  campos,
  recorte,
  onAlternar,
}: {
  campos: CampoDeValor[] | undefined;
  recorte: RecorteDoSlide | undefined;
  onAlternar: (tipo: "linhas" | "colunas", indice: number) => void;
}) {
  const tabela = useMemo(() => tabelaDoSlide(campos), [campos]);
  if (!tabela) return null;
  const linhasFora = new Set(recorte?.linhas ?? []);
  const colunasFora = new Set(recorte?.colunas ?? []);
  const ultimaLinha = tabela.linhas.length - linhasFora.size <= 1;
  const chip = (fora: boolean) =>
    `rounded-full border px-2 py-0.5 text-[11px] ${
      fora
        ? "border-dashed text-muted-foreground line-through"
        : "border-primary/40 bg-primary/5 text-foreground"
    }`;
  let numValor = 0;
  return (
    <div className="space-y-1.5 rounded-md border bg-muted/30 px-2.5 py-2">
      <p className="text-[11px] text-muted-foreground">
        Linhas da tabela (clique para tirar ou voltar):
      </p>
      <div className="flex flex-wrap gap-1">
        {tabela.linhas.map((l, k) => (
          <button
            key={k}
            type="button"
            className={chip(linhasFora.has(k))}
            disabled={!linhasFora.has(k) && ultimaLinha}
            onClick={() => onAlternar("linhas", k)}
            title={linhasFora.has(k) ? "Volta para a proposta" : "Tira da proposta"}
          >
            {k + 1}ª · {l.exemplo ?? "—"}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">Colunas:</p>
      <div className="flex flex-wrap gap-1">
        {tabela.colunas.map((c, k) => {
          if (c.comValor) numValor += 1;
          const rotulo = c.comValor
            ? `Valores ${numValor} (${c.exemplo ?? "—"})`
            : `Coluna sem valor entre ${numValor} e ${numValor + 1} (ex.: parcelamento)`;
          return (
            <button
              key={k}
              type="button"
              className={chip(colunasFora.has(k))}
              onClick={() => onAlternar("colunas", k)}
              title={colunasFora.has(k) ? "Volta para a proposta" : "Tira da proposta"}
            >
              {rotulo}
            </button>
          );
        })}
      </div>
    </div>
  );
}
