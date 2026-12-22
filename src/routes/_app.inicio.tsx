import { createFileRoute, Link } from "@tanstack/react-router";
import { ContasComAlerta } from "@/components/inicio/contas-com-alerta";
import { FaixaMetasSdr, TabelaMetasNoInicio } from "@/components/sdr/metas-sdr";
import { OkrsNoInicio } from "@/components/okrs/okrs-no-inicio";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Briefcase,
  CalendarClock,
  Handshake,
  KanbanSquare,
  LifeBuoy,
  Send,
  SlidersHorizontal,
  Target,
  Trophy,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/use-auth";
import { useVisualLigado } from "@/lib/use-visual";
import { useCurrentRole } from "@/lib/use-role";
import {
  getWelcome,
  salvarBlocosDoInicio,
  type BlocoInicio,
  type GestaoComercialMetrics,
} from "@/lib/welcome.functions";
import { accessLabel, TEAM_COLORS } from "@/lib/teams";
import { moeda } from "@/lib/comercial/metas";
import { CsHomeSections, Empty, Section } from "@/components/cs/cs-home";
import { InicioAcoes } from "@/components/inicio/inicio-acoes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_app/inicio")({
  component: WelcomePage,
  head: () => ({
    meta: [
      { title: "Início | Grou Compass" },
      {
        name: "description",
        content: "Boas-vindas: as métricas mais importantes para você, no período que escolher.",
      },
    ],
  }),
});

type Period = "hoje" | "semana" | "mes" | "30d" | "personalizado";
const PERIOD_LABEL: Record<Period, string> = {
  hoje: "Hoje",
  semana: "Esta semana",
  mes: "Este mês",
  "30d": "Últimos 30 dias",
  personalizado: "Personalizado",
};

const isoLocal = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const diaBr = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

function periodRange(p: Period, de?: string, ate?: string): { from: Date; to: Date } {
  const now = new Date();
  if (p === "personalizado" && de && ate) {
    const [a, b] = de <= ate ? [de, ate] : [ate, de];
    const from = new Date(`${a}T00:00:00`);
    const fim = new Date(`${b}T00:00:00`);
    return { from, to: new Date(fim.getTime() + 86400000) };
  }
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (p === "hoje") return { from: start, to: new Date(start.getTime() + 86400000) };
  if (p === "semana")
    return {
      from: startOfWeek(now, { weekStartsOn: 1 }),
      to: new Date(endOfWeek(now, { weekStartsOn: 1 }).getTime() + 1),
    };
  if (p === "mes") return { from: startOfMonth(now), to: new Date(endOfMonth(now).getTime() + 1) };
  return {
    from: new Date(start.getTime() - 29 * 86400000),
    to: new Date(start.getTime() + 86400000),
  };
}

