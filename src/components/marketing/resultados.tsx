import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Sparkles, Trophy, BookmarkPlus } from "lucide-react";
import {
  resultadosDoPlano,
  funilDoPlano,
  compararCampanhas,
  buscarCampanhasEmail,
  testeAb,
  gerarAprendizados,
  sugerirArgumento,
} from "@/lib/marketing-resultados.functions";
import {
  progressoDaMeta,
  taxa,
  type testeDuasProporcoes,
  type Aprendizado,
} from "@/lib/marketing/resultados";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CompartilharResultados } from "@/components/marketing/compartilhar-resultados";

const pct = (n: number, d: number) => `${(taxa(n, d) * 100).toFixed(1).replace(".", ",")}%`;
const num = (v: number) => v.toLocaleString("pt-BR");
const brl = (v: number) =>
  v.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
type Email = {
  campanha_id: string;
  nome: string;
  assunto: string;
  enviados: number;
  falhas: number;
  aberturas: number;
  cliques: number;
  descadastros: number;
  respostas: number;
  aberturas_brutas?: number;
  cliques_brutos?: number;
};
type Teste = ReturnType<typeof testeDuasProporcoes>;
const NIVEL: Record<Teste["nivel"], string> = {
  amostra_pequena: "Amostra pequena para concluir",
  significativo: "Diferença confiável (95%)",
  indicio: "Indício (90%), ainda não conclusivo",
  inconclusivo: "Sem diferença clara",
};

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">{titulo}</h3>
      {children}
    </section>
  );
}

