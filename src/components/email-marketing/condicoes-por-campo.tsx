import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, X } from "lucide-react";
import { valoresDoCampo } from "@/lib/email-marketing.functions";
import { gruposDasRegras, regrasComGrupos, type Regras } from "@/lib/email-marketing/regras";
import { CAMPOS_SEGMENTO, OPERADORES } from "@/lib/email-marketing/campos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Condições em grupos ligados por OU (como no RD): dentro do grupo todas
 * precisam valer; entre grupos, basta um.
 */
export function GruposDeCondicoes({
  regras,
  onChange,
}: {
  regras: Pick<Regras, "condicoes" | "grupos">;
  onChange: (v: Pick<Regras, "condicoes" | "grupos">) => void;
}) {
  // Grupo recém-criado ainda vazio fica só na tela até ganhar a 1ª condição.
  const [rascunho, setRascunho] = useState<number>(0);
  const salvos = gruposDasRegras(regras);
  const grupos = [...salvos, ...Array.from({ length: rascunho }, () => [])];
  const grava = (novos: Regras["condicoes"][]) => {
    const vazios = novos.length - novos.filter((g) => g.length > 0).length;
    const ultimoVazio = novos.length > 1 && novos[novos.length - 1].length === 0;
    setRascunho(ultimoVazio ? Math.min(vazios, 1) : 0);
    onChange(regrasComGrupos(novos));
  };
  const varios = grupos.length > 1;
  return (
    <div className="space-y-2">
      {grupos.map((g, i) => (
        <div key={i}>
          {i > 0 && (
            <div className="my-2 flex items-center gap-2">
              <div className="h-px flex-1 bg-border" />
              <span className="rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
                OU
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>
          )}
          <div className={varios ? "space-y-2 rounded-md border border-dashed p-2" : ""}>
            {varios && (
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-medium text-muted-foreground">
                  Grupo {i + 1} · todas as condições do grupo precisam valer
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  className="h-7 text-[11px] text-muted-foreground hover:text-destructive"
                  onClick={() => grava(grupos.filter((_, j) => j !== i))}
                >
                  Tirar grupo
                </Button>
              </div>
            )}
            <CondicoesPorCampo
              valor={g}
              onChange={(v) => grava(grupos.map((x, j) => (j === i ? v : x)))}
            />
          </div>
        </div>
      ))}
      {grupos.length < 10 && grupos[grupos.length - 1].length > 0 && (
        <Button
          size="sm"
          variant="ghost"
          type="button"
          className="text-primary"
          onClick={() => setRascunho((n) => n + 1)}
        >
          <Plus className="mr-1 h-3.5 w-3.5" /> Adicionar grupo (OU)
        </Button>
      )}
    </div>
  );
}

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

function LinhaCondicao({
  c,
  muda,
  tirar,
}: {
  c: Regras["condicoes"][number];
  muda: (p: Partial<Regras["condicoes"][number]>) => void;
  tirar: () => void;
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
    <div className="flex flex-wrap items-center gap-2 rounded-md border p-2">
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
