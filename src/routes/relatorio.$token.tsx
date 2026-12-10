import { createFileRoute } from "@tanstack/react-router";
import { useState, type CSSProperties, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Lock, Mail, MessageCircle } from "lucide-react";
import { verRelatorio } from "@/lib/relatorio-compartilhado.functions";
import { nomeCurto } from "@/lib/marketing/relatorio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/relatorio/$token")({
  head: () => ({
    meta: [
      { title: "Relatório de campanha | Grou" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Relatorio,
});

type Resp = Awaited<ReturnType<typeof verRelatorio>>;
type Dados = Extract<Resp, { precisa_senha: false }>;
type R = Dados["relatorio"];
type Marca = "grou" | "lumi" | "neutra";

const MARCAS: Record<Marca, { nome: string; vars: CSSProperties; fonte: string; rodape: string }> =
  {
    grou: {
      nome: "Grou",
      fonte: "'DM Sans', system-ui, sans-serif",
      rodape: "Relatório gerado pelo Compass, da Grou.",
      vars: {
        "--m-tinta": "oklch(0.219 0.11 266.6)",
        "--m-forte": "oklch(0.284 0.141 266.5)",
        "--m-destaque": "oklch(0.671 0.086 185.5)",
        "--m-suave": "oklch(0.219 0.11 266.6 / 0.06)",
      } as CSSProperties,
    },
    lumi: {
      nome: "o Lumi",
      fonte: "'Figtree', 'DM Sans', system-ui, sans-serif",
      rodape: "Relatório de campanha do Lumi, by Grou.",
      vars: {
        "--m-tinta": "#0B2A63",
        "--m-forte": "#0E398D",
        "--m-destaque": "#5FB82A",
        "--m-suave": "rgba(14,57,141,0.06)",
      } as CSSProperties,
    },
    neutra: {
      nome: "",
      fonte: "system-ui, -apple-system, 'Segoe UI', sans-serif",
      rodape: "",
      vars: {
        "--m-tinta": "#1f2937",
        "--m-forte": "#374151",
        "--m-destaque": "#2563eb",
        "--m-suave": "rgba(31,41,55,0.05)",
      } as CSSProperties,
    },
  };

const num = (v: number) => v.toLocaleString("pt-BR");
const pct = (v: number) =>
  `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const brl = (v: number) =>
  v.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const dataHora = (s: string | null) =>
  s
    ? new Date(s).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "America/Sao_Paulo",
      })
    : "";
const veredito: Record<string, string> = {
  significativo: "Diferença real (95% de confiança)",
  indicio: "Indício de diferença (90% de confiança)",
  inconclusivo: "Empate técnico até agora",
  amostra_pequena: "Amostra ainda pequena para concluir",
};

function Relatorio() {
  const { token } = Route.useParams();
  const ver = useServerFn(verRelatorio);
  const [senha, setSenha] = useState<string | undefined>();
  const [digitada, setDigitada] = useState("");
  const q = useQuery({
    queryKey: ["relatorio", token, senha],
    queryFn: () => ver({ data: { token, senha } }),
    retry: false,
    refetchOnWindowFocus: false,
  });

  if (q.isLoading)
    return (
      <Tela marca="neutra">
        <div className="flex items-center gap-2 py-24 text-sm text-[#6b7280]">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando relatório…
        </div>
      </Tela>
    );
  if (q.error)
    return (
      <Tela marca="neutra">
        <p className="py-24 text-center text-sm text-[#6b7280]">{(q.error as Error).message}</p>
      </Tela>
    );
  const d = q.data!;
  if (d.precisa_senha) {
    const m = (d.marca as Marca) ?? "neutra";
    return (
      <Tela marca={m}>
        <form
          className="mx-auto max-w-sm space-y-3 py-20"
          onSubmit={(e) => {
            e.preventDefault();
            setSenha(digitada);
          }}
        >
          <Lock className="h-6 w-6 text-[var(--m-forte)]" />
          <h1 className="text-xl font-semibold text-[var(--m-tinta)]">{d.titulo}</h1>
          <p className="text-sm text-[#6b7280]">Este relatório pede uma senha.</p>
          <Input
            type="password"
            autoFocus
            value={digitada}
            onChange={(e) => setDigitada(e.target.value)}
            placeholder="Senha"
          />
          {"senha_errada" in d && d.senha_errada && (
            <p className="text-sm text-red-600">Senha incorreta.</p>
          )}
          <Button type="submit" className="w-full bg-[var(--m-forte)] hover:bg-[var(--m-tinta)]">
            Ver relatório
          </Button>
        </form>
      </Tela>
    );
  }
  return (
    <Tela marca={d.marca}>
      <Conteudo r={d.relatorio} modo={d.modo} fotoEm={d.foto_em} marca={d.marca} />
    </Tela>
  );
}

function Tela({ marca, children }: { marca: Marca; children: ReactNode }) {
  const m = MARCAS[marca] ?? MARCAS.neutra;
  return (
    <div
      className="min-h-screen bg-[#f6f7f9] text-[#111827] print:bg-white"
      style={{ ...m.vars, fontFamily: m.fonte }}
    >
      {marca === "lumi" && (
        // eslint-disable-next-line react/no-unknown-property
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700&display=swap"
        />
      )}
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</div>
    </div>
  );
}

function Cartao({
  titulo,
  children,
  nota,
}: {
  titulo: string;
  children: ReactNode;
  nota?: string;
}) {
  return (
    <section className="break-inside-avoid rounded-xl border border-[#e5e7eb] bg-white p-5">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--m-forte)]">
        {titulo}
      </h2>
      {children}
      {nota && <p className="mt-3 text-xs text-[#6b7280]">{nota}</p>}
    </section>
  );
}

function Kpi({ rotulo, valor, sub }: { rotulo: string; valor: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
      <div className="text-xs text-[#6b7280]">{rotulo}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-[var(--m-tinta)]">{valor}</div>
      {sub && <div className="text-xs text-[#6b7280]">{sub}</div>}
    </div>
  );
}

function Conteudo({
  r,
  modo,
  fotoEm,
  marca,
}: {
  r: R;
  modo: "ao_vivo" | "foto";
  fotoEm: string | null;
  marca: Marca;
}) {
  const t = r.totais;
  const m = MARCAS[marca] ?? MARCAS.neutra;
  const nomeCampanha = (id: string) =>
    nomeCurto(r.emails.find((e) => e.campanha_id === id)?.nome ?? "");
  return (
    <div className="space-y-5">
      <header className="space-y-1">
        {m.nome && (
          <div className="text-xs font-semibold uppercase tracking-widest text-[var(--m-destaque)]">
            Relatório de campanha · {marca === "lumi" ? "Lumi" : m.nome}
          </div>
        )}
        <h1 className="text-2xl font-semibold text-[var(--m-tinta)] sm:text-3xl">{r.titulo}</h1>
        <p className="text-sm text-[#6b7280]">
          {modo === "foto"
            ? `Números congelados em ${dataHora(fotoEm)}.`
            : `Números ao vivo, atualizados em ${dataHora(r.gerado_em)}.`}
          {r.plano?.inicio && ` Período do plano: ${r.plano.inicio.split("-").reverse().join("/")}`}
          {r.plano?.fim && ` a ${r.plano.fim.split("-").reverse().join("/")}.`}
        </p>
      </header>

      {r.emails.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi rotulo="E-mails enviados" valor={num(t.enviados)} />
            <Kpi rotulo="Pessoas que abriram" valor={num(t.aberturas)} sub={pct(t.taxa_abertura)} />
            <Kpi rotulo="Pessoas que clicaram" valor={num(t.cliques)} sub={pct(t.taxa_clique)} />
            <Kpi
              rotulo="Clique por abertura"
              valor={pct(t.clique_por_abertura)}
              sub={`${num(t.descadastros)} descadastros`}
            />
          </div>

          <Cartao
            titulo={r.emails.length > 1 ? "Comparativo das versões" : "Resultado"}
            nota={
              t.robos_aberturas + t.robos_cliques > 0
                ? `Os números contam pessoas. Descontamos ${num(t.robos_aberturas)} aberturas e ${num(t.robos_cliques)} cliques feitos por filtros de segurança de e-mail corporativo, que abrem e clicam automaticamente segundos após a entrega.`
                : "Os números contam pessoas, sem as aberturas e cliques automáticos de filtros de segurança."
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-[#6b7280]">
                    <th className="py-2 pr-3 font-medium">Versão</th>
                    <th className="py-2 pr-3 text-right font-medium">Enviados</th>
                    <th className="py-2 pr-3 text-right font-medium">Abertura</th>
                    <th className="py-2 pr-3 text-right font-medium">Clique</th>
                    <th className="py-2 pr-3 text-right font-medium">Respostas</th>
                    <th className="py-2 text-right font-medium">Descadastros</th>
                  </tr>
                </thead>
                <tbody>
                  {r.emails.map((e) => (
                    <tr key={e.campanha_id} className="border-b last:border-0 align-top">
                      <td className="py-2 pr-3">
                        <div className="font-medium">{e.nome}</div>
                        <div className="text-xs text-[#6b7280]">{e.assunto}</div>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{num(e.enviados)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {pct(e.enviados ? e.aberturas / e.enviados : 0)}
                        <div className="text-xs text-[#6b7280]">{num(e.aberturas)} pessoas</div>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {pct(e.enviados ? e.cliques / e.enviados : 0)}
                        <div className="text-xs text-[#6b7280]">{num(e.cliques)} pessoas</div>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{num(e.respostas)}</td>
                      <td className="py-2 text-right tabular-nums">{num(e.descadastros)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {r.testes.length > 0 && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {r.testes.flatMap((x) =>
                  (
                    [
                      ["Abertura", x.abertura],
                      ["Clique", x.clique],
                    ] as const
                  ).map(([rot, tt]) => (
                    <div
                      key={`${x.b}-${rot}`}
                      className="rounded-lg bg-[var(--m-suave)] p-3 text-sm"
                    >
                      <div className="text-xs text-[#6b7280]">
                        Teste A/B · {rot}: {nomeCurto(x.a)} × {nomeCurto(x.b)}
                      </div>
                      <div className="mt-1 font-medium text-[var(--m-tinta)]">
                        {tt.lider
                          ? `${nomeCurto(tt.lider === "a" ? x.a : x.b)} na frente por ${Math.abs(tt.diferenca_pp).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} p.p.`
                          : "Empatadas"}
                      </div>
                      <div className="text-xs text-[#6b7280]">{veredito[tt.nivel]}</div>
                    </div>
                  )),
                )}
              </div>
            )}
          </Cartao>

          {r.horas.some((h) => h.aberturas + h.cliques > 0) && (
            <Cartao
              titulo="Primeiras 48 horas"
              nota="Pessoas que abriram (barra cheia) e clicaram (barra clara) a cada hora, no horário de Brasília."
            >
              <Horas horas={r.horas} />
            </Cartao>
          )}

          {r.links.length > 0 && (
            <Cartao titulo="Onde as pessoas clicaram">
              <ul className="space-y-2 text-sm">
                {r.links.map((l) => {
                  const max = r.links[0].pessoas || 1;
                  return (
                    <li key={`${l.campanha_id}-${l.rotulo}`}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate">
                          {l.rotulo}
                          {r.emails.length > 1 && (
                            <span className="text-xs text-[#6b7280]">
                              {" "}
                              · {nomeCampanha(l.campanha_id)}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 tabular-nums">{num(l.pessoas)} pessoas</span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-[#eef0f3]">
                        <div
                          className="h-1.5 rounded-full bg-[var(--m-destaque)]"
                          style={{ width: `${(l.pessoas / max) * 100}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Cartao>
          )}
        </>
      )}

      {r.whatsapp.length > 0 && (
        <Cartao titulo="WhatsApp">
          <div className="space-y-3">
            {r.whatsapp.map((w) => (
              <div key={w.nome} className="text-sm">
                <div className="flex items-center gap-2 font-medium">
                  <MessageCircle className="h-4 w-4 text-[var(--m-destaque)]" /> {w.nome}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Kpi rotulo="Enviadas" valor={num(w.enviados)} />
                  <Kpi rotulo="Entregues" valor={num(w.entregues)} />
                  <Kpi
                    rotulo="Lidas"
                    valor={num(w.lidos)}
                    sub={pct(w.entregues ? w.lidos / w.entregues : 0)}
                  />
                  <Kpi rotulo="Respostas" valor={num(w.respostas)} />
                </div>
                {w.botoes.length > 0 && (
                  <p className="mt-2 text-xs text-[#6b7280]">
                    Botões: {w.botoes.map((b) => `${b.texto} (${num(b.cliques)})`).join(" · ")}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Cartao>
      )}

      {r.funil && (
        <Cartao
          titulo="Do envio ao negócio"
          nota="Empresas que receberam a campanha e avançaram no comercial dentro da janela de atribuição (até 30 dias depois do último envio)."
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Kpi rotulo="Empresas com retorno" valor={num(r.funil.empresas)} />
            <Kpi rotulo="Negócios" valor={num(r.funil.negocios)} />
            <Kpi rotulo="Reuniões" valor={num(r.funil.reunioes)} />
            <Kpi rotulo="Propostas" valor={num(r.funil.propostas)} />
            <Kpi
              rotulo="Ganhos"
              valor={num(r.funil.ganhos)}
              sub={r.funil.valor ? brl(r.funil.valor) : undefined}
            />
          </div>
        </Cartao>
      )}

      {r.dias.length > 1 && (
        <Cartao titulo="Dia a dia">
          <div className="space-y-1 text-xs">
            {r.dias.map((d) => (
              <div
                key={d.dia}
                className="grid grid-cols-[52px_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[52px_minmax(0,1fr)_260px]"
              >
                <span>{d.dia.split("-").reverse().slice(0, 2).join("/")}</span>
                <div className="h-2 rounded-full bg-[#eef0f3]">
                  <div
                    className="h-2 rounded-full bg-[var(--m-forte)]"
                    style={{
                      width: `${(d.aberturas / Math.max(1, ...r.dias.map((x) => x.aberturas))) * 100}%`,
                    }}
                  />
                </div>
                <span className="col-span-2 text-[#6b7280] sm:col-span-1">
                  {num(d.envios)} envios · {num(d.aberturas)} abriram · {num(d.cliques)} clicaram ·{" "}
                  {num(d.respostas)} respostas
                </span>
              </div>
            ))}
          </div>
        </Cartao>
      )}

      {r.pecas.length > 0 && (
        <Cartao titulo={r.pecas.length > 1 ? "As versões enviadas" : "O e-mail enviado"}>
          <div className={`grid gap-4 ${r.pecas.length > 1 ? "lg:grid-cols-2" : ""}`}>
            {r.pecas.map((p) => (
              <div key={p.campanha_id} className="min-w-0 space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Mail className="h-4 w-4 text-[var(--m-destaque)]" /> {p.nome}
                </div>
                <dl className="grid grid-cols-[90px_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-xs">
                  <dt className="text-[#6b7280]">Remetente</dt>
                  <dd>{p.remetente}</dd>
                  <dt className="text-[#6b7280]">Assunto</dt>
                  <dd>{p.assunto}</dd>
                  {p.preheader && (
                    <>
                      <dt className="text-[#6b7280]">Prévia</dt>
                      <dd>{p.preheader}</dd>
                    </>
                  )}
                  {p.iniciada_em && (
                    <>
                      <dt className="text-[#6b7280]">Envio</dt>
                      <dd>{dataHora(p.iniciada_em)}</dd>
                    </>
                  )}
                </dl>
                <iframe
                  title={`Prévia: ${p.nome}`}
                  sandbox=""
                  srcDoc={p.html}
                  className="h-[560px] w-full rounded-lg border border-[#e5e7eb] bg-white"
                />
              </div>
            ))}
          </div>
        </Cartao>
      )}

      <footer className="pb-6 pt-2 text-center text-xs text-[#9ca3af]">
        {m.rodape} Nenhum dado pessoal de contatos aparece neste relatório.
      </footer>
    </div>
  );
}

function Horas({ horas }: { horas: R["horas"] }) {
  const max = Math.max(1, ...horas.map((h) => h.aberturas));
  const larg = 100 / Math.max(horas.length, 12);
  return (
    <div className="overflow-x-auto">
      <svg
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        className="h-40 w-full min-w-[480px]"
        role="img"
        aria-label="Aberturas e cliques por hora"
      >
        {horas.map((h, i) => {
          const ha = (h.aberturas / max) * 38;
          const hc = (h.cliques / max) * 38;
          return (
            <g key={h.hora}>
              <rect
                x={i * larg + larg * 0.1}
                y={40 - ha}
                width={larg * 0.8}
                height={ha}
                fill="var(--m-forte)"
              >
                <title>{`${dataHora(h.hora)}: ${h.aberturas} abriram, ${h.cliques} clicaram`}</title>
              </rect>
              <rect
                x={i * larg + larg * 0.25}
                y={40 - hc}
                width={larg * 0.5}
                height={hc}
                fill="var(--m-destaque)"
                opacity={0.85}
              />
            </g>
          );
        })}
      </svg>
      <div className="flex min-w-[480px] justify-between text-[10px] text-[#6b7280]">
        {[...new Set([0, Math.floor(horas.length / 2), horas.length - 1])].map((i) => (
          <span key={i}>{dataHora(horas[i]?.hora ?? null)}</span>
        ))}
      </div>
    </div>
  );
}
