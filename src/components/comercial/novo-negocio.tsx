import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Building2, Loader2, Plus, Star, X } from "lucide-react";
import {
  contatosDaEmpresaParaNegocio,
  criarNegocio,
  FONTES_NEGOCIO_DO_EXECUTIVO,
  opcoesNovoNegocio,
} from "@/lib/comercial-negocio.functions";
import { buscarEmpresaParaFicha } from "@/lib/fichas.functions";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Input } from "@/components/ui/input";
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
  const [gerarProposta, setGerarProposta] = useState(propostaInicial);
  const qc = useQueryClient();
  const opcoesFn = useServerFn(opcoesNovoNegocio);
  const criarFn = useServerFn(criarNegocio);
  const buscarFn = useServerFn(buscarEmpresaParaFicha);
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
  const [pipelineId, setPipelineId] = useState("");
  const [valor, setValor] = useState<number | null>(null);
  const [produtos, setProdutos] = useState("");
  const [fonte, setFonte] = useState<string>(FONTES_NEGOCIO_DO_EXECUTIVO[0]);
  const [executivoId, setExecutivoId] = useState("");
  const [proximoPasso, setProximoPasso] = useState("");
  const [proximoPassoEm, setProximoPassoEm] = useState("");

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

  const criar = useMutation({
    mutationFn: () => {
      const empresaNome = empresa ? "" : termo.trim();
      if (!empresa && empresaNome.length < 2) throw new Error("Escolha ou digite a empresa");
      const temContato = contato.nome.trim() || contato.email.trim();
      const v = valor ?? 0;
      if (!Number.isFinite(v) || v < 0) throw new Error("Valor inválido");
      return criarFn({
        data: {
          empresaId: empresa?.id ?? null,
          empresaNome,
          tipoEmpresa,
          contato: temContato
            ? {
                nome: contato.nome.trim() || contato.email.trim(),
                email: contato.email.trim() || null,
                telefone: contato.telefone.trim() || null,
                cargo: contato.cargo.trim() || null,
              }
            : null,
          nome: nome.trim(),
          pipelineId: pipelineId || null,
          valor: v,
          produtos: produtos.trim() || null,
          fonte,
          executivoId: executivoId || null,
          proximoPasso: proximoPasso.trim() || null,
          proximoPassoEm: proximoPassoEm
            ? new Date(`${proximoPassoEm}T09:00:00`).toISOString()
            : null,
          contatosIds: empresa ? marcados : [],
          principalId: empresa ? principalId : null,
        },
      });
    },
    onSuccess: (r) => {
      toast.success("Negócio criado");
      qc.invalidateQueries({ queryKey: ["comercial-pipeline"] });
      onClose();
      // Com "gerar proposta em seguida", o negócio já abre com o gerador de proposta.
      navigate({
        to: "/negocio/$id",
        params: { id: r.dealId },
        search: gerarProposta ? { proposta: "nova" } : {},
      });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao criar o negócio"),
  });

  const novaEmpresa = !empresa && termo.trim().length >= 2;

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Novo negócio</DialogTitle>
          <DialogDescription>
            Para prospecção sua, indicação ou evento. Depois de criado, a proposta sai da ficha do
            negócio.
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
            ) : (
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

          <Bloco titulo="Negócio">
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder={`Nome (padrão: ${empresa?.nome || termo.trim() || "a empresa"})`}
                className="text-[13px] sm:col-span-2"
                maxLength={200}
              />
              <select
                className={SELECT}
                value={pipelineId}
                onChange={(e) => setPipelineId(e.target.value)}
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
              <CurrencyInput
                value={valor}
                vazio="nulo"
                onValueChange={setValor}
                placeholder="0,00"
                aria-label="Valor estimado"
                className="text-[13px]"
              />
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
              ) : (
                <div />
              )}
              <Input
                value={produtos}
                onChange={(e) => setProdutos(e.target.value)}
                placeholder="Produtos/serviços de interesse (ex.: PDA Assessment, Master Líder)"
                className="text-[13px] sm:col-span-2"
                maxLength={1000}
              />
            </div>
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
          </Bloco>
        </div>

        <DialogFooter className="items-center gap-2 sm:justify-between">
          <label className="flex cursor-pointer items-center gap-2 text-[12px]">
            <input
              type="checkbox"
              checked={gerarProposta}
              onChange={(e) => setGerarProposta(e.target.checked)}
            />
            Gerar a proposta em seguida
          </label>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button onClick={() => criar.mutate()} disabled={criar.isPending}>
              {criar.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
              {gerarProposta ? "Criar e gerar proposta" : "Criar negócio"}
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