export function TabelaEmails({ emails }: { emails: Email[] }) {
  if (!emails.length) return <p className="text-sm text-muted-foreground">Nenhum e-mail ligado.</p>;
  const robos = emails.reduce(
    (s, e) => ({
      aberturas: s.aberturas + Math.max(0, (e.aberturas_brutas ?? e.aberturas) - e.aberturas),
      cliques: s.cliques + Math.max(0, (e.cliques_brutos ?? e.cliques) - e.cliques),
    }),
    { aberturas: 0, cliques: 0 },
  );
  return (
    <div className="overflow-x-auto border-y">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            {[
              "E-mail",
              "Enviados",
              "Falhas",
              "Aberturas",
              "Cliques",
              "Respostas",
              "Descadastros",
            ].map((h) => (
              <th key={h} className="px-2 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {emails.map((e) => (
            <tr key={e.campanha_id}>
              <td className="min-w-56 px-2 py-2">
                <Link
                  to="/email-marketing/campanha/$id"
                  params={{ id: e.campanha_id }}
                  className="font-medium hover:underline"
                >
                  {e.nome}
                </Link>
                <p className="text-xs text-muted-foreground">{e.assunto}</p>
              </td>
              <td className="px-2 py-2">{num(e.enviados)}</td>
              <td className="px-2 py-2">{num(e.falhas)}</td>
              <td className="px-2 py-2">
                {num(e.aberturas)} · {pct(e.aberturas, e.enviados)}
              </td>
              <td className="px-2 py-2">
                {num(e.cliques)} · {pct(e.cliques, e.enviados)}
              </td>
              <td className="px-2 py-2">{num(e.respostas)}</td>
              <td className="px-2 py-2">{num(e.descadastros)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-2 py-2 text-xs text-muted-foreground">
        Entregues = enviados sem falha (o provedor não informa devolução depois do envio). Aberturas
        e cliques únicos, só de pessoas.
        {robos.aberturas + robos.cliques > 0 &&
          ` Descontamos ${num(robos.aberturas)} aberturas e ${num(robos.cliques)} cliques automáticos de filtros de segurança dos e-mails corporativos (até 60 s depois do envio ou cliques em vários links ao mesmo tempo).`}
      </p>
    </div>
  );
}

function Links({
  links,
  nomes,
}: {
  links: {
    campanha_id: string;
    url: string;
    cliques: number;
    unicos: number;
    humanos: number;
    rotulo: string;
    utm_content: string | null;
  }[];
  nomes: Record<string, string>;
}) {
  if (!links.length)
    return (
      <p className="text-sm text-muted-foreground">
        Sem cliques por link registrados. O destino passou a ser gravado a partir de 02/12/2026.
      </p>
    );
  return (
    <div className="divide-y border-y text-sm">
      {links.slice(0, 30).map((l) => (
        <div
          key={`${l.campanha_id}${l.url}`}
          className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2"
        >
          <div className="min-w-0">
            <p className="truncate font-medium">{l.rotulo}</p>
            <p className="truncate text-xs text-muted-foreground">{l.url}</p>
            <p className="text-xs text-muted-foreground">
              {nomes[l.campanha_id] ?? ""} {l.utm_content ? `· utm_content ${l.utm_content}` : ""}
            </p>
          </div>
          <span className="shrink-0">
            {num(l.humanos)} pessoas · {num(l.cliques)} cliques (com robôs)
          </span>
        </div>
      ))}
    </div>
  );
}

function Dias({
  dias,
}: {
  dias: { dia: string; envios: number; aberturas: number; cliques: number; respostas: number }[];
}) {
  if (!dias.length) return <p className="text-sm text-muted-foreground">Sem atividade ainda.</p>;
  const max = Math.max(1, ...dias.map((d) => Math.max(d.envios, d.aberturas)));
  return (
    <div className="space-y-1 text-xs">
      {dias.map((d) => (
        <div key={d.dia} className="grid grid-cols-[80px_minmax(0,1fr)_auto] items-center gap-2">
          <span>{d.dia.split("-").reverse().slice(0, 2).join("/")}</span>
          <div className="space-y-0.5">
            <div
              className="h-1.5 rounded-full bg-muted-foreground/40"
              style={{ width: `${(d.envios / max) * 100}%` }}
            />
            <div
              className="h-1.5 rounded-full bg-primary"
              style={{ width: `${(d.aberturas / max) * 100}%` }}
            />
          </div>
          <span className="text-muted-foreground">
            {num(d.envios)} env · {num(d.aberturas)} abr · {num(d.cliques)} cliq ·{" "}
            {num(d.respostas)} resp
          </span>
        </div>
      ))}
      <p className="pt-1 text-muted-foreground">
        Barra cinza: envios. Barra azul: primeiras aberturas.
      </p>
    </div>
  );
}

function ResultadoTeste({
  rotulo,
  t,
  na,
  nb,
}: {
  rotulo: string;
  t: Teste | null;
  na: number;
  nb: number;
}) {
  if (!t) return null;
  return (
    <p className="text-sm">
      <span className="font-medium">{rotulo}:</span> A {(t.pa * 100).toFixed(1)}% ({num(na)}) × B{" "}
      {(t.pb * 100).toFixed(1)}% ({num(nb)}) · {t.diferenca_pp >= 0 ? "+" : ""}
      {t.diferenca_pp.toFixed(1)} p.p. · confiança {(t.confianca * 100).toFixed(0)}% ·{" "}
      <span className={t.nivel === "significativo" ? "text-primary" : "text-muted-foreground"}>
        {NIVEL[t.nivel]}
      </span>
    </p>
  );
}

function EscolherCampanhas({
  valor,
  onChange,
  max,
}: {
  valor: { id: string; nome: string }[];
  onChange: (v: { id: string; nome: string }[]) => void;
  max: number;
}) {
  const buscar = useServerFn(buscarCampanhasEmail);
  const [texto, setTexto] = useState("");
  const { data } = useQuery({
    queryKey: ["mkt-buscar-campanhas", texto],
    queryFn: () => buscar({ data: { texto } }),
  });
  return (
    <div className="space-y-2">
      <Input
        aria-label="Buscar campanha de e-mail"
        placeholder="Buscar campanha de e-mail"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {valor.map((c) => (
          <Button
            key={c.id}
            size="sm"
            variant="secondary"
            onClick={() => onChange(valor.filter((x) => x.id !== c.id))}
          >
            {c.nome} ×
          </Button>
        ))}
      </div>
      <div className="max-h-48 divide-y overflow-auto border-y text-sm">
        {(data ?? [])
          .filter((c) => !valor.some((v) => v.id === c.id))
          .map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={valor.length >= max}
              className="block w-full px-2 py-1.5 text-left hover:bg-muted/50 disabled:opacity-50"
              onClick={() => onChange([...valor, { id: c.id, nome: c.nome }])}
            >
              {c.nome} <span className="text-xs text-muted-foreground">· {c.status}</span>
            </button>
          ))}
      </div>
    </div>
  );
}

export function CompararCampanhas() {
  const comparar = useServerFn(compararCampanhas);
  const [sel, setSel] = useState<{ id: string; nome: string }[]>([]);
  const ids = sel.map((s) => s.id);
  const { data, isFetching, error } = useQuery({
    queryKey: ["mkt-comparar", ids],
    queryFn: () => comparar({ data: { ids } }),
    enabled: ids.length >= 2,
  });
  const nomes = Object.fromEntries((data?.emails ?? []).map((e) => [e.campanha_id, e.nome]));
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Escolha de 2 a 4 campanhas de e-mail, de qualquer origem. A primeira é a referência do
        teste.
      </p>
      <EscolherCampanhas valor={sel} onChange={setSel} max={4} />
      {isFetching && <Loader2 className="h-4 w-4 animate-spin" />}
      {error && <p className="text-destructive">{error.message}</p>}
      {data && (
        <>
          <div className="flex justify-end">
            <CompartilharResultados
              tipo="comparacao"
              titulo={data.emails.map((e) => e.nome).join(" × ")}
              email_ids={ids}
            />
          </div>
          <TabelaEmails emails={data.emails} />
          <Secao titulo="Confiança da diferença">
            {data.testes.map((t) => (
              <div key={t.b} className="space-y-1 border-l-2 pl-3">
                <p className="text-xs text-muted-foreground">
                  A = {t.a} · B = {t.b}
                </p>
                <ResultadoTeste
                  rotulo="Abertura"
                  t={t.abertura}
                  na={data.emails[0]?.enviados ?? 0}
                  nb={data.emails.find((e) => e.nome === t.b)?.enviados ?? 0}
                />
                <ResultadoTeste
                  rotulo="Clique"
                  t={t.clique}
                  na={data.emails[0]?.enviados ?? 0}
                  nb={data.emails.find((e) => e.nome === t.b)?.enviados ?? 0}
                />
              </div>
            ))}
          </Secao>
          <Secao titulo="Cliques por link">
            <Links links={data.links} nomes={nomes} />
          </Secao>
          <Secao titulo="Dia a dia">
            <Dias dias={data.dias} />
          </Secao>
        </>
      )}
    </div>
  );
}

function Funil({ id }: { id: string }) {
  const funil = useServerFn(funilDoPlano);
  const [pagina, setPagina] = useState(0);
  const { data, error } = useQuery({
    queryKey: ["mkt-funil", id, pagina],
    queryFn: () => funil({ data: { id, pagina } }),
  });
  if (error) return <p className="text-destructive">{error.message}</p>;
  if (!data) return <Loader2 className="h-4 w-4 animate-spin" />;
  if (!data.ini)
    return (
      <p className="text-sm text-muted-foreground">
        O funil aparece depois do primeiro envio do plano.
      </p>
    );
  const t = data.totais;
  const cartoes: [string, string][] = [
    ["Empresas que clicaram ou responderam", num(t["empresas"] ?? 0)],
    ["Leads criados", num(t["leads"] ?? 0)],
    ["Negócios criados ou movidos", num(t["negocios"] ?? 0)],
    ["Reuniões marcadas", num(t["reunioes"] ?? 0)],
    ["Propostas", num(t["propostas"] ?? 0)],
    ["Ganhos", `${num(t["ganhos"] ?? 0)} · ${brl(t["valor"] ?? 0)}`],
  ];
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Influenciado pela campanha (não gerado): de {new Date(data.ini).toLocaleDateString("pt-BR")}{" "}
        a {data.fim ? new Date(data.fim).toLocaleDateString("pt-BR") : ""} (período do plano + 30
        dias), casando pelo e-mail do contato e da empresa.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {cartoes.map(([k, v]) => (
          <div key={k} className="border-l-2 border-primary pl-3">
            <p className="text-lg font-semibold">{v}</p>
            <p className="text-xs text-muted-foreground">{k}</p>
          </div>
        ))}
      </div>
      <div className="divide-y border-y text-sm">
        {data.empresas.map((e) => (
          <div key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2">
            <div className="min-w-0">
              <Link
                to="/empresas/$uid"
                params={{ uid: e.id }}
                className="font-medium hover:underline"
              >
                {e.nome ?? "Empresa"}
              </Link>
              <p className="text-xs text-muted-foreground">
                {e.comos.map((c) => c.replace("_", " ")).join(", ")}
              </p>
            </div>
            <span className="shrink-0 text-xs text-muted-foreground">
              {e.negocios} neg · {e.reunioes} reun · {e.propostas} prop · {e.ganhos} ganhos{" "}
              {e.valor ? `· ${brl(e.valor)}` : ""}
            </span>
          </div>
        ))}
      </div>
      {data.total_empresas > 20 && (
        <div className="flex items-center gap-3 text-sm">
          <Button
            size="sm"
            variant="outline"
            disabled={pagina === 0}
            onClick={() => setPagina(pagina - 1)}
          >
            Anteriores
          </Button>
          <span>
            Página {pagina + 1} de {Math.ceil(data.total_empresas / 20)}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={(pagina + 1) * 20 >= data.total_empresas}
            onClick={() => setPagina(pagina + 1)}
          >
            Próximas
          </Button>
        </div>
      )}
    </div>
  );
}

