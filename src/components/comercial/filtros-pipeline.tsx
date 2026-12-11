import { useState, type ReactNode } from "react";
import { ListFilter, Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  ATALHOS_PERIODO,
  TEMPERATURAS_NEGOCIO,
  periodoAtalho,
  rotuloTemperatura,
  type ChipFiltro,
  type FiltrosPipeline,
} from "@/lib/comercial/filtros-pipeline";

export type LeituraDeFrase = { ok: boolean; nota: string };

type EtapaPainel = { id: string; nome: string; kind: string };

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-medium text-muted-foreground">{titulo}</p>
      {children}
    </div>
  );
}

function numeroOuVazio(v: string): number | null {
  if (v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Botão "Filtros" do pipeline. A frase vira os mesmos controles da barra,
 * para a pessoa ver e tirar cada um.
 */
export function FiltrosDoPipeline({
  filtros,
  onFiltros,
  onMostrarFechados,
  etapas,
  fontes,
  temperaturasExtras,
  quantidade,
  resumo,
  onFrase,
  onLimpar,
}: {
  filtros: FiltrosPipeline;
  onFiltros: (f: FiltrosPipeline) => void;
  onMostrarFechados: (v: boolean) => void;
  etapas: EtapaPainel[];
  fontes: string[];
  temperaturasExtras: string[];
  quantidade: number;
  resumo: string;
  onFrase: (frase: string) => Promise<LeituraDeFrase>;
  onLimpar: () => void;
}) {
  const [frase, setFrase] = useState("");
  const [nota, setNota] = useState("");
  const [lendo, setLendo] = useState(false);
  const temperaturas = [
    ...new Set<string>([...TEMPERATURAS_NEGOCIO, ...temperaturasExtras.filter(Boolean)]),
  ];

  async function enviar() {
    const q = frase.trim();
    if (q.length < 2 || lendo) return;
    setLendo(true);
    try {
      const r = await onFrase(q);
      setNota(r.nota);
      if (r.ok) setFrase("");
    } catch {
      setNota("Não consegui ler essa frase. Tente de novo ou use os filtros abaixo.");
    } finally {
      setLendo(false);
    }
  }

  function alternarTemp(v: string) {
    const tem = filtros.temperaturas.includes(v);
    onFiltros({
      ...filtros,
      temperaturas: tem
        ? filtros.temperaturas.filter((t) => t !== v)
        : [...filtros.temperaturas, v],
    });
  }

  function alternarFonte(v: string) {
    const tem = filtros.fontes.includes(v);
    onFiltros({
      ...filtros,
      fontes: tem ? filtros.fontes.filter((t) => t !== v) : [...filtros.fontes, v],
    });
  }

  function alternarEtapa(id: string, kind: string) {
    const tem = filtros.etapas.includes(id);
    onFiltros({
      ...filtros,
      etapas: tem ? filtros.etapas.filter((t) => t !== id) : [...filtros.etapas, id],
    });
    if (!tem && kind !== "open") onMostrarFechados(true);
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" className="h-8 text-xs">
          <ListFilter className="mr-1 h-3.5 w-3.5" />
          Filtros
          {quantidade > 0 && (
            <span className="grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {quantidade}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(420px,calc(100vw-1.5rem))] p-0"
        collisionPadding={12}
      >
        <div className="max-h-[min(72vh,680px)] space-y-3 overflow-y-auto p-3">
          <div>
            <p className="text-[13px] font-semibold">Filtros</p>
            <p className="text-[11px] text-muted-foreground">{resumo}</p>
          </div>

          <form
            className="space-y-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void enviar();
            }}
          >
            <label
              htmlFor="filtro-ia-pipeline"
              className="text-[11px] font-medium text-muted-foreground"
            >
              Filtrar com IA
            </label>
            <div className="flex gap-1.5">
              <div className="relative min-w-0 flex-1">
                <Sparkles className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="filtro-ia-pipeline"
                  value={frase}
                  onChange={(e) => setFrase(e.target.value)}
                  placeholder="ex. negócios da Mariana criados em novembro acima de 10 mil quentes"
                  className="h-8 pl-7 text-xs"
                  maxLength={500}
                />
              </div>
              <Button
                type="submit"
                size="sm"
                className="h-8 shrink-0 text-xs"
                disabled={lendo || frase.trim().length < 2}
              >
                {lendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Aplicar"}
              </Button>
            </div>
            <p className={cn("text-[10.5px]", nota ? "text-foreground" : "text-muted-foreground")}>
              {nota || "A frase vira filtros que você tira um a um."}
            </p>
          </form>

          <Bloco titulo="Busca">
            <Input
              value={filtros.busca}
              onChange={(e) => onFiltros({ ...filtros, busca: e.target.value })}
              placeholder="Negócio ou empresa"
              className="h-8 text-xs"
              maxLength={80}
            />
          </Bloco>

          <Bloco titulo="Data de criação">
            <div className="flex flex-wrap gap-1">
              {ATALHOS_PERIODO.map((a) => {
                const p = periodoAtalho(a.id);
                const ativo = filtros.criadoDe === p.de && filtros.criadoAte === p.ate;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() =>
                      onFiltros(
                        ativo
                          ? { ...filtros, criadoDe: null, criadoAte: null }
                          : { ...filtros, criadoDe: p.de, criadoAte: p.ate },
                      )
                    }
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px]",
                      ativo
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {a.rotulo}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Input
                type="date"
                aria-label="Criado de"
                value={filtros.criadoDe ?? ""}
                onChange={(e) => onFiltros({ ...filtros, criadoDe: e.target.value || null })}
                className="h-8 text-xs"
              />
              <Input
                type="date"
                aria-label="Criado até"
                value={filtros.criadoAte ?? ""}
                onChange={(e) => onFiltros({ ...filtros, criadoAte: e.target.value || null })}
                className="h-8 text-xs"
              />
            </div>
          </Bloco>

          <Bloco titulo="Data da venda (ou da perda)">
            <div className="flex flex-wrap gap-1">
              {ATALHOS_PERIODO.map((a) => {
                const p = periodoAtalho(a.id);
                const ativo = filtros.fechadoDe === p.de && filtros.fechadoAte === p.ate;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      onFiltros(
                        ativo
                          ? { ...filtros, fechadoDe: null, fechadoAte: null }
                          : { ...filtros, fechadoDe: p.de, fechadoAte: p.ate },
                      );
                      if (!ativo) onMostrarFechados(true);
                    }}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px]",
                      ativo
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {a.rotulo}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Input
                type="date"
                aria-label="Vendido de"
                value={filtros.fechadoDe ?? ""}
                onChange={(e) => {
                  onFiltros({ ...filtros, fechadoDe: e.target.value || null });
                  if (e.target.value) onMostrarFechados(true);
                }}
                className="h-8 text-xs"
              />
              <Input
                type="date"
                aria-label="Vendido até"
                value={filtros.fechadoAte ?? ""}
                onChange={(e) => {
                  onFiltros({ ...filtros, fechadoAte: e.target.value || null });
                  if (e.target.value) onMostrarFechados(true);
                }}
                className="h-8 text-xs"
              />
            </div>
          </Bloco>

          <Bloco titulo="Valor">
            <div className="grid grid-cols-2 gap-1.5">
              <Input
                type="number"
                min={0}
                inputMode="decimal"
                aria-label="Valor mínimo"
                placeholder="Mínimo"
                value={filtros.valorMin ?? ""}
                onChange={(e) => onFiltros({ ...filtros, valorMin: numeroOuVazio(e.target.value) })}
                className="h-8 text-xs"
              />
              <Input
                type="number"
                min={0}
                inputMode="decimal"
                aria-label="Valor máximo"
                placeholder="Máximo"
                value={filtros.valorMax ?? ""}
                onChange={(e) => onFiltros({ ...filtros, valorMax: numeroOuVazio(e.target.value) })}
                className="h-8 text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-[12px]">
              <Checkbox
                checked={filtros.semValor}
                onCheckedChange={(v) => onFiltros({ ...filtros, semValor: v === true })}
              />
              Sem valor
            </label>
          </Bloco>

          <Bloco titulo="Temperatura">
            <div className="flex flex-wrap gap-1">
              {temperaturas.map((t) => {
                const ativo = filtros.temperaturas.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => alternarTemp(t)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[11px]",
                      ativo
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {rotuloTemperatura(t)}
                  </button>
                );
              })}
            </div>
          </Bloco>

          <Bloco titulo="Origem">
            {fontes.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                As origens aparecem conforme os negócios deste funil.
              </p>
            ) : (
              <ul className="max-h-28 space-y-1 overflow-auto pr-1">
                {fontes.map((f) => (
                  <li key={f}>
                    <label className="flex items-center gap-2 text-[12px]">
                      <Checkbox
                        checked={filtros.fontes.includes(f)}
                        onCheckedChange={() => alternarFonte(f)}
                      />
                      <span className="truncate">{f}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <label className="flex items-center gap-2 text-[12px]">
              <Checkbox
                checked={filtros.semFonte}
                onCheckedChange={(v) => onFiltros({ ...filtros, semFonte: v === true })}
              />
              Sem origem
            </label>
          </Bloco>

          <Bloco titulo="Situação">
            <label className="flex items-center gap-2 text-[12px]">
              <Checkbox
                checked={filtros.semProximoPasso}
                onCheckedChange={(v) => onFiltros({ ...filtros, semProximoPasso: v === true })}
              />
              Sem próximo passo
            </label>
            <label className="flex items-center gap-2 text-[12px]">
              <Checkbox
                checked={filtros.proximoPassoVencido}
                onCheckedChange={(v) => onFiltros({ ...filtros, proximoPassoVencido: v === true })}
              />
              Próximo passo vencido
            </label>
            <label className="flex items-center gap-2 text-[12px]">
              Parados há
              <Input
                type="number"
                min={1}
                max={3650}
                aria-label="Parados há quantos dias"
                value={filtros.paradosDias ?? ""}
                onChange={(e) => {
                  const bruto = e.target.value;
                  if (bruto === "") {
                    onFiltros({ ...filtros, paradosDias: null });
                    return;
                  }
                  const n = Math.round(Number(bruto));
                  if (!Number.isFinite(n)) return;
                  onFiltros({ ...filtros, paradosDias: Math.min(3650, Math.max(1, n)) });
                }}
                className="h-8 w-20 text-xs"
              />
              dias
            </label>
          </Bloco>

          {etapas.length > 0 && (
            <Bloco titulo="Etapas">
              <ul className="max-h-32 space-y-1 overflow-auto pr-1">
                {etapas.map((e) => (
                  <li key={e.id}>
                    <label className="flex items-center gap-2 text-[12px]">
                      <Checkbox
                        checked={filtros.etapas.includes(e.id)}
                        onCheckedChange={() => alternarEtapa(e.id, e.kind)}
                      />
                      <span className="min-w-0 flex-1 truncate">{e.nome}</span>
                      {e.kind !== "open" && (
                        <span className="text-[10px] text-muted-foreground">fechada</span>
                      )}
                    </label>
                  </li>
                ))}
              </ul>
            </Bloco>
          )}

          <button
            type="button"
            onClick={onLimpar}
            disabled={quantidade === 0}
            className="text-[11px] text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
          >
            Limpar filtros
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function ChipsDosFiltros({
  chips,
  onRemover,
  onLimpar,
}: {
  chips: ChipFiltro[];
  onRemover: (id: string) => void;
  onLimpar: () => void;
}) {
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-4 py-2 lg:px-6">
      {chips.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => onRemover(c.id)}
          title={`Tirar ${c.rotulo}`}
          className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] text-foreground hover:bg-muted"
        >
          <span className="truncate">{c.rotulo}</span>
          <X className="h-3 w-3 shrink-0 text-muted-foreground" />
        </button>
      ))}
      <button
        type="button"
        onClick={onLimpar}
        className="px-1 text-[11px] text-muted-foreground hover:text-foreground"
      >
        Limpar filtros
      </button>
    </div>
  );
}
