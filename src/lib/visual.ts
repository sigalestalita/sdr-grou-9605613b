/*
 * Visual do Compass. O minimalista substitui o vidro: não é uma terceira
 * opção. O padrão é o clássico (sólido). Quem tinha "flutuante" gravado
 * cai no clássico — o vidro saiu e nada quebra.
 *
 * A escolha fica no navegador (localStorage), nunca no banco.
 * ?visual=novo liga e grava; ?visual=antigo desliga e grava.
 */

export type Visual = "classico" | "minimal";

/** Chave nova. Não reutiliza sidebar:style, que só conhecia vidro e clássico. */
export const CHAVE_VISUAL = "ui:visual";

/** Chave antiga da varinha. "flutuante" era o vidro; "classico", o sólido. */
export const CHAVE_VISUAL_LEGADA = "sidebar:style";

/** Sufixo na rota gravada em uso_eventos, só com o modo ligado. Sem tabela nova. */
export const MARCA_VISUAL_NOVO = "·novo";

const CORES_CRUAS =
  "amber|emerald|red|rose|orange|yellow|lime|green|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|slate|gray|zinc|neutral|stone";

/**
 * Badge com cor de status escrita na classe (bg-amber-500, text-emerald-700…).
 * Essas ficam como estão: trocar o fundo por CSS apagaria o texto branco.
 * O selo que só usa a variante do componente vira ponto + texto cinza.
 */
const RE_COR_CRUA = new RegExp(
  `(?:^|\\s)(?:[\\w:/.-]*:)?(?:bg|text|border)-(?:${CORES_CRUAS})(?:-|/|\\s|$)`,
);

export function temCorCrua(className: string | null | undefined): boolean {
  return RE_COR_CRUA.test(className ?? "");
}

export type TomDeSelo = "ambar" | "verde" | "alerta" | "info" | "outro";

const RE_AMBAR = /(?:^|\s)(?:[\w:/.-]*:)?(?:bg|text|border)-amber(?:-|\/|\s|$)/;
const RE_VERDE = /(?:^|\s)(?:[\w:/.-]*:)?(?:bg|text|border)-(?:emerald|green|lime)(?:-|\/|\s|$)/;
const RE_ALERTA = /(?:^|\s)(?:[\w:/.-]*:)?(?:bg|text|border)-(?:red|rose|orange)(?:-|\/|\s|$)/;
const RE_INFO = /(?:^|\s)(?:[\w:/.-]*:)?(?:bg|text|border)-(?:sky|blue|cyan|indigo)(?:-|\/|\s|$)/;

/**
 * Cor crua de status vira ponto no visual novo. O selo `destructive` (ação
 * de verdade, como nota com problema) não usa isto: o componente marca a
 * variante e o CSS deixa o vermelho preenchido.
 */
export function tomDoSelo(className: string | null | undefined): TomDeSelo | null {
  const classe = className ?? "";
  if (RE_AMBAR.test(classe)) return "ambar";
  if (RE_VERDE.test(classe)) return "verde";
  if (RE_ALERTA.test(classe)) return "alerta";
  if (RE_INFO.test(classe)) return "info";
  if (RE_COR_CRUA.test(classe)) return "outro";
  return null;
}

export function paramVisualDaBusca(search: string | null | undefined): string | null {
  if (!search) return null;
  const q = search.startsWith("?") ? search.slice(1) : search;
  const valor = new URLSearchParams(q).get("visual");
  return valor?.trim() ? valor.trim() : null;
}

/** "novo" liga; "antigo" (e sinônimos) desliga. Qualquer outra coisa é ignorada. */
export function visualDoParam(param: string | null | undefined): Visual | null {
  const v = (param ?? "").trim().toLowerCase();
  if (v === "novo" || v === "minimal" || v === "minimalista") return "minimal";
  if (v === "antigo" || v === "classico" || v === "clássico" || v === "classic") return "classico";
  return null;
}

function visualDaChave(valor: string | null | undefined): Visual | null {
  return visualDoParam(valor);
}

/**
 * URL vence o que está gravado. Sem URL, vale ui:visual. Sem isso, a chave
 * antiga: "classico" continua clássico e "flutuante"/vidro/lixo caem no
 * clássico. Vazio também é clássico — o vidro era o padrão do código, e o
 * padrão agora é o visual sólido que já existia na varinha.
 */
export function resolverVisual(opts: {
  param?: string | null;
  salvo?: string | null;
  legado?: string | null;
}): Visual {
  const daUrl = visualDoParam(opts.param);
  if (daUrl) return daUrl;
  const salvo = visualDaChave(opts.salvo);
  if (salvo) return salvo;
  const legado = (opts.legado ?? "").trim().toLowerCase();
  if (legado === "classico" || legado === "clássico" || legado === "classic") return "classico";
  return "classico";
}

export function lerVisualNoNavegador(search: string): Visual {
  let salvo: string | null = null;
  let legado: string | null = null;
  if (typeof window !== "undefined") {
    try {
      salvo = window.localStorage.getItem(CHAVE_VISUAL);
      legado = window.localStorage.getItem(CHAVE_VISUAL_LEGADA);
    } catch {
      salvo = null;
      legado = null;
    }
  }
  return resolverVisual({ param: paramVisualDaBusca(search), salvo, legado });
}

export function gravarVisual(visual: Visual) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHAVE_VISUAL, visual);
  } catch {
    /* navegador sem storage: vale até recarregar */
  }
}

/** Nunca grava "glass". Quem tinha o vidro já entrou como clássico. */
export function aplicarVisual(visual: Visual) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.ui = visual === "minimal" ? "minimal" : "classic";
}

/** Marca a rota só no modo novo, para comparar em /uso. O nome da tela ignora a marca. */
export function rotaComVisual(rota: string, visual: Visual): string {
  const semMarca = rota.replace(/·novo$/u, "");
  if (visual !== "minimal") return semMarca;
  return `${semMarca}${MARCA_VISUAL_NOVO}`;
}
