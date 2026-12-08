import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ExternalLink, Globe, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSiteEBlog } from "@/lib/site-analytics.functions";

export const Route = createFileRoute("/_app/site-e-blog")({
  component: SiteEBlogPage,
  head: () => ({ meta: [{ title: "Site e blog | Grou Compass" }] }),
});

type Periodo = "7d" | "28d" | "90d" | "mes" | "personalizado";
const ROTULO: Record<Periodo, string> = {
  "7d": "Últimos 7 dias",
  "28d": "Últimos 28 dias",
  "90d": "Últimos 90 dias",
  mes: "Este mês",
  personalizado: "Personalizado",
};
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const num = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR"));
const pct = (a: number, b: number) =>
  b ? `${((a / b) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—";
const tempo = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min ${s % 60}s` : `${s}s`);
const diaBr = (d: string) => d.split("-").reverse().slice(0, 2).join("/");

function intervalo(p: Periodo, de: string, ate: string) {
  const hoje = new Date();
  // Dados do Google fecham com 1 a 2 dias de atraso: o padrão termina ontem.
  const ontem = new Date(hoje.getTime() - 86400000);
  if (p === "personalizado") return de <= ate ? { de, ate } : { de: ate, ate: de };
  if (p === "mes")
    return { de: iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), ate: iso(hoje) };
  const dias = p === "7d" ? 7 : p === "28d" ? 28 : 90;
  return { de: iso(new Date(ontem.getTime() - (dias - 1) * 86400000)), ate: iso(ontem) };
}

