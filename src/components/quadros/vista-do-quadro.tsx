import { useEffect, useState, type ComponentType, type MouseEvent, type ReactNode } from "react";
import { Columns3, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ordenarLinhas, type Direcao } from "./ordenar";

export type VistaDoQuadro = "kanban" | "lista";

/** A escolha fica neste navegador, uma por quadro. O padrão é o Kanban. */
export function useVistaDoQuadro(
  quadro: string,
  padrao: VistaDoQuadro = "kanban",
): [VistaDoQuadro, (vista: VistaDoQuadro) => void] {
  const chave = `compass:vista-quadro:${quadro}`;
  const [vista, setVista] = useState<VistaDoQuadro>(padrao);
  useEffect(() => {
    try {
      const salvo = window.localStorage.getItem(chave);
      if (salvo === "lista" || salvo === "kanban") setVista(salvo);
    } catch {
      /* sem storage */
    }
  }, [chave]);
  const escolher = (proxima: VistaDoQuadro) => {
    setVista(proxima);
    try {
      window.localStorage.setItem(chave, proxima);
    } catch {
      /* sem storage */
    }
  };
  return [vista, escolher];
}

export function AlternarVistaDoQuadro({
  valor,
  onChange,
  rotuloKanban = "Kanban",
  iconeKanban: IconeKanban = Columns3,
  ariaLabel = "Formato do quadro",
}: {
  valor: VistaDoQuadro;
  onChange: (vista: VistaDoQuadro) => void;
  /** Telas de cartões (não Kanban) trocam o rótulo. O valor gravado continua "kanban". */
  rotuloKanban?: string;
  iconeKanban?: ComponentType<{ className?: string }>;
  ariaLabel?: string;
}) {
  return (
    <div className="inline-flex rounded-md border p-0.5" role="group" aria-label={ariaLabel}>
      <Button
        type="button"
        size="sm"
        variant={valor === "kanban" ? "secondary" : "ghost"}
        className="h-7 px-2 text-xs"
        onClick={() => onChange("kanban")}
      >
        <IconeKanban className="mr-1 h-3.5 w-3.5" /> {rotuloKanban}
      </Button>
      <Button
        type="button"
        size="sm"
        variant={valor === "lista" ? "secondary" : "ghost"}
        className="h-7 px-2 text-xs"
        onClick={() => onChange("lista")}
      >
        <List className="mr-1 h-3.5 w-3.5" /> Lista
      </Button>
    </div>
  );
}

export type ColunaDaLista<T> = {
  id: string;
  titulo: string;
  valor: (row: T) => string | number | null;
  render?: (row: T) => ReactNode;
};

export function TabelaDoQuadro<T extends { id: string }>({
  linhas,
  colunas,
  onAbrir,
  vazio = "Nada neste filtro.",
  selecao,
  className,
}: {
  linhas: T[];
  colunas: ColunaDaLista<T>[];
  onAbrir?: (row: T, evento?: MouseEvent<HTMLTableRowElement>) => void;
  vazio?: string;
  /** Marca linhas para uma ação da tela (mesclar, por exemplo). O clique na caixa não abre o registro. */
  selecao?: { marcados: ReadonlySet<string>; onToggle: (row: T) => void };
  /** Substitui a margem do quadro quando a tabela fica dentro de uma página já com padding. */
  className?: string;
}) {
  const [ordem, setOrdem] = useState<{ id: string; dir: Direcao } | null>(null);
  const coluna = colunas.find((c) => c.id === ordem?.id);
  const ordenadas = coluna && ordem ? ordenarLinhas(linhas, coluna.valor, ordem.dir) : linhas;
  const ordenar = (id: string) =>
    setOrdem((atual) =>
      atual?.id === id ? { id, dir: atual.dir === "asc" ? "desc" : "asc" } : { id, dir: "asc" },
    );

  if (linhas.length === 0) {
    return <p className="p-6 text-[13px] text-muted-foreground">{vazio}</p>;
  }

  return (
    <div className={className ?? "surface-panel mx-4 mb-4 overflow-auto"}>
      <table data-slot="table" className="data-table">
        <thead>
          <tr>
            {selecao && <th className="w-8" />}
            {colunas.map((c) => (
              <th key={c.id}>
                <button type="button" className="font-semibold" onClick={() => ordenar(c.id)}>
                  {c.titulo}
                  {ordem?.id === c.id ? (ordem.dir === "asc" ? " ↑" : " ↓") : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ordenadas.map((row) => (
            <tr
              key={row.id}
              className={onAbrir ? "cursor-pointer" : undefined}
              onClick={onAbrir ? (e) => onAbrir(row, e) : undefined}
            >
              {selecao && (
                <td onClick={(e) => e.stopPropagation()} onAuxClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    aria-label="Selecionar"
                    checked={selecao.marcados.has(row.id)}
                    onChange={() => selecao.onToggle(row)}
                  />
                </td>
              )}
              {colunas.map((c) => (
                <td key={c.id}>{c.render ? c.render(row) : (c.valor(row) ?? "—")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
