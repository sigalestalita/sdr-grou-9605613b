import { AvisoDataPassada } from "@/components/comercial/aviso-data-passada";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Building2, ChevronDown, Loader2, Plus, Star, X } from "lucide-react";
import {
  contatosDaEmpresaParaNegocio,
  FONTES_NEGOCIO_DO_EXECUTIVO,
  opcoesNovoNegocio,
} from "@/lib/comercial-negocio.functions";
import {
  criarNegocioEProposta,
  padroesParaNovaProposta,
} from "@/lib/comercial/criar-com-proposta.functions";
import { listarCatalogo } from "@/lib/catalogo.functions";
import { agendasAbertasDaEmpresa } from "@/lib/comercial/agenda.functions";
import { buscarEmpresaParaFicha } from "@/lib/fichas.functions";
import {
  chaveRascunhoProposta,
  nomePadraoDoNegocio,
  type RascunhoProposta,
} from "@/lib/comercial/fluxo-proposta";
import { totalItens } from "@/lib/catalogo/itens";
import { PUBLIC_SITE_URL } from "@/lib/propostas/site";
import { EditorDeItens, type LinhaEditor } from "@/components/catalogo/editor-de-itens";
import { EscolherDoAcervo } from "@/components/propostas/acervo-slides";
import { EditarValoresDosSlides } from "@/components/propostas/editar-valores";
import { salvarApresentacao } from "@/lib/propostas.functions";
import { alinharCreditos, type Apresentacao, type CreditoEditado } from "@/lib/propostas/render";
import { CreditosDosItens } from "@/components/propostas/creditos-dos-itens";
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

const SELECT = "h-9 w-full rounded-md border bg-background px-2 text-[13px]";

type Empresa = { id: string; nome: string; cnpj: string | null };

/**
 * Botão + formulário para o executivo abrir um negócio do zero. Sem isso, a
 * proposta só nascia de negócio vindo do SDR, do CS ou do RD.
 */
export function NovoNegocioButton({
  className,
  empresa,
  variant,
  proposta = false,
  rotulo,
}: {
  className?: string;
  /** Na ficha da empresa: o negócio já nasce nela (dá para trocar no formulário). */
  empresa?: Empresa | null;
  variant?: "default" | "outline";
  /** Já marca "gerar a proposta em seguida". */
  proposta?: boolean;
  rotulo?: string;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button
        size="sm"
        variant={variant ?? "default"}
        className={className ?? "h-8 text-xs"}
        onClick={() => setAberto(true)}
      >
        <Plus className="mr-1 h-3.5 w-3.5" /> {rotulo ?? "Novo negócio"}
      </Button>
      {aberto && (
        <NovoNegocioDialog
          empresaInicial={empresa ?? null}
          propostaInicial={proposta}
          onClose={() => setAberto(false)}
        />
      )}
    </>
  );
}

