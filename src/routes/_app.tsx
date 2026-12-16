import {
  createFileRoute,
  Outlet,
  Link,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/use-auth";
import {
  Goal,
  Kanban as KanbanIcon,
  BriefcaseBusiness,
  Calculator,
  Contact,
  History,
  Briefcase,
  BarChart3,
  FileBarChart,
  MailPlus,
  Target,
  Route as RouteIcon,
  Settings as SettingsIcon,
  LogOut,
  PanelLeftClose,
  PanelLeft,
  Sparkles,
  Inbox,
  Home,
  SlidersHorizontal,
  Building2,
  Combine,
  Handshake,
  ListChecks,
  LineChart,
  TrendingUp,
  Megaphone,
  Bot,
  Activity,
  Gauge,
  ScrollText,
  CalendarClock,
  CalendarDays,
  Search,
  Users,
  Mail,
  Link2,
  BookOpen,
  ShieldAlert,
  ChevronRight,
  Wand2,
  Menu,
  X,
  MessageCircle,
  Ticket,
  Receipt,
  Package,
  ClipboardList,
  BadgeDollarSign,
  GraduationCap,
  FileText,
  Workflow,
  Globe,
} from "lucide-react";
import lidiLogo from "@/assets/lidi-logo-white.png";
import grouLogo from "@/assets/grou-logo.png";
import { Splash } from "@/components/brand/splash";
import { ThemeToggle } from "@/components/theme-toggle";
import { CommandPalette, useCommandPalette } from "@/components/app-shell/command-palette";
import { InboxNotifier } from "@/components/app-shell/inbox-notifier";
import { AssistenteFlutuante } from "@/components/app-shell/assistente-flutuante";
import { NotificacoesBell } from "@/components/app-shell/notificacoes-bell";
import { SinosUnificados } from "@/components/app-shell/sinos-unificados";
import { ComemoracaoGlobal } from "@/components/comemoracao/comemoracao";
import { CsFollowUpNotifier } from "@/components/app-shell/cs-followup-notifier";
import { useCurrentRole } from "@/lib/use-role";
import { useRegistroDeUso } from "@/lib/use-registro-uso";
import { useVisual } from "@/lib/use-visual";
import { ACESSO_LOGS_USO, ACESSO_REVISAO_VALORES } from "@/lib/uso";
import { useIsMobile } from "@/hooks/use-mobile";
import { TEAM_LABEL, teamForPath, type AppRole, type AppTeam } from "@/lib/teams";

export const Route = createFileRoute("/_app")({
  component: AppShell,
});

type NavItem = {
  to: string;
  label: string;
  icon: typeof KanbanIcon;
  /** Time que vê o item (gestão vê tudo). */
  team?: AppTeam;
  /** Papéis que também veem o item, mesmo fora do time (ex.: executivo). */
  roles?: AppRole[];
  managerOnly?: boolean;
  /** Só para os e-mails desta lista (ex.: logs de uso). */
  emails?: readonly string[];
  /** Outros prefixos de rota que mantêm o item ativo (ex.: página de registro). */
  also?: string[];
};

/*
 * Menu por módulo. O que cada pessoa vê depende do time/papel:
 *  - SDR: grupos "SDR" e "Análise" — o menu original, com os mesmos nomes
 *    (Pipeline, Inbox, Agenda de FUPs, Cadência, Playbook SDR…).
 *  - Executivo (Comercial): além do SDR, os objetos Início, Empresas e Tarefas
 *    — a carteira que ele fechou e as tarefas que o CS aciona para ele.
 *  - CS: objetos + Canais + Customer Success.
 *  - Administrativo: fila de faturamento (conferir, faturar, receber) e relatório.
 *  - BI: as leituras analíticas de cada módulo (Performance SDR, Dashboard CS, Chat Analytics).
 *  - Administração: sistema (usuários, configurações) + referência de cada módulo (playbooks, novidades).
 *  - Gestão: tudo (itens repetidos entre módulos aparecem uma vez).
 */
const NAV_OBJECTS: NavItem[] = [
  { to: "/inicio", label: "Início", icon: Home },
  // Empresas, contatos e negócios existem para todos os times; o que muda por
  // time é o que cada um faz dentro da ficha.
  { to: "/empresas", label: "Empresas", icon: Building2, also: ["/cs"] },
  { to: "/contatos", label: "Contatos", icon: Contact },
  { to: "/comercial-pipeline", label: "Negócios", icon: BriefcaseBusiness, also: ["/negocio"] },
  // Tarefas de cada pessoa, de todos os times (CS, SDR e negócios numa lista só).
  { to: "/tarefas", label: "Tarefas", icon: ListChecks, also: ["/cs-follow-ups"] },
  // Sinaleira de Créditos PDA: todos os times enxergam (antes só o CS).
  { to: "/cs-sinaleira", label: "Sinaleira PDA", icon: Gauge },
  // "Jornada do cliente" saiu do menu a pedido da gestão (a tela /jornada
  // continua existindo para links antigos).
];

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "SDR",
    items: [
      { to: "/dashboard", label: "Visão geral", icon: BarChart3, team: "comercial" },
      { to: "/sdr-metas", label: "Metas", icon: Target, team: "comercial" },
      { to: "/kanban", label: "Pipeline", icon: KanbanIcon, team: "comercial", also: ["/lead"] },
      { to: "/agenda", label: "Agenda de FUPs", icon: CalendarDays, team: "comercial" },
      { to: "/cadencia", label: "Cadência", icon: Activity, team: "comercial" },
    ],
  },
  {
    label: "Canais",
    items: [
      // WhatsApp é canal de todos (SDR e os números pessoais do CS), não do SDR.
      // Duas linhas porque cada item tem um time; o menu mostra uma só.
      // O executivo que não é CS nem SDR também abre WhatsApp e a própria caixa.
      { to: "/whatsapp", label: "WhatsApp", icon: Inbox, team: "cs", roles: ["executivo"] },
      { to: "/whatsapp", label: "WhatsApp", icon: Inbox, team: "comercial" },
      { to: "/cs-emails", label: "E-mails", icon: Mail, team: "cs", roles: ["executivo"] },
      { to: "/cs-agenda", label: "Agenda", icon: CalendarDays, team: "cs" },
    ],
  },
  {
    label: "Comercial",
    items: [
      {
        to: "/comercial",
        label: "Visão geral",
        icon: BarChart3,
        team: "comercial",
        roles: ["executivo"],
      },
      // "Pipeline" dos executivos: os negócios da pessoa em todos os funis, no
      // kanban (como o Pipeline do SDR). "Negócios", no topo, é a mesma tela.
      {
        to: "/comercial-meu-pipeline",
        label: "Pipeline",
        icon: KanbanIcon,
        team: "comercial",
        roles: ["executivo"],
      },
      {
        to: "/carteira-comercial",
        label: "Carteira comercial",
        icon: Briefcase,
        team: "comercial",
        roles: ["executivo"],
      },
      { to: "/renovacoes", label: "Renovações", icon: CalendarClock, roles: ["executivo"] },
      {
        to: "/comercial-agenda",
        label: "Agenda",
        icon: CalendarDays,
        team: "comercial",
        roles: ["executivo"],
      },
      {
        to: "/propostas",
        label: "Propostas",
        icon: FileText,
        team: "comercial",
        roles: ["executivo"],
      },
      {
        to: "/impostos",
        label: "Calculadora de impostos",
        icon: Calculator,
        team: "comercial",
        roles: ["executivo"],
      },
      {
        to: "/comercial-metas",
        label: "Metas",
        icon: Target,
        team: "comercial",
        roles: ["executivo"],
      },
      {
        to: "/comercial-previsao",
        label: "Previsão",
        icon: TrendingUp,
        team: "comercial",
        roles: ["executivo"],
      },
      {
        to: "/comissao",
        label: "Comissão",
        icon: BadgeDollarSign,
        team: "administrativo",
        roles: ["executivo"],
      },
    ],
  },
  {
    label: "Customer Success",
    items: [
      { to: "/cs-kanban", label: "Kanban semanal", icon: KanbanIcon, team: "cs" },
      {
        to: "/renovacoes",
        label: "Renovações",
        icon: CalendarClock,
        team: "cs",
        roles: ["executivo"],
      },
      { to: "/cs-cadencia", label: "Cadência e sinaleira", icon: Activity, team: "cs" },
      { to: "/cs-consultorias", label: "Consultorias", icon: Handshake, team: "cs" },
      {
        to: "/empresas-parecidas",
        label: "Empresas parecidas",
        icon: Combine,
        team: "cs",
        roles: ["executivo"],
      },
      { to: "/cs-whatsapp", label: "WhatsApp CS", icon: MessageCircle, team: "cs" },
      { to: "/cs-tickets", label: "Tickets", icon: Ticket, team: "cs" },
      {
        to: "/requerimentos",
        label: "Requerimentos",
        icon: ClipboardList,
        team: "cs",
        also: ["/requerimento"],
      },
      {
        to: "/cs-integracoes",
        label: "Integrações",
        icon: Link2,
        team: "cs",
        roles: ["executivo"],
      },
      {
        to: "/cs-configuracoes",
        label: "Configurações CS",
        icon: SlidersHorizontal,
        team: "cs",
        managerOnly: true,
      },
    ],
  },
  {
    // Faturamento: o ADM confere o ganho, emite a nota e acompanha o recebimento.
    label: "Administrativo",
    items: [
      { to: "/faturamento", label: "Faturamento", icon: Receipt, team: "administrativo" },
      {
        to: "/comercial-previsao",
        label: "Previsão de vendas",
        icon: TrendingUp,
        team: "administrativo",
      },
      {
        to: "/impostos",
        label: "Calculadora de impostos",
        icon: Calculator,
        team: "administrativo",
      },
      {
        to: "/revisao-valores",
        label: "Revisão de valores",
        icon: Receipt,
        emails: ACESSO_REVISAO_VALORES,
      },
      {
        to: "/requerimentos",
        label: "Requerimentos",
        icon: ClipboardList,
        team: "administrativo",
        roles: ["trainer", "executivo"],
        also: ["/requerimento"],
      },
      {
        to: "/turmas",
        label: "Turmas",
        icon: GraduationCap,
        team: "administrativo",
        roles: ["trainer", "executivo"],
        also: ["/turma"],
      },
      {
        to: "/catalogo",
        label: "Catálogo",
        icon: Package,
        team: "administrativo",
        roles: ["executivo"],
      },
    ],
  },
  {
    // Marketing: campanhas de e-mail (segmentações, disparos, descadastros) e Meta
    label: "Marketing",
    items: [
      { to: "/marketing/gerador", label: "Gerador de campanhas", icon: Wand2 },
      {
        to: "/email-marketing",
        label: "E-mail marketing",
        icon: MailPlus,
        team: "comercial",
      },
      { to: "/campanhas", label: "Campanhas Meta", icon: Megaphone, managerOnly: true },
    ],
  },
  {
    // BI: leitura analítica de todos os módulos
    label: "BI",
    items: [
      { to: "/okrs", label: "OKRs dos times", icon: Goal },
      { to: "/site-e-blog", label: "Site e blog", icon: Globe },
      { to: "/relatorios", label: "Relatórios", icon: FileBarChart },
      { to: "/leads-analytics", label: "Performance SDR", icon: LineChart, team: "comercial" },
      // Números do RD do dia corrente: o relatório do RD só atualiza de madrugada.
      { to: "/funil-sdr", label: "Funil SDR (RD)", icon: BarChart3, team: "comercial" },
      {
        to: "/comercial-analise",
        label: "Análise comercial",
        icon: BarChart3,
        team: "comercial",
        roles: ["executivo"],
      },
      {
        to: "/cs-dashboard",
        label: "Dashboard CS",
        icon: BarChart3,
        team: "cs",
        managerOnly: true,
      },
      { to: "/analytics-chat", label: "Chat Analytics", icon: Bot, team: "comercial" },
    ],
  },
  {
    // Administração: sistema + referência de cada módulo (playbooks, novidades)
    label: "Administração",
    items: [
      { to: "/usuarios", label: "Usuários", icon: Users, managerOnly: true },
      { to: "/automacoes", label: "Automações", icon: Workflow, managerOnly: true },
      { to: "/configuracoes", label: "Configurações", icon: SettingsIcon, managerOnly: true },
      { to: "/uso", label: "Logs de uso", icon: ScrollText, emails: ACESSO_LOGS_USO },
      {
        to: "/migracao-rd",
        label: "Migração do RD",
        icon: History,
        managerOnly: true,
        also: ["/importar-rd"],
      },
      { to: "/playbook", label: "Playbook SDR", icon: BookOpen, team: "comercial" },
      { to: "/cs-playbook", label: "Playbook CS", icon: BookOpen, team: "cs" },
      { to: "/novidades", label: "Novidades", icon: Sparkles },
    ],
  },
];

