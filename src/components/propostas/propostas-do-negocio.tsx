import { useEffect, useState, useRef } from "react";
import { NomeEditavel } from "@/components/crm/nome-editavel";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Copy,
  ExternalLink,
  Eye,
  FileDown,
  FileText,
  History,
  Mail,
  MessageCircle,
  Plus,
  Pencil,
  Presentation,
  Trash2,
  XCircle,
  BadgeCheck,
} from "lucide-react";
import { formatDistanceToNowStrict } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  cancelarProposta,
  dadosParaProposta,
  editarProposta,
  renomearProposta,
  registrarAceiteManual,
  enviarPropostaPorEmail,
  excluirProposta,
  gerarProposta,
  listarPropostas,
  marcarPropostaEnviada,
  removerApresentacao,
  salvarApresentacao,
  salvarAvisosEmails,
  type PropostaLista,
} from "@/lib/propostas.functions";
import {
  alinharCreditos,
  alinharNomes,
  dataBr,
  moedaBr,
  MOSTRAR_TUDO,
  mostrarDaProposta,
  ROTULOS_MOSTRAR,
  STATUS_PROPOSTA,
  type Apresentacao,
  type CreditoEditado,
  type NomeEditado,
  type MostrarNaProposta,
} from "@/lib/propostas/render";
import { propostasParaBasear } from "@/lib/propostas/basear.functions";
import { EditorDeItens, useItensDoNegocio } from "@/components/catalogo/editor-de-itens";
import { ContaDaProposta } from "@/components/catalogo/itens-negocio";
import { CalculadoraImpostos } from "@/components/impostos/calculadora-impostos";
import { proposta as contaDaProposta, totalItem } from "@/lib/catalogo/itens";
import { CreditosDosItens } from "@/components/propostas/creditos-dos-itens";
import { getItensNegocio } from "@/lib/catalogo.functions";
import {
  chaveRascunhoProposta,
  diasDeValidade,
  itensMudaram,
  lerRascunhoProposta,
  linhasDaPropostaAnterior,
} from "@/lib/comercial/fluxo-proposta";
import { EscolherDoAcervo } from "@/components/propostas/acervo-slides";
import { NomesDosItens } from "@/components/propostas/nomes-dos-itens";
import { duracao, type Rastreio } from "@/lib/propostas/visitas";
import { PUBLIC_SITE_URL } from "@/lib/propostas/site";
import { lerEmailsDigitados, MAX_AVISOS_EMAILS } from "@/lib/propostas/avisos-email";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCartaoVazio } from "@/components/ui/cartoes";
import { EditarValoresDosSlides } from "@/components/propostas/editar-valores";

export const linkDaProposta = (token: string) => `${PUBLIC_SITE_URL}/proposta/${token}`;

/**
 * Propostas do negócio: gerar a partir dos itens e do modelo, mandar o link
 * (e-mail, WhatsApp ou copiar) e acompanhar se o cliente abriu ou aceitou.
 * Cada nova versão substitui as anteriores ainda sem resposta.
 */
