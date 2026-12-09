import { useState } from "react";
import type React from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Plus, X } from "lucide-react";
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
  duplicar,
  seletor,
}: {
  c: Regras["condicoes"][number];
  muda: (p: Partial<Regras["condicoes"][number]>) => void;
  tirar: () => void;
  /** Copia a regra logo abaixo (para trocar só o valor). */
  duplicar?: () => void;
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
      {op?.valor &&
        (def?.numero ? (
          <Input
            value={c.valor}
            onChange={(e) => muda({ valor: e.target.value })}
            placeholder="número"
            className="h-9 min-w-[120px] flex-1 text-[13px]"
            maxLength={40}
          />
        ) : (
          <ValoresMultiplos
            valor={c.valor}
            onChange={(v) => muda({ valor: v })}
            sugestoes={sugestoes ?? []}
            lista={lista}
            nenhum={c.operador === "diferente" || c.operador === "nao_contem"}
          />
        ))}
      {duplicar && (
        <Button
          variant="ghost"
          size="icon"
          type="button"
          onClick={duplicar}
          className="text-muted-foreground hover:text-foreground"
          title="Duplicar regra"
        >
          <Copy className="h-4 w-4" />
        </Button>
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

/** Separador dos vários valores de uma condição (o banco entende: ver email_condicao_ok). */
export const SEPARADOR_VALORES = "||";
const separar = (v: string) =>
  v
    .split(SEPARADOR_VALORES)
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * Um ou vários valores: Enter (ou escolher uma sugestão) põe o valor como
 * etiqueta e libera o campo para o próximo. Bate em qualquer um deles
 * (ou em nenhum, para "não é" / "não contém").
 */
function ValoresMultiplos({
  valor,
  onChange,
  sugestoes,
  lista,
  nenhum,
}: {
  valor: string;
  onChange: (v: string) => void;
  sugestoes: Array<{ valor: string; total: number }>;
  lista: string;
  nenhum: boolean;
}) {
  const [texto, setTexto] = useState("");
  const valores = separar(valor);
  const grava = (vs: string[]) => onChange([...new Set(vs)].join(SEPARADOR_VALORES));
  const somar = (v: string) => {
    const t = v.trim();
    if (t) grava([...valores, t]);
    setTexto("");
  };
  return (
    <div className="flex min-h-9 min-w-[200px] flex-1 flex-wrap items-center gap-1 rounded-md border bg-background px-1.5 py-1">
      {valores.map((v, i) => (
        <span
          key={v}
          className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[12px]"
        >
          {i > 0 && (
            <span className="text-[10px] uppercase text-muted-foreground">
              {nenhum ? "nem" : "ou"}
            </span>
          )}
          {v}
          <button
            type="button"
            className="text-muted-foreground hover:text-destructive"
            onClick={() => grava(valores.filter((x) => x !== v))}
            title="Tirar"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      <input
        list={lista}
        value={texto}
        onChange={(e) => {
          const v = e.target.value;
          // Escolher uma sugestão da lista já vira etiqueta. Digitar não: quem
          // digita "Consultor" pode estar a caminho de "Consultor independente".
          const tipo = (e.nativeEvent as InputEvent).inputType;
          const escolheu = !tipo || tipo === "insertReplacementText";
          if (escolheu && sugestoes.some((x) => x.valor === v)) somar(v);
          else setTexto(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            somar(texto);
          } else if (e.key === "Backspace" && !texto && valores.length) {
            grava(valores.slice(0, -1));
          }
        }}
        onBlur={() => texto.trim() && somar(texto)}
        placeholder={valores.length ? "+ outro valor" : "valor (Enter soma outro)"}
        className="h-7 min-w-[120px] flex-1 bg-transparent px-1 text-[13px] outline-none"
        maxLength={200}
      />
      <datalist id={lista}>
        {sugestoes
          .filter((x) => !valores.includes(x.valor))
          .map((x) => (
            <option key={x.valor} value={x.valor}>
              {`${x.total.toLocaleString("pt-BR")} contatos`}
            </option>
          ))}
      </datalist>
    </div>
  );
}
