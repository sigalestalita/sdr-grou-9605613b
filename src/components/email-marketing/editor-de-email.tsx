/*
 * Editor e prévia do e-mail, iguais aos da campanha de e-mail marketing.
 * Usados na campanha (/email-marketing/campanha/$id) e no passo "Enviar
 * e-mail" das automações, para o e-mail ficar do mesmo jeito nos dois.
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ImageIcon, Loader2, Monitor, Smartphone, Sparkles, X } from "lucide-react";
import { escreverComIa, subirImagemTopo } from "@/lib/email-marketing.functions";
import type { PacoteAssinatura } from "@/lib/email-marketing/assinatura";
import { renderEmail, variaveisDesconhecidas } from "@/lib/email-marketing/render";
import { BarraFormatacao, useAtalhosDoCorpo } from "@/components/email-marketing/barra-formatacao";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export type EmailConteudo = {
  assunto: string;
  preheader: string | null;
  corpo: string;
  formato: "texto" | "html";
  imagem_topo?: string | null;
};

const CONTATO_EXEMPLO = {
  nome: "Maria Silva",
  empresa: "Empresa Exemplo",
  email: "maria@exemplo.com",
};
const erro = (e: unknown) => toast.error(e instanceof Error ? e.message : "Erro");

/** Sobe uma imagem para o armazenamento dos e-mails e devolve a URL pública. */
export function useSubirImagem() {
  const subirFn = useServerFn(subirImagemTopo);
  const [subindo, setSubindo] = useState(false);
  const subir = async (arquivo: File) => {
    if (!/^image\/(png|jpeg|gif|webp)$/.test(arquivo.type))
      throw new Error("Use PNG, JPG, GIF ou WebP");
    if (arquivo.size > 2 * 1024 * 1024) throw new Error("Imagem acima de 2 MB");
    setSubindo(true);
    try {
      const base64 = await new Promise<string>((ok, falha) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result).split(",")[1] ?? "");
        r.onerror = () => falha(new Error("Não deu para ler o arquivo"));
        r.readAsDataURL(arquivo);
      });
      return (await subirFn({ data: { tipo: arquivo.type, base64 } })).url;
    } finally {
      setSubindo(false);
    }
  };
  return { subir, subindo };
}

/**
 * Imagem do topo do e-mail: sem nada, vai o logo da Grou. Dá para subir uma
 * imagem (banner de 600 px de largura fica melhor) ou colar o endereço dela.
 */
export function ImagemDoTopo({
  valor,
  onChange,
}: {
  valor: string | null;
  onChange: (v: string | null) => void;
}) {
  const { subir: subirArquivo } = useSubirImagem();
  const subir = useMutation({
    mutationFn: subirArquivo,
    onSuccess: (url) => {
      onChange(url);
      toast.success("Imagem do topo atualizada");
    },
    onError: erro,
  });
  return (
    <Campo rotulo="Imagem do topo">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-3 py-1.5 text-[12px] font-medium hover:bg-muted">
            {subir.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ImageIcon className="h-3.5 w-3.5" />
            )}
            {valor ? "Trocar imagem" : "Subir imagem"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              className="sr-only"
              disabled={subir.isPending}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) subir.mutate(f);
                e.target.value = "";
              }}
            />
          </label>
          {valor !== "sem-topo" && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-[12px]"
              onClick={() => onChange("sem-topo")}
            >
              Sem cabeçalho
            </Button>
          )}
          {valor && (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-[12px]"
              onClick={() => onChange(null)}
            >
              <X className="mr-1 h-3.5 w-3.5" /> Voltar ao logo da Grou
            </Button>
          )}
        </div>
        {valor === "sem-topo" && (
          <p className="text-[12px] text-muted-foreground">
            O e-mail sai sem logo nem imagem no topo, com cara de e-mail pessoal. O rodapé de
            descadastro continua (obrigatório).
          </p>
        )}
        <Input
          value={valor === "sem-topo" ? "" : (valor ?? "")}
          onChange={(e) => onChange(e.target.value.trim() || null)}
          placeholder="ou cole o endereço https da imagem"
          className="text-[13px]"
        />
        <p className="text-[11px] text-muted-foreground">
          Sem imagem, o e-mail sai com o logo da Grou no topo. Para um banner, use 600 px de largura
          (PNG ou JPG, até 2 MB).
        </p>
      </div>
    </Campo>
  );
}