export function PropostasDoNegocio({
  dealId,
  abrirGerar = false,
  aoFecharNova,
}: {
  dealId: string;
  /** Vindo de "Nova proposta" (tela de Propostas, ficha da empresa): já abre o gerador. */
  abrirGerar?: boolean;
  /** Ao fechar o gerador aberto por "Nova proposta": volta para a tela de onde a pessoa veio. */
  aoFecharNova?: () => void;
}) {
  const fn = useServerFn(listarPropostas);
  const { data } = useQuery({
    queryKey: ["propostas", dealId],
    queryFn: () => fn({ data: { dealId } }),
  });
  const [gerando, setGerando] = useState(abrirGerar);
  const veioDeNovaProposta = useRef(abrirGerar);
  useCartaoVazio(data ? data.length === 0 && !gerando : undefined);
  const [email, setEmail] = useState<PropostaLista | null>(null);
  const lista = data ?? [];
  const vigentes = lista.filter((p) => !["substituida", "cancelada"].includes(p.status));
  const antigas = lista.filter((p) => ["substituida", "cancelada"].includes(p.status));
  const [verAntigas, setVerAntigas] = useState(false);
  const qcBanner = useQueryClient();
  const itensSalvosFn = useServerFn(getItensNegocio);
  const editarDireto = useServerFn(editarProposta);
  const itensSalvos = useQuery({
    queryKey: ["itens-negocio", dealId],
    queryFn: () => itensSalvosFn({ data: { dealId } }),
    refetchOnWindowFocus: false,
  });
  const ultima = [...vigentes].sort((a, b) => b.versao - a.versao)[0];
  const mudaram =
    !!ultima &&
    !ultima.rdProposalId &&
    !!itensSalvos.data &&
    itensMudaram(
      itensSalvos.data.itens.map((i) => ({
        nome: i.nome,
        quantidade: i.quantidade,
        valor_unitario: i.valor_unitario,
        total: totalItem(i),
      })),
      ultima.conteudo.itens ?? [],
    );
  const atualizarEsta = useMutation({
    mutationFn: () => {
      if (!ultima) throw new Error("Sem proposta");
      const ids = (ultima.conteudo.modelos ?? []).map((m) => m.id);
      if (!ids.length) throw new Error("Esta proposta não tem modelo para atualizar");
      return editarDireto({
        data: {
          id: ultima.id,
          modeloIds: ids,
          contactId: ultima.contatoId,
          pagamento: ultima.conteudo.pagamento,
          validadeDias: diasDeValidade(ultima.conteudo.emitidaEm, ultima.conteudo.validadeAte, 10),
          observacoes: ultima.conteudo.observacoes ?? "",
        },
      });
    },
    onSuccess: () => {
      toast.success(
        "Proposta atualizada com os itens de agora. Quem já tem o link vê esta versão.",
      );
      qcBanner.invalidateQueries({ queryKey: ["propostas", dealId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao atualizar"),
  });

  return (
    <section className="surface-panel space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="section-label flex items-center gap-1.5">
          <FileText className="h-3.5 w-3.5" /> Propostas
        </p>
        <Button size="sm" variant="outline" onClick={() => setGerando(true)}>
          <Plus className="mr-1 h-3.5 w-3.5" /> {lista.length ? "Nova versão" : "Gerar proposta"}
        </Button>
      </div>
      {mudaram && ultima && (
        <div className="space-y-1.5 rounded-md border px-3 py-2 text-[13px]">
          <p>Os itens mudaram desde a v{ultima.versao}.</p>
          <p className="text-[11px] text-muted-foreground">
            Atualizar esta muda o que o cliente vê no link que já recebeu. Gerar uma versão nova
            deixa a anterior como substituída.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setGerando(true)}>
              Gerar v{ultima.versao + 1}
            </Button>
            {ultima.status !== "aceita" && (
              <Button
                size="sm"
                variant="outline"
                disabled={atualizarEsta.isPending || !(ultima.conteudo.modelos ?? []).length}
                onClick={() => atualizarEsta.mutate()}
              >
                {atualizarEsta.isPending ? "Atualizando…" : "Atualizar esta"}
              </Button>
            )}
          </div>
        </div>
      )}
      {lista.length === 0 && (
        <p className="text-[12px] text-muted-foreground">
          Nenhuma proposta ainda. Ela sai dos itens acima e do modelo de cada produto.
        </p>
      )}
      <ul className="space-y-2">
        {vigentes.map((p) => (
          <LinhaProposta key={p.id} p={p} dealId={dealId} onEmail={() => setEmail(p)} />
        ))}
        {verAntigas && antigas.map((p) => <LinhaProposta key={p.id} p={p} dealId={dealId} />)}
      </ul>
      {antigas.length > 0 && (
        <button
          type="button"
          className="text-[11px] text-muted-foreground hover:underline"
          onClick={() => setVerAntigas((v) => !v)}
        >
          {verAntigas ? "Esconder" : "Ver"} versões antigas ({antigas.length})
        </button>
      )}
      {gerando && (
        <GerarPropostaDialog
          dealId={dealId}
          abertas={lista.filter((p) => ["rascunho", "enviada", "visualizada"].includes(p.status))}
          onClose={() => {
            setGerando(false);
            if (veioDeNovaProposta.current) {
              veioDeNovaProposta.current = false;
              aoFecharNova?.();
            }
          }}
        />
      )}
      {email && <EmailDialog p={email} dealId={dealId} onClose={() => setEmail(null)} />}
    </section>
  );
}

function LinhaProposta({
  p,
  dealId,
  onEmail,
}: {
  p: PropostaLista;
  dealId: string;
  onEmail?: () => void;
}) {
  const qc = useQueryClient();
  const marcar = useServerFn(marcarPropostaEnviada);
  const cancelar = useServerFn(cancelarProposta);
  const excluir = useServerFn(excluirProposta);
  const [editando, setEditando] = useState(false);
  const st = STATUS_PROPOSTA[p.status] ?? STATUS_PROPOSTA.rascunho;
  const link = linkDaProposta(p.token);
  const doRd = !!(p.rdProposalId || p.rdPublicUrl);
  const ativa = !doRd && !["substituida", "cancelada"].includes(p.status);
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["propostas", dealId] });
    // O envio entra no histórico do negócio (e pode mudar a etapa).
    qc.invalidateQueries({ queryKey: ["negocio", dealId] });
  };
  const [apresentando, setApresentando] = useState(false);
  const [historico, setHistorico] = useState(false);
  const [aceiteManual, setAceiteManual] = useState(false);
  const nSlides = p.conteudo.apresentacao?.slides?.length ?? 0;

  const copiar = async () => {
    await navigator.clipboard.writeText(link);
    toast.success("Link copiado");
    if (p.status === "rascunho") await marcar({ data: { id: p.id, para: null } }).then(atualizar);
  };
  const whatsapp = async () => {
    const texto = `Olá! Segue a proposta da Grou: ${link}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
    if (p.status === "rascunho")
      await marcar({ data: { id: p.id, para: "WhatsApp" } }).then(atualizar);
  };

  return (
    <li className="space-y-1.5 rounded-md border p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[13px] font-medium">
            <NomeDaProposta p={p} onSalvo={atualizar} />{" "}
            <span className={`ml-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${st.tom}`}>
              {st.rotulo}
            </span>
            <SeloDesfecho d={p.desfecho} />
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            <span title="Número da proposta no Compass (aparece no link e no PDF) · versão neste negócio">
              nº {p.numero} · v{p.versao}
            </span>
            {doRd ? " · RD" : ""} · {moedaBr(p.valorFinal)}
            {p.validadeAte ? ` · até ${dataBr(p.validadeAte)}` : ""}
          </p>
          {p.desfecho?.tipo === "perdida" && (
            <p className="text-[11px] text-red-600 dark:text-red-400">
              Motivo da perda: {p.desfecho.motivo ?? "não informado"}
            </p>
          )}
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        {p.aceitaEm
          ? `Aceita por ${p.aceite?.nome ?? "—"}${p.aceite?.cargo ? ` (${p.aceite.cargo})` : ""} em ${new Date(p.aceitaEm).toLocaleString("pt-BR")}${(p.aceite as { origem?: string; registrado_por_nome?: string } | null)?.origem === "manual" ? ` · registrado fora do link por ${(p.aceite as { registrado_por_nome?: string }).registrado_por_nome ?? "alguém do time"}` : ""}`
          : p.recusadaEm
            ? `Recusada em ${new Date(p.recusadaEm).toLocaleDateString("pt-BR")}${p.recusaMotivo ? `: ${p.recusaMotivo}` : ""}`
            : p.visualizadaEm
              ? `Aberta ${p.visualizacoes}× · 1ª vez em ${new Date(p.visualizadaEm).toLocaleString("pt-BR")}`
              : p.enviadaEm
                ? `Enviada em ${new Date(p.enviadaEm).toLocaleString("pt-BR")}${p.enviadaPara ? ` para ${p.enviadaPara}` : ""} · ainda não aberta`
                : `Rascunho de ${p.autor ?? "—"} · ainda não enviada`}
      </p>
      {nSlides > 0 && (
        <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <Presentation className="h-3 w-3" /> Apresentação: {p.conteudo.apresentacao?.titulo} ·{" "}
          {nSlides} slides
        </p>
      )}
      <ResumoRastreio r={p.rastreio} visualizacoes={p.visualizacoes} />
      {p.visitas.length > 0 && (
        <div>
          <button
            type="button"
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground hover:underline"
            onClick={() => setHistorico((v) => !v)}
          >
            <History className="h-3 w-3" /> {historico ? "Esconder" : "Ver"} histórico de visitas (
            {p.visitas.length})
          </button>
          {historico && <HistoricoVisitas p={p} />}
        </div>
      )}
      {!doRd && <AvisarPorEmail p={p} onFeito={atualizar} />}
      <div className="flex flex-wrap gap-1">
        {p.rdPublicUrl && (
          <a
            href={p.rdPublicUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            <ExternalLink className="h-3 w-3" /> Abrir proposta do RD
          </a>
        )}
        {!doRd && (
          <Acao
            icon={Eye}
            rotulo="Ver como o cliente vê"
            onClick={() => window.open(`${link}?previa=1`, "_blank")}
          />
        )}
        {!doRd && p.status === "rascunho" && (
          <Acao
            icon={Presentation}
            rotulo={
              p.conteudo.apresentacao?.slides?.length
                ? "Trocar apresentação"
                : "Anexar apresentação"
            }
            onClick={() => setApresentando(true)}
          />
        )}
        {!doRd && (
          <Acao
            icon={FileDown}
            rotulo="PDF"
            onClick={() => window.open(`${link}?imprimir=1`, "_blank")}
          />
        )}
        {ativa && p.status !== "aceita" && p.status !== "recusada" && (
          <>
            {onEmail && <Acao icon={Mail} rotulo="E-mail" onClick={onEmail} />}
            <Acao icon={MessageCircle} rotulo="WhatsApp" onClick={whatsapp} />
            <Acao icon={Copy} rotulo="Copiar link" onClick={copiar} />
            <Acao
              icon={BadgeCheck}
              rotulo="Registrar aceite"
              onClick={() => setAceiteManual(true)}
            />
            <Acao
              icon={XCircle}
              rotulo="Cancelar"
              onClick={async () => {
                if (!confirm("Cancelar esta proposta? O link deixa de valer.")) return;
                await cancelar({ data: { id: p.id } });
                atualizar();
              }}
            />
          </>
        )}
        {!doRd && p.status !== "aceita" && (
          <>
            <Acao icon={Pencil} rotulo="Editar" onClick={() => setEditando(true)} />
            <Acao
              icon={Trash2}
              rotulo="Excluir"
              onClick={async () => {
                const aviso = p.enviadaEm
                  ? `Excluir a proposta nº ${p.numero}? Ela já foi enviada: o link que o cliente recebeu deixa de abrir. Não dá para desfazer.`
                  : `Excluir a proposta nº ${p.numero}? Não dá para desfazer.`;
                if (!confirm(aviso)) return;
                try {
                  await excluir({ data: { id: p.id } });
                  toast.success(`Proposta nº ${p.numero} excluída`);
                  atualizar();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Erro ao excluir");
                }
              }}
            />
          </>
        )}
      </div>
      {aceiteManual && (
        <AceiteManualDialog p={p} onClose={() => setAceiteManual(false)} onFeito={atualizar} />
      )}
      {editando && (
        <GerarPropostaDialog dealId={dealId} editar={p} onClose={() => setEditando(false)} />
      )}
      {apresentando && (
        <ApresentacaoDialog p={p} onClose={() => setApresentando(false)} onFeito={atualizar} />
      )}
    </li>
  );
}

export function haQuanto(iso: string) {
  return formatDistanceToNowStrict(new Date(iso), { locale: ptBR, addSuffix: true });
}

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Aberturas, primeira e última, slides vistos e tempo de leitura. */
function ResumoRastreio({ r, visualizacoes }: { r: Rastreio; visualizacoes: number }) {
  if (r.aberturas === 0) return null;
  const recente = !!r.ultima && Date.now() - new Date(r.ultima).getTime() < 24 * 3600 * 1000;
  const n = Math.max(visualizacoes, r.aberturas);
  return (
    <div
      className={`rounded-md px-2 py-1.5 text-[11.5px] ${recente ? "bg-primary/10 text-foreground" : "bg-muted/60 text-muted-foreground"}`}
    >
      <p>
        <strong className="font-semibold">Aberta {n}×</strong>
        {r.ultima && <> · última {haQuanto(r.ultima)}</>}
        {r.primeira && <> · 1ª em {dataHora(r.primeira)}</>}
      </p>
      <p>
        {r.totalSlides > 0 && (
          <>
            viu {r.slidesVistos} de {r.totalSlides} slides ·{" "}
          </>
        )}
        {duracao(r.segundos)} de leitura
      </p>
    </div>
  );
}

function HistoricoVisitas({ p }: { p: PropostaLista }) {
  const total = p.rastreio.totalSlides;
  return (
    <ul className="mt-1.5 divide-y rounded-md border text-[11.5px]">
      {p.visitas.map((v, i) => (
        <li
          key={i}
          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-2 py-1.5"
        >
          <span className="tabular-nums">{dataHora(v.iniciadaEm)}</span>
          <span className="text-muted-foreground">
            {duracao(v.segundos)}
            {total > 0 && (
              <>
                {" "}
                · até o slide {v.maiorSlide || "—"} de {total}
              </>
            )}
            {" · "}
            {v.dispositivo}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "Avisar por e-mail": quem recebe os avisos de abertura, aceite e recusa. */
function AvisarPorEmail({ p, onFeito }: { p: PropostaLista; onFeito: () => void }) {
  const salvar = useServerFn(salvarAvisosEmails);
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const abrir = () => {
    setTexto(p.avisosEmails.join(", "));
    setErro(null);
    setEditando(true);
  };
  const gravar = async () => {
    const { validos, invalidos } = lerEmailsDigitados(texto);
    if (invalidos.length) {
      setErro(`E-mail inválido: ${invalidos.join(", ")}`);
      return;
    }
    if (validos.length > MAX_AVISOS_EMAILS) {
      setErro(`No máximo ${MAX_AVISOS_EMAILS} e-mails.`);
      return;
    }
    setSalvando(true);
    try {
      await salvar({ data: { id: p.id, emails: validos } });
      toast.success(
        validos.length ? "Lista de avisos salva" : "Avisos irão para quem enviou a proposta",
      );
      setEditando(false);
      onFeito();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setSalvando(false);
    }
  };

  if (!editando) {
    return (
      <p className="flex flex-wrap items-center gap-x-1 text-[11px] text-muted-foreground">
        <Mail className="h-3 w-3" /> Avisar por e-mail:{" "}
        <span className="text-foreground">
          {p.avisosEmails.length ? p.avisosEmails.join(", ") : "quem enviou a proposta"}
        </span>
        <button type="button" className="ml-1 text-primary hover:underline" onClick={abrir}>
          Editar
        </button>
      </p>
    );
  }
  return (
    <div className="space-y-1.5 rounded-md border bg-muted/40 p-2">
      <Label htmlFor={`avisos-${p.id}`} className="text-[11px]">
        Avisar por e-mail
      </Label>
      <Textarea
        id={`avisos-${p.id}`}
        rows={2}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          setErro(null);
        }}
        placeholder="nome@grougp.com.br, outra@grougp.com.br"
        className="text-[12px]"
      />
      <p className="text-[10.5px] text-muted-foreground">
        Separe por vírgula. Vazio: o aviso vai para quem enviou a proposta.
      </p>
      {erro && <p className="text-[11px] text-destructive">{erro}</p>}
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="ghost" disabled={salvando} onClick={() => setEditando(false)}>
          Cancelar
        </Button>
        <Button size="sm" disabled={salvando} onClick={gravar}>
          {salvando ? "Salvando…" : "Salvar"}
        </Button>
      </div>
    </div>
  );
}

function useAnexarApresentacao() {
  const salvar = useServerFn(salvarApresentacao);
  const [progresso, setProgresso] = useState<string | null>(null);
  const anexar = async (propostaId: string, arquivo: File) => {
    const { enviarApresentacaoPdf, apagarArquivosDaProposta, pastaDaApresentacao } =
      await import("@/lib/propostas/apresentacao-arquivos");
    setProgresso("Lendo o PDF…");
    try {
      const ap = await enviarApresentacaoPdf(propostaId, arquivo, (feito, total, etapa) =>
        setProgresso(
          etapa === "lendo"
            ? `Convertendo página ${feito + 1} de ${total}…`
            : `Enviando slide ${Math.min(feito + 1, total)} de ${total}…`,
        ),
      );
      setProgresso("Salvando…");
      await salvar({ data: { id: propostaId, apresentacao: ap } });
      // Troca: apaga os arquivos da apresentação anterior desta proposta.
      await apagarArquivosDaProposta(propostaId, pastaDaApresentacao(propostaId, ap.slides)).catch(
        () => undefined,
      );
      return ap;
    } finally {
      setProgresso(null);
    }
  };
  return { anexar, progresso };
}

function ApresentacaoDialog({
  p,
  onClose,
  onFeito,
}: {
  p: PropostaLista;
  onClose: () => void;
  onFeito: () => void;
}) {
  const remover = useServerFn(removerApresentacao);
  const salvarFn = useServerFn(salvarApresentacao);
  const { anexar, progresso } = useAnexarApresentacao();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Padrão: escolher do acervo da apresentação comercial; PDF próprio é a exceção.
  // "valores": os preços dos slides, editáveis (só quando a apresentação tem).
  const [atual, setAtual] = useState(p.conteudo.apresentacao);
  const temValores = Object.keys(atual?.valores ?? {}).length > 0;
  const [modo, setModo] = useState<"acervo" | "pdf" | "valores">(temValores ? "valores" : "acervo");

  const salvarValores = async (ap: Apresentacao) => {
    setOcupado(true);
    try {
      await salvarFn({ data: { id: p.id, apresentacao: ap } });
      setAtual(ap);
      toast.success("Valores salvos");
      onFeito();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setOcupado(false);
    }
  };

  const usarDoAcervo = async (ap: Apresentacao) => {
    setOcupado(true);
    try {
      await salvarFn({ data: { id: p.id, apresentacao: ap } });
      // Saindo de um PDF próprio: apaga os arquivos dele (o acervo fica em outra pasta).
      const { apagarArquivosDaProposta } = await import("@/lib/propostas/apresentacao-arquivos");
      await apagarArquivosDaProposta(p.id).catch(() => undefined);
      onFeito();
      if (Object.keys(ap.valores ?? {}).length) {
        // Tem slide de preço: segue para os valores desta proposta.
        setAtual(ap);
        setModo("valores");
        toast.success(`Apresentação montada · ${ap.slides.length} slides. Agora, os valores.`);
        return;
      }
      toast.success(`Apresentação montada · ${ap.slides.length} slides`);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setOcupado(false);
    }
  };

  const enviar = async () => {
    if (!arquivo) return;
    setOcupado(true);
    try {
      const ap = await anexar(p.id, arquivo);
      toast.success(`Apresentação anexada · ${ap.slides.length} slides`);
      onFeito();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao anexar");
    } finally {
      setOcupado(false);
    }
  };
  const tirar = async () => {
    if (!confirm("Tirar a apresentação desta proposta?")) return;
    setOcupado(true);
    try {
      await remover({ data: { id: p.id } });
      const { apagarArquivosDaProposta } = await import("@/lib/propostas/apresentacao-arquivos");
      await apagarArquivosDaProposta(p.id).catch(() => undefined);
      toast.success("Apresentação removida");
      onFeito();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !ocupado && onClose()}>
      <DialogContent className={modo === "pdf" ? "sm:max-w-md" : "sm:max-w-2xl"}>
        <DialogHeader>
          <DialogTitle>Apresentação em slides</DialogTitle>
          <DialogDescription>
            Aparece no topo da página do cliente. Escolha os serviços da apresentação comercial ou
            envie um PDF próprio.
          </DialogDescription>
        </DialogHeader>
        {atual?.slides?.length ? (
          <p className="rounded-md bg-muted/60 px-3 py-2 text-[12px]">
            Atual: <strong>{atual.titulo}</strong> · {atual.slides.length} slides
          </p>
        ) : null}
        <div className="flex rounded-full bg-muted p-1 text-[12.5px]">
          {(
            [
              ["acervo", "Da apresentação comercial"],
              ...(temValores ? ([["valores", "Valores nos slides"]] as const) : []),
              ["pdf", "PDF próprio"],
            ] as const
          ).map(([m, rotulo]) => (
            <button
              key={m}
              type="button"
              disabled={ocupado}
              onClick={() => setModo(m)}
              className={`flex-1 rounded-full px-3 py-1 ${modo === m ? "bg-card font-semibold shadow-sm" : "text-muted-foreground"}`}
            >
              {rotulo}
            </button>
          ))}
        </div>
        {modo === "valores" && atual ? (
          <EditarValoresDosSlides
            key={JSON.stringify(atual.slides)}
            apresentacao={atual}
            ocupado={ocupado}
            onSalvar={salvarValores}
          />
        ) : modo === "acervo" ? (
          <EscolherDoAcervo
            itens={(p.conteudo.itens ?? []).map((i) => i.nome)}
            ocupado={ocupado}
            onUsar={usarDoAcervo}
          />
        ) : (
          <>
            <EscolherPdf arquivo={arquivo} onArquivo={setArquivo} desabilitado={ocupado} />
            {progresso && <p className="text-[12px] text-muted-foreground">{progresso}</p>}
          </>
        )}
        <DialogFooter className="gap-2 sm:justify-between">
          {atual?.slides?.length ? (
            <Button variant="ghost" className="text-destructive" disabled={ocupado} onClick={tirar}>
              Remover apresentação
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" disabled={ocupado} onClick={onClose}>
              Fechar
            </Button>
            {modo === "pdf" && (
              <Button disabled={!arquivo || ocupado} onClick={enviar}>
                {ocupado ? "Enviando…" : atual?.slides?.length ? "Trocar" : "Anexar"}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EscolherPdf({
  arquivo,
  onArquivo,
  desabilitado,
}: {
  arquivo: File | null;
  onArquivo: (f: File | null) => void;
  desabilitado?: boolean;
}) {
  return (
    <label
      className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed p-4 text-center text-[12.5px] text-muted-foreground hover:border-primary ${desabilitado ? "pointer-events-none opacity-60" : ""}`}
    >
      <Presentation className="h-5 w-5" />
      {arquivo ? arquivo.name : "Escolher PDF da apresentação"}
      <span className="text-[11px]">Exporte do Google Slides ou PowerPoint como PDF.</span>
      <input
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => onArquivo(e.target.files?.[0] ?? null)}
      />
    </label>
  );
}