function SiteEBlogPage() {
  const fn = useServerFn(getSiteEBlog);
  const [periodo, setPeriodo] = useState<Periodo>("28d");
  const [de, setDe] = useState(() => iso(new Date(Date.now() - 28 * 86400000)));
  const [ate, setAte] = useState(() => iso(new Date(Date.now() - 86400000)));
  const [forcar, setForcar] = useState(0);
  const p = useMemo(() => intervalo(periodo, de, ate), [periodo, de, ate]);
  const q = useQuery({
    queryKey: ["site-e-blog", p.de, p.ate, forcar],
    queryFn: () => fn({ data: { ...p, atualizar: forcar > 0 } }),
    staleTime: 5 * 60_000,
  });
  const d = q.data;
  const site = d?.site && d.site.ok ? d.site : null;
  const google = d?.google && d.google.ok ? d.google : null;
  const falhas = [d?.site, d?.google].filter(
    (x): x is { ok: false; erro: string; configurar: boolean } => !!x && !x.ok,
  );

  const serie = useMemo(() => {
    const m = new Map<string, { data: string; visitas: number; cliques: number }>();
    for (const x of site?.porDia ?? [])
      m.set(x.data, { data: x.data, visitas: x.visitas, cliques: 0 });
    for (const x of google?.porDia ?? []) {
      const v = m.get(x.data) ?? { data: x.data, visitas: 0, cliques: 0 };
      v.cliques = x.cliques;
      m.set(x.data, v);
    }
    return [...m.values()].sort((a, b) => a.data.localeCompare(b.data));
  }, [site, google]);

  return (
    <div className="mx-auto max-w-[1200px] space-y-4 p-4 lg:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            <Globe className="h-5 w-5 text-muted-foreground" /> Site e blog
          </h1>
          <p className="text-[12px] text-muted-foreground">
            Acessos do grougp.com.br (Google Analytics) e buscas no Google (Search Console), com
            cada post do blog. Os dados do Google fecham com 1 a 2 dias de atraso.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <select
            value={periodo}
            onChange={(e) => setPeriodo(e.target.value as Periodo)}
            className="h-8 rounded-md border bg-background px-2"
            aria-label="Período"
          >
            {(Object.keys(ROTULO) as Periodo[]).map((k) => (
              <option key={k} value={k}>
                {ROTULO[k]}
              </option>
            ))}
          </select>
          {periodo === "personalizado" && (
            <>
              <input
                type="date"
                value={de}
                max={ate}
                onChange={(e) => e.target.value && setDe(e.target.value)}
                className="h-8 rounded-md border bg-background px-2"
                aria-label="Data inicial"
              />
              <span className="text-muted-foreground">a</span>
              <input
                type="date"
                value={ate}
                min={de}
                onChange={(e) => e.target.value && setAte(e.target.value)}
                className="h-8 rounded-md border bg-background px-2"
                aria-label="Data final"
              />
            </>
          )}
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => setForcar((x) => x + 1)}
            disabled={q.isFetching}
          >
            <RefreshCw className={`mr-1 h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} />{" "}
            Atualizar
          </Button>
        </div>
      </header>

      {q.isLoading && <p className="text-[13px] text-muted-foreground">Carregando…</p>}
      {q.error && (
        <p className="text-[13px] text-destructive">
          {q.error instanceof Error ? q.error.message : "Não deu para carregar"}
        </p>
      )}

      {falhas.length > 0 && (
        <section className="surface-panel space-y-2 border-amber-500/40 p-4 text-[13px]">
          <p className="font-medium">Falta liberar o acesso ao Google</p>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            {falhas.map((f, i) => (
              <li key={i}>{f.erro}</li>
            ))}
          </ul>
          {falhas.some((f) => f.configurar) && (
            <ol className="list-decimal space-y-1 pl-5 text-[12px] text-muted-foreground">
              <li>
                No Google Analytics da Grou: Admin → Acesso à propriedade → adicionar{" "}
                <strong className="text-foreground">
                  {d?.contaDeServico ?? "a conta de serviço do Compass"}
                </strong>{" "}
                como Leitor. Em Admin → Detalhes da propriedade, copie o número da propriedade e
                cadastre no secret <code>GA4_PROPERTY_ID</code> (Lovable Cloud → Secrets).
              </li>
              <li>
                No Search Console (grougp.com.br): Configurações → Usuários e permissões → adicionar
                o mesmo e-mail, com permissão restrita.
              </li>
            </ol>
          )}
        </section>
      )}

      {(site || google) && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi
            rotulo="Visitas"
            valor={num(site?.total.visitas)}
            dica={site ? `${num(site.total.pessoas)} pessoas` : ""}
          />
          <Kpi
            rotulo="Páginas vistas"
            valor={num(site?.total.paginas)}
            dica={site ? `${num(d?.blog.total.visualizacoes)} no blog` : ""}
          />
          <Kpi
            rotulo="Cliques no Google"
            valor={num(google?.total.cliques)}
            dica={
              google
                ? `${num(google.total.aparicoes)} aparições · posição ${google.total.posicao ?? "—"}`
                : ""
            }
          />
          <Kpi
            rotulo="Visitas vindas de IAs"
            valor={num(site?.ia.visitas)}
            dica={
              site
                ? site.ia.fontes
                    .slice(0, 2)
                    .map((f) => f.fonte)
                    .join(", ") || "nenhuma"
                : ""
            }
          />
        </div>
      )}

      {serie.length > 1 && (
        <section className="surface-panel p-4">
          <p className="section-label mb-2">Visitas e cliques no Google por dia</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={serie}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="data" tickFormatter={diaBr} tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} width={40} />
                <Tooltip labelFormatter={(l) => diaBr(String(l))} />
                <Line
                  type="monotone"
                  dataKey="visitas"
                  name="Visitas"
                  stroke="#1b3fd6"
                  dot={false}
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="cliques"
                  name="Cliques no Google"
                  stroke="#12a594"
                  dot={false}
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {d && d.blog.posts.length > 0 && (
        <section className="surface-panel space-y-2 p-4">
          <p className="section-label">
            Blog · {d.blog.total.posts} posts com acesso · {num(d.blog.total.visualizacoes)}{" "}
            visualizações · {num(d.blog.total.cliques)} cliques no Google ·{" "}
            {num(d.blog.total.conversoes)} conversões
          </p>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Post</th>
                  <th className="text-right">Visualizações</th>
                  <th className="text-right">Pessoas</th>
                  <th className="text-right">Tempo médio</th>
                  <th className="text-right">Entradas pelo post</th>
                  <th className="text-right">Conversões</th>
                  <th className="text-right">Cliques no Google</th>
                  <th className="text-right">Aparições</th>
                  <th className="text-right">CTR</th>
                  <th className="text-right">Posição</th>
                </tr>
              </thead>
              <tbody>
                {d.blog.posts.map((p) => (
                  <tr key={p.slug}>
                    <td className="max-w-[320px]">
                      <a
                        href={`https://grougp.com.br${p.caminho}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        {p.slug.replace(/-/g, " ")} <ExternalLink className="h-3 w-3" />
                      </a>
                    </td>
                    <td className="text-right tabular-nums">{num(p.visualizacoes)}</td>
                    <td className="text-right tabular-nums">{num(p.pessoas)}</td>
                    <td className="text-right tabular-nums">
                      {p.tempoMedio ? tempo(p.tempoMedio) : "—"}
                    </td>
                    <td className="text-right tabular-nums">{num(p.entradas)}</td>
                    <td className="text-right tabular-nums">{num(p.conversoes)}</td>
                    <td className="text-right tabular-nums">{num(p.cliques)}</td>
                    <td className="text-right tabular-nums">{num(p.aparicoes)}</td>
                    <td className="text-right tabular-nums">{pct(p.cliques, p.aparicoes)}</td>
                    <td className="text-right tabular-nums">{p.posicao ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Conversões: eventos-chave do Google Analytics (ex.: formulário enviado) de quem entrou
            no site pelo post.
          </p>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {site && (
          <Lista
            titulo="De onde vêm as visitas"
            linhas={site.canais.map((c) => [c.canal, num(c.visitas)])}
          />
        )}
        {google && (
          <Lista
            titulo="O que buscaram no Google"
            linhas={google.buscas
              .slice(0, 20)
              .map((b) => [b.busca, `${num(b.cliques)} cliques · ${num(b.aparicoes)} aparições`])}
          />
        )}
        {site && (
          <Lista
            titulo="Páginas mais vistas"
            linhas={site.paginas.slice(0, 20).map((p) => [p.pagina, num(p.visualizacoes)])}
          />
        )}
        {site && site.ia.fontes.length > 0 && (
          <Lista
            titulo="Visitas vindas de IAs"
            linhas={site.ia.fontes.map((f) => [f.fonte, num(f.visitas)])}
          />
        )}
      </div>
    </div>
  );
}

function Kpi({ rotulo, valor, dica }: { rotulo: string; valor: string; dica?: string }) {
  return (
    <div className="surface-panel p-3">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{rotulo}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{valor}</p>
      {dica && <p className="text-[11px] text-muted-foreground">{dica}</p>}
    </div>
  );
}

function Lista({ titulo, linhas }: { titulo: string; linhas: Array<[string, string]> }) {
  return (
    <section className="surface-panel p-4">
      <p className="section-label mb-2">{titulo}</p>
      {linhas.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">Nada no período.</p>
      ) : (
        <ul className="divide-y divide-border/60 text-[13px]">
          {linhas.map(([a, b], i) => (
            <li key={i} className="flex justify-between gap-3 py-1.5">
              <span className="truncate">{a}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{b}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
