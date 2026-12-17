import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  trocarResponsavel,
  type TrocaDeResponsavel,
} from "@/lib/empresa/trocar-responsavel.functions";
import {
  ROTULO_CAMPO,
  rotuloResponsavel,
  type EntidadeResponsavel,
} from "@/lib/empresa/responsavel-ficha";
import { dataHoraBr } from "@/lib/empresa/data-original";
import type { HistoricoResponsavel } from "@/lib/empresa/quadro-da-ficha.functions";

export type PessoaOpcao = { id: string; nome: string };

export function CartaoAberto({
  titulo,
  action,
  children,
  className,
}: {
  titulo: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`surface-panel p-4 ${className ?? ""}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="section-label">{titulo}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function AbasDaFicha<T extends string>({
  abas,
  ativa,
  onChange,
}: {
  abas: Array<{ id: T; label: string; n?: number }>;
  ativa: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b">
      {abas.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => onChange(a.id)}
          className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] font-medium ${
            ativa === a.id
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          {a.label}
          {a.n != null && a.n > 0 ? (
            <span className="ml-1.5 rounded-full bg-muted px-1.5 text-[11px] font-semibold text-muted-foreground">
              {a.n}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function Kpi({
  rotulo,
  valor,
  detalhe,
  icone,
}: {
  rotulo: string;
  valor: string;
  detalhe?: string;
  icone?: React.ReactNode;
}) {
  return (
    <div className="surface-panel flex items-start gap-3 p-4">
      {icone ? (
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
          {icone}
        </span>
      ) : null}
      <div className="min-w-0">
        <p className="section-label">{rotulo}</p>
        <p className="mt-1 truncate text-xl font-semibold tracking-tight">{valor}</p>
        {detalhe ? (
          <p className="mt-0.5 truncate text-[12px] text-muted-foreground">{detalhe}</p>
        ) : null}
      </div>
    </div>
  );
}

export function CampoCabeca({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-[7.5rem]">
      <span className="section-label">{rotulo}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

const selectCls = "h-8 w-full rounded-md border bg-background px-2 text-[13px]";

export function SelResponsavel({
  userId,
  rd,
  pessoas,
  vazio,
  nota,
  disabled,
  onChange,
}: {
  userId: string | null | undefined;
  rd?: string | null;
  pessoas: PessoaOpcao[];
  vazio?: string;
  /** Troca a linha "No RD: …". Vazio esconde a linha. */
  nota?: string;
  disabled?: boolean;
  onChange: (id: string | null) => void;
}) {
  const nome = userId ? pessoas.find((p) => p.id === userId)?.nome : null;
  const rotulo = rotuloResponsavel({ userId, nome, rd, vazio });
  const vazioRotulo = rotuloResponsavel({ userId: null, rd, vazio }).principal;
  return (
    <div className="min-w-[10rem]">
      <select
        value={userId ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value || null)}
        className={selectCls}
      >
        <option value="">{vazioRotulo}</option>
        {userId && !pessoas.some((p) => p.id === userId) ? (
          <option value={userId}>{nome ?? "Pessoa"}</option>
        ) : null}
        {pessoas.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nome}
          </option>
        ))}
      </select>
      {nota === undefined ? (
        <p className="mt-0.5 text-[11px] text-muted-foreground">{rotulo.rd}</p>
      ) : nota ? (
        <p className="mt-0.5 text-[11px] text-muted-foreground">{nota}</p>
      ) : null}
    </div>
  );
}

export function useTroca(opts: { companyId?: string | null; clientUid?: string | null }) {
  const fn = useServerFn(trocarResponsavel);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: TrocaDeResponsavel) => fn({ data: v }),
    onSuccess: (r) => {
      toast.success(r.atualizados ? "Responsável atualizado" : "Já estava com essa pessoa");
      if (opts.clientUid) qc.invalidateQueries({ queryKey: ["cs-client", opts.clientUid] });
      if (opts.companyId) {
        qc.invalidateQueries({ queryKey: ["quadro-ficha", opts.companyId] });
        qc.invalidateQueries({ queryKey: ["tudo-da-empresa", opts.companyId] });
        qc.invalidateQueries({ queryKey: ["resumo-da-conta", opts.companyId] });
      }
      qc.invalidateQueries({ queryKey: ["cs-board"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao trocar o responsável"),
  });
}

export function HistoricoTrocas({
  itens,
  nome,
}: {
  itens: HistoricoResponsavel[];
  nome: (id: string | null) => string;
}) {
  if (!itens.length) {
    return <p className="text-[12px] text-muted-foreground">Nenhuma troca registrada por aqui.</p>;
  }
  return (
    <ul className="space-y-2">
      {itens.map((h) => (
        <li key={h.id} className="text-[12px]">
          <p>
            <span className="font-medium">{dataHoraBr(h.changedAt)}</span>
            {" · "}
            {nome(h.changedBy)} trocou {ROTULO_CAMPO[h.field] ?? h.field} de {nome(h.fromUser)} para{" "}
            {h.toUser ? nome(h.toUser) : "sem usuário no Compass"}
          </p>
          {h.motivo ? <p className="text-muted-foreground">{h.motivo}</p> : null}
        </li>
      ))}
    </ul>
  );
}

type AlvoEmLote = {
  entidade: EntidadeResponsavel;
  ids: string[];
  campo: string;
  rotulo: string;
};

/** Transferir vários papéis de uma vez (quem sai da empresa, por exemplo). */
export function TransferirTudoDialog({
  aberto,
  onOpenChange,
  pessoas,
  alvos,
  pending,
  onConfirm,
}: {
  aberto: boolean;
  onOpenChange: (v: boolean) => void;
  pessoas: PessoaOpcao[];
  alvos: AlvoEmLote[];
  pending: boolean;
  onConfirm: (v: { destino: string; motivo: string; escolhidos: AlvoEmLote[] }) => void;
}) {
  const [destino, setDestino] = useState("");
  const [motivo, setMotivo] = useState("");
  const [marcados, setMarcados] = useState<Record<string, boolean>>({});
  const chave = (a: AlvoEmLote) => `${a.entidade}:${a.campo}`;
  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Transferir carteira</DialogTitle>
          <DialogDescription>
            O nome original do RD continua visível e não é alterado. A releitura não desfaz a troca.
          </DialogDescription>
        </DialogHeader>
        <label className="block text-[13px]">
          Novo responsável
          <select
            value={destino}
            onChange={(e) => setDestino(e.target.value)}
            className={`${selectCls} mt-1`}
          >
            <option value="">Escolher pessoa…</option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </label>
        <div className="space-y-1.5">
          {alvos.map((a) => (
            <label key={chave(a)} className="flex items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                checked={marcados[chave(a)] !== false}
                onChange={(e) => setMarcados((m) => ({ ...m, [chave(a)]: e.target.checked }))}
              />
              {a.rotulo} <span className="text-muted-foreground">({a.ids.length})</span>
            </label>
          ))}
        </div>
        <label className="block text-[13px]">
          Motivo (opcional)
          <input
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            className={`${selectCls} mt-1`}
            placeholder="Saiu da empresa"
          />
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={pending || !destino}
            onClick={() =>
              onConfirm({
                destino,
                motivo: motivo.trim(),
                escolhidos: alvos.filter((a) => marcados[chave(a)] !== false && a.ids.length),
              })
            }
          >
            {pending ? "Transferindo…" : "Transferir"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NotaRd() {
  return (
    <p className="text-[12px] leading-relaxed text-muted-foreground">
      Cada contato, negócio e empresa pode ter o responsável trocado direto na linha. O dono
      original que veio do RD fica em “No RD” e não é editado. Para trocar vários de uma vez, use
      Transferir carteira.
    </p>
  );
}
