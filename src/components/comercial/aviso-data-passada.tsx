import { AlertTriangle } from "lucide-react";
import { dataBr, dataPassada, hojeLocal } from "@/lib/comercial/data-passada";

/**
 * Aviso embaixo do campo de data do próximo passo quando a data já passou,
 * com um clique para usar o mesmo dia no ano seguinte.
 */
export function AvisoDataPassada({
  valor,
  onCorrigir,
}: {
  valor: string;
  onCorrigir: (novo: string) => void;
}) {
  const r = dataPassada(valor, hojeLocal());
  if (!r.passou) return null;
  return (
    <p
      role="alert"
      className="flex flex-wrap items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400"
    >
      <AlertTriangle className="h-3 w-3" />
      Essa data já passou ({dataBr(valor)}).
      {r.sugestao && (
        <button
          type="button"
          className="font-medium underline"
          onClick={() => onCorrigir(r.sugestao as string)}
        >
          Quis dizer {dataBr(r.sugestao)}?
        </button>
      )}
    </p>
  );
}
