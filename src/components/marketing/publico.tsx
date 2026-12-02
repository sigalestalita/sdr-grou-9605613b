import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { opcoesDeSegmentacao, previaSegmento } from "@/lib/email-marketing.functions";
import { RegrasSchema, type Regras } from "@/lib/email-marketing/regras";
import { CondicoesPorCampo } from "@/components/email-marketing/condicoes-por-campo";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Campo, SELECT } from "./campos";
export function RegrasPublico({
  valor: v,
  onChange,
}: {
  valor: Regras;
  onChange: (v: Regras) => void;
}) {
  const fn = useServerFn(opcoesDeSegmentacao);
  const previa = useServerFn(previaSegmento);
  const { data: opcoes } = useQuery({
    queryKey: ["email-mkt", "opcoes-segmentacao"],
    queryFn: () => fn(),
    staleTime: 300000,
  });
  const {
    data: cont,
    error,
    isFetching,
  } = useQuery({
    queryKey: ["email-mkt", "previa-segmento", v],
    queryFn: () => previa({ data: { regras: v } }),
    staleTime: 30000,
  });
  const [avancado, setAvancado] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const set = <K extends keyof Regras>(k: K, val: Regras[K]) => onChange({ ...v, [k]: val });
  return (
    <div className="space-y-4">
      <p className="text-sm font-medium text-primary">
        {isFetching
          ? "Contando público…"
          : error
            ? "Contagem indisponível"
            : `${(cont?.total ?? 0).toLocaleString("pt-BR")} contatos`}
      </p>
      {error && <p className="text-sm text-destructive">{error.message}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo nome="Base">
          <select
            className={SELECT}
            value={v.base}
            onChange={(e) => set("base", RegrasSchema.shape.base.parse(e.target.value))}
          >
            {["todos", "kanban", "marketing"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Campo>
        <Campo nome="Cliente Grou">
          <select
            className={SELECT}
            value={v.cliente}
            onChange={(e) => set("cliente", RegrasSchema.shape.cliente.parse(e.target.value))}
          >
            <option value="">Todos</option>
            <option value="sim">Clientes</option>
            <option value="nao">Não clientes</option>
          </select>
        </Campo>
        <Campo nome="Origens">
          <select
            multiple
            className={`${SELECT} h-24`}
            value={v.origens}
            onChange={(e) =>
              set(
                "origens",
                Array.from(e.target.selectedOptions).map((o) => o.value),
              )
            }
          >
            {opcoes?.origens.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Campo>
        <Campo nome="Carteiras comerciais">
          <select
            multiple
            className={`${SELECT} h-24`}
            value={v.carteiras}
            onChange={(e) =>
              set(
                "carteiras",
                Array.from(e.target.selectedOptions).map((o) => o.value),
              )
            }
          >
            {opcoes?.pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </Campo>
        <Campo nome="Tirar nomes de empresas">
          <Input
            value={v.excluir_nomes.join(", ")}
            onChange={(e) =>
              set(
                "excluir_nomes",
                e.target.value
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean),
              )
            }
          />
        </Campo>
        <Campo nome="Tirar e-mails ou domínios">
          <Input
            value={v.excluir_emails.join(", ")}
            onChange={(e) =>
              set(
                "excluir_emails",
                e.target.value
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean),
              )
            }
          />
        </Campo>
      </div>
      <CondicoesPorCampo valor={v.condicoes} onChange={(x) => set("condicoes", x)} />
      <Button
        variant="outline"
        size="sm"
        onClick={() => setAvancado(avancado === null ? JSON.stringify(v, null, 2) : null)}
      >
        Todas as regras
      </Button>
      {avancado !== null && (
        <div className="space-y-2">
          <Textarea
            aria-label="Todas as regras do público"
            className="font-mono text-xs"
            rows={9}
            value={avancado}
            onChange={(e) => setAvancado(e.target.value)}
          />
          {erro && <p className="text-sm text-destructive">{erro}</p>}
          <Button
            variant="outline"
            onClick={() => {
              try {
                onChange(RegrasSchema.parse(JSON.parse(avancado)));
                setAvancado(null);
                setErro("");
              } catch {
                setErro("Regras inválidas. Confira os campos e os valores.");
              }
            }}
          >
            Aplicar regras
          </Button>
        </div>
      )}
    </div>
  );
}
