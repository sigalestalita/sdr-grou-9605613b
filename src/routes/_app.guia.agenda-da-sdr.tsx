import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowRight, Bot, CalendarCheck, Copy, Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  COR_DA_FASE,
  DIAS_SEM_RESPOSTA,
  EXPLICACAO_DA_FASE,
  FASES_EM_ORDEM,
  ROTULO_DA_FASE,
} from "@/lib/leads/fase-da-ia";
import printReuniao from "@/assets/guia-agenda/1-reuniao-no-lead.webp";
import printConvite from "@/assets/guia-agenda/2-convite-passada-de-bastao.webp";
import printNegocio from "@/assets/guia-agenda/3-negocio-agenda.webp";
import printBastaoNoNegocio from "@/assets/guia-agenda/3b-passada-de-bastao-no-negocio.webp";
import printKanbanIa from "@/assets/guia-agenda/4-kanban-fase-da-ia.webp";

/*
 * Guia do fluxo da agenda (SDR → executivo), para mandar por link ao time.
 * Prints reais do Compass (21/12/2026) com e-mail e telefone do lead borrados;
 * fica dentro do login porque mostra dados de um lead de verdade.
 */
type Aba = "agenda" | "ia";

export const Route = createFileRoute("/_app/guia/agenda-da-sdr")({
  // Aba 2 (?aba=ia): etapas do lead e atendimento da IA, desde 21/12/2026.
  validateSearch: (s: Record<string, unknown>): { aba?: "ia" } =>
    s.aba === "ia" ? { aba: "ia" } : {},
  head: () => ({ meta: [{ title: "Guia da SDR | Grou Compass" }] }),
  component: GuiaAgendaDaSdr,
});

const ABAS: { id: Aba; rotulo: string }[] = [
  { id: "agenda", rotulo: "1 · Da agenda ao negócio" },
  { id: "ia", rotulo: "2 · Etapas e atendimento da IA" },
];

const FLUXO = [
  "SDR qualifica o lead",
  "SDR marca a reunião",
  "Nasce o negócio na fase Agenda",
  "Convite + passada de bastão",
  "Executivo registra o resultado",
];

