import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { editarDadosDoContato } from "@/lib/negocio-contatos.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type ContatoEditavel = {
  id: string;
  nome: string | null;
  cargo: string | null;
  email: string | null;
  telefone: string | null;
  linkedin_url?: string | null;
};

const CAMPOS = [
  ["nome", "Nome"],
  ["cargo", "Cargo"],
  ["email", "E-mail"],
  ["telefone", "Telefone / WhatsApp"],
  ["linkedin", "LinkedIn (linkedin.com/in/…)"],
] as const;

/** Corrige os dados de um contato (vale em todo o Compass). */
export function EditarContatoDialog({
  contato,
  onClose,
  onSalvo,
  salvarCom,
}: {
  contato: ContatoEditavel;
  onClose: () => void;
  onSalvo: () => void;
  /** Outra forma de salvar (ex.: contato da ficha do cliente). Padrão: o contato do CRM. */
  salvarCom?: (v: {
    nome: string;
    cargo: string;
    email: string;
    telefone: string;
  }) => Promise<unknown>;
}) {
  const fn = useServerFn(editarDadosDoContato);
  const comLinkedin = !salvarCom && contato.linkedin_url !== undefined;
  const [v, setV] = useState({
    nome: contato.nome ?? "",
    cargo: contato.cargo ?? "",
    email: contato.email ?? "",
    telefone: contato.telefone ?? "",
    linkedin: contato.linkedin_url ?? "",
  });
  const salvar = useMutation({
    mutationFn: async () => {
      const { linkedin, ...basico } = v;
      if (salvarCom) return salvarCom(basico);
      // Sem LinkedIn na tela, o campo não vai: o servidor mantém o que está gravado.
      return fn({
        data: { contactId: contato.id, ...basico, ...(comLinkedin ? { linkedin } : {}) },
      });
    },
    onSuccess: () => {
      toast.success("Contato atualizado");
      onSalvo();
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Editar contato</DialogTitle>
          <DialogDescription>
            Muda o contato em todo o Compass (empresa e negócios). O e-mail e o telefone antigos
            ficam guardados no contato.
          </DialogDescription>
        </DialogHeader>
        <form
          id="editar-contato"
          className="space-y-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            salvar.mutate();
          }}
        >
          {CAMPOS.filter(([k]) => k !== "linkedin" || comLinkedin).map(([k, rotulo]) => (
            <div key={k} className="space-y-1">
              <Label className="text-[11px]">{rotulo}</Label>
              <Input
                value={v[k]}
                autoFocus={k === "nome"}
                onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))}
              />
            </div>
          ))}
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="editar-contato" disabled={!v.nome.trim() || salvar.isPending}>
            {salvar.isPending ? "Salvando…" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
