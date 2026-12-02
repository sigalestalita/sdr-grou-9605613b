import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Goal } from "lucide-react";
import { Empty, Section } from "@/components/cs/cs-home";
import { CartaoOkr, ChipDoRitmo } from "@/components/okrs/painel-okrs";
import { lerOkrs, resultadosDasOkrs } from "@/lib/okrs.functions";
import { progressoDoObjetivo, ritmo, type Ritmo } from "@/lib/okrs/modelo";

/**
 * Bloco "OKRs" do Início.
 * - Pessoa do time: as OKRs ativas dos times dela, com os KRs dela destacados.
 * - Gestão (vendo a própria tela): resumo por time e todas as OKRs ativas.
 * - Gestão vendo outra pessoa: as OKRs dos times dela, com os KRs dela destacados.
 */
export function OkrsNoInicio({
  equipes,
  gestaoGeral,
  pessoaId,
}: {
  /** Times da pessoa vista (slug). */
  equipes: string[];
  /** true = gestão na própria tela: todos os times. */
  gestaoGeral: boolean;
  pessoaId: string;
}) {
  const lerFn = useServerFn(lerOkrs);
  const resFn = useServerFn(resultadosDasOkrs);
  const q = useQuery({ queryKey: ["okrs"], queryFn: () => lerFn(), staleTime: 60_000 });
  const filtro = gestaoGeral ? null : equipes;
  const res = useQuery({
    queryKey: ["okrs-resultados", "inicio", filtro],
    queryFn: () => resFn({ data: { equipes: filtro, ids: null, incluirInativas: false } }),
    staleTime: 120_000,
  });
  const d = q.data;
  const nomeDe = useMemo(() => {
    const m = new Map((d?.pessoas ?? []).map((p) => [p.id, p.nome]));
    return (id: string | null) => (id ? (m.get(id) ?? "pessoa que saiu") : "—");
  }, [d]);
  if (!d) return null;
  const okrs = d.okrs.filter((o) => o.ativa && (gestaoGeral || equipes.includes(o.equipe)));
  const nomeDaEquipe = (slug: string) => d.equipes.find((e) => e.slug === slug)?.nome ?? slug;
  const podeConfigurar = d.equipesQueEdito.length > 0;

  if (okrs.length === 0) {
    if (!podeConfigurar) return null;
    return (
      <Section icon={Goal} title="OKRs do time" to="/okrs" toLabel="Configurar">
        <Empty>
          Nenhuma OKR ativa. Crie os objetivos do período e os resultados-chave em OKRs.
        </Empty>
      </Section>
    );
  }

  // Resumo por time (gestão): média dos objetivos e quantos KRs pedem atenção.
  const porTime = gestaoGeral
    ? [...new Set(okrs.map((o) => o.equipe))].map((slug) => {
        const doTime = okrs.filter((o) => o.equipe === slug);
        const rs = (res.data ?? []).filter((r) => doTime.some((o) => o.id === r.id));
        const p = progressoDoObjetivo(rs.map((r) => r.progresso));
        const decorrido = rs[0]?.decorrido ?? 0;
        const krs = rs.flatMap((r) => r.krs);
        return {
          slug,
          p,
          r: ritmo(p, decorrido) as Ritmo,
          atrasados: krs.filter((k) => k.ritmo === "atrasado" || k.ritmo === "atencao").length,
          totalKrs: krs.length,
          objetivos: doTime.length,
        };
      })
    : [];

  // Os KRs desta pessoa primeiro.
  const ordem = [...okrs].sort(
    (a, b) =>
      Number(b.krs.some((k) => k.responsavel_id === pessoaId) || b.responsavel_id === pessoaId) -
      Number(a.krs.some((k) => k.responsavel_id === pessoaId) || a.responsavel_id === pessoaId),
  );

  return (
    <Section
      icon={Goal}
      title="OKRs do time"
      to="/okrs"
      toLabel={podeConfigurar ? "Configurar" : "Ver todas"}
    >
      {gestaoGeral && porTime.length > 0 && (
        <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {porTime.map((t) => (
            <div key={t.slug} className="rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <span className="flex-1 text-[13px] font-semibold">{nomeDaEquipe(t.slug)}</span>
                <ChipDoRitmo r={t.r} />
              </div>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {t.p == null ? "—" : `${Math.round(t.p * 100)}%`}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {t.objetivos} objetivo{t.objetivos === 1 ? "" : "s"} · {t.totalKrs} KRs
                {t.atrasados ? ` · ${t.atrasados} pedem atenção` : ""}
              </p>
            </div>
          ))}
        </div>
      )}
      {res.isLoading && <Empty>Calculando os números do CRM…</Empty>}
      <div className="space-y-3">
        {ordem.map((o) => (
          <CartaoOkr
            key={o.id}
            okr={o}
            res={res.data?.find((r) => r.id === o.id)}
            nomeDe={nomeDe}
            nomeDaEquipe={nomeDaEquipe(o.equipe)}
            euId={pessoaId}
            podeEditar={d.equipesQueEdito.includes(o.equipe) && pessoaId === d.euId}
          />
        ))}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        A linha fina em cada barra marca onde o resultado deveria estar hoje, pelo tempo que já
        passou do período.{" "}
        <Link to="/okrs" className="text-primary hover:underline">
          Abrir OKRs
        </Link>
      </p>
    </Section>
  );
}
