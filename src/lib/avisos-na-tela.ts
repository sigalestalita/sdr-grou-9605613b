import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

/*
 * Avisos que aparecem na tela (resposta no WhatsApp, follow-up do CS).
 *
 * O time reclamou dos balões (16/12/2026): vinham empilhados no canto de
 * cima, cobriam os botões da página por 15 a 20 segundos e tocavam som a
 * cada mensagem. Agora:
 *  - um balão só por assunto, que se atualiza em vez de empilhar;
 *  - pequeno, embaixo no centro, some em poucos segundos;
 *  - o som toca no máximo uma vez a cada 30 segundos;
 *  - cada pessoa pode desligar o balão e o som no sino (fica só o número).
 * As preferências ficam neste navegador.
 */

export const PREF = {
  /** Balão na tela. */
  tela: "avisos:tela",
  /** Som de resposta no WhatsApp. */
  somWhatsapp: "inbox:sound",
  /** Som de follow-up do CS. */
  somCs: "cs-fup:sound",
} as const;
export type ChaveDePreferencia = (typeof PREF)[keyof typeof PREF];

const EVENTO = "avisos:preferencia";

/** Ligada por padrão; só "0" desliga. */
export function prefLigada(chave: ChaveDePreferencia): boolean {
  try {
    return window.localStorage.getItem(chave) !== "0";
  } catch {
    return true;
  }
}

export function gravarPref(chave: ChaveDePreferencia, ligada: boolean) {
  try {
    window.localStorage.setItem(chave, ligada ? "1" : "0");
  } catch {
    /* sem armazenamento: vale só nesta página */
  }
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: chave }));
}

/** Preferência que acompanha a troca feita em qualquer lugar da página. */
export function usePref(chave: ChaveDePreferencia): [boolean, (ligada: boolean) => void] {
  const [ligada, setLigada] = useState(true);
  useEffect(() => {
    const ler = () => setLigada(prefLigada(chave));
    ler();
    window.addEventListener(EVENTO, ler);
    window.addEventListener("storage", ler);
    return () => {
      window.removeEventListener(EVENTO, ler);
      window.removeEventListener("storage", ler);
    };
  }, [chave]);
  const mudar = useCallback((v: boolean) => gravarPref(chave, v), [chave]);
  return [ligada, mudar];
}

/** Título e texto de um balão só para uma ou várias novidades. */
export function resumoDosAvisos(
  itens: Array<{ nome: string; detalhe?: string | null }>,
  texto: { um: (nome: string) => string; varios: (n: number) => string },
): { titulo: string; descricao: string | undefined } {
  if (itens.length === 1) {
    return { titulo: texto.um(itens[0].nome), descricao: itens[0].detalhe ?? undefined };
  }
  const nomes = itens.slice(0, 3).map((i) => i.nome);
  const resto = itens.length - nomes.length;
  return {
    titulo: texto.varios(itens.length),
    descricao: nomes.join(", ") + (resto > 0 ? ` e mais ${resto}` : ""),
  };
}

const ultimoSom = new Map<string, number>();
/** Verdadeiro no máximo uma vez a cada `intervaloMs` por tipo de som. */
export function podeTocar(tipo: string, agora = Date.now(), intervaloMs = 30000): boolean {
  if (agora - (ultimoSom.get(tipo) ?? 0) < intervaloMs) return false;
  ultimoSom.set(tipo, agora);
  return true;
}

type Botao = { label: string; onClick: () => void };

/**
 * Balão discreto: um por `id` (o novo substitui o anterior), embaixo no
 * centro no computador, 6 segundos. Não mostra nada se a pessoa desligou.
 */
export function avisarNaTela(
  id: string,
  titulo: string,
  opcoes: { descricao?: string; acao?: Botao; cancelar?: Botao } = {},
) {
  if (!prefLigada(PREF.tela)) return;
  const noComputador = typeof window !== "undefined" && window.innerWidth >= 768;
  toast(titulo, {
    id,
    description: opcoes.descricao,
    duration: 6000,
    ...(noComputador ? { position: "bottom-center" as const } : {}),
    ...(opcoes.acao ? { action: opcoes.acao } : {}),
    ...(opcoes.cancelar ? { cancel: opcoes.cancelar } : {}),
  });
}