function Acao({
  icon: Icon,
  rotulo,
  onClick,
}: {
  icon: typeof Eye;
  rotulo: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary hover:text-primary"
    >
      <Icon className="h-3 w-3" /> {rotulo}
    </button>
  );
}

function GerarPropostaDialog({
  dealId,
  onClose,
  editar,
  abertas = [],
}: {
  dealId: string;
  onClose: () => void;
  /** Propostas do negócio ainda sem resposta: a nova substitui ou convive com elas. */
  abertas?: PropostaLista[];
  /** Editar esta proposta (mesmo número e link) em vez de gerar uma nova versão. */
  editar?: PropostaLista;
}) {
  const qc = useQueryClient();
  const dadosFn = useServerFn(dadosParaProposta);
  const gerarFn = useServerFn(gerarProposta);
  const editarFn = useServerFn(editarProposta);
  const { data } = useQuery({
    queryKey: ["dados-proposta", dealId],
    queryFn: () => dadosFn({ data: { dealId } }),
  });
  const [modelos, setModelos] = useState<string[]>([]);
  const [contato, setContato] = useState<string>("");
  const [pagamento, setPagamento] = useState("");
  const [validade, setValidade] = useState(10);
  const [obs, setObs] = useState("");
  const [semTotal, setSemTotal] = useState(false);
  // O que aparece nos valores da proposta (colunas e resumo).
  const [mostrar, setMostrar] = useState<MostrarNaProposta>(MOSTRAR_TUDO);
  const [soApresentacao, setSoApresentacao] = useState(false);
  // Só slides: mostrar os valores dos itens no fim, depois dos slides.
  const [valoresNoFim, setValoresNoFim] = useState(false);
  const comItens = !soApresentacao || valoresNoFim;
  // Com proposta em aberto no negócio, a pessoa escolhe: substitui ou é outra proposta.
  const [anteriores, setAnteriores] = useState<"substituir" | "manter" | null>(null);
  const manterAnteriores = anteriores === "manter";
  const precisaEscolher = !editar && abertas.length > 0;
  const numerosAbertas = abertas.map((p) => `nº ${p.numero}`).join(", ");
  // Texto próprio desta proposta (vazio = o do modelo principal).
  const [introTexto, setIntroTexto] = useState("");
  const [condTexto, setCondTexto] = useState("");
  const [creditosItens, setCreditosItens] = useState<Array<CreditoEditado | null>>([]);
  const [nomesItens, setNomesItens] = useState<Array<NomeEditado | null>>([]);
  const [pdf, setPdf] = useState<File | null>(null);
  const { anexar, progresso } = useAnexarApresentacao();
  // Apresentação: da apresentação comercial (acervo, com valores editáveis) ou PDF próprio.
  const [modoAp, setModoAp] = useState<"acervo" | "pdf" | "nenhuma">("acervo");
  const [apAcervo, setApAcervo] = useState<Apresentacao | null>(null);
  const [vendoValores, setVendoValores] = useState(false);
  const salvarApFn = useServerFn(salvarApresentacao);
  const itens = useItensDoNegocio(dealId, true);
  // Impostos retidos da proposta: começam no que está salvo no negócio e
  // podem ser ajustados aqui (à mão, % da política ou calculadora).
  const [impostos, setImpostos] = useState<number | null>(null);
  const [calculando, setCalculando] = useState(false);
  useEffect(() => {
    if (!itens.pronto) return;
    setImpostos(itens.valorImpostos == null ? null : Number(itens.valorImpostos));
  }, [itens.pronto, itens.valorImpostos, itens.dataUpdatedAt]);
  const impostosDaConta = () =>
    impostos == null
      ? null
      : contaDaProposta(
          itens.linhas.reduce((s, i) => s + totalItem(i), 0),
          impostos,
        ).impostos;
  const impostosMudaram = (impostos ?? null) !== (itens.valorImpostos ?? null);
  const basearFn = useServerFn(propostasParaBasear);
  const basear = useQuery({
    queryKey: ["propostas-base", dealId],
    queryFn: () => basearFn({ data: { dealId } }),
    enabled: !editar,
  });
  const iniciou = useRef(false);

  useEffect(() => {
    if (!data || !itens.pronto || iniciou.current) return;
    iniciou.current = true;
    if (editar) {
      const ids = (editar.conteudo.modelos ?? []).map((m) => m.id);
      setModelos(ids.length ? ids : data.sugeridos);
      setContato(editar.contatoId ?? "");
      setPagamento(editar.conteudo.pagamento || data.pagamentoSugerido);
      const emitida = new Date(`${editar.conteudo.emitidaEm}T12:00:00`);
      const ate = editar.validadeAte ? new Date(`${editar.validadeAte}T12:00:00`) : null;
      const dias = ate ? Math.round((ate.getTime() - emitida.getTime()) / 86400000) : NaN;
      setValidade(Number.isFinite(dias) && dias > 0 ? dias : data.validadeDias);
      setObs(editar.conteudo.observacoes ?? "");
      setSemTotal(!!editar.conteudo.semTotal);
      setMostrar(mostrarDaProposta(editar.conteudo));
      setSoApresentacao(!!editar.conteudo.soApresentacao);
      setValoresNoFim(!!editar.conteudo.soApresentacao && (editar.conteudo.itens ?? []).length > 0);
      setIntroTexto(editar.conteudo.textoEditado?.introducao ?? "");
      setCondTexto(editar.conteudo.textoEditado?.condicoes ?? "");
      setCreditosItens(
        alinharCreditos(
          itens.linhas.map((l) => l.nome),
          editar.conteudo.creditosEditados ?? [],
        ),
      );
      setNomesItens(
        alinharNomes(
          itens.linhas.map((l) => l.nome),
          editar.conteudo.nomesEditados ?? [],
        ),
      );
      return;
    }
    const r = lerRascunhoProposta(sessionStorage.getItem(chaveRascunhoProposta(dealId)));
    if (r) sessionStorage.removeItem(chaveRascunhoProposta(dealId));
    if (r && itens.qtdGravada === 0 && r.itens.length) itens.editar(r.itens);
    setModelos(r?.modeloIds.length ? r.modeloIds : data.sugeridos);
    setContato(r?.contactId ?? data.contatos[0]?.id ?? "");
    setPagamento(r?.pagamento || data.pagamentoSugerido);
    setValidade(r?.validadeDias || data.validadeDias);
    setObs(r?.observacoes ?? "");
    // Só na primeira carga: um refetch não pode apagar o que a pessoa editou.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, editar, itens.pronto, dealId]);

  const gerar = useMutation({
    mutationFn: async () => {
      const temItens = itens.linhas.some((l) => l.nome.trim());
      if (!temItens && comItens) {
        throw new Error("Adicione ao menos um item do catálogo");
      }
      // Sem itens (só slides), os itens do negócio ficam como estão.
      if (temItens && comItens && (itens.sujo || impostosMudaram))
        await itens.salvar(impostosDaConta());
      const comum = {
        // Só slides: o documento não aparece, mas a proposta guarda um modelo (o primeiro serve).
        modeloIds:
          modelos.length || !soApresentacao
            ? modelos
            : [data?.sugeridos[0] ?? data?.modelos[0]?.id].filter((x): x is string => !!x),
        contactId: contato || null,
        pagamento,
        validadeDias: validade,
        observacoes: obs,
        introducao: introTexto,
        condicoes: condTexto,
        semTotal,
        mostrar,
        soApresentacao,
        valoresNoFim: soApresentacao && valoresNoFim,
        semApresentacao: modoAp === "nenhuma",
        creditosItens: alinharCreditos(
          itens.linhas.map((l) => l.nome),
          creditosItens.filter((c): c is CreditoEditado => !!c),
        ),
        nomesItens: alinharNomes(
          itens.linhas.map((l) => l.nome),
          nomesItens.filter((n): n is NomeEditado => !!n),
        ),
      };
      if (editar) {
        await editarFn({ data: { id: editar.id, ...comum } });
        return { id: editar.id, token: editar.token, numero: editar.numero };
      }
      return gerarFn({ data: { dealId, ...comum, manterAnteriores } });
    },
    onSuccess: async (r) => {
      qc.invalidateQueries({ queryKey: ["propostas", dealId] });
      if (modoAp === "acervo" && apAcervo) {
        try {
          await salvarApFn({ data: { id: r.id, apresentacao: apAcervo } });
          // Saindo de um PDF próprio da versão anterior: os arquivos dele saem.
          const { apagarArquivosDaProposta } =
            await import("@/lib/propostas/apresentacao-arquivos");
          await apagarArquivosDaProposta(r.id).catch(() => undefined);
          toast.success(
            `Proposta nº ${r.numero} ${editar ? "atualizada" : "gerada"} com ${apAcervo.slides.length} slides`,
          );
        } catch (e) {
          toast.error(
            `Proposta nº ${r.numero} gerada, mas a apresentação falhou: ${e instanceof Error ? e.message : "erro"}. Tente de novo em “Anexar apresentação”.`,
          );
        }
        qc.invalidateQueries({ queryKey: ["propostas", dealId] });
        window.open(`${linkDaProposta(r.token)}?previa=1`, "_blank");
        onClose();
        return;
      }
      if (modoAp === "acervo" || !pdf) {
        toast.success(`Proposta nº ${r.numero} ${editar ? "atualizada" : "gerada"}`);
        window.open(`${linkDaProposta(r.token)}?previa=1`, "_blank");
        onClose();
        return;
      }
      try {
        const ap = await anexar(r.id, pdf);
        toast.success(`Proposta nº ${r.numero} gerada com ${ap.slides.length} slides`, {
          action: {
            label: "Ver",
            onClick: () => window.open(`${linkDaProposta(r.token)}?previa=1`, "_blank"),
          },
        });
      } catch (e) {
        toast.error(
          `Proposta nº ${r.numero} gerada, mas a apresentação falhou: ${e instanceof Error ? e.message : "erro"}. Tente de novo em “Anexar apresentação”.`,
        );
      }
      qc.invalidateQueries({ queryKey: ["propostas", dealId] });
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  // Por que o botão não gera (aparece ao lado dele).
  const faltaParaGerar =
    modoAp === "nenhuma" && soApresentacao
      ? "Sem slides não combina com “Só a apresentação em slides”: desmarque uma das duas"
      : precisaEscolher && !anteriores
        ? `Escolha se esta substitui a ${numerosAbertas} ou é outra proposta`
        : !itens.linhas.some((l) => l.nome.trim()) && comItens
          ? soApresentacao
            ? "Adicione os itens ou desmarque “Mostrar os valores no fim”"
            : "Adicione um item ou marque “Só a apresentação em slides”"
          : modelos.length === 0 && !soApresentacao
            ? "Escolha ao menos um modelo de proposta"
            : soApresentacao &&
                !editar?.conteudo.apresentacao &&
                (modoAp === "acervo" ? !apAcervo : !pdf)
              ? "Escolha os slides da apresentação (e clique em “Usar estes slides”)"
              : null;

  const alterna = (id: string) =>
    setModelos((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className={`max-h-[90vh] overflow-y-auto ${modoAp === "acervo" ? "sm:max-w-2xl" : "sm:max-w-lg"}`}
      >
        <DialogHeader>
          <DialogTitle>
            {editar ? `Editar proposta nº ${editar.numero}` : "Gerar proposta"}
          </DialogTitle>
          <DialogDescription>
            {editar
              ? "Refaz a proposta com os itens daqui e o que você mudar. Mantém o número e o link: quem já recebeu vê a versão corrigida."
              : "Os itens se escolhem aqui. O texto vem do modelo de cada produto."}
          </DialogDescription>
        </DialogHeader>
        {!data || !itens.pronto ? (
          <p className="text-[13px] text-muted-foreground">Carregando…</p>
        ) : (
          <div className="space-y-4">
            <label className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-[13px]">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={soApresentacao}
                onChange={(e) => setSoApresentacao(e.target.checked)}
              />
              <span>
                Só a apresentação em slides
                <span className="block text-[11px] text-muted-foreground">
                  O cliente abre o link e vê só os slides que você escolher, com o aceite embaixo.
                  Não precisa de modelo de proposta: o documento padrão não aparece.
                </span>
              </span>
            </label>
            {soApresentacao && (
              <label className="-mt-2 ml-6 flex items-start gap-2 text-[13px]">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={valoresNoFim}
                  onChange={(e) => setValoresNoFim(e.target.checked)}
                />
                <span>
                  Mostrar os valores no fim, depois dos slides
                  <span className="block text-[11px] text-muted-foreground">
                    Marcado: escolha os itens abaixo e o cliente vê a tabela de valores depois do
                    último slide. Desmarcado: só os slides (os valores, se houver, estão neles).
                  </span>
                </span>
              </label>
            )}
            {comItens && (
              <>
                <EditorDeItens
                  linhas={itens.linhas}
                  onChange={itens.editar}
                  editavel
                  podeAlterarPreco={itens.podeAlterarPreco}
                  mostrarAvisoPreco={!itens.podeAlterarPreco}
                  produtos={itens.produtos}
                  valorAvulso={itens.linhas.length === 0 ? itens.valor : 0}
                />
                <NomesDosItens linhas={itens.linhas} valor={nomesItens} onChange={setNomesItens} />
                {itens.linhas.length > 0 && (
                  <ContaDaProposta
                    itens={itens}
                    impostos={impostos}
                    onImpostos={setImpostos}
                    editavel
                    textoCalcular={
                      itens.sujo || impostosMudaram
                        ? "Salvar itens e calcular impostos"
                        : "Calculadora de impostos"
                    }
                    onCalcular={() => {
                      if (!itens.sujo && !impostosMudaram) return setCalculando(true);
                      itens
                        .salvar(impostosDaConta())
                        .then(() => setCalculando(true))
                        .catch((e) => toast.error(e instanceof Error ? e.message : "Erro"));
                    }}
                  />
                )}
                <fieldset className="rounded-md border px-3 py-2 text-[13px]">
                  <legend className="px-1 text-[12px] font-semibold">
                    O que aparece nos valores da proposta
                  </legend>
                  <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                    {ROTULOS_MOSTRAR.map(({ chave, rotulo }) => (
                      <label key={chave} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={mostrar[chave]}
                          onChange={(e) => setMostrar((m) => ({ ...m, [chave]: e.target.checked }))}
                        />
                        {rotulo}
                      </label>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Sem o bruto, o total de cada item e o valor total mostram o líquido. Ex.:
                    cliente que não precisa ver os impostos de cara.
                  </p>
                </fieldset>
                {itens.linhas.length > 1 && (
                  <label className="flex items-start gap-2 rounded-md border border-dashed px-3 py-2 text-[13px]">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={semTotal}
                      onChange={(e) => setSemTotal(e.target.checked)}
                    />
                    <span>
                      Proposta de opções: não mostrar o total
                      <span className="block text-[11px] text-muted-foreground">
                        Para quando o cliente vai escolher um dos itens. A proposta mostra o valor
                        de cada opção (bruto e líquido), sem somar.
                      </span>
                    </span>
                  </label>
                )}
              </>
            )}
            {precisaEscolher && (
              <fieldset
                className={`space-y-1.5 rounded-md border px-3 py-2 text-[13px] ${anteriores ? "" : "border-amber-400 bg-amber-50 dark:bg-amber-950/30"}`}
              >
                <legend className="px-1 text-[12px] font-semibold">
                  Este negócio já tem {abertas.length > 1 ? "as propostas" : "a proposta"}{" "}
                  {numerosAbertas} em aberto. Esta nova…
                </legend>
                <label className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="anteriores"
                    className="mt-0.5"
                    checked={anteriores === "substituir"}
                    onChange={() => setAnteriores("substituir")}
                  />
                  <span>
                    Substitui {abertas.length > 1 ? "as anteriores" : `a ${numerosAbertas}`}
                    <span className="block text-[11px] text-muted-foreground">
                      É uma correção ou versão nova: o link antigo avisa que não vale mais.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2">
                  <input
                    type="radio"
                    name="anteriores"
                    className="mt-0.5"
                    checked={anteriores === "manter"}
                    onChange={() => setAnteriores("manter")}
                  />
                  <span>
                    É outra proposta: manter as duas valendo
                    <span className="block text-[11px] text-muted-foreground">
                      Para mandar opções separadas ao mesmo cliente (ex.: Licença PDA e Assessment).
                      O cliente pode aceitar qualquer uma.
                    </span>
                  </span>
                </label>
              </fieldset>
            )}
            {calculando && (
              <CalculadoraImpostos
                dealId={dealId}
                podeAlterarPreco={itens.podeAlterarPreco}
                onClose={() => setCalculando(false)}
              />
            )}
            {!editar && (basear.data?.length ?? 0) > 0 && (
              <details className="rounded-md border px-3 py-2">
                <summary className="cursor-pointer text-[13px]">
                  Basear em proposta anterior
                </summary>
                <ul className="mt-2 space-y-1">
                  {basear.data!.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="text-left text-[13px] text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          const mapa = new Map(
                            itens.produtos
                              .filter((x) => x.ativo)
                              .map((x) => [
                                x.nome.trim().toLowerCase(),
                                { id: x.id, tipo: x.tipo, preco: x.preco_tabela },
                              ]),
                          );
                          itens.editar(
                            linhasDaPropostaAnterior(p.itens, mapa, itens.podeAlterarPreco),
                          );
                          const ids = p.modeloIds.filter((id) =>
                            data.modelos.some((m) => m.id === id),
                          );
                          if (ids.length) setModelos(ids);
                          if (p.pagamento) setPagamento(p.pagamento);
                          if (p.validadeDias >= 1) setValidade(p.validadeDias);
                          setObs(p.observacoes);
                        }}
                      >
                        nº {p.numero} · v{p.versao} · {p.negocio}
                        {p.empresa ? ` · ${p.empresa}` : ""}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {data.herdado && data.versaoAnterior != null && (
              <p className="text-[11px] text-muted-foreground">
                Pagamento e validade herdados da v{data.versaoAnterior}.
              </p>
            )}
            <div className={`space-y-1.5 ${soApresentacao ? "hidden" : ""}`}>
              <Label className="text-[11px]">
                Modelo (o primeiro dá o cabeçalho; os outros somam seções)
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {data.modelos.map((m) => {
                  const ordem = modelos.indexOf(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => alterna(m.id)}
                      className={`rounded-full border px-2.5 py-1 text-[12px] ${
                        ordem >= 0
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {ordem >= 0 ? `${ordem + 1}. ` : ""}
                      {m.nome}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">A/C (contato)</Label>
              <select
                className="h-9 w-full rounded-md border bg-background px-2 text-[13px]"
                value={contato}
                onChange={(e) => setContato(e.target.value)}
              >
                <option value="">— sem contato —</option>
                {data.contatos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome ?? "Sem nome"}
                    {c.cargo ? ` · ${c.cargo}` : ""}
                    {c.principal ? " (principal)" : ""}
                    {c.arquivado ? " · arquivado" : ""}
                  </option>
                ))}
              </select>
            </div>
            {comItens && (
              <div className="space-y-1">
                <Label className="text-[11px]">Forma de pagamento</Label>
                <Input value={pagamento} onChange={(e) => setPagamento(e.target.value)} />
              </div>
            )}
            <div className="space-y-1">
              <Label className="text-[11px]">Validade (dias)</Label>
              <Input
                type="number"
                min={1}
                max={365}
                className="w-28"
                value={validade}
                onChange={(e) => setValidade(Number(e.target.value) || 1)}
              />
            </div>
            {!soApresentacao && (
              <>
                <div className="space-y-1">
                  <Label className="text-[11px]">Observações (aparecem na proposta)</Label>
                  <Textarea rows={3} value={obs} onChange={(e) => setObs(e.target.value)} />
                </div>
                <CreditosDosItens
                  linhas={itens.linhas}
                  valor={creditosItens}
                  onChange={setCreditosItens}
                />
                <TextoDaProposta
                  modelo={data.modelos.find((m) => m.id === modelos[0]) ?? null}
                  intro={introTexto}
                  cond={condTexto}
                  setIntro={setIntroTexto}
                  setCond={setCondTexto}
                />
              </>
            )}
            {editar &&
              editar.status !== "rascunho" &&
              !!editar.conteudo.apresentacao?.slides?.length && (
                <label className="flex items-start gap-2 rounded-md border px-3 py-2 text-[12.5px]">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={modoAp === "nenhuma"}
                    disabled={gerar.isPending}
                    onChange={(e) => setModoAp(e.target.checked ? "nenhuma" : "acervo")}
                  />
                  <span>
                    <strong>Tirar os slides desta proposta</strong>
                    <span className="block text-muted-foreground">
                      Hoje ela tem {editar.conteudo.apresentacao.slides.length} slides. Marcando, o
                      cliente vê só o documento, no mesmo link.
                    </span>
                  </span>
                </label>
              )}
            {(!editar || editar.status === "rascunho") && (
              <div className="space-y-2">
                <Label className="text-[11px]">
                  Apresentação em slides (opcional; sem escolher, mantém a da versão anterior, se
                  houver)
                </Label>
                <div className="flex rounded-full bg-muted p-1 text-[12.5px]">
                  {(
                    [
                      ["acervo", "Da apresentação comercial"],
                      ["pdf", "PDF próprio"],
                      ["nenhuma", "Sem slides"],
                    ] as const
                  ).map(([m, rotulo]) => (
                    <button
                      key={m}
                      type="button"
                      disabled={gerar.isPending}
                      onClick={() => setModoAp(m)}
                      className={`flex-1 rounded-full px-3 py-1 ${modoAp === m ? "bg-card font-semibold shadow-sm" : "text-muted-foreground"}`}
                    >
                      {rotulo}
                    </button>
                  ))}
                </div>
                {modoAp === "nenhuma" ? (
                  <p className="text-[12px] text-muted-foreground">
                    A proposta vai só com o documento
                    {editar?.conteudo.apresentacao?.slides?.length || !editar
                      ? " (os slides da versão anterior, se houver, saem)"
                      : ""}
                    .
                  </p>
                ) : modoAp === "pdf" ? (
                  <>
                    <EscolherPdf arquivo={pdf} onArquivo={setPdf} desabilitado={gerar.isPending} />
                    {progresso && <p className="text-[12px] text-muted-foreground">{progresso}</p>}
                  </>
                ) : apAcervo ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/60 px-3 py-2 text-[12.5px]">
                      <span>
                        <strong>{apAcervo.titulo}</strong> · {apAcervo.slides.length} slides
                        {Object.keys(apAcervo.valores ?? {}).length
                          ? ` · ${Object.keys(apAcervo.valores ?? {}).length} com valores`
                          : ""}
                      </span>
                      <span className="flex gap-1">
                        {Object.keys(apAcervo.valores ?? {}).length > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7"
                            onClick={() => setVendoValores((v) => !v)}
                          >
                            {vendoValores ? "Fechar valores" : "Editar valores"}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7"
                          onClick={() => {
                            setApAcervo(null);
                            setVendoValores(false);
                          }}
                        >
                          Trocar slides
                        </Button>
                      </span>
                    </div>
                    {vendoValores && (
                      <EditarValoresDosSlides
                        apresentacao={apAcervo}
                        ocupado={false}
                        rotulo="Usar estes valores"
                        onSalvar={(ap) => {
                          setApAcervo(ap);
                          setVendoValores(false);
                          toast.success("Valores prontos: entram quando você gerar a proposta");
                        }}
                      />
                    )}
                  </div>
                ) : (
                  <EscolherDoAcervo
                    itens={
                      itens.linhas.some((l) => l.nome.trim())
                        ? itens.linhas.map((l) => l.nome).filter(Boolean)
                        : (data.itensNomes ?? [])
                    }
                    ocupado={gerar.isPending}
                    onUsar={(ap) => {
                      setApAcervo(ap);
                      setVendoValores(Object.keys(ap.valores ?? {}).length > 0);
                    }}
                  />
                )}
              </div>
            )}
          </div>
        )}
        <DialogFooter className="items-center">
          {faltaParaGerar && (
            <span className="mr-auto text-[12px] text-amber-700 dark:text-amber-400">
              {faltaParaGerar}
            </span>
          )}
          <Button variant="ghost" onClick={onClose}>
            Fechar
          </Button>
          <Button
            disabled={!!faltaParaGerar || gerar.isPending}
            title={faltaParaGerar ?? undefined}
            onClick={() => gerar.mutate()}
          >
            {gerar.isPending || progresso
              ? editar
                ? "Salvando…"
                : "Gerando…"
              : editar
                ? "Salvar e ver"
                : "Gerar e ver"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EmailDialog({
  p,
  dealId,
  onClose,
}: {
  p: PropostaLista;
  dealId: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const fn = useServerFn(enviarPropostaPorEmail);
  const dadosFn = useServerFn(dadosParaProposta);
  const { data } = useQuery({
    queryKey: ["dados-proposta", dealId],
    queryFn: () => dadosFn({ data: { dealId } }),
  });
  const contato = p.conteudo.cliente.contato;
  // Contatos marcados (por e-mail) e outros endereços digitados.
  const [marcados, setMarcados] = useState<string[]>([]);
  const [outros, setOutros] = useState("");
  const [iniciou, setIniciou] = useState(false);
  const [assunto, setAssunto] = useState(`Proposta comercial Grou · ${p.conteudo.cliente.empresa}`);
  const [msg, setMsg] = useState(
    `Olá${contato ? `, ${contato.split(" ")[0]}` : ""}!\n\nConforme conversamos, segue a proposta comercial da Grou. Pelo link você vê todos os detalhes, baixa o PDF e pode dar o aceite.\n\nQualquer dúvida, é só responder este e-mail.\n\n${p.conteudo.executivo.nome}`,
  );
  const comEmail = (data?.contatos ?? []).filter((c) => c.email);
  useEffect(() => {
    if (iniciou || !data) return;
    setIniciou(true);
    // Já vêm marcados todos os contatos do negócio; sem eles, o principal.
    const doNegocio = comEmail.filter((c) => c.doNegocio).map((c) => c.email!.toLowerCase());
    const principal =
      comEmail.find((x) => x.nome === contato) ?? comEmail.find((x) => x.principal) ?? comEmail[0];
    setMarcados(
      doNegocio.length ? doNegocio : principal?.email ? [principal.email.toLowerCase()] : [],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, iniciou]);
  const digitados = outros
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const invalidos = digitados.filter((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  const para = [...new Set([...marcados, ...digitados.filter((e) => !invalidos.includes(e))])];
  const alternar = (email: string) =>
    setMarcados((m) => (m.includes(email) ? m.filter((x) => x !== email) : [...m, email]));

  const enviar = useMutation({
    mutationFn: () => fn({ data: { id: p.id, para, assunto, mensagem: msg } }),
    onSuccess: () => {
      toast.success("Proposta enviada · registrada no histórico do negócio");
      qc.invalidateQueries({ queryKey: ["propostas", dealId] });
      qc.invalidateQueries({ queryKey: ["negocio", dealId] });
      qc.invalidateQueries({ queryKey: ["comercial-pipeline"] });
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar por e-mail</DialogTitle>
          <DialogDescription>
            Sai do seu e-mail @grougp.com.br, com o seu nome; a resposta do cliente vem para a sua
            caixa.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-[11px]">Para</Label>
            {comEmail.length > 0 && (
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border p-2">
                {comEmail.map((c) => {
                  const e = c.email!.toLowerCase();
                  return (
                    <label key={c.id} className="flex items-start gap-2 text-[13px]">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={marcados.includes(e)}
                        onChange={() => alternar(e)}
                      />
                      <span className="min-w-0">
                        {c.nome ?? e}
                        {c.principal && (
                          <span className="ml-1 text-[11px] text-amber-600">principal</span>
                        )}
                        {c.doNegocio && !c.principal && (
                          <span className="ml-1 text-[11px] text-muted-foreground">do negócio</span>
                        )}
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {e}
                          {c.cargo ? ` · ${c.cargo}` : ""}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            <Input
              value={outros}
              onChange={(e) => setOutros(e.target.value)}
              placeholder="Outros e-mails (separe por vírgula)"
            />
            {invalidos.length > 0 && (
              <p className="text-[11px] text-destructive">
                E-mail inválido: {invalidos.join(", ")}
              </p>
            )}
            <p className="text-[11px] text-muted-foreground">
              {para.length === 0
                ? "Marque ao menos um contato ou digite um e-mail."
                : `Vai para ${para.length} ${para.length === 1 ? "pessoa" : "pessoas"}: todas recebem o mesmo link.`}
            </p>
          </div>
          <div className="space-y-1">
            <Label className="text-[11px]">Assunto</Label>
            <Input value={assunto} onChange={(e) => setAssunto(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px]">Mensagem (o botão com o link vai embaixo)</Label>
            <Textarea rows={8} value={msg} onChange={(e) => setMsg(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={para.length === 0 || invalidos.length > 0 || enviar.isPending}
            onClick={() => enviar.mutate()}
          >
            {enviar.isPending ? "Enviando…" : "Enviar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Selo de ganho/perda da proposta (resultado do negócio na versão que valia). */
export function SeloDesfecho({ d }: { d: PropostaLista["desfecho"] }) {
  if (!d) return null;
  return (
    <span
      className={`ml-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
        d.tipo === "ganha"
          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
          : "bg-red-500/15 text-red-700 dark:text-red-400"
      }`}
      title={d.tipo === "perdida" && d.motivo ? `Motivo: ${d.motivo}` : undefined}
    >
      {d.tipo === "ganha" ? "Ganha" : "Perdida"}
    </span>
  );
}

/**
 * Introdução e condições gerais desta proposta. Em branco, vale o texto do
 * modelo principal; "Editar" copia o texto do modelo para mexer só nesta.
 * {{pagamento}} e {{validade}} continuam sendo trocados.
 */
function TextoDaProposta({
  modelo,
  intro,
  cond,
  setIntro,
  setCond,
}: {
  modelo: { introducao: string; condicoes: string } | null;
  intro: string;
  cond: string;
  setIntro: (v: string) => void;
  setCond: (v: string) => void;
}) {
  const campos = [
    { rotulo: "Introdução", valor: intro, set: setIntro, doModelo: modelo?.introducao ?? "" },
    { rotulo: "Condições gerais", valor: cond, set: setCond, doModelo: modelo?.condicoes ?? "" },
  ];
  return (
    <div className="space-y-2 rounded-md border p-2.5">
      <p className="text-[11px] text-muted-foreground">
        Texto da proposta. Em branco, usa o do modelo. Variáveis como {"{{pagamento}}"} e{" "}
        {"{{validade}}"} são trocadas sozinhas.
      </p>
      {campos.map((c) => (
        <div key={c.rotulo} className="space-y-1">
          <div className="flex items-center justify-between">
            <Label className="text-[11px]">{c.rotulo}</Label>
            {c.valor ? (
              <button
                type="button"
                className="text-[11px] text-muted-foreground underline"
                onClick={() => c.set("")}
              >
                Voltar ao do modelo
              </button>
            ) : (
              <button
                type="button"
                className="text-[11px] underline"
                disabled={!c.doModelo}
                onClick={() => c.set(c.doModelo)}
              >
                Editar nesta proposta
              </button>
            )}
          </div>
          {c.valor ? (
            <Textarea rows={4} value={c.valor} onChange={(e) => c.set(e.target.value)} />
          ) : (
            <p className="whitespace-pre-line rounded bg-muted/50 px-2 py-1.5 text-[11.5px] text-muted-foreground">
              {c.doModelo || "O modelo não tem este texto."}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

/** Nome da proposta com lápis para renomear (vazio volta ao nome dos itens). */
export function NomeDaProposta({
  p,
  onSalvo,
}: {
  p: Pick<PropostaLista, "id" | "titulo" | "nomeAutomatico">;
  onSalvo: () => void;
}) {
  const renomear = useServerFn(renomearProposta);
  const m = useMutation({
    mutationFn: (nome: string) => renomear({ data: { id: p.id, nome } }),
    onSuccess: (_r, nome) => {
      toast.success(nome ? "Nome da proposta salvo" : "Voltou ao nome automático");
      onSalvo();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível renomear"),
  });
  return (
    <NomeEditavel
      valor={p.titulo}
      vazioPermitido
      max={160}
      dica={
        p.nomeAutomatico
          ? "Renomear a proposta (hoje o nome vem dos itens)"
          : "Renomear a proposta (apague para voltar ao nome dos itens)"
      }
      salvando={m.isPending}
      onSalvar={(nome) => m.mutateAsync(nome)}
    />
  );
}

/**
 * Aceite que chegou fora do link (navegador do cliente bloqueia o site, ou ele
 * respondeu "de acordo" por e-mail). Fica no histórico com a evidência.
 */
function AceiteManualDialog({
  p,
  onClose,
  onFeito,
}: {
  p: PropostaLista;
  onClose: () => void;
  onFeito: () => void;
}) {
  const registrar = useServerFn(registrarAceiteManual);
  const agora = new Date();
  agora.setSeconds(0, 0);
  const local = new Date(agora.getTime() - agora.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
  const [f, setF] = useState({ nome: "", email: "", cargo: "", em: local, evidencia: "" });
  const m = useMutation({
    mutationFn: () =>
      registrar({
        data: {
          id: p.id,
          nome: f.nome,
          email: f.email,
          cargo: f.cargo,
          aceitaEm: new Date(f.em).toISOString(),
          evidencia: f.evidencia,
        },
      }),
    onSuccess: () => {
      toast.success(`Aceite da proposta nº ${p.numero} registrado`);
      onFeito();
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível registrar"),
  });
  const ok =
    f.nome.trim().length >= 3 && /@/.test(f.email) && f.evidencia.trim().length >= 3 && !!f.em;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar aceite da proposta nº {p.numero}</DialogTitle>
          <DialogDescription>
            Para quando o cliente não consegue abrir o link (bloqueio do navegador da empresa) e
            aceita por e-mail. Mande o PDF da proposta e registre aqui a resposta dele.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-[12px] font-medium text-muted-foreground">Quem aceitou</span>
              <Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
            </label>
            <label className="block space-y-1">
              <span className="text-[12px] font-medium text-muted-foreground">Cargo</span>
              <Input value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })} />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-[12px] font-medium text-muted-foreground">E-mail</span>
              <Input
                type="email"
                value={f.email}
                onChange={(e) => setF({ ...f, email: e.target.value })}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[12px] font-medium text-muted-foreground">Quando aceitou</span>
              <Input
                type="datetime-local"
                value={f.em}
                onChange={(e) => setF({ ...f, em: e.target.value })}
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-muted-foreground">
              Evidência do aceite
            </span>
            <Textarea
              rows={3}
              value={f.evidencia}
              onChange={(e) => setF({ ...f, evidencia: e.target.value })}
              placeholder="Ex.: e-mail de 09/12 às 15h30 respondendo “De acordo com a proposta”. Cole o texto ou o assunto do e-mail."
            />
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!ok || m.isPending} onClick={() => m.mutate()}>
            Registrar aceite
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
