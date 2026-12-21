import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CalendarCheck, ChevronDown, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Recolhivel } from "@/components/ui/cartoes";
import { getAgendaDoNegocio, registrarResultadoDaAgenda } from "@/lib/comercial/agenda.functions";
import {
  ROTULO_RESULTADO_AGENDA,
  precisaTemperatura,
  type ResultadoAgenda,
} from "@/lib/comercial/agenda";
import { ResultadoNaFichaDoNegocio } from "@/components/sdr/registrar-resultado";

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Reunião vinda do RD só com o dia: meia-noite em Brasília = horário não informado. */
const quandoDaReuniao = (iso: string) => {
  const hora = new Date(iso).toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });
  if (hora !== "00:00") return dataHora(iso);
  const dia = new Date(iso).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
  });
  return `${dia} (horário não informado)`;
};

/**
 * Fase Agenda na página do negócio (ver lib/comercial/agenda.ts): o resultado
 * da reunião em três opções e a qualificação da SDR que levou à agenda. Fora
 * da fase Agenda, continua o registro de resultado de antes.
 */
export function AgendaDoNegocio({ dealId, onMudou }: { dealId: string; onMudou: () => void }) {
  const qc = useQueryClient();
  const fn = useServerFn(getAgendaDoNegocio);
  const registrarFn = useServerFn(registrarResultadoDaAgenda);
  const { data } = useQuery({
    queryKey: ["agenda-do-negocio", dealId],
    queryFn: () => fn({ data: { dealId } }),
  });
  const [temp, setTemp] = useState<string | null>(null);

  const registrar = useMutation({
    mutationFn: (resultado: ResultadoAgenda) =>
      registrarFn({ data: { dealId, resultado, temperatura: temp } }),
    onSuccess: (r, resultado) => {
      toast.success(
        resultado === "no_show"
          ? "No-show registrado. A SDR foi avisada para remarcar."
          : `${ROTULO_RESULTADO_AGENDA[resultado]} registrado.`,
      );
      if (r.leadErro) toast.message(`O lead não foi atualizado: ${r.leadErro}`);
      qc.invalidateQueries({ queryKey: ["agenda-do-negocio", dealId] });
      onMudou();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao registrar"),
  });

  if (!data) return null;

  const escolher = (r: ResultadoAgenda) => {
    if (precisaTemperatura(r) && !temp) {
      toast.error("Escolha a temperatura da reunião.");
      return;
    }
    const msg =
      r === "oportunidade"
        ? "A agenda vira oportunidade e segue no funil como este mesmo negócio."
        : r === "sem_oportunidade"
          ? "A agenda fecha sem oportunidade (não conta como perda sua)."
          : "A agenda fecha como no-show e o lead volta para a SDR remarcar.";
    if (window.confirm(`${ROTULO_RESULTADO_AGENDA[r]}?\n\n${msg}`)) registrar.mutate(r);
  };

  return (
    <div className="space-y-3">
      {data.naAgenda ? (
        <div className="space-y-2 rounded-md border border-sky-500/40 bg-sky-500/5 p-3">
          <p className="flex items-center gap-1.5 text-[13px] font-medium">
            <CalendarCheck className="h-4 w-4 text-sky-600" />
            Agenda{data.reuniaoEm ? ` · ${quandoDaReuniao(data.reuniaoEm)}` : ""}
          </p>
          <p className="text-[11px] text-muted-foreground">
            Reunião marcada pela SDR. Depois dela, registre o resultado aqui: este registro vira o
            negócio, sem criar outro.
          </p>
          <div>
            <p className="mb-1 text-[11px] text-muted-foreground">Temperatura da reunião</p>
            <div className="flex flex-wrap gap-1">
              {data.temperaturas.map((t) => (
                <button
                  key={t.slug}
                  type="button"
                  onClick={() => setTemp(t.slug === temp ? null : t.slug)}
                  aria-pressed={temp === t.slug}
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[11px]",
                    temp === t.slug
                      ? "border-primary bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.rotulo}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Button
              size="sm"
              disabled={registrar.isPending}
              onClick={() => escolher("oportunidade")}
            >
              Virou oportunidade
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={registrar.isPending}
              onClick={() => escolher("sem_oportunidade")}
            >
              Agenda sem oportunidade
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={registrar.isPending}
              onClick={() => escolher("no_show")}
            >
              <UserX className="mr-1 h-3.5 w-3.5" /> No-show (volta para a SDR remarcar)
            </Button>
          </div>
        </div>
      ) : (
        <ResultadoNaFichaDoNegocio dealId={dealId} />
      )}

      {data.qualificacao && <QualificacaoDaSdr q={data.qualificacao} />}
    </div>
  );
}

type Qualificacao = NonNullable<
  NonNullable<Awaited<ReturnType<typeof getAgendaDoNegocio>>>["qualificacao"]
>;

function QualificacaoDaSdr({ q }: { q: Qualificacao }) {
  // Abre sozinho: o que a SDR escreveu é o que o executivo precisa ler antes da reunião.
  const [aberto, setAberto] = useState(true);
  const temCampos = q.dor || q.proximaAcao || q.bant || q.resumoWhatsapp;
  if (!temCampos && q.itens.length === 0) return null;
  return (
    <div className="rounded-md border p-3 text-[12px]">
      <button
        type="button"
        className="flex w-full items-center justify-between text-left"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
      >
        <span className="font-medium">
          Qualificação da SDR
          {q.nome && (
            <span className="ml-1 font-normal text-muted-foreground">
              · {q.nome}
              {q.cargo ? ` (${q.cargo})` : ""}
            </span>
          )}
        </span>
        <ChevronDown className={cn("h-4 w-4 transition-transform", aberto && "rotate-180")} />
      </button>
      {aberto && (
        <div className="mt-2 space-y-2">
          {q.itens.length > 0 && (
            <ul className="space-y-2.5">
              {q.itens.map((i, k) => (
                <li key={k}>
                  <p className="whitespace-pre-line text-[12.5px] leading-relaxed">{i.texto}</p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    {dataHora(i.em)}
                    {i.autor ? ` · ${i.autor}` : ""} · {i.tipo}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {temCampos && (
            <div className={cn("space-y-1.5", q.itens.length > 0 && "border-t pt-2")}>
              {q.dor && (
                <p>
                  <span className="text-muted-foreground">Dor: </span>
                  {q.dor}
                </p>
              )}
              {q.proximaAcao && (
                <p>
                  <span className="text-muted-foreground">Próxima ação: </span>
                  {q.proximaAcao}
                </p>
              )}
              {q.bant && <p className="whitespace-pre-line text-muted-foreground">{q.bant}</p>}
              {q.resumoWhatsapp && (
                <p className="rounded bg-muted/50 p-2">
                  <span className="text-muted-foreground">Resumo do WhatsApp: </span>
                  {q.resumoWhatsapp}
                </p>
              )}
            </div>
          )}
          {q.leadId && (
            <Link
              to="/lead/$id"
              params={{ id: q.leadId }}
              className="inline-block text-[11px] text-primary hover:underline"
            >
              Abrir o lead (toques da cadência)
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Passada de bastão fixa no topo do negócio: o briefing que a SDR mandou ao
 * executivo com o convite da reunião. Antes só existia no e-mail.
 */
export function PassadaDeBastaoDoNegocio({ dealId }: { dealId: string }) {
  const fn = useServerFn(getAgendaDoNegocio);
  const { data } = useQuery({
    queryKey: ["agenda-do-negocio", dealId],
    queryFn: () => fn({ data: { dealId } }),
  });
  const p = data?.passadaDeBastao;
  if (!p) return null;
  return (
    <Recolhivel id="negocio:Passada de bastão" titulo="Passada de bastão da SDR" essencial>
      <section className="surface-panel border-l-4 border-l-primary p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="section-label">Passada de bastão da SDR</p>
          <p className="text-[11px] text-muted-foreground">
            {p.sdr ? `${p.sdr}` : "SDR"}
            {p.enviadaEm ? ` · enviada no convite em ${dataHora(p.enviadaEm)}` : ""}
          </p>
        </div>
        <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed">
          {p.texto.replace(/\*\*/g, "")}
        </p>
        {p.leadId && (
          <Link
            to="/lead/$id"
            params={{ id: p.leadId }}
            className="mt-2 inline-block text-[11px] text-primary hover:underline"
          >
            Abrir o lead (conversa e toques da cadência)
          </Link>
        )}
      </section>
    </Recolhivel>
  );
}
