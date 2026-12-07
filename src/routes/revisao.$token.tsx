import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Loader2,
  Mail,
  MessageCircle,
  Monitor,
  Smartphone,
  ListChecks,
} from "lucide-react";
import {
  aprovarCampanha,
  comentarPeloLink,
  decidirPeca,
  verRevisao,
} from "@/lib/revisao-publico.functions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/revisao/$token")({
  head: () => ({
    meta: [
      { title: "Revisão de campanha · Grou" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Revisao,
});

type Dados = Awaited<ReturnType<typeof verRevisao>>;
type Peca = Dados["pecas"][number];
const n = (v: number) => v.toLocaleString("pt-BR");
const dia = (d: string | null) =>
  d
    ? new Date(`${d}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })
    : "—";
const situacao: Record<string, string> = {
  pendente: "Pendente",
  aprovou: "Aprovada",
  pediu_ajuste: "Ajuste pedido",
};
const canalNome = { email: "E-mail", whatsapp: "WhatsApp", tarefa: "Tarefa do time" } as const;
const campoNome: Record<string, string> = {
  assunto: "Assunto",
  preheader: "Prévia da caixa",
  corpo: "Texto",
  modelo: "Mensagem",
  cabecalho: "Cabeçalho",
  rodape: "Rodapé",
  botoes: "Botões",
  data: "Data",
  hora: "Hora",
  titulo: "Título",
  instrucao: "Instrução",
  imagem_topo: "Imagem do topo",
};
const txt = (v: unknown) => (Array.isArray(v) ? v.join(" · ") : v == null ? "" : String(v));

/** *negrito* do WhatsApp, sem HTML vindo do texto. */
function Zap({ texto }: { texto: string }) {
  return (
    <>
      {texto
        .split(/(\*[^*\n]+\*)/g)
        .map((p, i) =>
          /^\*[^*\n]+\*$/.test(p) ? (
            <strong key={i}>{p.slice(1, -1)}</strong>
          ) : (
            <span key={i}>{p}</span>
          ),
        )}
    </>
  );
}

function Revisao() {
  const { token } = Route.useParams();
  const ver = useServerFn(verRevisao);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["revisao", token],
    queryFn: () => ver({ data: { token } }),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const aprovarFn = useServerFn(aprovarCampanha);
  const aprovar = useMutation({
    mutationFn: () => aprovarFn({ data: { token } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["revisao", token] }),
  });
  if (q.isLoading)
    return (
      <main className="flex min-h-screen items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Carregando a campanha…
      </main>
    );
  if (q.error || !q.data)
    return (
      <main className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-xl font-semibold">Não foi possível abrir</h1>
        <p className="mt-2 text-muted-foreground">
          {q.error instanceof Error ? q.error.message : "Link inválido."}
        </p>
      </main>
    );
  const d = q.data;
  const estado = (c: string) => d.estados.find((e) => e.peca_chave === c);
  const todasAprovadas = d.pecas.every((p) => estado(p.chave)?.status === "aprovou");
  const calculado = new Date(d.estimativa.calculado_em).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 pb-24 sm:p-8">
      <header className="space-y-1">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          Revisão de campanha · Grou
        </p>
        <h1 className="text-2xl font-semibold">{d.plano.nome}</h1>
        <p className="text-sm text-muted-foreground">
          {d.plano.solicitante ? `Pedido por ${d.plano.solicitante} · ` : ""}
          {dia(d.plano.inicio)} a {dia(d.plano.fim)} · aprovar até{" "}
          {new Date(d.revisor.expira_em).toLocaleDateString("pt-BR")}
        </p>
        <p className="text-sm">
          Olá, {d.revisor.nome}! Revise cada peça, comente e aprove. Nada é enviado por esta página.
        </p>
      </header>

      <section className="space-y-3 rounded-xl border bg-primary/5 p-4">
        <h2 className="font-semibold">Quem vai receber</h2>
        {d.estimativa.indisponivel && (
          <p className="text-sm text-muted-foreground">
            A estimativa de quem recebe não respondeu agora. As peças estão abaixo e você pode
            revisar e aprovar normalmente; recarregue a página mais tarde para ver os números.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Numero rotulo="Contatos únicos na campanha" valor={d.estimativa.campanha.unicos} />
          <Numero rotulo="Recebem mais de uma peça" valor={d.estimativa.campanha.mais_de_uma} />
          <Numero rotulo="Públicos" valor={d.estimativa.publicos.length} />
        </div>
        {d.estimativa.publicos.map((p) => (
          <details key={p.chave} className="rounded-lg bg-background p-3 text-sm">
            <summary className="cursor-pointer font-medium">
              {p.nome}: {n(p.contatos)} contatos · {n(p.empresas)} empresas
            </summary>
            <ul className="mt-2 space-y-0.5 text-muted-foreground">
              <li>
                Com e-mail válido: {n(p.contatos)} · com WhatsApp válido: {n(p.whatsapp)}
              </li>
              <li>Tirados pelas exclusões da segmentação: {n(p.exclusoes)}</li>
              <li>Endereços internos da Grou na lista: {n(p.internos)}</li>
              <li>Descadastrados e e-mails inválidos já ficam fora da conta.</li>
              {Object.keys(p.por_tipo).length > 0 && (
                <li>
                  Por tipo:{" "}
                  {Object.entries(p.por_tipo)
                    .map(([k, v]) => `${k.replace("_", " ")} ${n(v)}`)
                    .join(" · ")}
                </li>
              )}
              {Object.keys(p.por_porte).length > 1 && (
                <li>
                  Por porte:{" "}
                  {Object.entries(p.por_porte)
                    .map(([k, v]) => `${k} ${n(v)}`)
                    .join(" · ")}
                </li>
              )}
            </ul>
          </details>
        ))}
        <p className="text-xs text-muted-foreground">
          Calculado em {calculado}. O número pode mudar até o envio.
        </p>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Régua</h2>
        <ol className="space-y-1 border-l-2 pl-4 text-sm">
          {d.pecas.map((p) => (
            <li key={p.chave}>
              <a href={`#peca-${p.chave}`} className="hover:underline">
                {dia(p.data)} {p.hora} · {canalNome[p.canal]} · {p.chave} · {p.publico}
              </a>{" "}
              <span className="text-xs text-muted-foreground">
                ({situacao[estado(p.chave)?.status ?? "pendente"]})
              </span>
            </li>
          ))}
        </ol>
      </section>

      {d.pecas.map((p) => (
        <CartaoPeca key={p.chave} token={token} peca={p} dados={d} />
      ))}

      {d.plano.nutricao && (
        <section className="rounded-xl border p-4 text-sm">
          <h2 className="font-semibold">Nutrição</h2>
          <p className="mt-1">{d.plano.nutricao.texto}</p>
          <ul className="mt-2 list-disc pl-5">
            {d.plano.nutricao.emails.map((e) => (
              <li key={e.chave}>
                Depois de {e.dias} dias: {e.assunto}
              </li>
            ))}
          </ul>
        </section>
      )}

      <ComentarioGeral token={token} dados={d} />

      <div className="sticky bottom-0 border-t bg-background/95 py-3 backdrop-blur">
        {d.revisor.status === "aprovou" ? (
          <p className="flex items-center gap-2 font-medium text-emerald-700">
            <CheckCircle2 className="h-5 w-5" /> Você aprovou a campanha. Obrigado!
          </p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {d.pecas.filter((p) => estado(p.chave)?.status === "aprovou").length} de{" "}
              {d.pecas.length} peças aprovadas
            </p>
            <Button
              disabled={!todasAprovadas || aprovar.isPending}
              onClick={() => aprovar.mutate()}
            >
              Aprovar a campanha
            </Button>
          </div>
        )}
        {aprovar.error && <p className="text-sm text-destructive">{aprovar.error.message}</p>}
      </div>
    </main>
  );
}