const NOME_META: Record<string, string> = {
  abertura: "Abertura",
  clique: "Clique",
  respostas: "Respostas",
  reunioes: "Reuniões",
  vendas: "Vendas",
};

export function ResultadosDoPlano({
  id,
  publicado,
  nome,
}: {
  id: string;
  publicado: boolean;
  nome?: string;
}) {
  const ver = useServerFn(resultadosDoPlano);
  const ab = useServerFn(testeAb);
  const aprender = useServerFn(gerarAprendizados);
  const sugerir = useServerFn(sugerirArgumento);
  const funil = useServerFn(funilDoPlano);
  const qc = useQueryClient();
  const { data, error, isLoading } = useQuery({
    queryKey: ["mkt-resultados", id],
    queryFn: () => ver({ data: { id } }),
  });
  const { data: f } = useQuery({
    queryKey: ["mkt-funil", id, 0],
    queryFn: () => funil({ data: { id, pagina: 0 } }),
  });
  const [par, setPar] = useState<{ id: string; nome: string }[]>([]);
  const [sugeridos, setSugeridos] = useState<string[]>([]);
  const mudarAb = useMutation({
    mutationFn: (d: {
      acao: "adicionar" | "remover" | "vencedora";
      a: string;
      b: string;
      vencedora?: string | null;
    }) => ab({ data: { id, vencedora: null, ...d } }),
    onSuccess: () => {
      setPar([]);
      qc.invalidateQueries({ queryKey: ["mkt-resultados", id] });
    },
    onError: (e) => toast.error(e.message),
  });
  const gerar = useMutation({
    mutationFn: () => aprender({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["mkt-resultados", id] }),
    onError: (e) => toast.error(e.message),
  });
  const virar = useMutation({
    mutationFn: (a: Aprendizado) =>
      sugerir({ data: { id, aprendizado: a, origem: window.location.origin } }),
    onSuccess: (_r, a) => {
      setSugeridos((s) => [...s, a.titulo]);
      qc.invalidateQueries({ queryKey: ["marketing-gerador"] });
      toast.success("Argumento sugerido. A gestão aprova na aba Argumentos.");
    },
    onError: (e) => toast.error(e.message),
  });
  if (isLoading) return <p className="text-muted-foreground">Carregando resultados…</p>;
  if (error) return <p className="text-destructive">{error.message}</p>;
  if (!data) return null;
  const todos = [...data.emails, ...data.extras];
  const nomes = Object.fromEntries(todos.map((e) => [e.campanha_id, e.nome]));
  const soma = (k: keyof Email) => data.emails.reduce((s, e) => s + Number(e[k]), 0);
  const enviados = soma("enviados");
  const atuais: Record<string, number> = {
    abertura: taxa(soma("aberturas"), enviados),
    clique: taxa(soma("cliques"), enviados),
    respostas: soma("respostas") + data.whatsapp.reduce((s, w) => s + w.respostas, 0),
    reunioes: f?.totais["reunioes"] ?? 0,
    vendas: f?.totais["ganhos"] ?? 0,
  };
  return (
    <div className="space-y-8">
      {data.emails.length + data.whatsapp.length > 0 && (
        <div className="flex justify-end">
          <CompartilharResultados
            tipo="plano"
            titulo={nome ?? "Resultados da campanha"}
            plano_id={id}
          />
        </div>
      )}
      {!publicado && (
        <p className="text-sm text-muted-foreground">
          Os números aparecem quando as peças publicadas forem enviadas.
        </p>
      )}
      <Secao titulo="Metas">
        <div className="grid gap-3 sm:grid-cols-2">
          {Object.entries(data.metas).map(([k, texto]) => {
            const p = progressoDaMeta(texto, atuais[k] ?? 0);
            return (
              <div key={k} className="space-y-1 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{NOME_META[k] ?? k}</span>
                  <span className="text-muted-foreground">
                    {p
                      ? `${p.atual.toFixed(p.pct ? 1 : 0)}${p.pct ? "%" : ""} de ${p.alvo}${p.pct ? "%" : ""}`
                      : texto}
                  </span>
                </div>
                {p && (
                  <div className="h-2 rounded-full bg-muted">
                    <div
                      className="h-2 rounded-full bg-primary"
                      style={{ width: `${p.progresso * 100}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Secao>
      <Secao titulo="E-mails">
        <TabelaEmails emails={data.emails} />
      </Secao>
      <Secao titulo="Cliques por link">
        <Links links={data.links} nomes={nomes} />
      </Secao>
      <Secao titulo="WhatsApp">
        {!data.whatsapp.length && (
          <p className="text-sm text-muted-foreground">
            Nenhuma campanha de WhatsApp ligada a este plano.
          </p>
        )}
        <div className="divide-y border-y text-sm">
          {data.whatsapp.map((w) => (
            <div key={w.campanha_id} className="space-y-1 py-2">
              <Link
                to="/whatsapp/campanhas/$id"
                params={{ id: w.campanha_id }}
                className="font-medium hover:underline"
              >
                {w.nome}
              </Link>
              <p>
                {num(w.enviados)} enviados · {num(w.entregues)} entregues (
                {pct(w.entregues, w.enviados)}) · {num(w.lidos)} lidos ({pct(w.lidos, w.enviados)})
                · {num(w.respostas)} responderam · {num(w.falhas)} falhas
              </p>
              {Object.keys(w.botoes).length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Botões:{" "}
                  {Object.entries(w.botoes)
                    .map(([b, q]) => `${b} ${num(q)}`)
                    .join(" × ")}
                </p>
              )}
            </div>
          ))}
        </div>
      </Secao>
      <Secao titulo="Funil comercial influenciado">
        <Funil id={id} />
      </Secao>
      <Secao titulo="Teste A/B">
        {data.ab.map((t) => (
          <div key={`${t.a}${t.b}`} className="space-y-2 border-l-2 pl-3">
            <p className="text-sm">
              A = {t.a_nome} · B = {t.b_nome}
            </p>
            <ResultadoTeste rotulo="Abertura" t={t.abertura} na={t.na} nb={t.nb} />
            <ResultadoTeste rotulo="Clique" t={t.clique} na={t.na} nb={t.nb} />
            <div className="flex flex-wrap gap-2">
              {[t.a, t.b].map((c, i) => (
                <Button
                  key={c}
                  size="sm"
                  variant={t.vencedora === c ? "default" : "outline"}
                  disabled={mudarAb.isPending}
                  onClick={() =>
                    mudarAb.mutate({
                      acao: "vencedora",
                      a: t.a,
                      b: t.b,
                      vencedora: t.vencedora === c ? null : c,
                    })
                  }
                >
                  <Trophy className="mr-2 h-4 w-4" />
                  {t.vencedora === c
                    ? `Vencedora: ${i ? "B" : "A"}`
                    : `Marcar ${i ? "B" : "A"} como vencedora`}
                </Button>
              ))}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => mudarAb.mutate({ acao: "remover", a: t.a, b: t.b })}
              >
                Remover teste
              </Button>
            </div>
          </div>
        ))}
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Escolha duas variantes da mesma peça (do plano ou de fora).
          </p>
          <EscolherCampanhas valor={par} onChange={setPar} max={2} />
          <Button
            size="sm"
            disabled={par.length !== 2 || mudarAb.isPending}
            onClick={() =>
              par[0] && par[1] && mudarAb.mutate({ acao: "adicionar", a: par[0].id, b: par[1].id })
            }
          >
            Comparar as duas
          </Button>
        </div>
      </Secao>
      <Secao titulo="Dia a dia">
        <Dias dias={data.dias} />
      </Secao>
      <Secao titulo="Aprendizados">
        <Button onClick={() => gerar.mutate()} disabled={gerar.isPending || !enviados}>
          {gerar.isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="mr-2 h-4 w-4" />
          )}
          {gerar.isPending ? "Analisando os números…" : "Gerar aprendizados"}
        </Button>
        {data.aprendizados_em && (
          <p className="text-xs text-muted-foreground">
            Gerados em {new Date(data.aprendizados_em).toLocaleString("pt-BR")}
          </p>
        )}
        <div className="divide-y border-y">
          {data.aprendizados.map((a) => (
            <div key={a.titulo} className="space-y-1 py-3 text-sm">
              <p className="font-medium">{a.titulo}</p>
              <p>{a.texto}</p>
              <p className="text-xs text-muted-foreground">Números: {a.numeros.join("; ")}</p>
              {a.amostra_pequena && (
                <p className="text-xs text-destructive">
                  Amostra pequena: confirmar antes de usar como regra.
                </p>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={virar.isPending || sugeridos.includes(a.titulo)}
                onClick={() => virar.mutate(a)}
              >
                <BookmarkPlus className="mr-2 h-4 w-4" />
                {sugeridos.includes(a.titulo) ? "Sugerido" : "Sugerir como argumento"}
              </Button>
            </div>
          ))}
        </div>
      </Secao>
    </div>
  );
}
