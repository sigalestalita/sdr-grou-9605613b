import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ExternalLink, FileText, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NovoNegocioDialog } from "@/components/comercial/novo-negocio";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Badge } from "@/components/ui/badge";
import { tudoDaEmpresa } from "@/lib/empresa-unificada.functions";
import { ReunioesAnalisadas } from "@/components/reunioes-analisadas";

/*
 * O que os outros times têm da empresa, na mesma ficha: reuniões analisadas no
 * Sales Coach (todos os times), negócios e propostas (comercial), leads (SDR),
 * faturas e requerimentos (ADM). Tudo com link para abrir o item.
 */
const brl = (v: number | null | undefined) =>
  v == null
    ? "—"
    : v.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
const data = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";

const STATUS_NEGOCIO: Record<string, { label: string; cls: string }> = {
  open: { label: "Aberto", cls: "border-sky-500/40 text-sky-600 dark:text-sky-400" },
  won: { label: "Ganho", cls: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400" },
  lost: { label: "Perdido", cls: "border-red-500/40 text-red-600 dark:text-red-400" },
};

function useTudo(companyId: string) {
  const fn = useServerFn(tudoDaEmpresa);
  return useQuery({
    queryKey: ["tudo-da-empresa", companyId],
    queryFn: () => fn({ data: { companyId } }),
    staleTime: 60_000,
  });
}

function Bloco({
  titulo,
  vazio,
  children,
  n,
}: {
  titulo: string;
  vazio: string;
  n: number;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {titulo} {n > 0 && <span className="font-normal">({n})</span>}
      </p>
      {n === 0 ? <p className="text-[12px] text-muted-foreground">{vazio}</p> : children}
    </div>
  );
}

const linha =
  "flex items-start justify-between gap-2 rounded-md border px-2 py-1.5 text-[12px] transition-colors hover:bg-muted/50";

/**
 * "Gerar proposta" na ficha: a proposta sempre nasce de um negócio. Com
 * negócio aberto, escolhe qual e abre o gerador nele; sem (ou se preferir),
 * abre um negócio novo já com o gerador em seguida.
 */
function GerarPropostaDaEmpresa({
  companyId,
  nome,
  abertos,
}: {
  companyId: string;
  nome: string;
  abertos: Array<{
    id: string;
    nome: string | null;
    etapa?: string | null;
    responsavel?: string | null;
  }>;
}) {
  const navigate = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [novo, setNovo] = useState(false);
  const abrirNoNegocio = (id: string) =>
    navigate({ to: "/negocio/$id", params: { id }, search: { proposta: "nova" } });
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="h-8 w-full text-xs"
        onClick={() => (abertos.length ? setAberto(true) : setNovo(true))}
      >
        <FileText className="mr-1 h-3.5 w-3.5" /> Gerar proposta
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Gerar proposta</DialogTitle>
            <DialogDescription>
              A proposta sai de um negócio. Escolha o negócio aberto ou abra um novo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            {abertos.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => abrirNoNegocio(n.id)}
                className={`${linha} w-full text-left`}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{n.nome ?? "Negócio"}</span>
                  <span className="block truncate text-muted-foreground">
                    {[n.etapa, n.responsavel].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            onClick={() => {
              setAberto(false);
              setNovo(true);
            }}
          >
            <Plus className="mr-1 h-3.5 w-3.5" /> Novo negócio com proposta
          </Button>
        </DialogContent>
      </Dialog>
      {novo && (
        <NovoNegocioDialog
          empresaInicial={{ id: companyId, nome, cnpj: null }}
          propostaInicial
          onClose={() => setNovo(false)}
        />
      )}
    </>
  );
}

export function TudoDaEmpresaPanel({ companyId }: { companyId: string }) {
  const { data: d, isLoading } = useTudo(companyId);
  if (isLoading) return <p className="text-[12px] text-muted-foreground">Carregando…</p>;
  if (!d) return null;
  const abertos = d.negocios.filter((n) => n.status === "open");
  const fechados = d.negocios.filter((n) => n.status !== "open");
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Reuniões analisadas
        </p>
        <ReunioesAnalisadas companyId={companyId} />
      </div>

      <Bloco titulo="Negócios" vazio="Nenhum negócio com esta empresa." n={d.negocios.length}>
        <div className="space-y-1.5">
          {[...abertos, ...fechados].slice(0, 12).map((n) => {
            const st = STATUS_NEGOCIO[n.status] ?? STATUS_NEGOCIO.open;
            return (
              <Link key={n.id} to="/negocio/$id" params={{ id: n.id }} className={linha}>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{n.nome ?? "Negócio"}</span>
                  <span className="block truncate text-muted-foreground">
                    {[n.status === "open" ? n.etapa : data(n.fechadoEm), n.responsavel]
                      .filter(Boolean)
                      .join(" · ")}
                    {n.congelado ? " · congelado" : ""}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <Badge variant="outline" className={`text-[10px] ${st.cls}`}>
                    {st.label}
                  </Badge>
                  <span className="mt-0.5 block text-muted-foreground">{brl(n.valor)}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </Bloco>

      <Bloco titulo="Propostas" vazio="Nenhuma proposta." n={d.propostas.length}>
        <div className="space-y-1.5">
          {d.propostas.slice(0, 8).map((p) => {
            const corpo = (
              <>
                <span className="min-w-0">
                  <span className="block font-medium">{p.titulo}</span>
                  <span className="block text-muted-foreground">
                    nº {p.numero ?? ""}
                    {p.versao ? ` · v${p.versao}` : ""}
                    {p.negocio ? ` · ${p.negocio}` : ""}
                  </span>
                  {p.desfecho?.tipo === "perdida" && (
                    <span className="block text-red-600 dark:text-red-400">
                      Perda: {p.desfecho.motivo ?? "motivo não informado"}
                    </span>
                  )}
                  <span className="block text-muted-foreground">
                    {p.aceita_em
                      ? `aceita em ${data(p.aceita_em)}`
                      : p.enviada_em
                        ? `enviada em ${data(p.enviada_em)}`
                        : `criada em ${data(p.created_at)}`}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  {p.desfecho ? (
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${p.desfecho.tipo === "ganha" ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" : "border-red-500/40 text-red-700 dark:text-red-400"}`}
                    >
                      {p.desfecho.tipo === "ganha" ? "Ganha" : "Perdida"}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {p.status}
                    </Badge>
                  )}
                  <span className="mt-0.5 block text-muted-foreground">{brl(p.valor_final)}</span>
                </span>
              </>
            );
            return (
              <div key={p.id} className="space-y-1">
                {p.deal_id ? (
                  <Link to="/negocio/$id" params={{ id: p.deal_id }} className={linha}>
                    {corpo}
                  </Link>
                ) : (
                  <div className={linha}>{corpo}</div>
                )}
                {p.rd_public_url && (
                  <a
                    href={p.rd_public_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2 text-[11px] text-primary hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" /> Abrir proposta do RD
                  </a>
                )}
              </div>
            );
          })}
        </div>
      </Bloco>
      <GerarPropostaDaEmpresa
        companyId={companyId}
        nome={d.empresa?.nome ?? ""}
        abertos={abertos}
      />

      <Bloco titulo="Leads do SDR" vazio="Nenhum lead desta empresa." n={d.leads.length}>
        <div className="space-y-1.5">
          {d.leads.slice(0, 8).map((l) => (
            <Link key={l.id} to="/lead/$id" params={{ id: l.id }} className={linha}>
              <span className="min-w-0">
                <span className="block truncate font-medium">{l.nome ?? "Lead"}</span>
                <span className="block truncate text-muted-foreground">
                  {[l.cargo, l.etapa, l.sdr].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="shrink-0 text-muted-foreground">
                {l.reuniao ? `reunião ${data(l.reuniao)}` : data(l.criadoEm)}
              </span>
            </Link>
          ))}
        </div>
      </Bloco>

      <Bloco titulo="Faturas" vazio="Nenhuma fatura." n={d.faturas.length}>
        <div className="space-y-1.5">
          {d.faturas.slice(0, 6).map((f) => (
            <div key={f.id} className={linha}>
              <span>
                NF {f.numero_nf ?? "—"} · {data(f.emitida_em)}
              </span>
              <span className="text-muted-foreground">
                {brl(f.valor_liquido)} · {f.status}
              </span>
            </div>
          ))}
        </div>
      </Bloco>

      <Bloco titulo="Requerimentos" vazio="Nenhum requerimento." n={d.requerimentos.length}>
        <div className="space-y-1.5">
          {d.requerimentos.slice(0, 6).map((r) => (
            <Link key={r.id} to="/requerimento/$id" params={{ id: r.id }} className={linha}>
              <span className="min-w-0 truncate">
                #{r.numero ?? "—"} {r.servico ?? ""}
              </span>
              <span className="shrink-0 capitalize text-muted-foreground">{r.status}</span>
            </Link>
          ))}
        </div>
      </Bloco>
    </div>
  );
}
