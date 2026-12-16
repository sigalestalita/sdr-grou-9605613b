import { useState } from "react";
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

export type DadosDoLead = {
  name: string | null;
  position: string | null;
  company_name: string | null;
  email: string | null;
  phone: string | null;
};

const CAMPOS: Array<{ chave: keyof DadosDoLead; rotulo: string; tipo?: string }> = [
  { chave: "name", rotulo: "Nome" },
  { chave: "position", rotulo: "Cargo" },
  { chave: "company_name", rotulo: "Empresa" },
  { chave: "email", rotulo: "E-mail", tipo: "email" },
  { chave: "phone", rotulo: "Telefone", tipo: "tel" },
];

/** Só os campos que mudaram (texto aparado); vazio quando nada mudou. */
export function camposAlterados(antes: DadosDoLead, depois: DadosDoLead): Partial<DadosDoLead> {
  const patch: Partial<DadosDoLead> = {};
  for (const { chave } of CAMPOS) {
    const novo = (depois[chave] ?? "").trim();
    if (novo !== (antes[chave] ?? "").trim()) patch[chave] = novo;
  }
  return patch;
}

/**
 * Editar os dados principais do lead sem sair da aba em que a pessoa está
 * (antes só dava pela aba "Qualificação e atendimento"). Abre pela caneta ao
 * lado do nome, no topo da ficha.
 */
export function EditarDadosDoLead({
  lead,
  salvando,
  onSalvar,
  onFechar,
}: {
  lead: DadosDoLead;
  salvando: boolean;
  onSalvar: (patch: Partial<DadosDoLead>) => void;
  onFechar: () => void;
}) {
  const [f, setF] = useState<DadosDoLead>({
    name: lead.name ?? "",
    position: lead.position ?? "",
    company_name: lead.company_name ?? "",
    email: lead.email ?? "",
    phone: lead.phone ?? "",
  });
  const patch = camposAlterados(lead, f);
  const semNome = !(f.name ?? "").trim();
  const mudou = Object.keys(patch).length > 0;

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Editar dados do lead</DialogTitle>
          <DialogDescription>
            Nome, cargo, empresa, e-mail e telefone. O restante continua em “Qualificação e
            atendimento”.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (mudou && !semNome) onSalvar(patch);
          }}
        >
          {CAMPOS.map(({ chave, rotulo, tipo }) => (
            <div key={chave} className="space-y-1">
              <Label htmlFor={`lead-${chave}`} className="text-[11px]">
                {rotulo}
              </Label>
              <Input
                id={`lead-${chave}`}
                type={tipo ?? "text"}
                value={f[chave] ?? ""}
                onChange={(e) => setF((v) => ({ ...v, [chave]: e.target.value }))}
                autoFocus={chave === "name"}
              />
            </div>
          ))}
          {semNome && (
            <p className="text-[11.5px] text-destructive">O nome não pode ficar vazio.</p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onFechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!mudou || semNome || salvando}>
              {salvando ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
