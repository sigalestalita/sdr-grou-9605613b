import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { GerarPlanoSchema } from "@/lib/marketing/modelo";
import type { z } from "zod";
import { Campo, SELECT } from "./campos";
export type Demanda = z.infer<typeof GerarPlanoSchema>;
export function novaDemanda(): Demanda {
  return {
    id: null,
    nome: "",
    origem: "marketing",
    solicitante: "",
    briefing_texto: "",
    inicio: null,
    fim: null,
    versao: null,
    produtos: [],
    canais: ["email"],
    observacoes: "",
  };
}
export function Briefing({
  valor: v,
  onChange,
  produtos,
}: {
  valor: Demanda;
  onChange: (v: Demanda) => void;
  produtos: Array<{ id: string; nome: string }>;
}) {
  return (
    <div className="space-y-4">
      <Campo nome="Nome da campanha">
        <Input value={v.nome} onChange={(e) => onChange({ ...v, nome: e.target.value })} />
      </Campo>
      <Campo nome="Cole a demanda">
        <Textarea
          rows={9}
          value={v.briefing_texto}
          onChange={(e) => onChange({ ...v, briefing_texto: e.target.value })}
          placeholder="E-mail, mensagem ou anotação do time"
        />
      </Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="Origem">
          <select
            className={SELECT}
            value={v.origem}
            onChange={(e) =>
              onChange({ ...v, origem: GerarPlanoSchema.shape.origem.parse(e.target.value) })
            }
          >
            {["marketing", "cs", "comercial", "outro"].map((o) => (
              <option key={o} value={o}>
                {o === "cs" ? "CS" : o.charAt(0).toUpperCase() + o.slice(1)}
              </option>
            ))}
          </select>
        </Campo>
        <Campo nome="Solicitante">
          <Input
            value={v.solicitante}
            onChange={(e) => onChange({ ...v, solicitante: e.target.value })}
          />
        </Campo>
        <Campo nome="Início">
          <Input
            type="date"
            value={v.inicio ?? ""}
            onChange={(e) => onChange({ ...v, inicio: e.target.value || null })}
          />
        </Campo>
        <Campo nome="Fim">
          <Input
            type="date"
            value={v.fim ?? ""}
            onChange={(e) => onChange({ ...v, fim: e.target.value || null })}
          />
        </Campo>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Canais</legend>
        <div className="flex flex-wrap gap-5">
          {(["email", "whatsapp", "tarefa"] as const).map((c) => (
            <label key={c} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={v.canais.includes(c)}
                onCheckedChange={(val) =>
                  onChange({
                    ...v,
                    canais: val ? [...v.canais, c] : v.canais.filter((x) => x !== c),
                  })
                }
              />
              {c === "email" ? "E-mail" : c === "whatsapp" ? "WhatsApp" : "Tarefa"}
            </label>
          ))}
        </div>
      </fieldset>
      <Campo nome="Produtos do catálogo">
        <select
          multiple
          className={`${SELECT} h-28`}
          value={v.produtos}
          onChange={(e) =>
            onChange({ ...v, produtos: Array.from(e.target.selectedOptions).map((o) => o.value) })
          }
        >
          {produtos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      </Campo>
      <Campo nome="Observações">
        <Textarea
          rows={3}
          value={v.observacoes}
          onChange={(e) => onChange({ ...v, observacoes: e.target.value })}
        />
      </Campo>
    </div>
  );
}