function Numero({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="rounded-lg bg-background p-3">
      <p className="text-2xl font-semibold">{n(valor)}</p>
      <p className="text-xs text-muted-foreground">{rotulo}</p>
    </div>
  );
}

function CartaoPeca({ token, peca, dados }: { token: string; peca: Peca; dados: Dados }) {
  const qc = useQueryClient();
  const comentarFn = useServerFn(comentarPeloLink);
  const decidirFn = useServerFn(decidirPeca);
  const [celular, setCelular] = useState(false);
  const [texto, setTexto] = useState("");
  const [trecho, setTrecho] = useState<string | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const quadro = useRef<HTMLIFrameElement>(null);
  const est = dados.estados.find((e) => e.peca_chave === peca.chave);
  const recarregar = () => qc.invalidateQueries({ queryKey: ["revisao", token] });
  const comentar = useMutation({
    mutationFn: () => {
      const base = peca.email?.texto ?? peca.whatsapp?.modelo ?? peca.tarefa?.texto ?? "";
      const i = trecho ? base.indexOf(trecho) : -1;
      return comentarFn({
        data: {
          token,
          peca_chave: peca.chave,
          texto,
          trecho,
          trecho_inicio: i >= 0 ? i : null,
          trecho_fim: i >= 0 ? i + trecho!.length : null,
        },
      });
    },
    onSuccess: async () => {
      setTexto("");
      setTrecho(null);
      await recarregar();
    },
  });
  const decidir = useMutation({
    mutationFn: (decisao: "aprovou" | "pediu_ajuste") =>
      decidirFn({
        data: {
          token,
          peca_chave: peca.chave,
          decisao,
          comentario: decisao === "pediu_ajuste" ? texto : "",
        },
      }),
    onSuccess: async () => {
      setTexto("");
      await recarregar();
    },
  });
  const pegarTrecho = () => {
    const doc = quadro.current?.contentDocument;
    const s = (doc?.getSelection()?.toString() || window.getSelection()?.toString() || "").trim();
    if (s) setTrecho(s.slice(0, 2000));
  };
  const anterior = (est?.anterior ?? null) as Record<string, unknown> | null;
  const mudancas = anterior
    ? Object.keys(anterior).filter((k) => JSON.stringify(anterior[k] ?? null) !== peca.atual[k])
    : [];
  const comentarios = dados.comentarios.filter((c) => c.peca_chave === peca.chave);
  const e = peca.estimativa;
  return (
    <section id={`peca-${peca.chave}`} className="space-y-3 rounded-xl border p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs uppercase text-muted-foreground">
            {peca.canal === "email" ? (
              <Mail className="h-4 w-4" />
            ) : peca.canal === "whatsapp" ? (
              <MessageCircle className="h-4 w-4" />
            ) : (
              <ListChecks className="h-4 w-4" />
            )}
            {canalNome[peca.canal]} · {dia(peca.data)} às {peca.hora}
          </p>
          <h2 className="font-semibold">{peca.chave}</h2>
          <p className="text-sm text-muted-foreground">{peca.objetivo}</p>
        </div>
        <span
          className={`shrink-0 rounded px-2 py-1 text-xs ${est?.status === "aprovou" ? "bg-emerald-100 text-emerald-800" : est?.status === "pediu_ajuste" ? "bg-amber-100 text-amber-900" : "bg-muted"}`}
        >
          {situacao[est?.status ?? "pendente"]}
        </span>
      </div>
      {peca.canal !== "tarefa" && (
        <div className="rounded-lg bg-primary/5 p-3 text-sm">
          <p>
            Público: <strong>{peca.publico}</strong> ·{" "}
            {peca.canal === "whatsapp" ? "com WhatsApp válido" : "com e-mail válido"}:{" "}
            <strong>{dados.estimativa.indisponivel ? "estimativa indisponível" : n(e.base)}</strong>
          </p>
          {e.reenvio && (
            <p className="mt-1 text-xs text-muted-foreground">
              Reenvio para quem {e.reenvio.criterio === "nao_abriu" ? "não abriu" : "não clicou"} na
              peça {peca.reengajar?.de}: no máximo {n(e.base)}; estimativa entre {n(e.reenvio.min)}{" "}
              e {n(e.reenvio.max)}
              {e.reenvio.amostras ? ` pela média das últimas ${e.reenvio.amostras} campanhas` : ""}.
              O número final só existe depois do envio da peça anterior.
            </p>
          )}
        </div>
      )}
      {mudancas.length > 0 && (
        <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          <p className="font-medium text-amber-900">Esta peça mudou depois da sua revisão</p>
          {mudancas.map((k) => (
            <div key={k} className="grid gap-2 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground">{campoNome[k] ?? k} · antes</p>
                <p className="whitespace-pre-wrap break-words line-through decoration-red-400">
                  {txt(anterior![k])}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{campoNome[k] ?? k} · agora</p>
                <p className="whitespace-pre-wrap break-words">
                  {txt(peca.atual[k] ? JSON.parse(peca.atual[k]) : "")}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
      {peca.email && (
        <div className="space-y-2">
          <div className="rounded-lg border p-3 text-sm">
            <p>
              <span className="text-muted-foreground">De:</span> {dados.plano.remetente}
            </p>
            <p>
              <span className="text-muted-foreground">Assunto:</span>{" "}
              <strong>{peca.email.assunto}</strong>
            </p>
            {peca.email.preheader && (
              <p className="text-muted-foreground">{peca.email.preheader}</p>
            )}
            {peca.email.executivo && (
              <p className="mt-2 rounded-md bg-muted px-2 py-1.5 text-xs text-muted-foreground">
                Personalizado: cada cliente recebe o botão de WhatsApp e o nome do executivo
                responsável pela conta dele, e a resposta vai para esse executivo. Quem não tem
                executivo cadastrado recebe o número geral de atendimento da Grou, como nesta
                prévia.
              </p>
            )}
          </div>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant={celular ? "ghost" : "secondary"}
              onClick={() => setCelular(false)}
            >
              <Monitor className="mr-1 h-4 w-4" /> Computador
            </Button>
            <Button
              size="sm"
              variant={celular ? "secondary" : "ghost"}
              onClick={() => setCelular(true)}
            >
              <Smartphone className="mr-1 h-4 w-4" /> Celular
            </Button>
          </div>
          <iframe
            ref={quadro}
            title={`Prévia ${peca.chave}`}
            sandbox="allow-same-origin"
            srcDoc={peca.email.html}
            className="mx-auto block h-[640px] rounded-lg border bg-white"
            style={{ width: celular ? 375 : "100%" }}
          />
          <p className="text-xs text-muted-foreground">
            Os links estão desativados na prévia; passe o mouse ou o dedo para ver o destino.
          </p>
        </div>
      )}
      {peca.whatsapp && (
        <div
          ref={caixa}
          className="mx-auto w-full max-w-[340px] rounded-[2rem] border-8 border-neutral-800 bg-[#e5ddd5] p-3"
        >
          <div className="space-y-1 rounded-lg bg-white p-3 text-sm text-neutral-900 shadow-sm">
            {peca.whatsapp.cabecalho && <p className="font-semibold">{peca.whatsapp.cabecalho}</p>}
            <p className="whitespace-pre-wrap break-words">
              <Zap texto={peca.whatsapp.modelo} />
            </p>
            {peca.whatsapp.rodape && (
              <p className="text-xs text-neutral-500">{peca.whatsapp.rodape}</p>
            )}
          </div>
          {peca.whatsapp.botoes.map((b) => (
            <div
              key={b}
              className="mt-1 rounded-lg bg-white py-2 text-center text-sm text-sky-600 shadow-sm"
            >
              {b}
            </div>
          ))}
        </div>
      )}
      {peca.tarefa && (
        <div className="rounded-lg border p-3 text-sm">
          <p className="font-medium">{peca.tarefa.titulo}</p>
          <p className="mt-1 text-muted-foreground">{peca.tarefa.texto}</p>
        </div>
      )}
      {comentarios.length > 0 && (
        <ul className="space-y-2 text-sm">
          {comentarios.map((c) => (
            <li key={c.id} className="rounded-lg bg-muted/50 p-2">
              {c.trecho && (
                <blockquote className="border-l-2 border-amber-400 pl-2 text-xs italic">
                  “{c.trecho}”
                </blockquote>
              )}
              <p className="whitespace-pre-wrap">{c.texto}</p>
              {c.respostas.map((r) => (
                <p key={r.id} className="mt-1 border-l-2 border-primary pl-2 text-xs">
                  <strong>{r.autor}:</strong> {r.texto}
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={pegarTrecho}>
            Comentar o trecho selecionado
          </Button>
          {trecho && (
            <span className="min-w-0 truncate text-xs italic">
              “{trecho}”{" "}
              <button className="underline" onClick={() => setTrecho(null)}>
                tirar
              </button>
            </span>
          )}
        </div>
        <Textarea
          placeholder="Comentário sobre esta peça (obrigatório para pedir ajuste)"
          value={texto}
          onChange={(ev) => setTexto(ev.target.value)}
          maxLength={3000}
        />
        <p className="text-xs text-muted-foreground">
          Aprovar confirma o texto e a data sugerida ({peca.data.split("-").reverse().join("/")} às{" "}
          {peca.hora}). Nada é disparado pelo link: o agendamento final é feito pela equipe de
          marketing da Grou.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!texto.trim() || comentar.isPending}
            onClick={() => comentar.mutate()}
          >
            Comentar
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!texto.trim() || decidir.isPending}
            onClick={() => decidir.mutate("pediu_ajuste")}
          >
            Pedir ajuste
          </Button>
          <Button
            size="sm"
            disabled={decidir.isPending || est?.status === "aprovou"}
            onClick={() => decidir.mutate("aprovou")}
          >
            Aprovar texto e data
          </Button>
        </div>
        {(comentar.error || decidir.error) && (
          <p className="text-sm text-destructive">{(comentar.error ?? decidir.error)!.message}</p>
        )}
      </div>
    </section>
  );
}

function ComentarioGeral({ token, dados }: { token: string; dados: Dados }) {
  const qc = useQueryClient();
  const comentarFn = useServerFn(comentarPeloLink);
  const [texto, setTexto] = useState("");
  const m = useMutation({
    mutationFn: () =>
      comentarFn({
        data: {
          token,
          peca_chave: null,
          texto,
          trecho: null,
          trecho_inicio: null,
          trecho_fim: null,
        },
      }),
    onSuccess: async () => {
      setTexto("");
      await qc.invalidateQueries({ queryKey: ["revisao", token] });
    },
  });
  const gerais = dados.comentarios.filter((c) => !c.peca_chave);
  return (
    <section className="space-y-2 rounded-xl border p-4">
      <h2 className="font-semibold">Comentário sobre a campanha toda</h2>
      {gerais.map((c) => (
        <div key={c.id} className="rounded-lg bg-muted/50 p-2 text-sm">
          <p className="whitespace-pre-wrap">{c.texto}</p>
          {c.respostas.map((r) => (
            <p key={r.id} className="mt-1 border-l-2 border-primary pl-2 text-xs">
              <strong>{r.autor}:</strong> {r.texto}
            </p>
          ))}
        </div>
      ))}
      <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={3000} />
      <Button
        size="sm"
        variant="outline"
        disabled={!texto.trim() || m.isPending}
        onClick={() => m.mutate()}
      >
        Comentar
      </Button>
    </section>
  );
}
