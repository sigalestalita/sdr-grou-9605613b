import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowRight, CalendarCheck, Copy, Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import printReuniao from "@/assets/guia-agenda/1-reuniao-no-lead.webp";
import printConvite from "@/assets/guia-agenda/2-convite-passada-de-bastao.webp";
import printNegocio from "@/assets/guia-agenda/3-negocio-agenda.webp";

/*
 * Guia do fluxo da agenda (SDR → executivo), para mandar por link ao time.
 * Prints reais do Compass (21/12/2026) com e-mail e telefone do lead borrados;
 * fica dentro do login porque mostra dados de um lead de verdade.
 */
export const Route = createFileRoute("/_app/guia/agenda-da-sdr")({
  head: () => ({ meta: [{ title: "Como funciona a agenda da SDR | Grou Compass" }] }),
  component: GuiaAgendaDaSdr,
});

const FLUXO = [
  "SDR qualifica o lead",
  "SDR marca a reunião",
  "Nasce o negócio na fase Agenda",
  "Convite + passada de bastão",
  "Executivo registra o resultado",
];

function GuiaAgendaDaSdr() {
  const [ampliado, setAmpliado] = useState<string | null>(null);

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
              <CalendarCheck className="h-6 w-6 text-primary" />
              Da agenda da SDR ao negócio do executivo
            </h1>
          </div>
          <Button variant="outline" size="sm" onClick={copiar}>
            <Copy className="mr-1.5 h-4 w-4" />
            Copiar link
          </Button>
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Como a reunião marcada pela SDR chega ao executivo, onde fica a anotação da SDR e o que o
          executivo faz depois da reunião. Os prints são de um lead real (Flávio, da Biscoitê), com
          e-mail e telefone borrados.
        </p>
      </header>

      <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5">
        <h2 className="text-base font-semibold">
          Não existe mais um negócio só para marcar a agenda
        </h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          A agenda <strong className="text-foreground">é</strong> o negócio. Quando a SDR marca a
          reunião, o Compass já cria o negócio do executivo na fase <em>Agenda / Agendamento</em>. É
          nesse mesmo negócio que o executivo registra a reunião, faz a proposta e fecha a venda.
          Ninguém precisa abrir outro. Se o executivo clicar em “Novo negócio” para uma empresa que
          já tem a agenda da SDR, o Compass avisa: “Esta empresa já tem o negócio que a SDR abriu
          (agenda). Siga nele.”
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
            controle da meta dela; não substitui o resultado que o executivo registra no negócio.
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
            <strong>Passada de bastão (vai no e-mail do executivo).</strong> Vem preenchida pela IA
            com o resumo da conversa do WhatsApp (contexto, dor, objeções, sinais de compra). A SDR
            revisa e completa com o que só ela sabe antes de enviar.
          </>,
          <>
            <strong>Quem recebe o quê.</strong> O lead e o executivo recebem o convite da agenda; o
            executivo recebe também esse briefing, com a SDR em cópia.
          </>,
        ]}
      />

      <Passo
        n={3}
        titulo="No negócio: o executivo encontra tudo e registra o resultado"
        onde="Negócio do executivo (fase Agendamento)"
        imagem={printNegocio}
        alt="Negócio na fase Agenda com o histórico da SDR e o quadro da agenda"
        onAmpliar={setAmpliado}
        itens={[
          <>
            <strong>Histórico: “Agenda marcada por &lt;SDR&gt;”.</strong> Data da reunião, com quem,
            origem, quando o lead entrou, quantos toques na cadência, porte e área, e a anotação da
            SDR, quando ela deixa uma. “Ver o lead e a cadência” abre tudo o que aconteceu com o
            lead.
          </>,
          <>
            <strong>Quadro da Agenda.</strong> Depois da reunião, o executivo escolhe a temperatura
            e um dos três resultados (detalhes abaixo).
          </>,
          <>
            <strong>Qualificação da SDR.</strong> Dor, cargo do contato e as notas de qualificação
            do lead, com link para os toques da cadência.
          </>,
        ]}
      />

      <section className="space-y-4">
        <div className="flex items-baseline gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
            4
          </span>
          <h2 className="text-lg font-semibold">Depois da reunião: os três resultados</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <Resultado titulo="Virou oportunidade" destaque>
            O mesmo negócio segue no funil de negociação, com a temperatura escolhida. Conta como
            agenda qualificada para a SDR.
          </Resultado>
          <Resultado titulo="Agenda sem oportunidade">
            O negócio fecha como agenda sem oportunidade, com a temperatura. Não conta como perda de
            venda.
          </Resultado>
          <Resultado titulo="No-show">
            O lead volta para a SDR na etapa No-show, com e-mail para remarcar. Quando ela remarca,
            a mesma agenda reabre; nada é duplicado.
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
            <strong className="text-foreground">No negócio</strong>, em “Qualificação da SDR” e no
            card “Agenda marcada por …” do histórico.
          </li>
          <li>
            <strong className="text-foreground">No lead</strong>, com a conversa e todos os toques
            da cadência.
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
