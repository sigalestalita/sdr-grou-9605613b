import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  RESULTADO_ROTULO,
  RESULTADOS,
  TEMPERATURAS_PADRAO,
  type ResultadoReuniao,
} from "@/lib/sdr/metas-qualificacao";
import {
  getContextoReuniao,
  getReuniaoSdrDoNegocio,
  registrarResultadoReuniao,
  type ContextoReuniao,
} from "@/lib/sdr/metas-qualificacao.functions";

/*
 * O executivo registra o que aconteceu na reunião que a SDR marcou.
 * Realizada não salva sem temperatura. No-show e cancelada não pedem.
 */

const tomDaTemperatura: Record<string, string> = {
  muito_quente: "border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  quente: "border-orange-500/50 bg-orange-500/10 text-orange-700 dark:text-orange-300",
  morno: "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  frio: "border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  congelado: "border-slate-500/40 bg-slate-500/10 text-slate-600 dark:text-slate-300",
};

export function seloTemperatura(slug: string | null) {
  return tomDaTemperatura[slug ?? ""] ?? "border-border text-foreground";
}

/** Na ficha do negócio: a reunião que a SDR marcou, se houver. */
export function ResultadoNaFichaDoNegocio({ dealId }: { dealId: string }) {
  const fn = useServerFn(getReuniaoSdrDoNegocio);
  const q = useQuery({
    queryKey: ["reuniao-sdr-negocio", dealId],
    queryFn: () => fn({ data: { dealId } }),
  });
  if (!q.data) return null;
  const pendente = !q.data.resultado;
  return (
    <div
      className={`space-y-2 rounded-lg border p-3 ${pendente ? "border-primary/40 bg-primary/5" : ""}`}
    >
      <p className="text-[12px] font-medium">
        {pendente
          ? "A reunião que a SDR marcou ainda não tem resultado"
          : "Reunião que a SDR marcou"}
      </p>
      {pendente && (
        <p className="text-[11px] text-muted-foreground">
          Quando a reunião acontece, o executivo escolhe a temperatura. Sem ela, o resultado não
          grava.
        </p>
      )}
      <RegistrarResultadoReuniao leadId={q.data.leadId} />
    </div>
  );
}

export function RegistrarResultadoReuniao({
  leadId,
  compacto = false,
  resultadoInicial,
  temperaturaInicial,
}: {
  leadId: string;
  /** No cartão da agenda, só o botão. Na ficha, o formulário fica à mostra. */
  compacto?: boolean;
  resultadoInicial?: string | null;
  temperaturaInicial?: string | null;
}) {
  const [aberto, setAberto] = useState(false);
  const mostrarFormulario = !compacto || aberto;

  return (
    <div className={compacto ? "" : "space-y-2"}>
      {compacto && (
        <button
          type="button"
          onClick={() => setAberto(true)}
          className={`rounded-full border px-2 py-0.5 text-[10px] ${
            resultadoInicial === "realizada" && temperaturaInicial
              ? seloTemperatura(temperaturaInicial)
              : "border-primary/40 text-primary hover:bg-primary/5"
          }`}
        >
          {resultadoInicial === "realizada" && temperaturaInicial
            ? (TEMPERATURAS_PADRAO.find((t) => t.slug === temperaturaInicial)?.rotulo ??
              temperaturaInicial.replaceAll("_", " "))
            : resultadoInicial === "no_show"
              ? "No-show"
              : resultadoInicial === "cancelada"
                ? "Cancelada"
                : "Registrar resultado"}
        </button>
      )}
      {compacto ? (
        <Dialog open={aberto} onOpenChange={setAberto}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Resultado da reunião</DialogTitle>
              <DialogDescription>
                Se a reunião aconteceu, a temperatura é obrigatória.
              </DialogDescription>
            </DialogHeader>
            {aberto && <Formulario leadId={leadId} onDone={() => setAberto(false)} />}
          </DialogContent>
        </Dialog>
      ) : (
        mostrarFormulario && <Formulario leadId={leadId} />
      )}
    </div>
  );
}

