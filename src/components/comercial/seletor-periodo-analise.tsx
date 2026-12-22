import { useRef, useState } from "react";
import { CalendarClock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  ROTULO_DO_ATALHO,
  dataPtDeIso,
  mascaraData,
  rotuloDoPeriodo,
  validarDatasPt,
  type AtalhoDePeriodo,
  type PeriodoAnalise,
} from "@/lib/comercial/periodo-analise";

const MESES = [3, 6, 12, 24] as const;
const ATALHOS: AtalhoDePeriodo[] = ["hoje", "semana", "mes", "mes_passado"];

/**
 * O mesmo select dos atalhos. "Período personalizado" fica na lista, com
 * data inicial e data final logo abaixo. O menu não fecha enquanto a pessoa
 * preenche as datas; o check só vai para essa opção quando o intervalo vale.
 */
export function SeletorPeriodoAnalise({
  value,
  onChange,
}: {
  value: PeriodoAnalise;
  onChange: (p: PeriodoAnalise) => void;
}) {
  const [open, setOpen] = useState(false);
  const [deTxt, setDeTxt] = useState(() =>
    value.tipo === "personalizado" ? dataPtDeIso(value.de) : "",
  );
  const [ateTxt, setAteTxt] = useState(() =>
    value.tipo === "personalizado" ? dataPtDeIso(value.ate) : "",
  );
  const [erro, setErro] = useState<string | null>(null);
  const segurar = useRef(false);
  const deRef = useRef<HTMLInputElement>(null);

  function publicar(de: string, ate: string) {
    const r = validarDatasPt(de, ate);
    if (r.estado === "incompleto") {
      setErro(null);
      return;
    }
    if (r.estado === "invalido") {
      setErro(r.erro);
      return;
    }
    setErro(null);
    if (value.tipo === "personalizado" && value.de === r.de && value.ate === r.ate) return;
    onChange({ tipo: "personalizado", de: r.de, ate: r.ate });
  }

  const valor =
    value.tipo === "personalizado"
      ? "personalizado"
      : value.tipo === "atalho"
        ? value.atalho
        : String(value.meses);

  return (
    <Select
      open={open}
      onOpenChange={(next) => {
        if (!next && segurar.current) {
          segurar.current = false;
          return;
        }
        setOpen(next);
      }}
      value={valor}
      onValueChange={(v) => {
        if (v === "personalizado") {
          segurar.current = true;
          publicar(deTxt, ateTxt);
          requestAnimationFrame(() => deRef.current?.focus());
          return;
        }
        setErro(null);
        if ((ATALHOS as string[]).includes(v)) {
          const atalho = v as AtalhoDePeriodo;
          if (value.tipo === "atalho" && value.atalho === atalho) return;
          onChange({ tipo: "atalho", atalho });
          return;
        }
        const meses = Number(v);
        if (meses !== 3 && meses !== 6 && meses !== 12 && meses !== 24) return;
        if (value.tipo === "meses" && value.meses === meses) return;
        onChange({ tipo: "meses", meses });
      }}
    >
      <SelectTrigger
        className={cn("h-8 text-xs", value.tipo === "personalizado" ? "w-auto min-w-36" : "w-36")}
        aria-label={`Período: ${rotuloDoPeriodo(value)}`}
      >
        <CalendarClock className="mr-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{rotuloDoPeriodo(value)}</span>
      </SelectTrigger>
      <SelectContent position="popper" className="min-w-[240px]">
        {ATALHOS.map((a) => (
          <SelectItem key={a} value={a}>
            {ROTULO_DO_ATALHO[a]}
          </SelectItem>
        ))}
        {MESES.map((m) => (
          <SelectItem key={m} value={String(m)}>
            Últimos {m} meses
          </SelectItem>
        ))}
        <SelectItem value="personalizado">Período personalizado</SelectItem>
        <div
          className="space-y-2 px-2 pb-2 pt-1"
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key !== "Escape") e.stopPropagation();
          }}
        >
          <label className="block text-sm text-muted-foreground" htmlFor="periodo-analise-de">
            Data inicial
            <Input
              ref={deRef}
              id="periodo-analise-de"
              value={deTxt}
              placeholder="dd/mm/aaaa"
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={erro ? true : undefined}
              onChange={(e) => {
                const texto = mascaraData(e.target.value);
                setDeTxt(texto);
                publicar(texto, ateTxt);
              }}
              className="mt-1 h-8 text-sm"
            />
          </label>
          <label className="block text-sm text-muted-foreground" htmlFor="periodo-analise-ate">
            Data final
            <Input
              id="periodo-analise-ate"
              value={ateTxt}
              placeholder="dd/mm/aaaa"
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={erro ? true : undefined}
              onChange={(e) => {
                const texto = mascaraData(e.target.value);
                setAteTxt(texto);
                publicar(deTxt, texto);
              }}
              className="mt-1 h-8 text-sm"
            />
          </label>
          {erro && <p className="text-xs text-destructive">{erro}</p>}
        </div>
      </SelectContent>
    </Select>
  );
}
