import type React from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, X } from "lucide-react";
import { valoresDoCampo } from "@/lib/email-marketing.functions";
import type { Regras } from "@/lib/email-marketing/regras";
import { CAMPOS_SEGMENTO, OPERADORES } from "@/lib/email-marketing/campos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CondicoesPorCampo({
  valor,
  onChange,
}: {
  valor: Regras["condicoes"];
  onChange: (v: Regras["condicoes"]) => void;
}) {
  const muda = (i: number, patch: Partial<Regras["condicoes"][number]>) =>
    onChange(valor.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <div className="space-y-2">
      {valor.map((c, i) => (
        <LinhaCondicao
          key={i}
          c={c}
          muda={(p) => muda(i, p)}
          tirar={() => onChange(valor.filter((_, j) => j !== i))}
        />
      ))}
      {valor.length < 20 && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => onChange([...valor, { campo: "cargo", operador: "contem", valor: "" }])}
        >
          <Plus className="mr-1 h-3.5 w-3.5" /> Adicionar condição
        </Button>
      )}
    </div>
  );
}

export function LinhaCondicao({
  c,
  muda,
  tirar,
  seletor,
}: {
  c: Regras["condicoes"][number];
  muda: (p: Partial<Regras["condicoes"][number]>) => void;
  tirar: () => void;
  /** Troca o seletor de campo (o construtor de regras usa o dele, com as caixas). */
  seletor?: React.ReactNode;
}) {
  const valoresFn = useServerFn(valoresDoCampo);
  const def = CAMPOS_SEGMENTO.find((x) => x.id === c.campo);
  const op = OPERADORES.find((o) => o.id === c.operador);
  const { data: sugestoes } = useQuery({
    queryKey: ["email-mkt", "valores", c.campo],
    queryFn: () => valoresFn({ data: { campo: c.campo as never } }),
    staleTime: 10 * 60_000,
    enabled: !!op?.valor,
  });
  const lista = `valores-${c.campo}`;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border bg-background p-2">
      {seletor ?? (
        <select
          className="h-9 min-w-[180px] flex-1 rounded-md border bg-background px-2 text-[13px]"
          value={c.campo}
          onChange={(e) => muda({ campo: e.target.value as never, valor: "" })}
        >
          {(["Lead", "Contato", "Empresa"] as const).map((g) => (
            <optgroup key={g} label={g}>
              {CAMPOS_SEGMENTO.filter((x) => x.grupo === g).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.rotulo}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
      <select
        className="h-9 rounded-md border bg-background px-2 text-[13px]"
        value={c.operador}
        onChange={(e) => muda({ operador: e.target.value as never })}
      >
        {OPERADORES.filter((o) => !("numero" in o) || def?.numero).map((o) => (
          <option key={o.id} value={o.id}>
            {o.rotulo}
          </option>
        ))}
      </select>
      {op?.valor && (
        <>
          <Input
            list={lista}
            value={c.valor}
            onChange={(e) => muda({ valor: e.target.value })}
            placeholder={def?.numero ? "número" : "valor"}
            className="h-9 min-w-[160px] flex-1 text-[13px]"
            maxLength={200}
          />
          <datalist id={lista}>
            {(sugestoes ?? []).map((v) => (
              <option key={v.valor} value={v.valor}>
                {`${v.total.toLocaleString("pt-BR")} contatos`}
              </option>
            ))}
          </datalist>
        </>
      )}
      <Button
        variant="ghost"
        size="icon"
        type="button"
        onClick={tirar}
        className="text-muted-foreground hover:text-destructive"
        title="Tirar condição"
      >
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}