function Formulario({ leadId, onDone }: { leadId: string; onDone?: () => void }) {
  const fn = useServerFn(getContextoReuniao);
  const salvarFn = useServerFn(registrarResultadoReuniao);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["resultado-reuniao", leadId],
    queryFn: () => fn({ data: { leadId } }),
  });
  const [resultado, setResultado] = useState<ResultadoReuniao | "">("");
  const [temperatura, setTemperatura] = useState<string | null>(null);
  const ctx = q.data;

  useEffect(() => {
    if (!ctx) return;
    setResultado(ctx.resultado ?? "");
    setTemperatura(ctx.temperatura);
  }, [ctx]);

  const salvar = useMutation({
    mutationFn: () => {
      if (!resultado) throw new Error("Escolha o que aconteceu na reunião");
      return salvarFn({
        data: {
          leadId,
          resultado,
          temperatura: resultado === "realizada" ? temperatura : null,
        },
      });
    },
    onSuccess: () => {
      toast.success("Resultado da reunião registrado");
      qc.invalidateQueries({ queryKey: ["resultado-reuniao", leadId] });
      qc.invalidateQueries({ queryKey: ["sdr-metas"] });
      qc.invalidateQueries({ queryKey: ["comercial-agenda"] });
      qc.invalidateQueries({ queryKey: ["reuniao-sdr-negocio"] });
      qc.invalidateQueries({ queryKey: ["negocio"] });
      onDone?.();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao registrar"),
  });

  if (q.error) {
    const msg = q.error instanceof Error ? q.error.message : "Erro";
    if (/migration/i.test(msg)) return null;
    return <p className="text-[12px] text-destructive">{msg}</p>;
  }
  if (q.isLoading || !ctx) {
    return <p className="text-[12px] text-muted-foreground">Carregando a reunião…</p>;
  }

  const faltaTemperatura = resultado === "realizada" && !temperatura;
  const pode =
    resultado === "realizada" ? ctx.podeRealizada : resultado ? ctx.podeOutros : false;

  return (
    <FormularioCampos
      ctx={ctx}
      resultado={resultado}
      temperatura={temperatura}
      onResultado={(v) => {
        setResultado(v);
        if (v !== "realizada") setTemperatura(null);
      }}
      onTemperatura={setTemperatura}
      pode={pode}
      faltaTemperatura={faltaTemperatura}
      pendente={salvar.isPending}
      onSalvar={() => salvar.mutate()}
    />
  );
}

function FormularioCampos({
  ctx,
  resultado,
  temperatura,
  onResultado,
  onTemperatura,
  pode,
  faltaTemperatura,
  pendente,
  onSalvar,
}: {
  ctx: ContextoReuniao;
  resultado: ResultadoReuniao | "";
  temperatura: string | null;
  onResultado: (v: ResultadoReuniao) => void;
  onTemperatura: (v: string) => void;
  pode: boolean;
  faltaTemperatura: boolean;
  pendente: boolean;
  onSalvar: () => void;
}) {
  return (
    <div className="space-y-3">
      {(ctx.empresa || ctx.nome) && (
        <p className="text-[12px] text-muted-foreground">
          {[ctx.empresa, ctx.nome].filter(Boolean).join(" · ")}
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {RESULTADOS.map((r) => {
          const liberado = r === "realizada" ? ctx.podeRealizada : ctx.podeOutros;
          return (
            <button
              key={r}
              type="button"
              disabled={!liberado}
              onClick={() => onResultado(r)}
              className={`rounded-full border px-2.5 py-1 text-[12px] disabled:opacity-40 ${
                resultado === r
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {RESULTADO_ROTULO[r]}
            </button>
          );
        })}
      </div>
      {!ctx.podeRealizada && (
        <p className="text-[11px] text-muted-foreground">
          {ctx.executivoId
            ? "A temperatura é do executivo que fez a reunião."
            : "Defina o executivo da reunião antes de qualificar."}
        </p>
      )}
      {resultado === "realizada" && (
        <div className="space-y-1">
          <p className="text-[12px] font-medium">Temperatura da reunião</p>
          <div className="flex flex-wrap gap-1.5">
            {ctx.temperaturas.map((t) => (
              <button
                key={t.slug}
                type="button"
                onClick={() => onTemperatura(t.slug)}
                className={`rounded-full border px-2.5 py-1 text-[12px] ${
                  temperatura === t.slug
                    ? seloTemperatura(t.slug)
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.rotulo}
                {t.qualifica ? "" : " · não qualifica"}
              </button>
            ))}
          </div>
          {faltaTemperatura && (
            <p className="text-[11px] text-muted-foreground">
              Escolha uma temperatura para registrar a reunião como realizada.
            </p>
          )}
        </div>
      )}
      <Button
        size="sm"
        disabled={!pode || !resultado || faltaTemperatura || pendente}
        onClick={onSalvar}
      >
        {pendente ? "Salvando…" : "Registrar resultado"}
      </Button>
    </div>
  );
}
