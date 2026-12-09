import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Plus, Search, X } from "lucide-react";
import { buscarEmpresasSegmento, opcoesDeSegmentacao } from "@/lib/email-marketing.functions";
import {
  gruposDasRegras,
  regrasComGrupos,
  type Grupo,
  type Regras,
} from "@/lib/email-marketing/regras";
import { CAMPOS_SEGMENTO } from "@/lib/email-marketing/campos";
import { LinhaCondicao } from "@/components/email-marketing/condicoes-por-campo";
import { MultiSelectPessoas } from "@/components/crm/multi-select-pessoas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";

/*
 * Construtor de regras da segmentação, no jeito do RD: grupos ligados por OU;
 * dentro do grupo, todas as regras valem (E). Cada regra é uma das antigas
 * caixas (cliente, etapa, origem, carteira...) ou um campo do lead, do
 * contato ou da empresa.
 */

const TIPOS = [
  { id: "empresa", nome: "Empresa" },
  { id: "consultoria", nome: "Consultoria" },
  { id: "pessoa_fisica", nome: "Pessoa física" },
];
const PRIORIDADES = [
  { id: "frio", nome: "Frio" },
  { id: "morno", nome: "Morno" },
  { id: "quente", nome: "Quente" },
];
const SINALEIRAS = [
  { id: "verde", nome: "Verde" },
  { id: "amarelo", nome: "Amarelo" },
  { id: "vermelho", nome: "Vermelho" },
  { id: "preto", nome: "Preto" },
  { id: "sem_dado", nome: "Sem dado" },
];

/** As antigas caixas, agora regras escolhidas na lista de campos. */
const CAIXAS = [
  { id: "cliente", rotulo: "Cliente Grou", op: "é" },
  { id: "etapas", rotulo: "Etapa do kanban", op: "é uma de" },
  { id: "origens", rotulo: "Origem", op: "é uma de" },
  { id: "tipos", rotulo: "Tipo de lead", op: "é um de" },
  { id: "prioridades", rotulo: "Prioridade", op: "é uma de" },
  { id: "carteiras", rotulo: "Carteira do executivo", op: "é de" },
  { id: "responsaveis", rotulo: "Responsável pelo lead", op: "é" },
  { id: "sinaleiras", rotulo: "Sinaleira (clientes)", op: "é uma de" },
  { id: "empresas", rotulo: "Empresa", op: "é uma de" },
  { id: "campanha_contem", rotulo: "Campanha", op: "contém" },
  { id: "conversao_contem", rotulo: "Converteu em (evento)", op: "contém" },
  { id: "converteu_desde", rotulo: "Converteu desde", op: "a partir de" },
  { id: "email_contem", rotulo: "E-mail / domínio", op: "contém" },
  { id: "criado", rotulo: "Entrou na base", op: "entre" },
] as const;
type Caixa = (typeof CAIXAS)[number]["id"];

/** Campos de texto que repetem uma caixa: ficam fora da lista (a caixa faz melhor). */
const CAMPOS_REPETIDOS = new Set(["origem", "tipo", "prioridade"]);

type Opcoes = {
  origens: string[] | null;
  etapas: Array<{ slug: string; name: string }>;
  pessoas: Array<{ id: string; nome: string }>;
};

const temCaixa = (g: Grupo, c: Caixa) => {
  if (c === "criado") return !!(g.criado_desde || g.criado_ate);
  const v = g[c];
  return Array.isArray(v) ? v.length > 0 : !!v;
};
const tirarCaixa = (g: Grupo, c: Caixa): Grupo => {
  const n = { ...g } as Record<string, unknown>;
  if (c === "criado") {
    delete n.criado_desde;
    delete n.criado_ate;
  } else delete n[c];
  return n as Grupo;
};

type EstadoGrupo = { grupo: Grupo; caixas: Caixa[] };
const estadoDe = (g: Grupo): EstadoGrupo => ({
  grupo: g,
  caixas: CAIXAS.map((c) => c.id).filter((c) => temCaixa(g, c)),
});

