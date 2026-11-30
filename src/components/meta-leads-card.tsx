import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, CircleAlert, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  assinarWebhookMeta,
  buscarLeadsDoMetaAgora,
  diagnosticoMeta,
  type getStatusMetaLeads,
} from "@/lib/meta-leads.functions";

type Status = Awaited<ReturnType<typeof getStatusMetaLeads>>;

const RESULTADO: Record<string, string> = {
  novo: "novo lead",
  reconversao: "reconversão",
  ja_estava: "já estava",
  falhou: "falhou",
  assinatura: "assinatura do webhook",
};

/**
 * Leads do Meta direto no Compass: situação, diagnóstico (token, página,
 * formulários, assinatura), botão que assina o webhook no Meta e busca manual.
 */
export function MetaLeadsCard({ status }: { status: Status }) {
  const qc = useQueryClient();
  const diagFn = useServerFn(diagnosticoMeta);
  const assinarFn = useServerFn(assinarWebhookMeta);
  const buscarFn = useServerFn(buscarLeadsDoMetaAgora);
  const [dias, setDias] = useState(7);
  const diag = useMutation({ mutationFn: () => diagFn() });
  const assinar = useMutation({
    mutationFn: () => assinarFn(),
    onSuccess: (r) => {
      const ok = r.passos.every((p) => p.ok);
      (ok ? toast.success : toast.error)(
        ok ? "Webhook assinado no Meta" : "Parte da assinatura falhou (veja abaixo)",
      );
      void qc.invalidateQueries({ queryKey: ["meta-leads-status"] });
      diag.mutate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  const buscar = useMutation({
    mutationFn: () => buscarFn({ data: { dias } }),
    onSuccess: (r) => {
      if (!r.ok) toast.error(r.erro);
      else
        toast.success(
          `${r.lidos} lido(s) em ${r.formularios} formulário(s): ${r.novos} novo(s), ${r.reconversoes} reconversão(ões), ${r.ja_estavam} já estavam`,
        );
      void qc.invalidateQueries({ queryKey: ["meta-leads-status"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const d = diag.data;
  const tudoCerto =
    !status.faltando.length &&
    !!d &&
    !d.erro &&
    !!d.appAssinado &&
    d.faltamPermissoes.length === 0 &&
    !!d.webhookDoApp?.campos.includes("leadgen");

  return (
    <Card className="p-5 space-y-3">
      <div className="flex justify-between items-center gap-2">
        <h2 className="font-semibold">Leads do Meta Ads direto no Compass</h2>
        <Badge variant={status.faltando.length ? "secondary" : "default"}>
          {status.faltando.length
            ? "Falta configurar"
            : d
              ? tudoCerto
                ? "Ativo"
                : "Conferir"
              : "Configurado"}
        </Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        O Meta avisa o Compass a cada formulário enviado e o lead cai em "Novo" na hora, de qualquer
        formulário da página (formulário novo não precisa de cenário no Make). A cada 10 minutos o
        Compass também confere os leads recentes de todos os formulários e grava o que faltar. O
        mesmo lead nunca entra duas vezes (a planilha pode seguir ligada enquanto vocês conferem).
      </p>

      <div className="grid gap-2 text-xs sm:grid-cols-3">
        <div className="rounded-md border p-2">
          <div className="text-muted-foreground">Últimos 7 dias</div>
          <div>
            <b>{status.porCaminho.direto}</b> direto · <b>{status.porCaminho.planilha}</b> pela
            planilha
          </div>
        </div>
        <div className="rounded-md border p-2 sm:col-span-2">
          <div className="text-muted-foreground">Conferência automática</div>
          <div>
            {status.recuperacao?.ultimo
              ? `${new Date(status.recuperacao.ultimo).toLocaleString("pt-BR")} · ${status.recuperacao.formularios ?? 0} formulário(s), ${status.recuperacao.lidos ?? 0} lido(s), ${status.recuperacao.novos ?? 0} novo(s)`
              : "ainda não rodou"}
            {status.recuperacao?.erros?.length ? (
              <span className="text-destructive"> · {status.recuperacao.erros[0]}</span>
            ) : null}
          </div>
        </div>
      </div>

      {status.faltando.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          Falta em Lovable Cloud → Secrets: <b>{status.faltando.join(", ")}</b>.{" "}
          {status.faltando.includes("META_LEADS_PAGE_TOKEN") &&
            "É o token de um usuário do sistema do Business Manager com a página Grou e as permissões leads_retrieval, pages_manage_metadata, pages_show_list, pages_read_engagement e ads_read."}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={diag.isPending} onClick={() => diag.mutate()}>
          {diag.isPending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
          Testar conexão
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={assinar.isPending || status.faltando.length > 0}
          onClick={() => assinar.mutate()}
        >
          {assinar.isPending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
          Assinar webhook no Meta
        </Button>
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            disabled={buscar.isPending || status.faltando.includes("META_LEADS_PAGE_TOKEN")}
            onClick={() => buscar.mutate()}
          >
            {buscar.isPending && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
            Buscar leads dos últimos
          </Button>
          <select
            className="h-8 rounded-md border bg-background px-1 text-xs"
            value={dias}
            onChange={(e) => setDias(Number(e.target.value))}
          >
            {[1, 3, 7, 15, 30, 90].map((n) => (
              <option key={n} value={n}>
                {n} dia(s)
              </option>
            ))}
          </select>
        </div>
      </div>

      {assinar.data && (
        <ul className="space-y-0.5 text-xs">
          {assinar.data.passos.map((p) => (
            <li key={p.passo} className="flex items-start gap-1">
              {p.ok ? (
                <CheckCircle2 className="mt-0.5 h-3 w-3 text-emerald-600" />
              ) : (
                <CircleAlert className="mt-0.5 h-3 w-3 text-destructive" />
              )}
              {p.passo}
              {p.erro ? <span className="text-destructive"> · {p.erro}</span> : null}
            </li>
          ))}
        </ul>
      )}

      {d && (
        <div className="space-y-1 rounded-md border p-3 text-xs">
          <Linha
            ok={!d.erro}
            texto={d.pagina ? `Página: ${d.pagina} (${d.paginaId})` : `Página: ${d.erro}`}
          />
          {d.paginas.length > 1 && (
            <div className="pl-4 text-muted-foreground">
              Páginas que o token enxerga: {d.paginas.map((p) => `${p.name} (${p.id})`).join(", ")}
            </div>
          )}
          {d.permissoes && (
            <Linha
              ok={d.faltamPermissoes.length === 0}
              texto={
                d.faltamPermissoes.length
                  ? `Faltam permissões no token: ${d.faltamPermissoes.join(", ")}`
                  : `Permissões do token ok${d.permissoes.includes("ads_read") ? "" : " (sem ads_read: o lead entra sem o nome da campanha)"}`
              }
            />
          )}
          {d.expira && (
            <Linha
              ok={d.expira === "nunca" || new Date(d.expira).getTime() > Date.now() + 7 * 86400000}
              texto={`Token expira: ${d.expira === "nunca" ? "nunca" : new Date(d.expira).toLocaleDateString("pt-BR")}${d.tipoToken ? ` (${d.tipoToken})` : ""}`}
            />
          )}
          {d.webhookDoApp && (
            <Linha
              ok={
                d.webhookDoApp.campos.includes("leadgen") &&
                d.webhookDoApp.url === status.webhookUrl
              }
              texto={
                d.webhookDoApp.url
                  ? `Webhook do app: ${d.webhookDoApp.url} (${d.webhookDoApp.campos.join(", ") || "sem campos"})`
                  : "Webhook do app: não cadastrado"
              }
            />
          )}
          {d.appAssinado !== null && (
            <Linha
              ok={d.appAssinado}
              texto={
                d.appAssinado
                  ? "App assinado na página (leadgen)"
                  : `App não assinado na página${d.camposAssinados.length ? ` (só ${d.camposAssinados.join(", ")})` : ""}`
              }
            />
          )}
          {d.formularios.length > 0 && (
            <div className="pt-1">
              <div className="font-medium">
                Formulários ({d.formularios.filter((f) => f.status === "ACTIVE").length} ativos)
              </div>
              <div className="max-h-40 space-y-0.5 overflow-y-auto text-muted-foreground">
                {d.formularios.map((f) => (
                  <div key={f.id}>
                    {f.status === "ACTIVE" ? "●" : "○"} {f.name}
                    {f.leads_count != null ? ` · ${f.leads_count} leads` : ""}
                    <span className="opacity-60"> · {f.id}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="space-y-1">
        <div className="text-xs font-medium">Últimos eventos</div>
        {status.ultimos.length === 0 && (
          <div className="text-xs text-muted-foreground">Nenhum ainda.</div>
        )}
        {status.ultimos.map((l, i) => (
          <div key={i} className="text-xs text-muted-foreground">
            {new Date(l.em).toLocaleString("pt-BR")} ·{" "}
            <span className={l.status === "ok" ? "text-emerald-600" : "text-destructive"}>
              {RESULTADO[l.detalhe.resultado ?? ""] ?? l.detalhe.resultado ?? l.status}
            </span>
            {l.detalhe.via === "recuperacao" ? " (conferência)" : ""}
            {l.detalhe.nome ? ` · ${l.detalhe.nome}` : ""}
            {l.detalhe.formulario ? ` · ${l.detalhe.formulario}` : ""}
            {l.detalhe.erro ? ` · ${l.detalhe.erro}` : ""}
            {l.detalhe.passos?.some((p) => !p.ok)
              ? ` · ${l.detalhe.passos
                  .filter((p) => !p.ok)
                  .map((p) => p.erro)
                  .join("; ")}`
              : ""}
            {l.detalhe.sem_campo?.length
              ? ` · perguntas sem campo: ${l.detalhe.sem_campo.join(", ")}`
              : ""}
          </div>
        ))}
      </div>
    </Card>
  );
}

function Linha({ ok, texto }: { ok: boolean; texto: string }) {
  return (
    <div className="flex items-start gap-1">
      {ok ? (
        <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
      ) : (
        <CircleAlert className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
      )}
      <span>{texto}</span>
    </div>
  );
}
