import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDownLeft, ArrowUpRight, Mail } from "lucide-react";
import { emailsDoNegocio } from "@/lib/negocio-emails.functions";
import { Recolhivel } from "@/components/ui/cartoes";

const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  });

/** E-mails trocados com os contatos e a empresa do negócio (cópia das caixas). */
export function EmailsDoNegocio({ dealId }: { dealId: string }) {
  const fn = useServerFn(emailsDoNegocio);
  const { data, isLoading } = useQuery({
    queryKey: ["emails-do-negocio", dealId],
    queryFn: () => fn({ data: { dealId } }),
    staleTime: 60_000,
  });
  const emails = data?.emails ?? [];
  if (isLoading || emails.length === 0) return null;
  return (
    <Recolhivel id="negocio:E-mails" titulo="E-mails" essencial>
      <section className="surface-panel p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="section-label flex items-center gap-1.5">
            <Mail className="h-3.5 w-3.5" /> E-mails ({emails.length})
          </p>
          <Link to="/cs-emails" className="text-[12px] text-primary underline">
            Abrir E-mails
          </Link>
        </div>
        <ul className="space-y-2">
          {emails.map((e) => (
            <li key={e.id} className="rounded-lg border px-3 py-2">
              <div className="flex items-start justify-between gap-2">
                <p className="flex min-w-0 items-center gap-1.5 text-[12.5px] font-medium">
                  {e.enviado ? (
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-primary" />
                  ) : (
                    <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  )}
                  <span className="truncate">{e.assunto}</span>
                </p>
                <span className="shrink-0 text-[11px] text-muted-foreground">{quando(e.em)}</span>
              </div>
              <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                {e.enviado ? `Para ${e.para.join(", ") || "—"}` : `De ${e.de}`}
                {e.caixa ? ` · caixa ${e.caixa}` : ""}
              </p>
              {e.trecho && (
                <p className="mt-1 line-clamp-2 text-[12px] text-muted-foreground">{e.trecho}</p>
              )}
            </li>
          ))}
        </ul>
      </section>
    </Recolhivel>
  );
}
