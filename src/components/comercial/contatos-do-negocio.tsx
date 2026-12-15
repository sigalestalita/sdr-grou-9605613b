import { useState } from "react";
import { PapelENotaDoContato } from "@/components/crm/papel-e-nota-do-contato";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Linkedin,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Star,
  UserPlus,
  X,
} from "lucide-react";
import {
  atualizarContatoDoNegocio,
  editarDadosDoContato,
  listarContatosDoNegocio,
  novoContatoNoNegocio,
  removerContatoDoNegocio,
  salvarLinkedinDoContato,
  vincularContatoAoNegocio,
} from "@/lib/negocio-contatos.functions";
import { linkDoWhatsapp, PAPEIS_NO_NEGOCIO, type PapelNoNegocio } from "@/lib/negocio/papeis";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function iniciais(nome: string | null, email: string | null) {
  return (nome ?? email ?? "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/**
 * Com quem a negociação foi tratada: quem decidiu, quem influenciou, quem
 * cuida do financeiro. Antes o contato só aparecia na empresa.
 */
export function ContatosDoNegocio({ dealId }: { dealId: string }) {
  const qc = useQueryClient();
  const listar = useServerFn(listarContatosDoNegocio);
  const vincularFn = useServerFn(vincularContatoAoNegocio);
  const novoFn = useServerFn(novoContatoNoNegocio);
  const atualizarFn = useServerFn(atualizarContatoDoNegocio);
  const removerFn = useServerFn(removerContatoDoNegocio);
  const linkedinFn = useServerFn(salvarLinkedinDoContato);
  const [editandoLinkedin, setEditandoLinkedin] = useState<string | null>(null);
  const [linkedinTexto, setLinkedinTexto] = useState("");
  const salvarLinkedin = useMutation({
    mutationFn: (contactId: string) => linkedinFn({ data: { contactId, linkedin: linkedinTexto } }),
    onSuccess: () => {
      toast.success("LinkedIn salvo");
      setEditandoLinkedin(null);
      setLinkedinTexto("");
      qc.invalidateQueries({ queryKey: chave });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const chave = ["negocio-contatos", dealId];
  const { data, isLoading } = useQuery({
    queryKey: chave,
    queryFn: () => listar({ data: { dealId } }),
  });

  const [escolhido, setEscolhido] = useState("");
  const [papelNovo, setPapelNovo] = useState<PapelNoNegocio | "">("");
  const [criando, setCriando] = useState(false);
  const [form, setForm] = useState({ nome: "", cargo: "", email: "", telefone: "", linkedin: "" });

  const recarrega = () => {
    qc.invalidateQueries({ queryKey: chave });
    qc.invalidateQueries({ queryKey: ["negocio", dealId] });
  };
  const erro = (e: unknown) => toast.error(e instanceof Error ? e.message : "Erro");

  const vincular = useMutation({
    mutationFn: () =>
      vincularFn({
        data: { dealId, contactId: escolhido, papel: papelNovo || null },
      }),
    onSuccess: () => {
      toast.success("Contato ligado ao negócio");
      setEscolhido("");
      setPapelNovo("");
      recarrega();
    },
    onError: erro,
  });
  const criar = useMutation({
    mutationFn: () =>
      novoFn({
        data: {
          dealId,
          nome: form.nome,
          cargo: form.cargo || undefined,
          email: form.email || undefined,
          telefone: form.telefone || undefined,
          linkedin: form.linkedin || undefined,
          papel: papelNovo || null,
        },
      }),
    onSuccess: () => {
      toast.success("Contato cadastrado e ligado ao negócio");
      setForm({ nome: "", cargo: "", email: "", telefone: "", linkedin: "" });
      setPapelNovo("");
      setCriando(false);
      recarrega();
    },
    onError: erro,
  });
  const atualizar = useMutation({
    mutationFn: (v: { contactId: string; papel?: PapelNoNegocio | null; principal?: true }) =>
      atualizarFn({ data: { dealId, ...v } }),
    onSuccess: recarrega,
    onError: erro,
  });
  const remover = useMutation({
    mutationFn: (contactId: string) => removerFn({ data: { dealId, contactId } }),
    onSuccess: () => {
      toast.success("Contato tirado do negócio");
      recarrega();
    },
    onError: erro,
  });

  const editarFn = useServerFn(editarDadosDoContato);
  const [editando, setEditando] = useState<string | null>(null);
  const [edicao, setEdicao] = useState({
    nome: "",
    cargo: "",
    email: "",
    telefone: "",
    linkedin: "",
  });
  const salvarEdicao = useMutation({
    mutationFn: () =>
      editarFn({
        data: {
          dealId,
          contactId: editando!,
          nome: edicao.nome,
          cargo: edicao.cargo,
          email: edicao.email,
          telefone: edicao.telefone,
          linkedin: edicao.linkedin,
        },
      }),
    onSuccess: () => {
      toast.success("Contato atualizado");
      setEditando(null);
      recarrega();
    },
    onError: erro,
  });

  const vinculados = data?.vinculados ?? [];
  const pode = !!data?.podeEditar;

  return (
    <section className="surface-panel p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="section-label">Contatos da negociação</p>
        {pode && !criando && (
          <Button size="sm" variant="ghost" className="h-7" onClick={() => setCriando(true)}>
            <UserPlus className="mr-1 h-3.5 w-3.5" /> Novo contato
          </Button>
        )}
      </div>

      {isLoading ? (
        <p className="text-[12px] text-muted-foreground">Carregando…</p>
      ) : vinculados.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">
          Nenhum contato ligado a este negócio ainda. Diga com quem foi tratado.
        </p>
      ) : (
        <ul className="divide-y divide-border/60">
          {vinculados.map((c) => {
            const tel = c.telefone ?? c.phones?.[0] ?? null;
            const wa = linkDoWhatsapp(tel);
            return (
              <li key={c.id} className="flex flex-wrap items-start gap-3 py-2 text-[12px]">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground">
                  {iniciais(c.nome, c.email)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 font-medium">
                    {c.nome || c.email || "Sem nome"}
                    {c.principal && (
                      <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                        <Star className="h-2.5 w-2.5" /> principal
                      </span>
                    )}
                    {c.arquivado && (
                      <span className="rounded-full border px-1.5 text-[10px] font-medium text-muted-foreground">
                        arquivado
                      </span>
                    )}
                  </p>
                  {(c.cargo || c.papelNaConta) && (
                    <p className="text-muted-foreground">
                      {[c.cargo, c.papelNaConta ? `${c.papelNaConta} na conta` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    {c.email && (
                      <a
                        href={`mailto:${c.email}`}
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        <Mail className="h-3 w-3" /> {c.email}
                      </a>
                    )}
                    {tel && (
                      <a
                        href={`tel:${tel}`}
                        className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                      >
                        <Phone className="h-3 w-3" /> {tel}
                      </a>
                    )}
                    {wa && (
                      <a
                        href={wa}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-emerald-600 hover:underline"
                      >
                        <MessageCircle className="h-3 w-3" /> WhatsApp
                      </a>
                    )}
                    {c.linkedin_url ? (
                      <a
                        href={c.linkedin_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#0a66c2] hover:underline"
                      >
                        <Linkedin className="h-3 w-3" /> LinkedIn
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <Linkedin className="h-3 w-3" />
                        <a
                          href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(c.nome ?? c.email ?? "")}`}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:text-foreground hover:underline"
                        >
                          buscar no LinkedIn
                        </a>
                        {pode && editandoLinkedin !== c.id && (
                          <button
                            type="button"
                            className="hover:text-foreground hover:underline"
                            onClick={() => {
                              setEditandoLinkedin(c.id);
                              setLinkedinTexto("");
                            }}
                          >
                            · colar link
                          </button>
                        )}
                      </span>
                    )}
                    {editandoLinkedin === c.id && (
                      <span className="flex w-full items-center gap-1">
                        <Input
                          autoFocus
                          value={linkedinTexto}
                          onChange={(e) => setLinkedinTexto(e.target.value)}
                          placeholder="linkedin.com/in/…"
                          className="h-7 max-w-xs text-[12px]"
                          onKeyDown={(e) => {
                            if (e.key === "Enter") salvarLinkedin.mutate(c.id);
                            if (e.key === "Escape") setEditandoLinkedin(null);
                          }}
                        />
                        <Button
                          size="sm"
                          className="h-7"
                          disabled={!linkedinTexto.trim() || salvarLinkedin.isPending}
                          onClick={() => salvarLinkedin.mutate(c.id)}
                        >
                          Salvar
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7"
                          onClick={() => setEditandoLinkedin(null)}
                        >
                          Cancelar
                        </Button>
                      </span>
                    )}
                  </div>
                  <PapelENotaDoContato
                    key={`${c.id}:${c.nota_interna_em ?? ""}`}
                    contactId={c.id}
                    papel={c.papelNaConta}
                    nota={c.nota_interna}
                    notaEm={c.nota_interna_em}
                    somenteLeitura={!pode}
                    semPapel
                  />
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <select
                    value={c.papel ?? ""}
                    disabled={!pode || atualizar.isPending}
                    onChange={(e) =>
                      atualizar.mutate({
                        contactId: c.id,
                        papel: (e.target.value || null) as PapelNoNegocio | null,
                      })
                    }
                    className="h-7 rounded border bg-background px-1 text-[11px]"
                    title="Papel na negociação"
                  >
                    <option value="">Papel…</option>
                    {PAPEIS_NO_NEGOCIO.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  {pode && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      title="Editar os dados do contato"
                      onClick={() => {
                        setEditando(c.id);
                        setEdicao({
                          nome: c.nome ?? "",
                          cargo: c.cargo ?? "",
                          email: c.email ?? "",
                          telefone: c.telefone ?? c.phones?.[0] ?? "",
                          linkedin: c.linkedin_url ?? "",
                        });
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {pode && !c.principal && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      title="Tornar o contato principal do negócio"
                      disabled={atualizar.isPending}
                      onClick={() => atualizar.mutate({ contactId: c.id, principal: true })}
                    >
                      <Star className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {pode && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      title="Tirar do negócio (o contato continua na empresa)"
                      disabled={remover.isPending}
                      onClick={() => {
                        if (confirm(`Tirar ${c.nome ?? "este contato"} deste negócio?`))
                          remover.mutate(c.id);
                      }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
                {editando === c.id && (
                  <form
                    className="grid w-full gap-2 rounded-md border bg-muted/30 p-2 sm:grid-cols-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      salvarEdicao.mutate();
                    }}
                  >
                    {(
                      [
                        ["nome", "Nome"],
                        ["cargo", "Cargo"],
                        ["email", "E-mail"],
                        ["telefone", "Telefone / WhatsApp"],
                        ["linkedin", "LinkedIn (linkedin.com/in/…)"],
                      ] as const
                    ).map(([k, rotulo]) => (
                      <Input
                        key={k}
                        value={edicao[k]}
                        placeholder={rotulo}
                        aria-label={rotulo}
                        onChange={(e) => setEdicao((v) => ({ ...v, [k]: e.target.value }))}
                        className={`h-8 text-[12px] ${k === "linkedin" ? "sm:col-span-2" : ""}`}
                      />
                    ))}
                    <p className="text-[11px] text-muted-foreground sm:col-span-2">
                      Muda o contato em todo o Compass (empresa e outros negócios).
                    </p>
                    <div className="flex gap-2 sm:col-span-2">
                      <Button
                        type="submit"
                        size="sm"
                        className="h-7"
                        disabled={!edicao.nome.trim() || salvarEdicao.isPending}
                      >
                        {salvarEdicao.isPending ? "Salvando…" : "Salvar"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7"
                        onClick={() => setEditando(null)}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {pode && !criando && (data?.daEmpresa.length ?? 0) > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
          <select
            value={escolhido}
            onChange={(e) => setEscolhido(e.target.value)}
            className="h-8 min-w-[220px] flex-1 rounded-md border bg-background px-2 text-[12px]"
          >
            <option value="">Ligar um contato da empresa…</option>
            {data?.daEmpresa.map((c) => (
              <option key={c.id} value={c.id}>
                {[c.nome || c.email || "Sem nome", c.cargo].filter(Boolean).join(" · ")}
              </option>
            ))}
          </select>
          <select
            value={papelNovo}
            onChange={(e) => setPapelNovo(e.target.value as PapelNoNegocio | "")}
            className="h-8 rounded-md border bg-background px-2 text-[12px]"
          >
            <option value="">Papel (opcional)</option>
            {PAPEIS_NO_NEGOCIO.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            className="h-8"
            disabled={!escolhido || vincular.isPending}
            onClick={() => vincular.mutate()}
          >
            <Plus className="mr-1 h-3.5 w-3.5" /> Ligar
          </Button>
        </div>
      )}

      {pode && criando && (
        <form
          className="mt-3 grid gap-2 border-t border-border/60 pt-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (form.nome.trim().length < 2) return toast.error("Informe o nome");
            criar.mutate();
          }}
        >
          <Input
            placeholder="Nome *"
            value={form.nome}
            onChange={(e) => setForm({ ...form, nome: e.target.value })}
            className="h-8 text-[12px]"
          />
          <Input
            placeholder="Cargo"
            value={form.cargo}
            onChange={(e) => setForm({ ...form, cargo: e.target.value })}
            className="h-8 text-[12px]"
          />
          <Input
            placeholder="E-mail"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="h-8 text-[12px]"
          />
          <Input
            placeholder="Telefone / WhatsApp"
            value={form.telefone}
            onChange={(e) => setForm({ ...form, telefone: e.target.value })}
            className="h-8 text-[12px]"
          />
          <Input
            placeholder="LinkedIn (linkedin.com/in/…)"
            value={form.linkedin}
            onChange={(e) => setForm({ ...form, linkedin: e.target.value })}
            className="h-8 text-[12px]"
          />
          <select
            value={papelNovo}
            onChange={(e) => setPapelNovo(e.target.value as PapelNoNegocio | "")}
            className="h-8 rounded-md border bg-background px-2 text-[12px]"
          >
            <option value="">Papel (opcional)</option>
            {PAPEIS_NO_NEGOCIO.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setCriando(false)}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={criar.isPending}>
              Salvar contato
            </Button>
          </div>
          {!data?.temEmpresa && (
            <p className="text-[11px] text-muted-foreground sm:col-span-2">
              Este negócio não tem empresa: o contato fica só ligado ao negócio.
            </p>
          )}
        </form>
      )}
    </section>
  );
}