function greeting(d: Date) {
  const h = d.getHours();
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

const pct = (v: number | null) => (v === null ? "—" : `${v}%`);

/**
 * Tela de boas-vindas. O que aparece depende do que a pessoa faz:
 *  - SDR: leads no nome dela, abordagens, agendas marcadas, SLA, pipeline, próximas reuniões
 *  - Executivo: reuniões marcadas para ela, carteira comercial, tarefas
 *  - CS: carteira por sinaleira, tarefas, contatos — e os blocos do dia (tarefas, cadência, alertas, feed)
 *  - Gestão: além das próprias, a tabela do time de SDR e o seletor de pessoa
 */
function WelcomePage() {
  const minimal = useVisualLigado();
  const { user } = useAuth();
  const role = useCurrentRole();
  const fn = useServerFn(getWelcome);
  const [period, setPeriod] = useState<Period>("semana");
  const [who, setWho] = useState<string>("me");
  // Período personalizado: do 1º dia do mês até hoje, para começar.
  const [de, setDe] = useState(() => isoLocal(startOfMonth(new Date())));
  const [ate, setAte] = useState(() => isoLocal(new Date()));
  const range = useMemo(() => periodRange(period, de, ate), [period, de, ate]);
  const rotuloPeriodo =
    period === "personalizado"
      ? `de ${diaBr(de <= ate ? de : ate)} a ${diaBr(de <= ate ? ate : de)}`
      : PERIOD_LABEL[period].toLowerCase();

  const q = useQuery({
    queryKey: ["welcome", user?.id, period, who, ...(period === "personalizado" ? [de, ate] : [])],
    queryFn: () =>
      fn({
        data: {
          from: range.from.toISOString(),
          to: range.to.toISOString(),
          ...(who !== "me" ? { userId: who } : {}),
        },
      }),
    enabled: !!user,
    staleTime: 60_000,
  });
  const d = q.data;
  const viewingSelf = !d || d.viewing.id === d.me.id;
  const firstName = (d?.me.name ?? "").split(" ")[0];

  return (
    <div className="mx-auto max-w-[1240px] space-y-6 p-4 lg:p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1
            className={
              minimal
                ? "page-title text-xl"
                : "text-[34px] leading-tight font-bold tracking-tight text-primary"
            }
          >
            {greeting(new Date())}
            {firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="mt-1 text-[15px] text-muted-foreground first-letter:uppercase">
            {format(new Date(), "EEEE, d 'de' MMMM", { locale: ptBR })}
          </p>
          {d && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {viewingSelf ? null : (
                <span className="text-[12px] text-muted-foreground">Vendo {d.viewing.name} ·</span>
              )}
              {d.viewing.memberships.map((m) => (
                <span
                  key={m.team}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    TEAM_COLORS[m.cor]?.chip ?? TEAM_COLORS.slate.chip
                  }`}
                >
                  {m.team} · {m.access.map(accessLabel).join(", ")}
                </span>
              ))}
              {d.viewing.isManager && d.viewing.memberships.length === 0 && (
                <Badge variant="secondary">Gestão</Badge>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {d?.me.isManager && d.pickable.length > 0 && (
            <Select value={who} onValueChange={setWho}>
              <SelectTrigger className="h-8 w-52 text-xs">
                <Users className="mr-1 h-3.5 w-3.5 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="me">Minhas métricas</SelectItem>
                {d.pickable
                  .filter((p) => p.id !== d.me.id)
                  .map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                      <span className="ml-1 text-muted-foreground">
                        · {p.teams.map((t) => t.access.map(accessLabel).join("/")).join(", ")}
                      </span>
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          )}
          {d && viewingSelf && (
            <EscolherBlocos disponiveis={d.disponiveis} escolhidos={d.blocosEscolhidos} />
          )}
          <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
            <SelectTrigger className="h-8 w-40 text-xs">
              <CalendarClock className="mr-1 h-3.5 w-3.5 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
                <SelectItem key={p} value={p}>
                  {PERIOD_LABEL[p]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {period === "personalizado" && (
            <div className="flex items-center gap-1 text-xs">
              <input
                type="date"
                aria-label="Data inicial"
                className="h-8 rounded-md border bg-background px-2"
                value={de}
                max={ate}
                onChange={(e) => e.target.value && setDe(e.target.value)}
              />
              <span className="text-muted-foreground">a</span>
              <input
                type="date"
                aria-label="Data final"
                className="h-8 rounded-md border bg-background px-2"
                value={ate}
                min={de}
                onChange={(e) => e.target.value && setAte(e.target.value)}
              />
            </div>
          )}
        </div>
      </header>

      {q.isLoading && <Empty>Carregando suas métricas…</Empty>}
      {q.error && <Empty>{q.error instanceof Error ? q.error.message : "Erro ao carregar"}</Empty>}

      {d &&
        !d.show.alertas &&
        !d.show.sdr &&
        !d.show.executivo &&
        !d.show.cs &&
        !d.show.gestaoSdr &&
        !d.show.gestaoComercial &&
        !d.show.okrs && (
          <Section icon={LifeBuoy} title={d.blocosEscolhidos ? "Nada escolhido" : "Sem time ainda"}>
            <Empty>
              {d.blocosEscolhidos
                ? "Você escondeu todos os blocos. Use “Personalizar” no topo para escolher o que ver."
                : viewingSelf
                  ? "Seu usuário ainda não está em nenhum time. Peça à gestão para incluir você em Administração → Usuários."
                  : "Essa pessoa ainda não está em nenhum time."}
            </Empty>
          </Section>
        )}

      {/* Gestão: contas com algo pedindo ação em algum time. */}
      {d?.show.alertas && viewingSelf && <ContasComAlerta />}

      {d?.show.okrs && (
        <OkrsNoInicio
          equipes={d.viewing.equipes}
          gestaoGeral={viewingSelf && d.me.isManager}
          pessoaId={d.viewing.id}
        />
      )}

      {/* ---------------- SDR: o que fazer agora ---------------- */}
      {d?.sdr && (
        <InicioAcoes
          userId={viewingSelf ? undefined : d.viewing.id}
          agendasNoPeriodo={d.sdr.marcadas}
          periodo={rotuloPeriodo}
          slaDentroPct={d.sdr.slaDentroPct}
        />
      )}

      {/* ---------------- SDR ---------------- */}
      {d?.sdr && <FaixaMetasSdr userId={viewingSelf ? undefined : d.viewing.id} />}
      {d?.sdr && (
        <Section
          icon={KanbanSquare}
          title={`SDR · ${rotuloPeriodo}`}
          to="/kanban"
          toLabel="Ver pipeline"
        >
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Metric label="Leads novos" value={d.sdr.novos} hint="no meu nome" />
            <Metric label="Abordados" value={d.sdr.abordados} hint="1º toque feito" />
            <Metric
              label="Agendas marcadas"
              value={d.sdr.marcadas}
              hint={`taxa ${pct(d.sdr.taxaAgendamento)} dos abordados`}
              tone={d.sdr.marcadas > 0 ? "good" : undefined}
            />
            <Metric
              label="Reuniões no período"
              value={d.sdr.reunioesNoPeriodo}
              hint="pela data da reunião"
            />
            <Metric
              label="SLA 1º toque"
              value={pct(d.sdr.slaDentroPct)}
              hint={
                d.sdr.slaMediaMin !== null
                  ? `média ${d.sdr.slaMediaMin} min · ${d.sdr.slaAmostra} leads`
                  : "sem abordagens no período"
              }
              tone={
                d.sdr.slaDentroPct !== null
                  ? d.sdr.slaDentroPct >= 80
                    ? "good"
                    : "warn"
                  : undefined
              }
            />
            <Metric
              label="Remarcadas"
              value={d.sdr.remarcadas}
              hint="não contam de novo como agenda"
            />
            <Metric label="Desqualificados" value={d.sdr.perdidos} />
            <Metric
              label="Mensagens WhatsApp"
              value={d.sdr.mensagensWhatsapp}
              hint="enviadas por mim"
            />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div>
              <p className="section-label mb-2">Pipeline em aberto · {d.sdr.emAberto} leads</p>
              <ul className="space-y-1.5">
                {d.sdr.pipeline.map((s) => {
                  const w = d.sdr!.emAberto ? Math.round((s.count / d.sdr!.emAberto) * 100) : 0;
                  return (
                    <li key={s.slug} className="flex items-center gap-2 text-[12px]">
                      <span className="w-40 truncate text-muted-foreground">{s.stage}</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                        <span
                          className="block h-full rounded-full bg-primary"
                          style={{ width: `${w}%` }}
                        />
                      </span>
                      <span className="w-8 text-right tabular-nums">{s.count}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div>
              <p className="section-label mb-2">Próximas reuniões</p>
              {d.sdr.proximasReunioes.length === 0 ? (
                <Empty>Nenhuma reunião marcada daqui pra frente.</Empty>
              ) : (
                <ul className="divide-y">
                  {d.sdr.proximasReunioes.map((m) => (
                    <li key={m.id} className="flex items-center gap-2 py-2 text-[12px]">
                      <div className="min-w-0 flex-1">
                        <Link
                          to="/lead/$id"
                          params={{ id: m.id }}
                          className="truncate font-medium hover:underline"
                        >
                          {m.company}
                        </Link>
                        <p className="truncate text-muted-foreground">
                          {m.name}
                          {m.executivo ? ` · com ${m.executivo}` : " · executivo a definir"}
                        </p>
                      </div>
                      <span className="whitespace-nowrap text-muted-foreground">
                        {format(new Date(m.meetingAt), "dd/MM HH:mm", { locale: ptBR })}
                      </span>
                      <Send
                        className={`h-3.5 w-3.5 ${m.conviteEnviado ? "text-emerald-500" : "text-muted-foreground/40"}`}
                        aria-label={m.conviteEnviado ? "Convite enviado" : "Convite não enviado"}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Section>
      )}

      {/* ---------------- Time de SDR (gestão) ---------------- */}
      {d?.team && (
        <Section
          icon={Users}
          title={`Time de SDR · ${rotuloPeriodo}`}
          to="/leads-analytics"
          toLabel="Performance SDR"
        >
          {d.team.length === 0 ? (
            <Empty>Ninguém com acesso SDR no time Comercial ainda.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-1.5 pr-2 font-medium">Pessoa</th>
                    <th className="py-1.5 pr-2 text-right font-medium">Novos</th>
                    <th className="py-1.5 pr-2 text-right font-medium">Abordados</th>
                    <th className="py-1.5 pr-2 text-right font-medium">Agendas</th>
                    <th className="py-1.5 pr-2 text-right font-medium">Taxa</th>
                    <th className="py-1.5 text-right font-medium">SLA 15 min</th>
                  </tr>
                </thead>
                <tbody>
                  {d.team.map((r) => (
                    <tr key={r.id} className="border-t">
                      <td className="py-1.5 pr-2">
                        <button
                          type="button"
                          className="font-medium hover:underline"
                          onClick={() => setWho(r.id)}
                        >
                          {r.name}
                        </button>
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{r.novos}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{r.abordados}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums font-semibold">
                        {r.marcadas}
                      </td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{pct(r.taxa)}</td>
                      <td className="py-1.5 text-right tabular-nums">{pct(r.slaDentroPct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <TabelaMetasNoInicio />
        </Section>
      )}

      {/* ---------------- Executivo ---------------- */}
      {d?.executivo && (
        <Section
          icon={Handshake}
          title={`Executivo comercial · ${rotuloPeriodo}`}
          to="/empresas"
          toLabel="Ver empresas"
        >
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Metric
              label="Agendas marcadas para mim"
              value={d.executivo.marcadasParaMim}
              hint="pelos SDRs"
            />
            <Metric label="Reuniões no período" value={d.executivo.reunioesNoPeriodo} />
            <Metric
              label="Carteira comercial"
              value={d.executivo.carteira.total}
              hint={`${d.executivo.carteira.verde} verde · ${d.executivo.carteira.amarelo} amarelo · ${d.executivo.carteira.vermelho} vermelho`}
              tone={d.executivo.carteira.vermelho ? "warn" : undefined}
            />
            <Metric
              label="Tarefas pendentes"
              value={d.executivo.tarefasPendentes}
              hint={
                d.executivo.tarefasAtrasadas
                  ? `${d.executivo.tarefasAtrasadas} atrasadas`
                  : "nenhuma atrasada"
              }
              tone={d.executivo.tarefasAtrasadas ? "warn" : undefined}
            />
          </div>
          <div className="mt-4">
            <p className="section-label mb-2">Próximas reuniões</p>
            {d.executivo.proximas.length === 0 ? (
              <Empty>Nenhuma reunião marcada para você.</Empty>
            ) : (
              <ul className="divide-y">
                {d.executivo.proximas.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 py-2 text-[12px]">
                    <div className="min-w-0 flex-1">
                      <Link
                        to="/lead/$id"
                        params={{ id: m.id }}
                        className="truncate font-medium hover:underline"
                      >
                        {m.company}
                      </Link>
                      <p className="truncate text-muted-foreground">
                        {m.name}
                        {m.sdr ? ` · marcada por ${m.sdr}` : ""}
                      </p>
                    </div>
                    <span className="whitespace-nowrap text-muted-foreground">
                      {format(new Date(m.meetingAt), "EEE dd/MM HH:mm", { locale: ptBR })}
                    </span>
                    <Send
                      className={`h-3.5 w-3.5 ${m.conviteEnviado ? "text-emerald-500" : "text-muted-foreground/40"}`}
                      aria-label={m.conviteEnviado ? "Convite enviado" : "Convite não enviado"}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Section>
      )}

      {/* ---------------- Gestão comercial ---------------- */}
      {d?.gestaoComercial && (
        <Section
          icon={Target}
          title={`Comercial · ${d.gestaoComercial.mesLabel}`}
          to="/comercial-analise"
          toLabel="Ver análise"
        >
          <GestaoComercialBloco g={d.gestaoComercial} />
        </Section>
      )}

      {/* ---------------- CS ---------------- */}
      {d?.cs && (
        <Section
          icon={Briefcase}
          title={`Customer Success · ${rotuloPeriodo}`}
          to="/empresas"
          toLabel="Ver carteira"
        >
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Metric
              label="Minha carteira"
              value={d.cs.carteira.total}
              hint={`${d.cs.carteira.verde} verde · ${d.cs.carteira.amarelo} amarelo · ${d.cs.carteira.vermelho} vermelho`}
              tone={d.cs.carteira.vermelho ? "warn" : undefined}
            />
            <Metric
              label="Contatos no período"
              value={d.cs.contatosNoPeriodo}
              hint={`${d.cs.reunioesNoPeriodo} reuniões`}
            />
            <Metric
              label="Alertas abertos"
              value={d.cs.alertasAbertos}
              tone={d.cs.alertasAbertos ? "warn" : undefined}
            />
            <Metric
              label="Tarefas pendentes"
              value={d.cs.tarefasPendentes}
              hint={
                d.cs.tarefasAtrasadas
                  ? `${d.cs.tarefasAtrasadas} atrasadas`
                  : `${d.cs.reunioesNoPeriodo} reuniões no período`
              }
              tone={d.cs.tarefasAtrasadas ? "warn" : undefined}
            />
          </div>
        </Section>
      )}

      {/* Blocos do dia do CS (sempre sobre a pessoa logada) */}
      {d?.show.cs && viewingSelf && !role.loading && <CsHomeSections />}
    </div>
  );
}

const NOME_DO_BLOCO: Record<BlocoInicio, string> = {
  alertas: "Contas com alerta (gestão)",
  sdr: "SDR: minhas métricas",
  gestaoSdr: "Time de SDR (gestão)",
  executivo: "Executivo comercial",
  gestaoComercial: "Comercial do mês (gestão)",
  cs: "Customer Success",
  okrs: "OKRs do time",
};

/**
 * Quem tem vários papéis (gestão, super admin) escolhe o que quer ver no
 * Início. Fica guardado por pessoa (visoes_salvas, objeto "inicio").
 */
function EscolherBlocos({
  disponiveis,
  escolhidos,
}: {
  disponiveis: Record<BlocoInicio, boolean>;
  escolhidos: BlocoInicio[] | null;
}) {
  const qc = useQueryClient();
  const salvarFn = useServerFn(salvarBlocosDoInicio);
  const opcoes = (Object.keys(NOME_DO_BLOCO) as BlocoInicio[]).filter((k) => disponiveis[k]);
  /*
   * A escolha muda na hora na tela (estado local) e é salva uma vez só, logo
   * depois do último clique. Antes cada clique salvava a lista que veio do
   * servidor; com a tela ainda recarregando, o clique seguinte desfazia o
   * anterior e parecia que nada marcava.
   */
  const [marcados, setMarcados] = useState<BlocoInicio[]>(escolhidos ?? opcoes);
  const [padrao, setPadrao] = useState(!escolhidos);
  const timer = useRef<number | null>(null);
  const salvar = useMutation({
    mutationFn: (blocos: BlocoInicio[] | null) => salvarFn({ data: { blocos } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["welcome"] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível salvar"),
  });
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );
  if (opcoes.length < 2) return null;
  const agendar = (blocos: BlocoInicio[] | null) => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => salvar.mutate(blocos), 700);
  };
  const alternar = (k: BlocoInicio) => {
    const novo = marcados.includes(k) ? marcados.filter((x) => x !== k) : [...marcados, k];
    setMarcados(novo);
    setPadrao(false);
    agendar(novo);
  };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 text-xs">
          <SlidersHorizontal className="mr-1 h-3.5 w-3.5" /> Personalizar
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-2">
        <p className="text-[12px] font-semibold">O que aparece no seu Início</p>
        {opcoes.map((k) => (
          <label key={k} className="flex cursor-pointer items-center gap-2 text-[13px]">
            <Checkbox checked={marcados.includes(k)} onCheckedChange={() => alternar(k)} />
            {NOME_DO_BLOCO[k]}
          </label>
        ))}
        {!padrao && (
          <button
            type="button"
            className="text-[11px] text-primary hover:underline"
            onClick={() => {
              setMarcados(opcoes);
              setPadrao(true);
              agendar(null);
            }}
          >
            Voltar ao padrão (ver tudo)
          </button>
        )}
        {salvar.isPending && <p className="text-[11px] text-muted-foreground">Salvando…</p>}
      </PopoverContent>
    </Popover>
  );
}

/**
 * O que a gestão comercial olha no mês: quanto entrou, de qual funil, quem
 * puxou e quanto falta para a meta.
 *
 * O mês é fechado de propósito — a meta da empresa é mensal, então o seletor
 * de período do topo não manda neste bloco.
 */
function GestaoComercialBloco({ g }: { g: GestaoComercialMetrics }) {
  /*
   * Reorganizado em 22/12/2026 ("extremamente confuso"): o que se vendeu, a
   * meta, o que já foi faturado e as agendas, cada número com um nome só.
   * Vendido = negócio ganho no mês (data da ordem de compra; sem ela, do
   * fechamento). Faturado = nota emitida no mês. A meta usa a base da
   * configuração (`app_settings.comercial.meta_base`).
   */
  const adiantado = g.progressoPct >= g.fracaoDoMesPct;
  const falta = Math.max(0, g.meta - g.realizado);
  const sobre = g.base === "faturamento" ? "do faturado" : "do vendido";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric
          label="Vendido no mês"
          value={moeda(g.vendido)}
          hint={`${g.vendas} venda${g.vendas === 1 ? "" : "s"} ganha${g.vendas === 1 ? "" : "s"}`}
        />
        <Metric
          label="Meta do mês"
          value={`${g.progressoPct}%`}
          hint={`${moeda(g.realizado)} de ${moeda(g.meta)} (${sobre})`}
          tone={adiantado ? "good" : "warn"}
        />
        <Metric
          label="Faturado no mês"
          value={moeda(g.faturado)}
          hint={
            g.ganhoSemFaturar > 0
              ? `${moeda(g.ganhoSemFaturar)} vendido ainda sem nota`
              : "notas emitidas no mês"
          }
        />
        <Metric
          label="Agendas do time"
          value={g.agendas}
          hint={
            g.agendasPorExecutivo.length
              ? g.agendasPorExecutivo
                  .slice(0, 3)
                  .map((e) => `${e.name.split(" ")[0]} ${e.n}`)
                  .join(" · ")
              : "reuniões dos executivos no mês"
          }
        />
      </div>

      {/* A barra compara com o quanto do mês já passou: 60% da meta no dia 10
          é uma notícia diferente de 60% no dia 28. */}
      <div>
        <div className="relative h-2.5 overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full ${adiantado ? "bg-emerald-500" : "bg-primary"}`}
            style={{ width: `${Math.min(100, g.progressoPct)}%` }}
          />
          <div
            className="absolute top-0 h-full w-0.5 bg-foreground/60"
            style={{ left: `${Math.min(100, g.fracaoDoMesPct)}%` }}
            title={`${g.fracaoDoMesPct}% do mês`}
          />
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Meta: {g.progressoPct}% atingido com {g.fracaoDoMesPct}% do mês decorrido (traço) · faltam{" "}
          {moeda(falta)}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="surface-panel p-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Novos clientes
          </p>
          <p className="metric-value mt-0.5 text-lg">{moeda(g.porTipo.novos.valor)}</p>
          <p className="text-[11px] text-muted-foreground">
            {g.porTipo.novos.vendas} venda(s) · Novos Negócios, Novos Consultoria, Indicação e Self
            Guru
          </p>
        </div>
        <div className="surface-panel p-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Carteira
          </p>
          <p className="metric-value mt-0.5 text-lg">{moeda(g.porTipo.carteira.valor)}</p>
          <p className="text-[11px] text-muted-foreground">
            {g.porTipo.carteira.vendas} venda(s) · Up Sell, Cross Sell e sem tipo de venda
          </p>
        </div>
      </div>

      {g.ranking.length > 0 && (
        <div>
          <p className="section-label mb-1 flex items-center gap-1">
            <Trophy className="h-3.5 w-3.5" /> Ranking do mês ·{" "}
            {g.base === "faturamento" ? "faturado" : "vendido"}
          </p>
          <ul className="divide-y">
            {g.ranking.map((r, i) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-1.5 text-[12px]">
                <span className="min-w-0 truncate">
                  <span className="mr-1.5 text-muted-foreground tabular-nums">{i + 1}º</span>
                  {r.name}
                </span>
                <span className="shrink-0 tabular-nums">
                  {moeda(r.valor)}
                  <span className="ml-1 text-[10px] text-muted-foreground">
                    {r.vendas} venda(s)
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number | string;
  hint?: string;
  tone?: "good" | "warn";
}) {
  const ring =
    tone === "good" ? "border-emerald-500/40" : tone === "warn" ? "border-warning/50" : "";
  return (
    <div className={`surface-panel p-3 ${ring}`}>
      <p className="section-label">{label}</p>
      <p className="metric-value mt-1 text-2xl">{value}</p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
