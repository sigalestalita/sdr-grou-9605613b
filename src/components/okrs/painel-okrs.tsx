import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { lancarValorDoKr, type ResultadoOkr } from "@/lib/okrs.functions";
import { NOME_DO_RITMO, formatar, type Okr, type Ritmo } from "@/lib/okrs/modelo";

const COR_DO_RITMO: Record<Ritmo, { barra: string; chip: string }> = {
  atingido: { barra: "bg-emerald-500", chip: "border-emerald-500/40 text-emerald-600" },
  no_ritmo: { barra: "bg-emerald-500", chip: "border-emerald-500/40 text-emerald-600" },
  atencao: { barra: "bg-amber-500", chip: "border-amber-500/40 text-amber-600" },
  atrasado: { barra: "bg-red-500", chip: "border-red-500/40 text-red-600" },
  nao_atingido: { barra: "bg-red-500", chip: "border-red-500/40 text-red-600" },
  sem_dado: { barra: "bg-muted-foreground/40", chip: "text-muted-foreground" },
};

export function ChipDoRitmo({ r }: { r: Ritmo }) {
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${COR_DO_RITMO[r].chip}`}
    >
      {NOME_DO_RITMO[r]}
    </span>
  );
}

function Barra({ p, r, decorrido }: { p: number | null; r: Ritmo; decorrido?: number }) {
  return (
    <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
      <div
        className={`h-full rounded-full ${COR_DO_RITMO[r].barra}`}
        style={{ width: `${Math.round((p ?? 0) * 100)}%` }}
      />
      {decorrido != null && decorrido > 0 && decorrido < 1 && (
        <div
          title="Onde deveria estar hoje"
          className="absolute top-0 h-full w-0.5 bg-foreground/60"
          style={{ left: `${Math.round(decorrido * 100)}%` }}
        />
      )}
    </div>
  );
}

const pct = (p: number | null) => (p == null ? "—" : `${Math.round(p * 100)}%`);
const dataBr = (d: string) => d.split("-").reverse().join("/");

/**
 * Um objetivo com os KRs e o andamento de cada um. `euId` destaca o que é da
 * pessoa e libera o lançamento de valor manual para quem responde.
 */
export function CartaoOkr({
  okr,
  res,
  nomeDe,
  nomeDaEquipe,
  euId,
  podeEditar,
}: {
  okr: Okr;
  res: ResultadoOkr | undefined;
  nomeDe: (id: string | null) => string;
  nomeDaEquipe?: string;
  euId: string;
  podeEditar: boolean;
}) {
  const r = res?.ritmo ?? "sem_dado";
  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            {nomeDaEquipe ? `${nomeDaEquipe} · ` : ""}
            {dataBr(okr.de)} a {dataBr(okr.ate)}
            {okr.responsavel_id ? ` · ${nomeDe(okr.responsavel_id)}` : ""}
          </p>
          <h3 className="text-[15px] leading-snug font-semibold">{okr.objetivo}</h3>
          {okr.descricao && <p className="text-[12px] text-muted-foreground">{okr.descricao}</p>}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold tabular-nums">{pct(res?.progresso ?? null)}</span>
          <ChipDoRitmo r={r} />
        </div>
      </div>
      <Barra p={res?.progresso ?? null} r={r} decorrido={res?.decorrido} />
      <div className="divide-y">
        {okr.krs.map((kr) => {
          const k = res?.krs.find((x) => x.id === kr.id);
          const meu = kr.responsavel_id === euId;
          const podeLancar =
            kr.fonte.tipo === "manual" && (podeEditar || meu || okr.responsavel_id === euId);
          return (
            <div
              key={kr.id}
              className={`space-y-1.5 py-2.5 ${meu ? "rounded-md bg-primary/5 px-2" : ""}`}
            >
              <div className="flex flex-wrap items-center gap-2 text-[13px]">
                <span className="min-w-0 flex-1 font-medium">{kr.nome}</span>
                <span className="text-muted-foreground tabular-nums">
                  {formatar(k?.atual ?? null, kr.formato)} / {formatar(kr.alvo, kr.formato)}
                  {kr.sentido === "menor" ? " (baixar)" : ""}
                </span>
                <span className="w-10 text-right font-semibold tabular-nums">
                  {pct(k?.progresso ?? null)}
                </span>
                <ChipDoRitmo r={k?.ritmo ?? "sem_dado"} />
              </div>
              <Barra
                p={k?.progresso ?? null}
                r={k?.ritmo ?? "sem_dado"}
                decorrido={res?.decorrido}
              />
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <span>
                  {kr.responsavel_id
                    ? `Responsável: ${nomeDe(kr.responsavel_id)}`
                    : "Sem responsável"}
                  {meu ? " (você)" : ""}
                </span>
                <span>· {kr.fonte.tipo === "crm" ? "do CRM" : "lançado à mão"}</span>
                {k?.atualizadoEm && (
                  <span>
                    · atualizado em {new Date(k.atualizadoEm).toLocaleDateString("pt-BR")}
                  </span>
                )}
                {k?.erro && <span className="text-destructive">· {k.erro}</span>}
                {podeLancar && <LancarValor okrId={okr.id} krId={kr.id} atual={k?.atual ?? null} />}
              </div>
            </div>
          );
        })}
        {okr.krs.length === 0 && (
          <p className="py-2 text-[12px] text-muted-foreground">Nenhum resultado-chave ainda.</p>
        )}
      </div>
    </div>
  );
}

function LancarValor({
  okrId,
  krId,
  atual,
}: {
  okrId: string;
  krId: string;
  atual: number | null;
}) {
  const [aberto, setAberto] = useState(false);
  const [v, setV] = useState(atual == null ? "" : String(atual));
  const fn = useServerFn(lancarValorDoKr);
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () =>
      fn({
        data: { okrId, krId, valor: v.trim() === "" ? null : Number(v.replace(",", ".")) },
      }),
    onSuccess: () => {
      toast.success("Valor atualizado");
      setAberto(false);
      qc.invalidateQueries({ queryKey: ["okrs"] });
      qc.invalidateQueries({ queryKey: ["okrs-resultados"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao salvar"),
  });
  if (!aberto)
    return (
      <button
        type="button"
        className="inline-flex items-center gap-1 text-primary hover:underline"
        onClick={() => setAberto(true)}
      >
        <Pencil className="h-3 w-3" /> atualizar valor
      </button>
    );
  return (
    <span className="inline-flex items-center gap-1">
      <Input
        className="h-7 w-28 text-xs"
        value={v}
        onChange={(e) => setV(e.target.value)}
        inputMode="decimal"
      />
      <Button
        size="sm"
        className="h-7"
        disabled={m.isPending || (v.trim() !== "" && Number.isNaN(Number(v.replace(",", "."))))}
        onClick={() => m.mutate()}
      >
        Salvar
      </Button>
      <Button size="sm" variant="ghost" className="h-7" onClick={() => setAberto(false)}>
        Cancelar
      </Button>
    </span>
  );
}