export function NovoNegocioDialog({
  onClose,
  empresaInicial,
  propostaInicial = false,
}: {
  onClose: () => void;
  empresaInicial: Empresa | null;
  propostaInicial?: boolean;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const opcoesFn = useServerFn(opcoesNovoNegocio);
  const criarFn = useServerFn(criarNegocioEProposta);
  const buscarFn = useServerFn(buscarEmpresaParaFicha);
  const catalogoFn = useServerFn(listarCatalogo);
  const padroesFn = useServerFn(padroesParaNovaProposta);
  const { data: opcoes } = useQuery({
    queryKey: ["novo-negocio", "opcoes"],
    queryFn: () => opcoesFn(),
    staleTime: 5 * 60_000,
  });

  const [empresa, setEmpresa] = useState<Empresa | null>(empresaInicial);
  const [termo, setTermo] = useState("");
  const [atrasado, setAtrasado] = useState("");
  const [tipoEmpresa, setTipoEmpresa] = useState<"empresa" | "pessoa_fisica" | "consultoria">(
    "empresa",
  );
  const [contato, setContato] = useState({ nome: "", email: "", telefone: "", cargo: "" });
  // Contatos que já existem na empresa e entram no negócio (o primeiro é o principal).
  const [marcados, setMarcados] = useState<string[]>([]);
  const [principalId, setPrincipalId] = useState<string | null>(null);
  const [buscaContato, setBuscaContato] = useState("");
  const [novoContatoAberto, setNovoContatoAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [nomeTocado, setNomeTocado] = useState(false);
  const [pipelineId, setPipelineId] = useState("");
  const [etapaId, setEtapaId] = useState("");
  const [linhas, setLinhas] = useState<LinhaEditor[]>([]);
  const [fonte, setFonte] = useState<string>(FONTES_NEGOCIO_DO_EXECUTIVO[0]);
  const [executivoId, setExecutivoId] = useState("");
  const [proximoPasso, setProximoPasso] = useState("");
  const [proximoPassoEm, setProximoPassoEm] = useState("");
  const [modelos, setModelos] = useState<string[]>([]);
  const [pagamento, setPagamento] = useState("");
  const [validade, setValidade] = useState(10);
  const [obs, setObs] = useState("");
  const [creditosItens, setCreditosItens] = useState<Array<CreditoEditado | null>>([]);
  const [ajusteAberto, setAjusteAberto] = useState(propostaInicial);
  const mexeuModelo = useRef(false);
  const mexeuPagamento = useRef(false);
  const mexeuValidade = useRef(false);

  const { data: catalogo } = useQuery({
    queryKey: ["catalogo"],
    queryFn: () => catalogoFn(),
    staleTime: 5 * 60_000,
  });
  const podeAlterarPreco = opcoes?.podeMudarValorUnitario === true;
  const primeiroItem = linhas.find((l) => l.nome.trim())?.nome ?? "";
  const empresaNome = empresa?.nome || termo.trim();
  const padraoNome = nomePadraoDoNegocio(primeiroItem, empresaNome);
  useEffect(() => {
    if (!nomeTocado) setNome(padraoNome);
  }, [padraoNome, nomeTocado]);

  const productIds = linhas.flatMap((l) => (l.product_id ? [l.product_id] : []));
  const { data: padroes } = useQuery({
    queryKey: ["padroes-proposta", empresa?.id ?? null, productIds.join(",")],
    queryFn: () => padroesFn({ data: { companyId: empresa?.id ?? null, productIds } }),
    enabled: !!empresa?.id || productIds.length > 0,
  });
  useEffect(() => {
    if (!padroes) return;
    if (!mexeuModelo.current) setModelos(padroes.sugeridos);
    if (!mexeuPagamento.current) setPagamento(padroes.pagamento);
    if (!mexeuValidade.current) setValidade(padroes.validadeDias);
  }, [padroes]);

  useEffect(() => {
    const t = setTimeout(() => setAtrasado(termo.trim()), 300);
    return () => clearTimeout(t);
  }, [termo]);
  const { data: achadas, isFetching } = useQuery({
    queryKey: ["novo-negocio", "empresas", atrasado],
    queryFn: () => buscarFn({ data: { q: atrasado } }),
    enabled: !empresa && atrasado.length >= 2,
  });

  const contatosFn = useServerFn(contatosDaEmpresaParaNegocio);
  const { data: contatosDaEmpresa, isFetching: carregandoContatos } = useQuery({
    queryKey: ["novo-negocio", "contatos", empresa?.id ?? null],
    queryFn: () => contatosFn({ data: { companyId: empresa!.id } }),
    enabled: !!empresa?.id,
  });
  // Agenda aberta da empresa: o negócio sai dela (resultado "Virou oportunidade"),
  // não de um negócio novo — assim a agenda e o negócio não ficam duplicados.
  const agendasFn = useServerFn(agendasAbertasDaEmpresa);
  const { data: agendasAbertas } = useQuery({
    queryKey: ["novo-negocio", "agendas", empresa?.id ?? null],
    queryFn: () => agendasFn({ data: { companyId: empresa!.id } }),
    enabled: !!empresa?.id,
  });
  // Trocou de empresa: zera a escolha; empresa com um contato só já vem marcada.
  useEffect(() => {
    const lista = contatosDaEmpresa ?? [];
    setMarcados(lista.length === 1 ? [lista[0].id] : []);
    setPrincipalId(lista.length === 1 ? lista[0].id : null);
    setBuscaContato("");
  }, [contatosDaEmpresa]);
  const alternarContato = (id: string) => {
    const novo = marcados.includes(id) ? marcados.filter((x) => x !== id) : [...marcados, id];
    setMarcados(novo);
    setPrincipalId((p) => (p && novo.includes(p) ? p : (novo[0] ?? null)));
  };
  const contatosVisiveis = (contatosDaEmpresa ?? []).filter((c) => {
    const q = buscaContato.trim().toLowerCase();
    return !q || `${c.nome} ${c.cargo ?? ""} ${c.email ?? ""}`.toLowerCase().includes(q);
  });

  const itensProntos = linhas.filter((l) => l.nome.trim() && l.product_id);
  const podeCriar = (!!empresa || termo.trim().length >= 2) && itensProntos.length > 0;

  const rascunho = (): RascunhoProposta => ({
    itens: linhas
      .filter((l) => l.nome.trim())
      .map((l) => ({
        product_id: l.product_id,
        nome: l.nome,
        quantidade: l.quantidade,
        valor_unitario: l.valor_unitario,
        tipo: l.tipo,
        ativo: l.ativo,
        desconto_tipo: l.desconto_tipo,
        desconto: l.desconto,
        recorrencia: l.recorrencia,
      })),
    modeloIds: modelos,
    pagamento,
    validadeDias: validade,
    observacoes: obs,
    contactId: principalId,
  });

  // Slides da apresentação comercial (com os valores editáveis), como no gerador de proposta.
  const [apAcervo, setApAcervo] = useState<Apresentacao | null>(null);
  const [vendoValores, setVendoValores] = useState(false);
  const salvarApFn = useServerFn(salvarApresentacao);

  const criar = useMutation({
    mutationFn: (gerar: boolean) => {
      const empresaNova = empresa ? "" : termo.trim();
      if (!empresa && empresaNova.length < 2) throw new Error("Escolha ou digite a empresa");
      if (!itensProntos.length) throw new Error("Adicione ao menos um item do catálogo");
      const temContato = contato.nome.trim() || contato.email.trim();
      return criarFn({
        data: {
          empresaId: empresa?.id ?? null,
          empresaNome: empresaNova,
          tipoEmpresa,
          contato: temContato
            ? {
                nome: contato.nome.trim() || contato.email.trim(),
                email: contato.email.trim() || null,
                telefone: contato.telefone.trim() || null,
                cargo: contato.cargo.trim() || null,
              }
            : null,
          nome: nomeTocado ? nome.trim() : "",
          pipelineId: pipelineId || null,
          etapaId: etapaId || null,
          valor: totalItens(itensProntos),
          produtos: null,
          fonte,
          executivoId: executivoId || null,
          proximoPasso: proximoPasso.trim() || null,
          proximoPassoEm: proximoPassoEm
            ? new Date(`${proximoPassoEm}T09:00:00`).toISOString()
            : null,
          contatosIds: empresa ? marcados : [],
          principalId: empresa ? principalId : null,
          itens: itensProntos.map((l) => ({
            product_id: l.product_id!,
            nome: l.nome,
            quantidade: l.quantidade,
            valor_unitario: l.valor_unitario,
            desconto_tipo: l.desconto_tipo,
            desconto: l.desconto,
            recorrencia: l.recorrencia,
          })),
          gerar,
          ajuste: {
            modeloIds: modelos,
            contactId: temContato ? null : principalId,
            pagamento,
            validadeDias: validade,
            observacoes: obs,
            creditosItens: alinharCreditos(
              itensProntos.map((l) => l.nome),
              creditosItens.filter((c): c is CreditoEditado => !!c),
            ),
          },
        },
      });
    },
    onSuccess: async (r) => {
      qc.invalidateQueries({ queryKey: ["comercial-pipeline"] });
      if (r.ok && r.proposta && apAcervo) {
        try {
          await salvarApFn({ data: { id: r.proposta.id, apresentacao: apAcervo } });
        } catch (e) {
          toast.error(
            `Proposta gerada, mas os slides não entraram: ${e instanceof Error ? e.message : "erro"}. Anexe pela ficha do negócio.`,
          );
        }
      }
      const abrir = (id: string, proposta: boolean) => {
        onClose();
        navigate({
          to: "/negocio/$id",
          params: { id },
          search: proposta ? { proposta: "nova" } : {},
        });
      };
      if (!r.ok) {
        sessionStorage.setItem(chaveRascunhoProposta(r.dealId), JSON.stringify(rascunho()));
        toast.error(
          r.etapa === "itens"
            ? `Negócio criado, mas os itens não foram salvos: ${r.erro}`
            : `Negócio criado, mas a proposta não saiu: ${r.erro}`,
        );
        abrir(r.dealId, true);
        return;
      }
      toast.success(r.proposta ? `Proposta nº ${r.proposta.numero} gerada` : "Negócio criado");
      if (r.proposta?.token) {
        window.open(`${PUBLIC_SITE_URL}/proposta/${r.proposta.token}?previa=1`, "_blank");
      }
      abrir(r.dealId, false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao criar o negócio"),
  });

  const novaEmpresa = !empresa && termo.trim().length >= 2;

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Novo negócio</DialogTitle>
          <DialogDescription>
            Os itens do catálogo definem o valor e o nome. A proposta sai no mesmo passo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Bloco titulo="Empresa">
            {empresa ? (
              <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2 text-[13px]">
                <span className="flex min-w-0 items-center gap-2">
                  <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="truncate font-medium">{empresa.nome}</span>
                  {empresa.cnpj && (
                    <span className="text-[11px] text-muted-foreground">{empresa.cnpj}</span>
                  )}
                </span>
                <button
                  type="button"
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() => setEmpresa(null)}
                  title="Trocar empresa"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : null}
            {empresa && (agendasAbertas?.length ?? 0) > 0 && (
              <div className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[12px]">
                {agendasAbertas!.some((a) => a.agenda) ? (
                  <>
                    <p className="font-medium">
                      Esta empresa já tem o negócio que a SDR abriu (agenda)
                    </p>
                    <p className="mt-0.5 text-muted-foreground">
                      Siga nele: lá está a anotação da SDR, e é lá que você registra a reunião e
                      cria a proposta. Criar outro negócio aqui duplica.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-medium">Esta empresa já tem negócio aberto</p>
                    <p className="mt-0.5 text-muted-foreground">
                      Se é a mesma oportunidade, abra o que já existe e crie a proposta nele.
                    </p>
                  </>
                )}
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {[...agendasAbertas!]
                    .sort((x, y) => Number(y.agenda) - Number(x.agenda))
                    .map((a) => (
                      <Button
                        key={a.id}
                        type="button"
                        size="sm"
                        variant={a.agenda ? "default" : "outline"}
                        className="h-7 text-xs"
                        onClick={() => {
                          onClose();
                          void navigate({ to: "/negocio/$id", params: { id: a.id } });
                        }}
                      >
                        Abrir “{a.nome ?? "negócio"}”{a.etapa ? ` · ${a.etapa}` : ""}
                        {a.agenda && a.reuniaoEm
                          ? ` de ${new Date(a.reuniaoEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`
                          : ""}
                      </Button>
                    ))}
                </div>
              </div>
            )}
            {empresa ? null : (
              <>
                <Input
                  autoFocus
                  value={termo}
                  onChange={(e) => setTermo(e.target.value)}
                  placeholder="Buscar pelo nome ou CNPJ, ou digitar uma nova"
                  className="text-[13px]"
                />
                {atrasado.length >= 2 && (
                  <div className="max-h-44 overflow-y-auto rounded-md border">
                    {isFetching && !achadas ? (
                      <p className="p-2 text-[12px] text-muted-foreground">Buscando…</p>
                    ) : (
                      (achadas ?? []).map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => {
                            setEmpresa(e);
                            setTermo("");
                          }}
                          className="flex w-full items-center justify-between gap-2 border-b px-3 py-1.5 text-left text-[13px] last:border-0 hover:bg-muted/50"
                        >
                          <span className="truncate">{e.nome}</span>
                          {e.cnpj && (
                            <span className="text-[11px] text-muted-foreground">{e.cnpj}</span>
                          )}
                        </button>
                      ))
                    )}
                    {novaEmpresa && (
                      <p className="border-t bg-muted/30 px-3 py-1.5 text-[12px] text-muted-foreground">
                        Não achou? Ao criar, entra a empresa nova “{termo.trim()}”.
                      </p>
                    )}
                  </div>
                )}
                {novaEmpresa && (
                  <select
                    className={SELECT}
                    value={tipoEmpresa}
                    onChange={(e) => setTipoEmpresa(e.target.value as typeof tipoEmpresa)}
                  >
                    <option value="empresa">Empresa</option>
                    <option value="consultoria">Consultoria</option>
                    <option value="pessoa_fisica">Pessoa física</option>
                  </select>
                )}
              </>
            )}
          </Bloco>

          {empresa && (
            <Bloco
              titulo={`Contatos da empresa no negócio${
                contatosDaEmpresa?.length
                  ? ` (${marcados.length} de ${contatosDaEmpresa.length})`
                  : ""
              }`}
            >
              {carregandoContatos ? (
                <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Buscando os contatos da empresa…
                </p>
              ) : !contatosDaEmpresa?.length ? (
                <p className="text-[12px] text-muted-foreground">
                  Nenhum contato cadastrado nesta empresa. Cadastre um novo abaixo.
                </p>
              ) : (
                <div className="space-y-2">
                  {contatosDaEmpresa.length > 6 && (
                    <Input
                      value={buscaContato}
                      onChange={(e) => setBuscaContato(e.target.value)}
                      placeholder="Buscar contato por nome, cargo ou e-mail"
                      className="h-8 text-[13px]"
                    />
                  )}
                  <ul className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-1">
                    {contatosVisiveis.map((c) => {
                      const marcado = marcados.includes(c.id);
                      const principal = marcado && principalId === c.id && !contato.nome.trim();
                      return (
                        <li
                          key={c.id}
                          className={`flex items-center gap-2 rounded px-2 py-1.5 text-[13px] ${marcado ? "bg-primary/5" : "hover:bg-muted/40"}`}
                        >
                          <input
                            type="checkbox"
                            checked={marcado}
                            onChange={() => alternarContato(c.id)}
                            aria-label={`Incluir ${c.nome} no negócio`}
                          />
                          <button
                            type="button"
                            onClick={() => alternarContato(c.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <span className="block truncate font-medium">
                              {c.nome}
                              {c.cargo && (
                                <span className="font-normal text-muted-foreground">
                                  {" "}
                                  · {c.cargo}
                                </span>
                              )}
                            </span>
                            <span className="block truncate text-[11px] text-muted-foreground">
                              {[c.email, c.telefone].filter(Boolean).join(" · ") ||
                                "sem e-mail e telefone"}
                              {c.negocios > 0 &&
                                ` · em ${c.negocios} ${c.negocios === 1 ? "negócio" : "negócios"}`}
                              {c.analistaPda && " · analista PDA"}
                            </span>
                          </button>
                          {marcado && (
                            <button
                              type="button"
                              onClick={() => setPrincipalId(c.id)}
                              title={principal ? "Contato principal" : "Tornar principal"}
                              className={`flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${principal ? "text-amber-600" : "text-muted-foreground hover:text-foreground"}`}
                            >
                              <Star className={`h-3.5 w-3.5 ${principal ? "fill-current" : ""}`} />
                              {principal ? "principal" : ""}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </Bloco>
          )}

          <Bloco
            titulo={
              empresa ? "Contato novo (opcional, vira o principal)" : "Contato principal (opcional)"
            }
          >
            {empresa && !novoContatoAberto && !contato.nome && !contato.email ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => setNovoContatoAberto(true)}
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Cadastrar um contato novo
              </Button>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  value={contato.nome}
                  onChange={(e) => setContato({ ...contato, nome: e.target.value })}
                  placeholder="Nome"
                  className="text-[13px]"
                />
                <Input
                  value={contato.cargo}
                  onChange={(e) => setContato({ ...contato, cargo: e.target.value })}
                  placeholder="Cargo"
                  className="text-[13px]"
                />
                <Input
                  type="email"
                  value={contato.email}
                  onChange={(e) => setContato({ ...contato, email: e.target.value })}
                  placeholder="E-mail"
                  className="text-[13px]"
                />
                <Input
                  value={contato.telefone}
                  onChange={(e) => setContato({ ...contato, telefone: e.target.value })}
                  placeholder="Telefone"
                  className="text-[13px]"
                />
              </div>
            )}
          </Bloco>

          <Bloco titulo="Itens">
            <EditorDeItens
              linhas={linhas}
              onChange={setLinhas}
              editavel
              podeAlterarPreco={podeAlterarPreco}
              mostrarAvisoPreco={!!opcoes && opcoes.podeMudarValorUnitario === false}
              produtos={catalogo?.produtos ?? []}
            />
          </Bloco>

          <Bloco titulo="Negócio">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Input
                  value={nome}
                  onChange={(e) => {
                    setNomeTocado(true);
                    setNome(e.target.value);
                  }}
                  placeholder={padraoNome || "Nome do negócio"}
                  aria-label="Nome do negócio"
                  className="text-[13px]"
                  maxLength={200}
                />
                {nomeTocado && padraoNome && (
                  <button
                    type="button"
                    className="text-[11px] text-muted-foreground hover:text-foreground"
                    onClick={() => setNomeTocado(false)}
                  >
                    Usar o padrão: {padraoNome}
                  </button>
                )}
              </div>
              <select
                className={SELECT}
                value={pipelineId}
                onChange={(e) => {
                  setPipelineId(e.target.value);
                  setEtapaId("");
                }}
                title="Funil"
              >
                <option value="">Funil: Novos Negócios</option>
                {(opcoes?.pipelines ?? [])
                  .filter((p) => p.slug !== "novos-negocios")
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      Funil: {p.nome}
                    </option>
                  ))}
              </select>
              {(() => {
                // Etapas do funil escolhido (sem a Agenda, que é da SDR).
                const funilId =
                  pipelineId ||
                  (opcoes?.pipelines ?? []).find((p) => p.slug === "novos-negocios")?.id ||
                  "";
                const etapas = (opcoes?.etapas ?? []).filter((e) => e.pipelineId === funilId);
                if (etapas.length === 0) return null;
                return (
                  <select
                    className={SELECT}
                    value={etapaId}
                    onChange={(e) => setEtapaId(e.target.value)}
                    title="Etapa em que o negócio começa"
                  >
                    <option value="">Etapa: {etapas[0].nome} (padrão)</option>
                    {etapas.slice(1).map((e) => (
                      <option key={e.id} value={e.id}>
                        Etapa: {e.nome}
                      </option>
                    ))}
                  </select>
                );
              })()}
              <select
                className={SELECT}
                value={fonte}
                onChange={(e) => setFonte(e.target.value)}
                title="Origem"
              >
                {FONTES_NEGOCIO_DO_EXECUTIVO.map((f) => (
                  <option key={f} value={f}>
                    Origem: {f}
                  </option>
                ))}
              </select>
              {opcoes?.isManager ? (
                <select
                  className={SELECT}
                  value={executivoId}
                  onChange={(e) => setExecutivoId(e.target.value)}
                  title="Executivo"
                >
                  <option value="">Executivo: eu</option>
                  {opcoes.executivos
                    .filter((p) => p.id !== opcoes.meuId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        Executivo: {p.nome}
                      </option>
                    ))}
                </select>
              ) : null}
            </div>
          </Bloco>

          <details
            className="rounded-md border px-3 py-2"
            open={ajusteAberto}
            onToggle={(e) => setAjusteAberto(e.currentTarget.open)}
          >
            <summary className="flex cursor-pointer list-none items-center gap-1 text-[13px] font-medium">
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
              Ajustar proposta
              {padroes?.herdado ? (
                <span className="font-normal text-muted-foreground">
                  · condição da última proposta desta empresa
                </span>
              ) : null}
            </summary>
            <div className="mt-3 space-y-3">
              <div className="space-y-1">
                <Label className="text-[11px]">Modelo</Label>
                <div className="flex flex-wrap gap-1.5">
                  {(padroes?.modelos ?? []).map((m) => {
                    const ordem = modelos.indexOf(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          mexeuModelo.current = true;
                          setModelos((atual) =>
                            atual.includes(m.id)
                              ? atual.filter((x) => x !== m.id)
                              : [...atual, m.id],
                          );
                        }}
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
                  {!padroes && (
                    <span className="text-[11px] text-muted-foreground">
                      Escolha a empresa e um item para sugerir o modelo.
                    </span>
                  )}
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem]">
                <div className="space-y-1">
                  <Label className="text-[11px]">Forma de pagamento</Label>
                  <Input
                    value={pagamento}
                    onChange={(e) => {
                      mexeuPagamento.current = true;
                      setPagamento(e.target.value);
                    }}
                    className="text-[13px]"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Validade (dias)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    value={validade}
                    onChange={(e) => {
                      mexeuValidade.current = true;
                      setValidade(Number(e.target.value) || 1);
                    }}
                    className="text-[13px]"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Observações</Label>
                <Textarea
                  rows={2}
                  value={obs}
                  onChange={(e) => setObs(e.target.value)}
                  className="text-[13px]"
                />
              </div>
              <CreditosDosItens linhas={linhas} valor={creditosItens} onChange={setCreditosItens} />
            </div>
          </details>

          <Bloco titulo="Apresentação (slides)">
            {apAcervo ? (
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
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7"
                        onClick={() => setVendoValores((v) => !v)}
                      >
                        {vendoValores ? "Fechar valores" : "Editar valores"}
                      </Button>
                    )}
                    <Button
                      type="button"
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
              <div className="space-y-1">
                <p className="text-[11px] text-muted-foreground">
                  Opcional: os slides entram na proposta. As seções dos itens já vêm marcadas.
                </p>
                <EscolherDoAcervo
                  itens={linhas.map((l) => l.nome).filter(Boolean)}
                  ocupado={criar.isPending}
                  onUsar={(ap) => {
                    setApAcervo(ap);
                    setVendoValores(Object.keys(ap.valores ?? {}).length > 0);
                  }}
                />
              </div>
            )}
          </Bloco>

          <Bloco titulo="Próximo passo (opcional)">
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px]">
              <Input
                value={proximoPasso}
                onChange={(e) => setProximoPasso(e.target.value)}
                placeholder="Ex.: enviar proposta"
                className="text-[13px]"
                maxLength={300}
              />
              <Input
                type="date"
                value={proximoPassoEm}
                onChange={(e) => setProximoPassoEm(e.target.value)}
                className="text-[13px]"
              />
            </div>
            <AvisoDataPassada valor={proximoPassoEm} onCorrigir={setProximoPassoEm} />
          </Bloco>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => criar.mutate(false)}
              disabled={criar.isPending || !podeCriar}
            >
              Só criar negócio
            </Button>
            <Button onClick={() => criar.mutate(true)} disabled={criar.isPending || !podeCriar}>
              {criar.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
              Criar negócio e gerar proposta
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[12px] font-medium text-muted-foreground">{titulo}</p>
      {children}
    </div>
  );
}
