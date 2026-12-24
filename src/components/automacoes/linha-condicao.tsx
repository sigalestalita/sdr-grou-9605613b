import { Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { CatalogoAutomacoes } from "@/lib/automacoes.functions";
import {
  CAMPOS,
  NOME_OPERADOR,
  OPERADORES_POR_TIPO,
  type Condicao,
  type Entidade,
} from "@/lib/automacoes/modelo";

/*
 * Uma condição por campo (lead, negócio, cliente, empresa, e-mail, WhatsApp,
 * formulário), com operadores pelo tipo do campo. Usado nas Automações e nas
 * regras de escolha do CS (Configurações CS → Roteamento).
 */
const SELECT = "h-8 w-full rounded-md border bg-background px-2 text-[13px]";

export function LinhaCondicao({
  c,
  entidade,
  catalogo,
  onChange,
  onRemove,
}: {
  c: Condicao;
  entidade: Entidade;
  catalogo: CatalogoAutomacoes;
  onChange: (c: Condicao) => void;
  onRemove: () => void;
}) {
  const campos = CAMPOS[entidade];
  const campo = campos.find((f) => f.campo === c.campo);
  const tipo = campo?.tipo ?? "texto";
  const ops = OPERADORES_POR_TIPO[tipo];
  const grupos = [...new Set(campos.map((f) => f.grupo ?? "Outros"))];
  const opcoes: Array<{ id: string; nome: string }> =
    tipo === "pessoa"
      ? catalogo.pessoas
      : tipo === "etapa"
        ? entidade === "lead"
          ? catalogo.etapasLead
          : catalogo.etapasNegocio.map((e) => ({
              id: e.id,
              nome: `${e.nome} · ${catalogo.funis.find((f) => f.id === e.funil)?.nome ?? ""}`,
            }))
        : tipo === "funil"
          ? catalogo.funis
          : (campo?.opcoes ?? []).map((o) => ({ id: o, nome: NOME_OPCAO[o] ?? o }));
  const lista = Array.isArray(c.valor)
    ? c.valor
    : String(c.valor ?? "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
  const periodo = c.dias != null ? "dias" : c.de || c.ate ? "entre" : "qualquer";
  return (
    <div className="space-y-1.5 rounded-md border bg-background p-2">
      <div className="flex items-center gap-1.5">
        <select
          className={SELECT}
          value={c.campo}
          onChange={(e) => {
            const novo = campos.find((f) => f.campo === e.target.value);
            onChange({ campo: e.target.value, op: OPERADORES_POR_TIPO[novo?.tipo ?? "texto"][0] });
          }}
        >
          {grupos.map((g) => (
            <optgroup key={g} label={g}>
              {campos
                .filter((f) => (f.grupo ?? "Outros") === g)
                .map((f) => (
                  <option key={f.campo} value={f.campo}>
                    {f.nome}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <button
          type="button"
          onClick={onRemove}
          className="p-1 text-muted-foreground hover:text-destructive"
          title="Tirar este filtro"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <select
        className={SELECT}
        value={c.op}
        onChange={(e) =>
          onChange({ campo: c.campo, op: e.target.value as Condicao["op"], ref: c.ref })
        }
      >
        {ops.map((o) => (
          <option key={o} value={o}>
            {tipo === "sinal" ? (o === "aconteceu" ? "Sim" : "Não") : NOME_OPERADOR[o]}
          </option>
        ))}
      </select>

      {/* Valor conforme o tipo e o operador */}
      {tipo === "sinal" ? (
        <div className="space-y-1.5">
          {campo?.ref && (
            <select
              className={SELECT}
              value={c.ref ?? ""}
              onChange={(e) => onChange({ ...c, ref: e.target.value || undefined })}
            >
              <option value="">
                {campo.ref === "campanha" ? "Qualquer e-mail" : "Qualquer formulário/página"}
              </option>
              {(campo.ref === "campanha" ? catalogo.campanhas : catalogo.formularios).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome}
                </option>
              ))}
            </select>
          )}
          <select
            className={SELECT}
            value={periodo}
            onChange={(e) =>
              onChange({
                ...c,
                de: undefined,
                ate: undefined,
                dias: e.target.value === "dias" ? 30 : undefined,
                ...(e.target.value === "entre" ? { de: hojeIso(-30), ate: hojeIso(0) } : {}),
              })
            }
          >
            <option value="qualquer">Em qualquer data</option>
            <option value="entre">Entre datas</option>
            <option value="dias">Nos últimos dias</option>
          </select>
          {periodo === "entre" && <Periodo c={c} onChange={onChange} />}
          {periodo === "dias" && <Dias c={c} onChange={onChange} />}
        </div>
      ) : c.op === "vazio" || c.op === "preenchido" ? null : tipo === "data" ? (
        c.op === "entre" ? (
          <Periodo c={c} onChange={onChange} />
        ) : c.op === "ultimos_dias" || c.op === "proximos_dias" ? (
          <Dias c={c} onChange={onChange} />
        ) : (
          <Input
            type="date"
            className="h-8 text-[13px]"
            value={String(c.valor ?? "")}
            onChange={(e) => onChange({ ...c, valor: e.target.value })}
          />
        )
      ) : tipo === "numero" ? (
        c.op === "entre" ? (
          <div className="grid grid-cols-2 gap-1.5">
            <Input
              type="number"
              className="h-8 text-[13px]"
              placeholder="de"
              value={c.de ?? ""}
              onChange={(e) => onChange({ ...c, de: e.target.value || undefined })}
            />
            <Input
              type="number"
              className="h-8 text-[13px]"
              placeholder="até"
              value={c.ate ?? ""}
              onChange={(e) => onChange({ ...c, ate: e.target.value || undefined })}
            />
          </div>
        ) : (
          <Input
            type="number"
            className="h-8 text-[13px]"
            value={c.valor === undefined ? "" : String(c.valor)}
            onChange={(e) =>
              onChange({ ...c, valor: e.target.value === "" ? undefined : Number(e.target.value) })
            }
          />
        )
      ) : opcoes.length > 0 ? (
        c.op === "em" ? (
          <div className="max-h-36 space-y-0.5 overflow-y-auto rounded-md border p-1.5">
            {opcoes.map((o) => (
              <label key={o.id} className="flex items-center gap-1.5 text-[12px]">
                <input
                  type="checkbox"
                  checked={lista.includes(o.id)}
                  onChange={() =>
                    onChange({
                      ...c,
                      valor: lista.includes(o.id)
                        ? lista.filter((x) => x !== o.id)
                        : [...lista, o.id],
                    })
                  }
                />
                {o.nome}
              </label>
            ))}
          </div>
        ) : (
          <select
            className={SELECT}
            value={String(c.valor ?? "")}
            onChange={(e) => onChange({ ...c, valor: e.target.value })}
          >
            <option value="">—</option>
            {opcoes.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome}
              </option>
            ))}
          </select>
        )
      ) : (
        <Input
          className="h-8 text-[13px]"
          value={Array.isArray(c.valor) ? c.valor.join(", ") : String(c.valor ?? "")}
          onChange={(e) =>
            onChange({
              ...c,
              valor:
                c.op === "em"
                  ? e.target.value
                      .split(",")
                      .map((x) => x.trim())
                      .filter(Boolean)
                  : e.target.value,
            })
          }
          placeholder={c.op === "em" ? "valor1, valor2" : "valor"}
        />
      )}
    </div>
  );
}

const NOME_OPCAO: Record<string, string> = {
  open: "Em aberto",
  won: "Ganho",
  lost: "Perdido",
  sim: "Sim",
  nao: "Não",
  novos: "Novos negócios",
  novos_consultoria: "Novos consultoria",
  upsell: "Up sell",
  cross_sell: "Cross sell",
  indicacao: "Indicação",
  self_guru: "Self Guru",
  pessoa_fisica: "Pessoa física",
  empresa: "Empresa",
  consultoria: "Consultoria",
};

/** aaaa-mm-dd de hoje + n dias (horário de Brasília). */
function hojeIso(n: number) {
  const d = new Date(Date.now() + n * 86400000);
  return d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

function Periodo({ c, onChange }: { c: Condicao; onChange: (c: Condicao) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <label className="space-y-0.5 text-[10px] text-muted-foreground">
        de
        <Input
          type="date"
          className="h-8 text-[12px]"
          value={c.de ?? ""}
          onChange={(e) => onChange({ ...c, de: e.target.value || undefined, dias: undefined })}
        />
      </label>
      <label className="space-y-0.5 text-[10px] text-muted-foreground">
        até
        <Input
          type="date"
          className="h-8 text-[12px]"
          value={c.ate ?? ""}
          onChange={(e) => onChange({ ...c, ate: e.target.value || undefined, dias: undefined })}
        />
      </label>
    </div>
  );
}

function Dias({ c, onChange }: { c: Condicao; onChange: (c: Condicao) => void }) {
  return (
    <div className="flex items-center gap-1.5 text-[12px]">
      <Input
        type="number"
        min={0}
        className="h-8 w-24 text-[13px]"
        value={c.dias ?? ""}
        onChange={(e) =>
          onChange({
            ...c,
            dias: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)),
            de: undefined,
            ate: undefined,
          })
        }
      />
      dias
    </div>
  );
}

/** Quantos registros passam no filtro agora (gatilho “público”). */