export function ConstrutorDeRegras({
  regras,
  onChange,
}: {
  regras: Regras;
  onChange: (r: Regras) => void;
}) {
  const opcoesFn = useServerFn(opcoesDeSegmentacao);
  const { data: opcoes } = useQuery({
    queryKey: ["email-mkt", "opcoes-segmentacao"],
    queryFn: () => opcoesFn(),
    staleTime: 5 * 60_000,
  });
  // Regras e grupos ainda vazios ficam só na tela até ganharem valor.
  const [grupos, setGrupos] = useState<EstadoGrupo[]>(() => gruposDasRegras(regras).map(estadoDe));
  // Regras trocadas por fora (abrir outra segmentação, editor avançado):
  // a tela recomeça delas. As que saíram daqui mesmo não mexem na tela.
  const ultima = useRef(regras);
  useEffect(() => {
    if (regras === ultima.current) return;
    ultima.current = regras;
    setGrupos(gruposDasRegras(regras).map(estadoDe));
  }, [regras]);
  const grava = (novos: EstadoGrupo[]) => {
    setGrupos(novos);
    const r = regrasComGrupos(
      regras,
      novos.map((e) => e.grupo),
    );
    ultima.current = r;
    onChange(r);
  };
  const mudaGrupo = (i: number, e: EstadoGrupo) => grava(grupos.map((x, j) => (j === i ? e : x)));
  const varios = grupos.length > 1;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-medium text-muted-foreground">Base</span>
        <select
          className="h-8 rounded-md border bg-background px-2 text-[13px]"
          value={regras.base}
          onChange={(e) => {
            const r = { ...regras, base: e.target.value as Regras["base"] };
            ultima.current = r;
            onChange(r);
          }}
        >
          <option value="todos">Todos os contatos</option>
          <option value="kanban">Só leads do kanban</option>
          <option value="marketing">Só base de marketing</option>
        </select>
      </div>

      {grupos.map((e, i) => (
        <div key={i}>
          {i > 0 && (
            <div className="my-2 flex items-center gap-2">
              <div className="h-px flex-1 bg-border" />
              <span className="rounded-full bg-primary px-3 py-0.5 text-[11px] font-semibold text-primary-foreground">
                OU
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>
          )}
          <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] font-medium">
                {varios ? `Grupo ${i + 1}` : "Regras"}
                <span className="ml-1 font-normal text-muted-foreground">
                  · todas precisam valer (E)
                </span>
              </p>
              <div className="flex items-center gap-1">
                {grupos.length < 10 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    className="h-7 text-[11px] text-muted-foreground"
                    title="Copiar este grupo como um novo grupo (OU), para trocar só o que muda"
                    onClick={() =>
                      grava([
                        ...grupos.slice(0, i + 1),
                        {
                          grupo: { ...e.grupo, condicoes: [...(e.grupo.condicoes ?? [])] },
                          caixas: [...e.caixas],
                        },
                        ...grupos.slice(i + 1),
                      ])
                    }
                  >
                    <Copy className="mr-1 h-3 w-3" /> Duplicar grupo
                  </Button>
                )}
                {varios && (
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    className="h-7 text-[11px] text-muted-foreground hover:text-destructive"
                    onClick={() => grava(grupos.filter((_, j) => j !== i))}
                  >
                    Tirar grupo
                  </Button>
                )}
              </div>
            </div>
            <RegrasDoGrupo estado={e} opcoes={opcoes} onChange={(n) => mudaGrupo(i, n)} />
          </div>
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {grupos.length < 10 ? (
          <Button
            size="sm"
            variant="outline"
            type="button"
            onClick={() => setGrupos([...grupos, { grupo: { condicoes: [] }, caixas: [] }])}
          >
            <Plus className="mr-1 h-3.5 w-3.5" /> Adicionar grupo (OU)
          </Button>
        ) : (
          <span />
        )}
        <Button
          size="sm"
          variant="ghost"
          type="button"
          onClick={() => grava([{ grupo: { condicoes: [] }, caixas: [] }])}
        >
          Limpar regras
        </Button>
      </div>
    </div>
  );
}

