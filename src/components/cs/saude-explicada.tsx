import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ChevronDown, CircleDashed, MinusCircle } from "lucide-react";
import { composicaoDaSaude } from "@/lib/cs-saude.functions";

/**
 * "Como a nota é calculada": critérios do Health Score do cliente, com o que
 * ele já pontua e o que falta. Fica recolhido; abre ao clicar.
 */
export function SaudeExplicada({ clientUid }: { clientUid: string }) {
  const [aberto, setAberto] = useState(false);
  const fn = useServerFn(composicaoDaSaude);
  const q = useQuery({
    queryKey: ["cs-saude-composicao", clientUid],
    queryFn: () => fn({ data: { clientUid } }),
    enabled: aberto,
    staleTime: 60_000,
  });
  return (
    <div className="mt-3 border-t border-border pt-2">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        className="flex w-full items-center justify-between text-xs font-medium text-primary hover:underline"
      >
        Como a nota é calculada
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${aberto ? "rotate-180" : ""}`} />
      </button>
      {aberto && (
        <div className="mt-2 space-y-2">
          {q.isLoading ? (
            <p className="text-xs text-muted-foreground">Calculando...</p>
          ) : !q.data ? (
            <p className="text-xs text-muted-foreground">Consultoria fica fora da nota de saúde.</p>
          ) : (
            <>
              {q.data.criterios.map((c) => (
                <div key={c.chave} className="text-xs">
                  <div className="flex items-start gap-1.5">
                    {!c.seAplica ? (
                      <MinusCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    ) : c.completo ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <CircleDashed className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-medium">{c.rotulo}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {c.seAplica ? `${c.pontos}/${c.maximo}` : "—"}
                        </span>
                      </div>
                      <p className="text-muted-foreground">{c.situacao}</p>
                      {c.comoPontuar && c.seAplica && (
                        <p className="text-amber-700 dark:text-amber-400">
                          Para pontuar: {c.comoPontuar}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              <p className="text-[11px] text-muted-foreground">
                Nota = pontos feitos ÷ {q.data.totalAplicavel} pontos possíveis × 100 ={" "}
                <strong>{q.data.score}</strong>. Mede engajamento, não resultado, e leva algumas
                semanas para se consolidar. Pesos em Configurações CS.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