export function ConteudoDoEmail({
  valor: form,
  onChange,
  variaveisExtras = [],
  linhas = 18,
}: {
  valor: EmailConteudo;
  onChange: (patch: Partial<EmailConteudo>) => void;
  /** Variáveis além de nome/empresa/e-mail que valem neste e-mail (ex.: automações). */
  variaveisExtras?: string[];
  linhas?: number;
}) {
  const set = <K extends keyof EmailConteudo>(k: K, v: EmailConteudo[K]) =>
    onChange({ [k]: v } as Partial<EmailConteudo>);
  const iaFn = useServerFn(escreverComIa);
  const corpoRef = useRef<HTMLTextAreaElement>(null);
  const { subir, subindo } = useSubirImagem();
  const editor = {
    ref: corpoRef,
    valor: form.corpo,
    onChange: (v: string) => set("corpo", v),
  };
  const atalhos = useAtalhosDoCorpo(editor, subir);
  const [iaAberta, setIaAberta] = useState(false);
  const [briefing, setBriefing] = useState("");
  const ia = useMutation({
    mutationFn: () =>
      iaFn({
        data: {
          briefing: briefing.trim(),
          atual: form.corpo.trim()
            ? `Assunto: ${form.assunto}\nPré-cabeçalho: ${form.preheader ?? ""}\n\n${form.corpo}`.slice(
                0,
                20000,
              )
            : undefined,
        },
      }),
    onSuccess: (r) => {
      onChange({
        assunto: r.assunto || form.assunto,
        preheader: r.preheader || form.preheader,
        corpo: r.corpo || form.corpo,
        formato: r.corpo ? "texto" : form.formato,
      });
      toast.success("Texto escrito — revise antes de enviar");
      setIaAberta(false);
    },
    onError: erro,
  });
  const desconhecidas = useMemo(
    () =>
      variaveisDesconhecidas(
        `${form.assunto}\n${form.preheader ?? ""}\n${form.corpo}`,
        variaveisExtras,
      ),
    [form.assunto, form.preheader, form.corpo, variaveisExtras],
  );

  return (
    <>
      <Campo rotulo="Assunto">
        <Input
          value={form.assunto}
          onChange={(e) => set("assunto", e.target.value)}
          maxLength={200}
          placeholder="Ex.: {{primeiro_nome|Olá}}, uma novidade para {{empresa}}"
          className="text-[13px]"
        />
      </Campo>
      <ImagemDoTopo valor={form.imagem_topo ?? null} onChange={(v) => set("imagem_topo", v)} />
      <Campo rotulo="Pré-cabeçalho (aparece ao lado do assunto na caixa de entrada)">
        <Input
          value={form.preheader ?? ""}
          onChange={(e) => set("preheader", e.target.value || null)}
          maxLength={200}
          className="text-[13px]"
        />
      </Campo>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-full bg-muted p-1 text-[12px]">
          {(["texto", "html"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => set("formato", f)}
              className={`rounded-full px-3 py-1 ${form.formato === f ? "bg-card font-semibold shadow-sm" : "text-muted-foreground"}`}
            >
              {f === "texto" ? "Texto" : "HTML"}
            </button>
          ))}
        </div>
        <Button size="sm" variant="outline" onClick={() => setIaAberta((v) => !v)}>
          <Sparkles className="mr-1 h-3.5 w-3.5" /> Escrever com IA
        </Button>
      </div>

      {iaAberta && (
        <div className="space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3">
          <Textarea
            rows={4}
            value={briefing}
            onChange={(e) => setBriefing(e.target.value)}
            placeholder={
              form.corpo.trim()
                ? "O que mudar? Ex.: deixe mais curto e troque o botão para “Agendar conversa”"
                : "Sobre o que é o e-mail? Público, oferta, link do botão, tom…"
            }
            className="bg-background text-[13px]"
          />
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-muted-foreground">
              {form.corpo.trim()
                ? "A IA ajusta o e-mail atual."
                : "A IA escreve assunto, pré-cabeçalho e corpo."}
            </p>
            <Button
              size="sm"
              onClick={() => ia.mutate()}
              disabled={ia.isPending || briefing.trim().length < 5}
            >
              {ia.isPending ? (
                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="mr-1 h-3.5 w-3.5" />
              )}
              {form.corpo.trim() ? "Ajustar" : "Escrever"}
            </Button>
          </div>
        </div>
      )}

      {form.formato === "texto" && (
        <BarraFormatacao editor={editor} subirImagem={subir} subindo={subindo} />
      )}
      <Textarea
        ref={corpoRef}
        rows={linhas}
        value={form.corpo}
        onChange={(e) => set("corpo", e.target.value)}
        {...(form.formato === "texto" ? atalhos : {})}
        placeholder={
          form.formato === "texto"
            ? "# Título\n\nOi, {{primeiro_nome|tudo bem}}?\n\nTexto do e-mail… Selecione um trecho e use a barra acima para negrito, itálico, cor ou link. Cole ou arraste uma imagem aqui para inseri-la.\n\n[[Quero saber mais|https://grougp.com.br]]"
            : "<h1>Título</h1>\n<p>Oi, {{primeiro_nome|tudo bem}}?</p>"
        }
        className={`font-mono text-[12px] leading-relaxed ${form.formato === "texto" ? "rounded-t-none" : ""}`}
      />
      {form.formato === "texto" ? (
        <details className="rounded-md bg-muted/50 p-2 text-[11px] text-muted-foreground">
          <summary className="cursor-pointer select-none">
            Atalhos: Ctrl+B negrito · Ctrl+I itálico · Ctrl+U sublinhado · Ctrl+K link · cole ou
            arraste uma imagem no texto. Ver todas as marcações
          </summary>
          <div className="mt-2 grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
            <span>
              <code># Título</code> título
            </span>
            <span>
              <code>- item</code> lista
            </span>
            <span>
              <code>**texto**</code> negrito · <code>*texto*</code> itálico
            </span>
            <span>
              <code>__texto__</code> sublinhado
            </span>
            <span>
              <code>{"{cor:#c2410c}texto{/cor}"}</code> cor
            </span>
            <span>
              <code>{"{fundo:#fef08a}texto{/fundo}"}</code> marca-texto
            </span>
            <span>
              <code>[texto](https://…)</code> link
            </span>
            <span>
              <code>-&gt; texto</code> centralizado · <code>---</code> divisória
            </span>
            <span className="sm:col-span-2">
              <code>[[Texto do botão|https://link]]</code> botão (linha sozinha)
            </span>
            <span className="sm:col-span-2">
              <code>![descrição|50%](https://imagem)(https://link)</code> imagem (linha sozinha;
              largura e link são opcionais)
            </span>
            <span className="sm:col-span-2">
              <code>{"{{primeiro_nome|tudo bem}}"}</code> nome (ou o padrão) ·{" "}
              <code>{"{{empresa}}"}</code> · <code>{"{{email}}"}</code>
            </span>
            <span className="sm:col-span-2">Linha em branco separa parágrafos.</span>
          </div>
        </details>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          HTML vai dentro do layout da Grou (cabeçalho e rodapé de descadastro são automáticos). As
          variáveis <code>{"{{primeiro_nome}}"}</code> e <code>{"{{empresa}}"}</code> também
          funcionam.
        </p>
      )}
      {desconhecidas.length > 0 && (
        <p className="text-[11px] text-amber-600">
          Variável desconhecida: {desconhecidas.map((v) => `{{${v}}}`).join(", ")} — vai sair vazia.
        </p>
      )}
    </>
  );
}

export function PreviaDoEmail({
  email: form,
  titulo = "Prévia",
  contato = CONTATO_EXEMPLO,
  extras,
  assinatura = null,
  observacao = null,
}: {
  email: EmailConteudo & { remetente_nome: string; remetente_email: string };
  titulo?: string;
  contato?: { nome: string; empresa: string; email: string };
  /** Valores de exemplo para variáveis extras (ex.: automações). */
  extras?: Record<string, string>;
  /** Assinatura de quem responde. Sem ela, a prévia fica como o e-mail saía antes. */
  assinatura?: PacoteAssinatura | null;
  observacao?: string | null;
}) {
  const r = useMemo(
    () =>
      renderEmail({
        assunto: form.assunto,
        preheader: form.preheader,
        corpo: form.corpo,
        formato: form.formato,
        contato,
        extras,
        urlClique: null,
        urlAbertura: null,
        urlDescadastro: "#",
        imagemTopo: form.imagem_topo ?? null,
        assinatura,
      }),
    [
      form.assunto,
      form.preheader,
      form.corpo,
      form.formato,
      form.imagem_topo,
      contato,
      extras,
      assinatura,
    ],
  );
  const [celular, setCelular] = useState(false);
  return (
    <Card className="overflow-hidden">
      <div className="space-y-0.5 border-b px-3 py-2 text-[12px]">
        <div className="flex items-center justify-between gap-2">
          <p className="section-label">
            {titulo} · como {contato.nome}, {contato.empresa}
          </p>
          <div className="flex rounded-full bg-muted p-0.5" role="radiogroup" aria-label="Tela">
            {[
              { v: false, rotulo: "Computador", Icone: Monitor },
              { v: true, rotulo: "Celular", Icone: Smartphone },
            ].map(({ v, rotulo, Icone }) => (
              <button
                key={rotulo}
                type="button"
                role="radio"
                aria-checked={celular === v}
                title={rotulo}
                aria-label={rotulo}
                onClick={() => setCelular(v)}
                className={`rounded-full px-2 py-1 ${celular === v ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}
              >
                <Icone className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
        </div>
        <p className="truncate text-muted-foreground">
          De: {form.remetente_nome} &lt;{form.remetente_email}&gt;
        </p>
        {observacao && <p className="text-[11px] text-muted-foreground">{observacao}</p>}
        <p className="truncate font-semibold">{r.assunto || "(sem assunto)"}</p>
        {form.preheader && <p className="truncate text-muted-foreground">{form.preheader}</p>}
      </div>
      <div className="bg-[#f3f5f9]">
        <iframe
          title="Prévia do e-mail"
          srcDoc={r.html}
          sandbox=""
          className={`mx-auto block h-[520px] border-0 bg-[#f3f5f9] transition-[width] lg:h-[calc(100vh-220px)] ${
            celular ? "w-[375px] max-w-full border-x border-border" : "w-full"
          }`}
        />
      </div>
    </Card>
  );
}

export function Campo({
  rotulo,
  erro: msg,
  children,
}: {
  rotulo: string;
  erro?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[12px] font-medium text-muted-foreground">{rotulo}</span>
      {children}
      {msg && <span className="block text-[11px] text-destructive">{msg}</span>}
    </label>
  );
}
