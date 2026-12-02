import type { ReactNode } from "react";
export const SELECT =
  "h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm";
export function Campo({ nome, children }: { nome: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1.5 text-sm">
      <span className="font-medium">{nome}</span>
      {children}
    </label>
  );
}
export const statusNome: Record<string, string> = {
  rascunho: "Rascunho",
  em_revisao: "Em revisão",
  aprovado_solicitantes: "Aprovado pelos solicitantes",
  aprovado: "Aprovado",
  publicado: "Publicado",
  arquivado: "Arquivado",
};
