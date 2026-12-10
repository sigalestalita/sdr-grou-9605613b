import { Link } from "@tanstack/react-router";
import { CalendarCheck } from "lucide-react";
import { contextoDoMarco, type MarcoAgenda } from "@/lib/comercial/marco-agenda";

/** Dia e hora em Brasília; meia-noite = só o dia (reunião vinda do RD sem horário). */
function quando(iso: string) {
  const d = new Date(iso);
  const dia = d.toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
  });
  const hora = d.toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });
  return hora === "00:00" ? dia : `${dia} às ${hora}`;
}

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * O marco de origem do negócio no histórico: a agenda que a SDR marcou, com o
 * contexto do lead que virou reunião e a anotação dela (se houver).
 */
export function MarcoAgendaNoHistorico({ m, texto }: { m: MarcoAgenda; texto: string | null }) {
  const contexto = contextoDoMarco(m, quando);
  return (
    <li className="relative pb-4 last:pb-0">
      <span className="absolute -left-[29px] top-0 grid h-5 w-5 place-items-center rounded-full bg-primary ring-4 ring-background">
        <CalendarCheck className="h-3 w-3 text-primary-foreground" />
      </span>
      <div className="rounded-md border border-primary/30 bg-primary/5 p-3">
        <p className="text-[12.5px] font-semibold">
          Agenda marcada{m.sdr ? ` por ${m.sdr}` : " pela SDR"}
        </p>
        {contexto.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {contexto.map((c) => (
              <span
                key={c}
                className="rounded-full border bg-background px-2 py-0.5 text-[11px] text-muted-foreground"
              >
                {c}
              </span>
            ))}
          </div>
        )}
        {texto ? (
          <p className="mt-2 whitespace-pre-wrap text-[12px] leading-relaxed">{texto}</p>
        ) : (
          <p className="mt-2 text-[11.5px] italic text-muted-foreground">
            A SDR não deixou anotação da agenda neste negócio.
          </p>
        )}
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          {dataHora(m.marcadaEm)}
          {m.sdr ? ` · ${m.sdr}` : ""}
          {m.leadId && (
            <>
              {" · "}
              <Link
                to="/lead/$id"
                params={{ id: m.leadId }}
                className="text-primary hover:underline"
              >
                ver o lead e a cadência
              </Link>
            </>
          )}
        </p>
      </div>
    </li>
  );
}
