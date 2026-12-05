import { useState, type ReactNode } from "react";

/**
 * Campos vazios de uma ficha editável na hora. Os preenchidos ficam na tela;
 * os vazios viram um "+ adicionar campo" discreto, para a pessoa incluir
 * sem a linha "—" ocupar o cartão.
 */
export function AdicionarCampos({
  campos,
}: {
  campos: Array<{ id: string; rotulo: string; vazio: boolean; children: ReactNode }>;
}) {
  const [abertos, setAbertos] = useState<string[]>([]);
  const faltam = campos.filter((c) => c.vazio && !abertos.includes(c.id));
  return (
    <>
      {campos
        .filter((c) => !c.vazio || abertos.includes(c.id))
        .map((c) => (
          <div key={c.id}>{c.children}</div>
        ))}
      {faltam.length > 0 && (
        <details className="text-[12px]">
          <summary className="cursor-pointer list-none text-muted-foreground hover:text-foreground">
            + adicionar campo
          </summary>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {faltam.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setAbertos((a) => (a.includes(c.id) ? a : [...a, c.id]))}
                className="rounded-full border border-dashed px-2 py-0.5 text-[11px] text-muted-foreground hover:border-primary/50 hover:text-foreground"
              >
                {c.rotulo}
              </button>
            ))}
          </div>
        </details>
      )}
    </>
  );
}
