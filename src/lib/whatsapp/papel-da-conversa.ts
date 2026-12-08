/*
 * Papel da conversa: com quem a pessoa está falando, do ponto de vista do
 * trabalho dela.
 *
 * Quem acumula papéis (SDR de consultorias, executiva e CS no mesmo número)
 * vê tudo misturado na caixa. O papel separa: negócio aberto é conversa de
 * executivo (Prospect), cliente ativo é CS, lead sem negócio é SDR. O que
 * sobra é gente do time (Interno) ou ninguém que o Compass conheça.
 *
 * A ordem importa: cliente com negócio aberto é Prospect, porque é a venda
 * que está em jogo naquela conversa. Quem discorda marca à mão, e a marca
 * manual sempre vence ("Pessoal" só existe à mão).
 *
 * Sem React e sem banco: o servidor junta os fatos, aqui só se decide.
 */

export type PapelManual = "lead" | "prospect" | "cs" | "interno" | "pessoal";
export type Papel = PapelManual | "sem_vinculo";

export const PAPEIS_MANUAIS: PapelManual[] = ["prospect", "cs", "lead", "interno", "pessoal"];

/** Ordem dos filtros na tela. */
export const ORDEM_DOS_PAPEIS: Papel[] = [
  "prospect",
  "cs",
  "lead",
  "interno",
  "pessoal",
  "sem_vinculo",
];

export const ROTULO_DO_PAPEL: Record<Papel, string> = {
  prospect: "Prospect",
  cs: "Cliente",
  lead: "Lead",
  interno: "Interno",
  pessoal: "Pessoal",
  sem_vinculo: "Sem vínculo",
};

export const EXPLICACAO_DO_PAPEL: Record<Papel, string> = {
  prospect: "Tem negócio aberto num funil comercial (empresa ou contato).",
  cs: "Cliente ativo no CS (ficha do cliente, contato do CS ou empresa com ficha ativa).",
  lead: "Lead ou empresa conhecida, sem negócio aberto e sem ficha de cliente.",
  interno: "Número do próprio time.",
  pessoal: "Marcada à mão como pessoal: fica fora dos filtros de trabalho.",
  sem_vinculo: "O Compass não conhece este número.",
};

/** Classes do selo (borda e texto), legíveis no tema claro e no escuro. */
export const COR_DO_PAPEL: Record<Papel, string> = {
  prospect: "border-emerald-500/40 text-emerald-600 dark:text-emerald-300",
  cs: "border-sky-500/40 text-sky-600 dark:text-sky-300",
  lead: "border-amber-500/40 text-amber-600 dark:text-amber-300",
  interno: "border-violet-500/40 text-violet-600 dark:text-violet-300",
  pessoal: "border-muted-foreground/40 text-muted-foreground",
  sem_vinculo: "border-muted-foreground/30 text-muted-foreground",
};

export function papelManualValido(v: unknown): v is PapelManual {
  return typeof v === "string" && (PAPEIS_MANUAIS as string[]).includes(v);
}

export type FatosDaConversa = {
  manual?: string | null;
  negocioAberto: boolean;
  cliente: boolean;
  /** Lead ligado, lead com o mesmo número ou empresa conhecida. */
  conhecido: boolean;
  interno: boolean;
};

export function decidirPapel(f: FatosDaConversa): Papel {
  if (papelManualValido(f.manual)) return f.manual;
  if (f.interno) return "interno";
  if (f.negocioAberto) return "prospect";
  if (f.cliente) return "cs";
  if (f.conhecido) return "lead";
  return "sem_vinculo";
}

export function contarPorPapel(lista: Array<{ papel?: Papel | null }>): Record<Papel, number> {
  const z = Object.fromEntries(ORDEM_DOS_PAPEIS.map((p) => [p, 0])) as Record<Papel, number>;
  for (const c of lista) z[c.papel ?? "sem_vinculo"] += 1;
  return z;
}

/**
 * Filtro da caixa. "trabalho" (o padrão) esconde só o que foi marcado como
 * pessoal, para a caixa não encher de conversa que não é de trabalho.
 */
export type FiltroDePapel = "trabalho" | "todas" | Papel;

export function passaNoFiltroDePapel(
  papel: Papel | null | undefined,
  filtro: FiltroDePapel,
): boolean {
  const p = papel ?? "sem_vinculo";
  if (filtro === "todas") return true;
  if (filtro === "trabalho") return p !== "pessoal";
  return p === filtro;
}
