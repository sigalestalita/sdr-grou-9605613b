import { useEffect, useState } from "react";
import type { OpcaoDoFiltro } from "@/components/crm/multi-select-pessoas";

/**
 * Guarda as opções que já apareceram. Serve para telas em que o servidor só
 * devolve as pessoas do recorte atual: escolhida uma, as outras não sumiam
 * da lista e dava para marcar mais de uma.
 */
export function useOpcoesAcumuladas(atuais: readonly OpcaoDoFiltro[] | undefined) {
  const [vistas, setVistas] = useState<OpcaoDoFiltro[]>([]);
  useEffect(() => {
    if (!atuais?.length) return;
    setVistas((v) => {
      const ids = new Set(v.map((o) => o.id));
      const novas = atuais.filter((o) => !ids.has(o.id));
      if (novas.length === 0) return v;
      return [...v, ...novas].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    });
  }, [atuais]);
  return vistas;
}
