import { isValidElement, type ReactNode } from "react";

/*
 * Campo vazio na ficha: null, string em branco ou o travessão que a tela usa
 * no lugar de "não tem". Zero e "Não" continuam sendo valor — some só o que
 * não informa nada.
 */

const TRACOS = new Set(["—", "–", "-", "−"]);

export function valorVazio(v: unknown): boolean {
  if (v == null) return true;
  if (typeof v === "number") return Number.isNaN(v);
  if (typeof v === "boolean") return false;
  if (typeof v === "string") {
    const s = v.trim();
    return s === "" || TRACOS.has(s);
  }
  return false;
}

/** Texto dos filhos, ou null quando há um elemento (link, input, select). */
function textoPlano(children: ReactNode): string | null {
  if (children == null || typeof children === "boolean") return "";
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) {
    let out = "";
    for (const c of children) {
      const t = textoPlano(c);
      if (t === null) return null;
      out += t;
    }
    return out;
  }
  if (isValidElement(children)) return null;
  return null;
}

/**
 * A linha pode sumir: o conteúdo é só travessão, vazio, ou travessões separados
 * por "·". Um link ou um campo editável (elemento) nunca é vazio.
 */
export function conteudoVazio(children: ReactNode): boolean {
  const texto = textoPlano(children);
  if (texto === null) return false;
  const semTraco = texto
    .replace(/[·•|]/g, " ")
    .replace(/[—–−-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return semTraco === "";
}
