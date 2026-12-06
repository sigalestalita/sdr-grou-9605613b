import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  aplicarVisual,
  gravarVisual,
  lerVisualNoNavegador,
  paramVisualDaBusca,
  type Visual,
  visualDoParam,
} from "@/lib/visual";

/**
 * Liga o visual minimalista neste navegador. O primeiro quadro é sempre o
 * clássico (o mesmo no servidor e no cliente); o efeito de layout aplica o
 * que está gravado antes de pintar, para não piscar o vidro que saiu.
 */
export function useVisual(searchStr: string): {
  visual: Visual;
  setVisual: (next: Visual) => void;
  pronto: boolean;
} {
  const [visual, setVisualState] = useState<Visual>("classico");
  const [pronto, setPronto] = useState(false);
  const paramVisto = useRef<string | undefined>(undefined);

  const adotar = useCallback((next: Visual) => {
    setVisualState(next);
    setPronto(true);
    aplicarVisual(next);
    gravarVisual(next);
  }, []);

  useLayoutEffect(() => {
    return () => {
      delete document.documentElement.dataset.ui;
    };
  }, []);

  useLayoutEffect(() => {
    const bruto = paramVisualDaBusca(searchStr) ?? "";
    const daUrl = visualDoParam(bruto);
    if (daUrl) {
      if (paramVisto.current !== bruto) {
        paramVisto.current = bruto;
        adotar(daUrl);
      }
      return;
    }
    if (paramVisto.current === undefined) {
      paramVisto.current = "";
      adotar(lerVisualNoNavegador(searchStr));
    }
  }, [adotar, searchStr]);

  const setVisual = (next: Visual) => {
    // O clique vale mais que um ?visual= que ainda está na barra. Sem isto,
    // a próxima navegação que repetisse o parâmetro desfazia a escolha.
    paramVisto.current = paramVisualDaBusca(searchStr) ?? "";
    adotar(next);
  };

  return { visual, setVisual, pronto };
}

/** Lê o modo já aplicado no <html>, para uma tela reagir sem gravar de novo. */
export function useVisualLigado(): boolean {
  const [ligado, setLigado] = useState(false);
  useEffect(() => {
    const ler = () => setLigado(document.documentElement.dataset.ui === "minimal");
    ler();
    const obs = new MutationObserver(ler);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-ui"] });
    return () => obs.disconnect();
  }, []);
  return ligado;
}