function RegrasDoGrupo({
  estado,
  opcoes,
  onChange,
}: {
  estado: EstadoGrupo;
  opcoes: Opcoes | undefined;
  onChange: (e: EstadoGrupo) => void;
}) {
  const { grupo: g, caixas } = estado;
  const conds = g.condicoes ?? [];
  const setG = (patch: Partial<Grupo>) => onChange({ grupo: { ...g, ...patch }, caixas });
  const tirarDaCaixa = (c: Caixa) =>
    onChange({ grupo: tirarCaixa(g, c), caixas: caixas.filter((x) => x !== c) });
  /** Troca o campo de uma linha: "caixa:etapas" ou "campo:cargo". */
  const trocar = (de: { caixa?: Caixa; cond?: number }, para: string) => {
    let grupo = g;
    let lista = caixas;
    let conds2 = conds;
    if (de.caixa) {
      grupo = tirarCaixa(grupo, de.caixa);
      lista = lista.filter((x) => x !== de.caixa);
    }
    const [tipo, id] = para.split(":");
    if (tipo === "caixa") {
      if (de.cond != null) conds2 = conds2.filter((_, j) => j !== de.cond);
      if (!lista.includes(id as Caixa)) lista = [...lista, id as Caixa];
    } else {
      const nova = { campo: id, operador: "contem" as const, valor: "" };
      conds2 =
        de.cond != null ? conds2.map((c, j) => (j === de.cond ? nova : c)) : [...conds2, nova];
    }
    onChange({ grupo: { ...grupo, condicoes: conds2 as Grupo["condicoes"] }, caixas: lista });
  };
  const usadas = new Set(caixas);
  const seletor = (valor: string, onTroca: (v: string) => void) => (
    <select
      className="h-9 min-w-[190px] rounded-md border bg-background px-2 text-[13px]"
      value={valor}
      onChange={(e) => onTroca(e.target.value)}
    >
      <optgroup label="Situação">
        {CAIXAS.map((c) => (
          <option
            key={c.id}
            value={`caixa:${c.id}`}
            disabled={usadas.has(c.id) && valor !== `caixa:${c.id}`}
          >
            {c.rotulo}
          </option>
        ))}
      </optgroup>
      {(["Lead", "Contato", "Empresa"] as const).map((gr) => (
        <optgroup key={gr} label={gr}>
          {CAMPOS_SEGMENTO.filter(
            (x) => x.grupo === gr && (!CAMPOS_REPETIDOS.has(x.id) || valor === `campo:${x.id}`),
          ).map((x) => (
            <option key={x.id} value={`campo:${x.id}`}>
              {x.rotulo}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );

  return (
    <div className="space-y-2">
      {caixas.map((c) => {
        const def = CAIXAS.find((x) => x.id === c)!;
        return (
          <div
            key={c}
            className="flex flex-wrap items-center gap-2 rounded-md border bg-background p-2"
          >
            {seletor(`caixa:${c}`, (v) => trocar({ caixa: c }, v))}
            <span className="w-20 shrink-0 text-center text-[12px] text-muted-foreground">
              {def.op}
            </span>
            <div className="min-w-[200px] flex-1">
              <ValorDaCaixa caixa={c} g={g} setG={setG} opcoes={opcoes} />
            </div>
            <Button
              variant="ghost"
              size="icon"
              type="button"
              onClick={() => tirarDaCaixa(c)}
              className="text-muted-foreground hover:text-destructive"
              title="Tirar regra"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        );
      })}
      {conds.map((c, i) => (
        <LinhaCondicao
          key={`c${i}`}
          c={c}
          seletor={seletor(`campo:${c.campo}`, (v) => trocar({ cond: i }, v))}
          muda={(p) => setG({ condicoes: conds.map((x, j) => (j === i ? { ...x, ...p } : x)) })}
          tirar={() => setG({ condicoes: conds.filter((_, j) => j !== i) })}
          duplicar={() =>
            setG({ condicoes: [...conds.slice(0, i + 1), { ...c }, ...conds.slice(i + 1)] })
          }
        />
      ))}
      {caixas.length + conds.length < 30 && (
        <Button
          size="sm"
          variant="ghost"
          type="button"
          className="text-primary"
          onClick={() => trocar({}, "campo:cargo")}
        >
          <Plus className="mr-1 h-3.5 w-3.5" /> Adicionar regra
        </Button>
      )}
    </div>
  );
}

function ValorDaCaixa({
  caixa,
  g,
  setG,
  opcoes,
}: {
  caixa: Caixa;
  g: Grupo;
  setG: (p: Partial<Grupo>) => void;
  opcoes: Opcoes | undefined;
}) {
  const pessoas = (opcoes?.pessoas ?? []).map((p) => ({ id: p.id, nome: p.nome }));
  const multi = (
    chave:
      | "etapas"
      | "origens"
      | "tipos"
      | "prioridades"
      | "carteiras"
      | "responsaveis"
      | "sinaleiras",
    lista: Array<{ id: string; nome: string }>,
    plural: string,
  ) => (
    <MultiSelectPessoas
      opcoes={lista}
      value={g[chave] ?? []}
      onChange={(v) => setG({ [chave]: v } as Partial<Grupo>)}
      todos="Escolha…"
      plural={plural}
      className="h-9 w-full justify-between text-[13px]"
    />
  );
  const texto = (chave: "campanha_contem" | "conversao_contem" | "email_contem", ph: string) => (
    <Input
      value={g[chave] ?? ""}
      onChange={(e) => setG({ [chave]: e.target.value } as Partial<Grupo>)}
      maxLength={120}
      placeholder={ph}
      className="h-9 text-[13px]"
    />
  );
  switch (caixa) {
    case "cliente":
      return (
        <select
          className="h-9 w-full rounded-md border bg-background px-2 text-[13px]"
          value={g.cliente ?? ""}
          onChange={(e) => setG({ cliente: e.target.value as Grupo["cliente"] })}
        >
          <option value="">Escolha…</option>
          <option value="sim">Sim (cliente ativo)</option>
          <option value="nao">Não</option>
        </select>
      );
    case "etapas":
      return multi(
        "etapas",
        (opcoes?.etapas ?? []).map((e) => ({ id: e.slug, nome: e.name })),
        "etapas",
      );
    case "origens":
      return multi(
        "origens",
        (opcoes?.origens ?? []).map((o) => ({ id: o, nome: o })),
        "origens",
      );
    case "tipos":
      return multi("tipos", TIPOS, "tipos");
    case "prioridades":
      return multi("prioridades", PRIORIDADES, "prioridades");
    case "carteiras":
      return multi("carteiras", pessoas, "executivos");
    case "responsaveis":
      return multi("responsaveis", pessoas, "pessoas");
    case "sinaleiras":
      return multi("sinaleiras", SINALEIRAS, "cores");
    case "empresas":
      return (
        <EmpresasEscolhidas valor={g.empresas ?? []} onChange={(v) => setG({ empresas: v })} />
      );
    case "campanha_contem":
      return texto("campanha_contem", "Ex.: black-friday");
    case "conversao_contem":
      return texto("conversao_contem", "Ex.: masterclass");
    case "email_contem":
      return texto("email_contem", "Ex.: @empresa.com.br");
    case "converteu_desde":
      return (
        <Input
          type="date"
          value={g.converteu_desde ?? ""}
          onChange={(e) => setG({ converteu_desde: e.target.value })}
          className="h-9 text-[13px]"
        />
      );
    case "criado":
      return (
        <div className="flex items-center gap-2">
          <Input
            type="date"
            value={g.criado_desde ?? ""}
            onChange={(e) => setG({ criado_desde: e.target.value })}
            className="h-9 min-w-0 text-[13px]"
          />
          <span className="text-[12px] text-muted-foreground">e</span>
          <Input
            type="date"
            value={g.criado_ate ?? ""}
            onChange={(e) => setG({ criado_ate: e.target.value })}
            className="h-9 min-w-0 text-[13px]"
          />
        </div>
      );
  }
}

export function EmpresasEscolhidas({
  valor,
  onChange,
}: {
  valor: Regras["empresas"];
  onChange: (v: Regras["empresas"]) => void;
}) {
  const buscarFn = useServerFn(buscarEmpresasSegmento);
  const [termo, setTermo] = useState("");
  const [atrasado, setAtrasado] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(termo.trim()), 350);
    return () => clearTimeout(t);
  }, [termo]);
  const { data: achadas, isFetching } = useQuery({
    queryKey: ["email-mkt", "empresas", atrasado],
    queryFn: () => buscarFn({ data: { termo: atrasado } }),
    enabled: atrasado.length >= 2,
  });
  const escolhidas = new Set(valor.map((e) => e.id));
  return (
    <div className="space-y-2">
      {valor.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {valor.map((e) => (
            <span
              key={e.id}
              className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[12px]"
            >
              {e.nome}
              <button
                type="button"
                className="text-muted-foreground hover:text-destructive"
                onClick={() => onChange(valor.filter((x) => x.id !== e.id))}
                title="Tirar"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
        <Input
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="Buscar empresa pelo nome…"
          className="pl-8 text-[13px]"
        />
      </div>
      {atrasado.length >= 2 && (
        <div className="max-h-56 overflow-y-auto rounded-md border">
          {isFetching && !achadas ? (
            <p className="p-2 text-[12px] text-muted-foreground">Buscando…</p>
          ) : !achadas?.length ? (
            <p className="p-2 text-[12px] text-muted-foreground">Nenhuma empresa com esse nome.</p>
          ) : (
            achadas.map((e) => (
              <label
                key={e.id}
                className="flex cursor-pointer items-center gap-2 border-b px-2 py-1.5 text-[13px] last:border-0 hover:bg-muted/50"
              >
                <Checkbox
                  checked={escolhidas.has(e.id)}
                  onCheckedChange={(v) =>
                    onChange(
                      v
                        ? [...valor, { id: e.id, nome: e.nome }]
                        : valor.filter((x) => x.id !== e.id),
                    )
                  }
                />
                <span className="min-w-0 flex-1 truncate">{e.nome}</span>
                {e.local && <span className="text-[11px] text-muted-foreground">{e.local}</span>}
              </label>
            ))
          )}
        </div>
      )}
    </div>
  );
}