function GuiaAgendaDaSdr() {
  const [ampliado, setAmpliado] = useState<string | null>(null);
  const aba: Aba = Route.useSearch().aba === "ia" ? "ia" : "agenda";

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copiado");
    } catch {
      toast.error("Não deu para copiar. Copie da barra de endereço.");
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-10 p-4 pb-20 md:p-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-primary">
              Guia rápido · SDR e executivos
            </p>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold tracking-tight">
              {aba === "ia" ? (
                <Bot className="h-6 w-6 text-primary" />
              ) : (
                <CalendarCheck className="h-6 w-6 text-primary" />
              )}
              {aba === "ia"
                ? "Etapas do lead e atendimento da IA"
                : "Da agenda da SDR ao negócio do executivo"}
            </h1>
          </div>
          <Button variant="outline" size="sm" onClick={copiar}>
            <Copy className="mr-1.5 h-4 w-4" />
            Copiar link
          </Button>
        </div>
        <nav className="flex flex-wrap gap-1 border-b border-border">
          {ABAS.map((a) => (
            <Link
              key={a.id}
              to="/guia/agenda-da-sdr"
              search={a.id === "ia" ? { aba: "ia" } : {}}
              className={`-mb-px border-b-2 px-3 py-2 text-sm transition-colors ${
                aba === a.id
                  ? "border-primary font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {a.rotulo}
            </Link>
          ))}
        </nav>
        <p className="max-w-3xl text-sm text-muted-foreground">
          {aba === "ia"
            ? "O que mudou em 21/12/2026: a IA não muda mais a etapa do lead. Quem move é a SDR, e o card mostra em que ponto do atendimento a IA está."
            : "Como a reunião marcada pela SDR chega ao executivo, onde fica a anotação da SDR e o que o executivo faz depois da reunião. Os prints são de um lead real (Flávio, da Biscoitê), com e-mail e telefone borrados."}
        </p>
      </header>

      {aba === "ia" ? (
        <AbaIa onAmpliar={setAmpliado} />
      ) : (
        <>
          <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5">
            <h2 className="text-base font-semibold">
              Não existe mais um negócio só para marcar a agenda
            </h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              A agenda <strong className="text-foreground">é</strong> o negócio. Quando a SDR marca
              a reunião, o Compass já cria o negócio do executivo na fase{" "}
              <em>Agenda / Agendamento</em>. É nesse mesmo negócio que o executivo registra a
              reunião, faz a proposta e fecha a venda. Ninguém precisa abrir outro. Se o executivo
              clicar em “Novo negócio” para uma empresa que já tem a agenda da SDR, o Compass avisa:
              “Esta empresa já tem o negócio que a SDR abriu (agenda). Siga nele.”
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              O caminho
            </h2>
            <ol className="flex flex-wrap items-center gap-2">
              {FLUXO.map((f, i) => (
                <li key={f} className="flex items-center gap-2">
                  <span className="rounded-full border border-border bg-card px-3 py-1.5 text-sm">
                    <span className="mr-1.5 font-semibold text-primary">{i + 1}</span>
                    {f}
                  </span>
                  {i < FLUXO.length - 1 && <ArrowRight className="h-4 w-4 text-muted-foreground" />}
                </li>
              ))}
            </ol>
          </section>

          <Passo
            n={1}
            titulo="A SDR marca a reunião no lead"
            onde="Lead → aba “Qualificação e atendimento” → card “Reunião com o executivo”"
            imagem={printReuniao}
            alt="Card Reunião com o executivo na ficha do lead"
            onAmpliar={setAmpliado}
            itens={[
              <>
                <strong>Data, dia em que foi agendada e executivo.</strong> Ao salvar a data e o
                executivo, o negócio do executivo já nasce, na fase Agenda.
              </>,
              <>
                <strong>Resultado para a meta da SDR</strong> (Realizada, No-show, Cancelada). É o
                controle da meta dela; não substitui o resultado que o executivo registra no
                negócio.
              </>,
              <>
                <strong>Enviar convite.</strong> Abre o convite da reunião com a passada de bastão
                (passo 2).
              </>,
            ]}
          />

          <Passo
            n={2}
            titulo="Convite e passada de bastão: a anotação da SDR para o executivo"
            onde="Botão “Enviar convite” no card da reunião"
            imagem={printConvite}
            alt="Janela Enviar convite da reunião com a passada de bastão"
            onAmpliar={setAmpliado}
            itens={[
              <>
                <strong>Passada de bastão (vai no e-mail do executivo).</strong> Vem preenchida pela
                IA com o resumo da conversa do WhatsApp (contexto, dor, objeções, sinais de compra).
                A SDR revisa e completa com o que só ela sabe antes de enviar.
              </>,
              <>
                <strong>Quem recebe o quê.</strong> O lead e o executivo recebem o convite da
                agenda; o executivo recebe também esse briefing, com a SDR em cópia.
              </>,
            ]}
          />

          <Passo
            n={3}
            titulo="No topo do negócio: a passada de bastão"
            onde="Negócio do executivo, logo abaixo dos contatos"
            imagem={printBastaoNoNegocio}
            alt="Passada de bastão da SDR fixa no topo do negócio"
            onAmpliar={setAmpliado}
            itens={[
              <>
                <strong>O mesmo texto do e-mail do executivo</strong>, fixo no topo do negócio, com
                o nome da SDR e quando o convite foi enviado. O executivo não precisa procurar o
                e-mail antes da reunião.
              </>,
            ]}
          />

          <Passo
            n={4}
            titulo="No negócio: o executivo encontra tudo e registra o resultado"
            onde="Negócio do executivo (fase Agendamento)"
            imagem={printNegocio}
            alt="Negócio na fase Agenda com o histórico da SDR e o quadro da agenda"
            onAmpliar={setAmpliado}
            itens={[
              <>
                <strong>Histórico: “Agenda marcada por &lt;SDR&gt;”.</strong> Data da reunião, com
                quem, origem, quando o lead entrou, quantos toques na cadência, porte e área, e a
                anotação da SDR, quando ela deixa uma. “Ver o lead e a cadência” abre tudo o que
                aconteceu com o lead.
              </>,
              <>
                <strong>Quadro da Agenda.</strong> Depois da reunião, o executivo escolhe a
                temperatura e um dos três resultados (detalhes abaixo).
              </>,
              <>
                <strong>Qualificação da SDR.</strong> Dor, cargo do contato e as notas de
                qualificação do lead, com link para os toques da cadência.
              </>,
            ]}
          />

          <section className="space-y-4">
            <div className="flex items-baseline gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                5
              </span>
              <h2 className="text-lg font-semibold">Depois da reunião: os três resultados</h2>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <Resultado titulo="Virou oportunidade" destaque>
                O mesmo negócio segue no funil de negociação, com a temperatura escolhida. Conta
                como agenda qualificada para a SDR.
              </Resultado>
              <Resultado titulo="Agenda sem oportunidade">
                O negócio fecha como agenda sem oportunidade, com a temperatura. Não conta como
                perda de venda.
              </Resultado>
              <Resultado titulo="No-show">
                O lead volta para a SDR na etapa No-show, com e-mail para remarcar. Quando ela
                remarca, a mesma agenda reabre; nada é duplicado.
              </Resultado>
            </div>
            <p className="text-sm text-muted-foreground">
              A temperatura é obrigatória para “Virou oportunidade” e “Agenda sem oportunidade”.
            </p>
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="text-base font-semibold">Onde a anotação da SDR aparece, em resumo</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>
                <strong className="text-foreground">No e-mail do executivo</strong>, como passada de
                bastão, junto com o convite.
              </li>
              <li>
                <strong className="text-foreground">No negócio</strong>: a passada de bastão fixa no
                topo, o quadro “Qualificação da SDR” e o card “Agenda marcada por …” do histórico.
              </li>
              <li>
                <strong className="text-foreground">No lead</strong>, com a conversa e todos os
                toques da cadência.
              </li>
            </ul>
            <p className="mt-3 text-sm">
              Abrir o exemplo no Compass:{" "}
              <Link
                to="/negocio/$id"
                params={{ id: "631f14f0-7f19-46a5-a369-0fe806c41456" }}
                className="text-primary underline-offset-2 hover:underline"
              >
                negócio da Biscoitê
              </Link>
            </p>
          </section>
        </>
      )}

      {ampliado && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setAmpliado(null)}
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            className="absolute right-4 top-4 rounded-full bg-background/80 p-2"
            onClick={() => setAmpliado(null)}
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={ampliado}
            alt=""
            className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}

function Passo({
  n,
  titulo,
  onde,
  imagem,
  alt,
  itens,
  onAmpliar,
}: {
  n: number;
  titulo: string;
  onde: string;
  imagem: string;
  alt: string;
  itens: ReactNode[];
  onAmpliar: (src: string) => void;
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-baseline gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
          {n}
        </span>
        <div>
          <h2 className="text-lg font-semibold">{titulo}</h2>
          <p className="text-xs text-muted-foreground">{onde}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => onAmpliar(imagem)}
        className="group relative block w-full overflow-hidden rounded-xl border border-border"
        title="Ampliar"
      >
        <img src={imagem} alt={alt} loading="lazy" className="w-full" />
        <span className="absolute right-3 top-3 flex items-center gap-1 rounded-md bg-background/85 px-2 py-1 text-xs opacity-0 transition-opacity group-hover:opacity-100">
          <Maximize2 className="h-3.5 w-3.5" /> Ampliar
        </span>
      </button>
      <ol className="space-y-2">
        {itens.map((t, i) => (
          <li key={i} className="flex gap-3 text-sm text-muted-foreground">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400 text-xs font-bold text-slate-900">
              {i + 1}
            </span>
            <span className="[&_strong]:text-foreground">{t}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Resultado({
  titulo,
  destaque,
  children,
}: {
  titulo: string;
  destaque?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`rounded-xl border p-4 ${destaque ? "border-primary/60 bg-primary/10" : "border-border bg-card"}`}
    >
      <h3 className="text-sm font-semibold">{titulo}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

const ANTES_E_AGORA: {
  quando: string;
  antes: string;
  agora: string;
  selo?: keyof typeof ROTULO_DA_FASE;
}[] = [
  {
    quando: "A IA manda a primeira mensagem",
    antes: "O lead ia sozinho para “Em qualificação”.",
    agora: "O lead fica em “Novo lead”.",
    selo: "abordou",
  },
  {
    quando: "O lead responde e a IA conversa",
    antes: "Continuava em “Em qualificação”.",
    agora: "Continua onde a SDR deixou.",
    selo: "conversando",
  },
  {
    quando: "A IA passa o bastão (pediu agenda ou uma pessoa)",
    antes: "O lead ia sozinho para “Em contato”.",
    agora: "A etapa não muda.",
    selo: "bastao",
  },
  {
    quando: "A SDR assume ou escreve (Compass ou celular)",
    antes: "O lead ia sozinho para “Em contato”.",
    agora: "A etapa não muda. Conta como primeira abordagem nas métricas.",
    selo: "com_sdr",
  },
  {
    quando: "Quem muda a etapa",
    antes: "A IA e a SDR.",
    agora: "Só a SDR (arrastando o card ou em “Avançar”).",
  },
];

function Selo({ fase }: { fase: keyof typeof ROTULO_DA_FASE }) {
  return (
    <span
      className={`inline-flex h-5 items-center whitespace-nowrap rounded-md border px-1.5 text-[11px] font-medium ${COR_DA_FASE[fase]}`}
    >
      {ROTULO_DA_FASE[fase]}
    </span>
  );
}

function AbaIa({ onAmpliar }: { onAmpliar: (src: string) => void }) {
  return (
    <>
      <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5">
        <h2 className="text-base font-semibold">A etapa do lead agora é só da SDR</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Pedido da Lisi: o lead fica em <strong className="text-foreground">Novo lead</strong> até
          ela mover. Assim “Novo lead” mostra tudo o que entrou, “Em qualificação” mostra o que
          realmente avançou na qualificação e “Em contato”, o que já está com ela. O que a IA fez
          aparece como um selo no card, sem mexer na etapa.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Antes e agora</h2>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Quando</th>
                <th className="px-4 py-2.5 font-medium">Antes</th>
                <th className="px-4 py-2.5 font-medium">Agora</th>
              </tr>
            </thead>
            <tbody>
              {ANTES_E_AGORA.map((l) => (
                <tr key={l.quando} className="border-t border-border align-top">
                  <td className="px-4 py-3 font-medium">{l.quando}</td>
                  <td className="px-4 py-3 text-muted-foreground line-through decoration-muted-foreground/40">
                    {l.antes}
                  </td>
                  <td className="px-4 py-3">
                    <span>{l.agora}</span>
                    {l.selo && (
                      <span className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        O card mostra <Selo fase={l.selo} />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Os selos do atendimento da IA</h2>
        <p className="text-sm text-muted-foreground">
          Calculados da conversa no WhatsApp, sempre atualizados. Ninguém precisa marcar nada.
        </p>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {FASES_EM_ORDEM.map((f) => (
            <li
              key={f}
              className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
            >
              <span className="sm:w-44 sm:shrink-0">
                <Selo fase={f} />
              </span>
              <span className="text-sm text-muted-foreground">
                {EXPLICACAO_DA_FASE[f]}
                {f === "sem_resposta" && " O selo mostra há quanto tempo."}
                {f === "fora_da_ia" &&
                  " Empresa com 100 ou mais funcionários ou origem com a IA desligada. Passe o mouse no selo para ver o motivo."}
              </span>
            </li>
          ))}
          <li className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
            <span className="sm:w-44 sm:shrink-0">
              <span className="inline-flex h-5 items-center whitespace-nowrap rounded-md border border-red-500/60 bg-red-500/10 px-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                Esperando resposta · 4 h
              </span>
            </span>
            <span className="text-sm text-muted-foreground">
              Continua como antes: a última mensagem é do lead e ninguém respondeu. O card sobe para
              o topo da coluna.
            </span>
          </li>
        </ul>
      </section>

      <Passo
        n={1}
        titulo="No Kanban de leads"
        onde="SDR → Pipeline → Filtros"
        imagem={printKanbanIa}
        alt="Kanban de leads com o filtro Atendimento da IA e os selos nos cards"
        onAmpliar={onAmpliar}
        itens={[
          <>
            <strong>Filtro “Atendimento da IA”</strong>, com a contagem de cada selo. Ex.: em “Novo
            lead”, filtre “IA conversando” para ver quem a IA está qualificando agora.
          </>,
          <>
            <strong>Bastão para a SDR:</strong> a IA terminou a parte dela e o lead está esperando
            uma pessoa. É o primeiro a assumir.
          </>,
          <>
            <strong>Fora da IA:</strong> a IA não fala com esse lead. A abordagem é da SDR desde o
            começo.
          </>,
          <>
            <strong>Com a SDR:</strong> alguém já assumiu ou escreveu. A IA não responde mais.
          </>,
        ]}
      />

      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="text-base font-semibold">No dia a dia da SDR</h2>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>
            <strong className="text-foreground">Novo lead</strong> é a visão de tudo o que entrou na
            semana, com ou sem atendimento da IA.
          </li>
          <li>
            Leve para <strong className="text-foreground">Em qualificação</strong> o lead que
            realmente avançou na qualificação.
          </li>
          <li>
            Leve para <strong className="text-foreground">Em contato</strong> só o que já está com
            você.
          </li>
          <li>
            Comece o dia por <Selo fase="bastao" /> e “Esperando resposta”. Depois veja{" "}
            <Selo fase="sem_resposta" /> (a IA escreveu há {DIAS_SEM_RESPOSTA} dias ou mais sem
            resposta): são os leads para a cadência humana.
          </li>
        </ol>
        <p className="mt-3 text-xs text-muted-foreground">
          Os leads que a IA já tinha movido antes de 21/12/2026 ficaram onde estavam. Desqualificar
          automaticamente quem está procurando emprego continua igual.
        </p>
      </section>
    </>
  );
}