/** Relatórios, administração, playbooks e afins. O resto do menu é o dia a dia. */
const ROTAS_MAIS = new Set([
  "/dashboard",
  "/comercial",
  "/leads-analytics",
  "/funil-sdr",
  "/comercial-analise",
  "/cs-dashboard",
  "/analytics-chat",
  "/okrs",
  "/relatorios",
  "/usuarios",
  "/automacoes",
  "/configuracoes",
  "/uso",
  "/migracao-rd",
  "/playbook",
  "/cs-playbook",
  "/novidades",
  "/comercial-metas",
  "/comissao",
  "/revisao-valores",
  "/cs-configuracoes",
  "/campanhas",
]);

function isActive(item: NavItem, currentPath: string) {
  const prefixes = [item.to, ...(item.also ?? [])];
  return prefixes.some((p) => currentPath === p || currentPath.startsWith(`${p}/`));
}

function AppShell() {
  const { user, loading } = useAuth();
  const role = useCurrentRole();
  const navigate = useNavigate();
  const router = useRouter();
  const [redirecting, setRedirecting] = useState(false);
  const palette = useCommandPalette();
  /*
   * A rota atual por assinatura: router.state não avisa quando muda, e o
   * menu continuava marcando a página anterior até outro motivo redesenhar.
   */
  const currentPath = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr ?? "" });
  /*
   * Visual: clássico (padrão, o sólido) ou minimalista. O vidro saiu — quem
   * tinha "flutuante" gravado cai no clássico. ?visual=novo liga e grava
   * neste navegador; a varinha do rodapé faz o mesmo.
   */
  const { visual, setVisual, pronto } = useVisual(searchStr);
  useRegistroDeUso(user?.id, currentPath, pronto ? visual : null);
  const [maisAberto, setMaisAberto] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem("compass:menu-mais") === "1") setMaisAberto(true);
    } catch {
      /* sem storage */
    }
  }, []);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(window.localStorage.getItem("sidebar:groups") ?? "{}") as Record<
        string,
        boolean
      >;
    } catch {
      return {};
    }
  });
  const toggleGroup = (label: string, open: boolean) =>
    setOpenGroups((prev) => {
      const next = { ...prev, [label]: !open };
      try {
        window.localStorage.setItem("sidebar:groups", JSON.stringify(next));
      } catch {
        /* sem storage */
      }
      return next;
    });
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("sidebar:collapsed") === "1";
  });
  // No celular o menu vira gaveta sobre a tela; no desktop nada muda.
  const isMobile = useIsMobile();
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("sidebar:collapsed", collapsed ? "1" : "0");
    }
  }, [collapsed]);

  // Fecha a gaveta ao navegar: no celular o menu cobre a tela inteira, e
  // continuar aberto sobre a página recém-aberta não faz sentido.
  useEffect(() => {
    setDrawer(false);
  }, [currentPath]);

  useEffect(() => {
    if (!loading && !user && !redirecting) {
      setRedirecting(true);
      navigate({ to: "/login" });
    }
  }, [loading, user, navigate, redirecting]);

  if (loading || !user) return <Splash />;

  async function signOut() {
    await supabase.auth.signOut();
    router.invalidate();
    navigate({ to: "/login" });
  }

  const initials = (user.email ?? "?").slice(0, 2).toUpperCase();

  const canSee = (item: NavItem) =>
    item.emails
      ? !!user.email && item.emails.includes(user.email.toLowerCase())
      : role.canSee(item);

  // Um item por rota: quem vê dois módulos (gestão) não vê "Inbox" e
  // "Caixa de entrada" apontando para o mesmo lugar.
  const seen = new Set<string>();
  const dedupe = (items: NavItem[]) =>
    items.filter((i) => {
      if (seen.has(i.to)) return false;
      seen.add(i.to);
      return true;
    });
  const visibleObjects = role.loading ? [] : dedupe(NAV_OBJECTS.filter(canSee));
  const visibleGroups = role.loading
    ? []
    : NAV_GROUPS.map((g) => ({ ...g, items: dedupe(g.items.filter(canSee)) })).filter(
        (g) => g.items.length > 0,
      );

  // No celular a gaveta abre sempre por extenso: recolher para 96px só faz
  // sentido quando o menu divide a tela com o conteúdo.
  const menuRecolhido = !isMobile && collapsed;

  // Barra inferior: os quatro primeiros destinos da pessoa + o menu completo.
  const atalhosMobile = [...visibleObjects, ...visibleGroups.flatMap((g) => g.items)].slice(0, 4);

  const paletteRoutes = [
    ...visibleObjects.map((i) => ({ to: i.to, label: i.label, group: "Objetos" })),
    ...visibleGroups.flatMap((g) =>
      g.items.map((i) => ({ to: i.to, label: i.label, group: g.label })),
    ),
  ];

  const currentTeam = teamForPath(currentPath) as AppTeam | null;
  const blocked = !role.loading && !role.canAccessPath(currentPath);

  const renderItem = (n: NavItem) => {
    const Icon = n.icon;
    const active = isActive(n, currentPath);
    return (
      <Link
        key={n.to}
        to={n.to}
        title={menuRecolhido ? n.label : undefined}
        data-active={active || undefined}
        className={`group flex items-center rounded-xl transition-colors ${
          menuRecolhido
            ? "min-h-[46px] flex-col justify-center gap-1 px-1 py-1.5 text-[10px]"
            : "h-9 gap-3 px-3 text-[14px]"
        } ${
          active
            ? "bg-sidebar-accent font-semibold text-sidebar-foreground"
            : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        {/* Recolhido, o nome continua embaixo do ícone: o time pediu para não ficar só com os ícones. */}
        {menuRecolhido ? (
          <span className="line-clamp-2 w-full text-center leading-tight hyphens-auto">
            {n.label}
          </span>
        ) : (
          <span className="truncate">{n.label}</span>
        )}
      </Link>
    );
  };

  return (
    // 100dvh + overflow-hidden: a rolagem fica dentro de <main>, e telas de
    // painéis (Inbox, Cadência, Visão geral) ganham altura definida para rolar
    // cada coluna por conta própria em vez de arrastar a página inteira. dvh e
    // não vh porque no iOS a barra do Safari some ao rolar e o vh pula junto.
    <div className="flex h-[100dvh] overflow-hidden bg-surface">
      {/* Fundo da gaveta: fecha ao tocar fora, como todo menu de celular. */}
      {drawer && (
        <button
          aria-label="Fechar menu"
          onClick={() => setDrawer(false)}
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
        />
      )}
      <aside
        className={`${collapsed ? "w-[248px] md:w-[96px]" : "w-[248px]"} shrink-0 text-sidebar-foreground flex flex-col fixed inset-y-0 left-0 z-50 border-r border-sidebar-border bg-sidebar pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl transition-transform duration-200 md:static md:z-auto md:translate-x-0 md:pt-0 md:pb-0 md:shadow-none md:transition-[width] md:duration-150 ${
          drawer ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div
          className={`h-16 shrink-0 flex items-center justify-between gap-2 ${menuRecolhido ? "px-2" : "px-4"}`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={grouLogo}
              alt="Grou"
              className={`${menuRecolhido ? "h-5" : "h-7"} w-auto dark:hidden`}
            />
            <img
              src={lidiLogo}
              alt="Grou"
              className={`${menuRecolhido ? "h-5" : "h-7"} hidden w-auto dark:block`}
            />
            {!menuRecolhido && (
              <>
                <span aria-hidden className="h-[22px] w-px shrink-0 bg-sidebar-border" />
                <span
                  data-slot="wordmark"
                  className="flex flex-col whitespace-nowrap text-[11px] leading-[1.15] font-bold tracking-[0.22em]"
                >
                  <span className="text-primary">COMPASS</span>
                  <span className="text-[#4fa79d] dark:text-[#88d5ce]/80">CRM</span>
                </span>
              </>
            )}
          </div>
          <button
            onClick={() => setDrawer(false)}
            title="Fechar menu"
            className="rounded p-2 text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground md:hidden"
          >
            <X className="h-5 w-5" />
          </button>
          {!collapsed && (
            <button
              onClick={() => setCollapsed(true)}
              title="Recolher menu"
              className="hidden rounded p-1 text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground md:block"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <button
            onClick={() => setCollapsed(false)}
            title="Expandir menu"
            className="mx-auto mt-2 hidden rounded p-1.5 text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground md:block"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        )}

        <nav className="flex-1 overflow-y-auto px-2 py-3">
          {/* Objetos compartilhados */}
          {visibleObjects.length > 0 && (
            <div className="mb-3 space-y-0.5 border-b border-sidebar-border pb-3">
              {visibleObjects.map(renderItem)}
            </div>
          )}

          {/* Áreas. No visual novo, relatório e administração vão para "Mais". */}
          {(visual === "minimal"
            ? visibleGroups
                .map((g) => ({ ...g, items: g.items.filter((i) => !ROTAS_MAIS.has(i.to)) }))
                .filter((g) => g.items.length > 0)
            : visibleGroups
          ).map((group) => {
            const groupActive = group.items.some((n) => isActive(n, currentPath));
            const open = menuRecolhido ? true : (openGroups[group.label] ?? groupActive);
            return (
              <div key={group.label} className="mb-2 last:mb-0">
                {!menuRecolhido && (
                  <button
                    onClick={() => toggleGroup(group.label, open)}
                    className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-sidebar-accent/60"
                  >
                    <ChevronRight
                      className={`h-3.5 w-3.5 shrink-0 text-sidebar-foreground/50 transition-transform ${open ? "rotate-90" : ""}`}
                      strokeWidth={2}
                    />
                    <span className="section-label flex-1 truncate text-sidebar-foreground/50">
                      {group.label}
                    </span>
                    {!open && (
                      <span className="rounded bg-sidebar-accent px-1 text-[10px] text-sidebar-foreground/60">
                        {group.items.length}
                      </span>
                    )}
                  </button>
                )}
                {open && (
                  <div className={`space-y-0.5 ${menuRecolhido ? "" : "pl-1"}`}>
                    {group.items.map(renderItem)}
                  </div>
                )}
              </div>
            );
          })}
          {visual === "minimal" &&
            (() => {
              const itensMais = visibleGroups.flatMap((g) =>
                g.items.filter((i) => ROTAS_MAIS.has(i.to)),
              );
              if (itensMais.length === 0) return null;
              const ativo = itensMais.some((i) => isActive(i, currentPath));
              const aberto = menuRecolhido || maisAberto || ativo;
              return (
                <div className="mb-2">
                  {!menuRecolhido && (
                    <button
                      type="button"
                      onClick={() =>
                        setMaisAberto((v) => {
                          const next = !v;
                          try {
                            window.localStorage.setItem("compass:menu-mais", next ? "1" : "0");
                          } catch {
                            /* sem storage */
                          }
                          return next;
                        })
                      }
                      className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left hover:bg-sidebar-accent/60"
                    >
                      <ChevronRight
                        className={`h-3.5 w-3.5 shrink-0 text-sidebar-foreground/50 transition-transform ${aberto ? "rotate-90" : ""}`}
                        strokeWidth={2}
                      />
                      <span className="section-label flex-1">Mais</span>
                      {!aberto && (
                        <span className="rounded bg-sidebar-accent px-1 text-[11px] text-sidebar-foreground/60">
                          {itensMais.length}
                        </span>
                      )}
                    </button>
                  )}
                  {aberto && (
                    <div className={`space-y-0.5 ${menuRecolhido ? "" : "pl-1"}`}>
                      {itensMais.map(renderItem)}
                    </div>
                  )}
                </div>
              );
            })()}
        </nav>

        <div className={`border-t border-sidebar-border py-2 ${menuRecolhido ? "px-1.5" : "px-2"}`}>
          <div
            className={`flex items-center gap-2 rounded-md px-1 py-1.5 ${menuRecolhido ? "justify-center" : ""}`}
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sidebar-accent text-[10px] font-semibold text-sidebar-foreground">
              {initials}
            </span>
            {!menuRecolhido && (
              <span className="min-w-0 flex-1 truncate text-[11px] text-sidebar-foreground/60">
                {user.email}
              </span>
            )}
          </div>
          <div className={`mt-1 flex items-center gap-1 ${menuRecolhido ? "flex-col" : ""}`}>
            <button
              type="button"
              onClick={() => setVisual(visual === "minimal" ? "classico" : "minimal")}
              aria-pressed={visual === "minimal"}
              title={
                visual === "minimal"
                  ? "Voltar ao visual clássico"
                  : "Ligar o visual minimalista (teste)"
              }
              className="flex h-8 items-center gap-1.5 rounded-md px-1.5 text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
            >
              <Wand2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              {!menuRecolhido && (
                <span className="text-[11px]">
                  {visual === "minimal" ? "Clássico" : "Visual novo"}
                </span>
              )}
            </button>
            <ThemeToggle
              showLabel={false}
              className="px-1.5 text-sidebar-foreground/70 hover:text-sidebar-foreground"
            />
            <button
              onClick={signOut}
              title="Sair"
              className={`flex h-8 items-center gap-2 rounded-md px-2 text-[13px] text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground ${
                menuRecolhido ? "" : "flex-1"
              }`}
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
              {!menuRecolhido && "Sair"}
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          data-slot="topo"
          className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-background px-4 pt-[env(safe-area-inset-top)] [height:calc(3rem+env(safe-area-inset-top))] md:pt-0 md:[height:3rem]"
        >
          <button
            onClick={() => setDrawer(true)}
            aria-label="Abrir menu"
            className="-ml-1 grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
          >
            <Menu className="h-5 w-5" strokeWidth={1.75} />
          </button>
          <button
            onClick={() => palette.setOpen(true)}
            data-slot="busca"
            className="flex h-8 w-full max-w-md items-center gap-2 rounded-full border border-border bg-surface px-3 text-[13px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          >
            <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="truncate md:hidden">Buscar</span>
            <span className="hidden truncate md:inline">Encontrar ou perguntar</span>
            <kbd className="ml-auto hidden rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground md:block">
              ⌘K
            </kbd>
          </button>
          <div className="ml-auto flex items-center gap-2">
            <ComemoracaoGlobal />
            {visual === "minimal" ? (
              <>
                <div className="hidden" aria-hidden>
                  <InboxNotifier />
                  {role.canAccessTeam("cs") && <CsFollowUpNotifier />}
                  <NotificacoesBell />
                </div>
                <SinosUnificados mostraCs={role.canAccessTeam("cs")} />
              </>
            ) : (
              <>
                <InboxNotifier />
                {role.canAccessTeam("cs") && <CsFollowUpNotifier />}
                <NotificacoesBell />
              </>
            )}
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-auto pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0">
          {blocked ? (
            <div className="grid min-h-full place-items-center p-8">
              <div className="max-w-md rounded-lg border border-border bg-background p-6 text-center">
                <span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-primary">
                  <ShieldAlert className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <h2 className="text-base font-semibold text-foreground">Módulo restrito</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Este módulo pertence ao time{" "}
                  <strong className="text-foreground">
                    {currentTeam ? TEAM_LABEL[currentTeam] : "restrito"}
                  </strong>
                  . Você não faz parte dele — peça a um super admin para incluir seu usuário em
                  Configurações → Usuários.
                </p>
                <div className="mt-5 flex justify-center gap-2">
                  {paletteRoutes[0] && (
                    <Link
                      to={paletteRoutes[0].to}
                      className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-[13px] font-medium text-primary-foreground hover:bg-primary/90"
                    >
                      Ir para {paletteRoutes[0].label}
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <Outlet />
          )}
        </main>

        <AssistenteFlutuante />

        {/* Barra inferior: o que a pessoa mais usa fica a um toque, e o quinto
            botão abre o menu inteiro — nada fica inalcançável. */}
        <nav
          data-slot="atalhos"
          className="fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {atalhosMobile.map((n) => {
            const Icon = n.icon;
            const active = isActive(n, currentPath);
            return (
              <Link
                key={n.to}
                to={n.to}
                data-active={active || undefined}
                className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] transition-colors ${
                  active ? "text-primary" : "text-muted-foreground"
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2 : 1.75} />
                <span className="max-w-full truncate px-1">{n.label}</span>
              </Link>
            );
          })}
          <button
            onClick={() => setDrawer(true)}
            className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] text-muted-foreground"
          >
            <Menu className="h-5 w-5" strokeWidth={1.75} />
            <span>Menu</span>
          </button>
        </nav>
      </div>

      <CommandPalette open={palette.open} onOpenChange={palette.setOpen} routes={paletteRoutes} />
    </div>
  );
}
