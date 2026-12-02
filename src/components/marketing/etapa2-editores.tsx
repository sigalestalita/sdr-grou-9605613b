import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Send, Trash2 } from "lucide-react";
import { type Peca, type Plano, NutricaoSchema } from "@/lib/marketing/modelo";
import { submitTemplateToMeta } from "@/lib/whatsapp-templates.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { ConteudoDoEmail, PreviaDoEmail } from "@/components/email-marketing/editor-de-email";
import { Campo, SELECT } from "./campos";
const estados: Record<string, string> = {
  draft: "Rascunho",
  pending: "Em análise pela Meta",
  approved: "Aprovado pela Meta",
  rejected: "Recusado pela Meta",
  paused: "Pausado",
  disabled: "Desativado",
};
export function WhatsAppDaPeca({
  peca,
  mudar,
  template,
  gestor,
  dirty,
  referencia,
  argumentos,
  atualizar,
}: {
  peca: Peca;
  mudar: (p: Partial<Peca>) => void;
  template?: { id: string; status: string; rejection_reason: string | null } | undefined;
  gestor: boolean;
  dirty: boolean;
  referencia: boolean;
  argumentos: Array<{ id: string; titulo: string; aprovado: boolean; arquivado: boolean }>;
  atualizar: () => Promise<void>;
}) {
  const enviar = useServerFn(submitTemplateToMeta);
  const acao = useMutation({
    mutationFn: async () => {
      if (!template) throw new Error("Publique o rascunho primeiro.");
      return enviar({ data: { id: template.id } });
    },
    onSuccess: async () => {
      await atualizar();
      toast.success("Modelo enviado para aprovação da Meta.");
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="space-y-4">
      {template && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-y py-3">
          <span className="text-sm">
            Modelo · {estados[template.status] ?? template.status}
            {referencia ? " · Referência existente" : ""}
          </span>
          {gestor && (
            <Button
              variant="outline"
              disabled={dirty || acao.isPending || !["draft", "rejected"].includes(template.status)}
              onClick={() => acao.mutate()}
            >
              <Send className="mr-2 h-4 w-4" />
              Enviar para aprovação da Meta
            </Button>
          )}
          {template.rejection_reason && (
            <p className="w-full text-sm text-destructive">{template.rejection_reason}</p>
          )}
        </div>
      )}
      <fieldset disabled={referencia} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo nome="Cabeçalho">
            <Input
              value={peca.cabecalho}
              maxLength={60}
              onChange={(e) => mudar({ cabecalho: e.target.value })}
            />
          </Campo>
          <Campo nome="Rodapé">
            <Input
              value={peca.rodape}
              maxLength={60}
              onChange={(e) => mudar({ rodape: e.target.value })}
            />
          </Campo>
        </div>
        <Campo nome={`Mensagem · ${[...peca.modelo].length}/600`}>
          <Textarea
            rows={7}
            value={peca.modelo}
            onChange={(e) => mudar({ modelo: e.target.value })}
          />
        </Campo>
        <Campo nome="Categoria">
          <select className={SELECT} value="marketing" disabled>
            <option value="marketing">Marketing</option>
          </select>
        </Campo>
        <h3 className="text-sm font-medium">Botões de resposta</h3>
        <div className="space-y-2">
          {peca.botoes.map((b, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                aria-label={`Texto do botão ${i + 1}`}
                value={b.text}
                maxLength={25}
                onChange={(e) =>
                  mudar({
                    botoes: peca.botoes.map((x, j) =>
                      j === i ? { ...x, text: e.target.value } : x,
                    ),
                  })
                }
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label="Remover botão"
                title="Remover botão"
                onClick={() => mudar({ botoes: peca.botoes.filter((_, j) => j !== i) })}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
        <Button
          variant="outline"
          disabled={peca.botoes.length >= 10}
          onClick={() =>
            mudar({
              botoes: [
                ...peca.botoes,
                {
                  type: "QUICK_REPLY",
                  text: peca.botoes.length ? "Quero saber mais" : "Agora não",
                },
              ],
            })
          }
        >
          <Plus className="mr-2 h-4 w-4" />
          Adicionar botão
        </Button>
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            Argumentos que sustentam a mensagem · {peca.fontes.length}
          </summary>
          <div className="mt-3 space-y-2">
            {argumentos
              .filter((a) => a.aprovado && !a.arquivado)
              .map((a) => (
                <label className="flex items-center gap-2 text-sm" key={a.id}>
                  <Checkbox
                    checked={peca.fontes.includes(a.id)}
                    onCheckedChange={(v) =>
                      mudar({
                        fontes:
                          v === true
                            ? [...new Set([...peca.fontes, a.id])]
                            : peca.fontes.filter((id) => id !== a.id),
                      })
                    }
                  />
                  {a.titulo}
                </label>
              ))}
          </div>
        </details>
      </fieldset>
    </div>
  );
}
export function TarefaDaPeca({
  peca,
  mudar,
  pecas,
  pessoas,
}: {
  peca: Peca;
  mudar: (p: Partial<Peca>) => void;
  pecas: Peca[];
  pessoas: Array<{ id: string; nome: string }>;
}) {
  return (
    <div className="space-y-4">
      <Campo nome="Título da tarefa">
        <Input
          value={peca.titulo}
          onChange={(e) => mudar({ titulo: e.target.value })}
          maxLength={180}
        />
      </Campo>
      <Campo nome="Instrução">
        <Textarea
          value={peca.instrucao}
          onChange={(e) => mudar({ instrucao: e.target.value })}
          rows={4}
          maxLength={1500}
        />
      </Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo nome="Para">
          <select
            className={SELECT}
            value={peca.para}
            onChange={(e) => mudar({ para: e.target.value })}
          >
            <option value="cs_responsavel">CS responsável pela empresa</option>
            <option value="comercial_responsavel">Comercial responsável pela empresa</option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </Campo>
        <Campo nome="Gatilho">
          <select
            className={SELECT}
            value={peca.gatilho}
            onChange={(e) =>
              mudar({
                gatilho:
                  e.target.value === "abriu_2x"
                    ? "abriu_2x"
                    : e.target.value === "clicou"
                      ? "clicou"
                      : "respondeu_whatsapp_quero",
                referencia: null,
              })
            }
          >
            <option value="clicou">Clicou no e-mail</option>
            <option value="abriu_2x">Abriu o e-mail 2 vezes</option>
            <option value="respondeu_whatsapp_quero">Respondeu Quero no WhatsApp</option>
          </select>
        </Campo>
      </div>
      <Campo nome="Peça de referência">
        <select
          className={SELECT}
          value={peca.referencia ?? ""}
          onChange={(e) => mudar({ referencia: e.target.value || null })}
        >
          <option value="">Selecionar peça</option>
          {pecas
            .filter(
              (p) =>
                p.canal === (peca.gatilho === "respondeu_whatsapp_quero" ? "whatsapp" : "email"),
            )
            .map((p) => (
              <option key={p.chave} value={p.chave}>
                {p.chave} · {p.assunto || p.objetivo_da_peca}
              </option>
            ))}
        </select>
      </Campo>
      {peca.gatilho === "respondeu_whatsapp_quero" && (
        <p className="text-sm text-muted-foreground">
          Pendente · gatilho de interesse no WhatsApp ainda indisponível.
        </p>
      )}
    </div>
  );
}
export function NutricaoDoPlano({
  plano,
  mudar,
  editavel,
}: {
  plano: Plano;
  mudar: (p: Partial<Plano>) => void;
  editavel: boolean;
}) {
  const [selecionado, setSelecionado] = useState(0);
  const n = plano.nutricao;
  const e = n?.emails[selecionado];
  const novoEmail = (i: number) => ({
    chave: `N${i}`,
    dias: 3,
    assunto: "",
    preheader: "",
    corpo: "",
    formato: "texto",
    imagem_topo: null,
  });
  return (
    <fieldset disabled={!editavel} className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Nutrição</h2>
        {n ? (
          <Button variant="ghost" onClick={() => mudar({ nutricao: null })}>
            <Trash2 className="mr-2 h-4 w-4" />
            Remover sequência
          </Button>
        ) : (
          <Button
            variant="outline"
            onClick={() =>
              mudar({
                nutricao: NutricaoSchema.parse({
                  principal: plano.regua.find((p) => p.canal === "email")?.chave ?? "E1",
                  dias: 3,
                  emails: [novoEmail(1), novoEmail(2)],
                }),
              })
            }
          >
            <Plus className="mr-2 h-4 w-4" />
            Adicionar sequência
          </Button>
        )}
      </div>
      {n && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo nome="E-mail principal">
              <select
                className={SELECT}
                value={n.principal}
                onChange={(ev) => mudar({ nutricao: { ...n, principal: ev.target.value } })}
              >
                {plano.regua
                  .filter((p) => p.canal === "email")
                  .map((p) => (
                    <option key={p.chave} value={p.chave}>
                      {p.chave} · {p.assunto}
                    </option>
                  ))}
              </select>
            </Campo>
            <Campo nome="Dias após o clique">
              <Input
                type="number"
                min={1}
                max={180}
                value={n.dias}
                onChange={(ev) => mudar({ nutricao: { ...n, dias: Number(ev.target.value) } })}
              />
            </Campo>
          </div>
          <div className="flex flex-wrap gap-2">
            {n.emails.map((email, i) => (
              <Button
                variant={i === selecionado ? "secondary" : "ghost"}
                key={i}
                onClick={() => setSelecionado(i)}
              >
                {email.chave}
              </Button>
            ))}
            {n.emails.length < 3 && (
              <Button
                variant="outline"
                onClick={() =>
                  mudar({
                    nutricao: NutricaoSchema.parse({ ...n, emails: [...n.emails, novoEmail(3)] }),
                  })
                }
              >
                <Plus className="mr-2 h-4 w-4" />
                E-mail
              </Button>
            )}
          </div>
          {e && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo nome="Chave">
                  <Input
                    value={e.chave}
                    onChange={(ev) =>
                      mudar({
                        nutricao: {
                          ...n,
                          emails: n.emails.map((x, i) =>
                            i === selecionado ? { ...x, chave: ev.target.value } : x,
                          ),
                        },
                      })
                    }
                  />
                </Campo>
                {selecionado > 0 && (
                  <Campo nome="Dias desde o e-mail anterior">
                    <Input
                      type="number"
                      min={1}
                      max={180}
                      value={e.dias}
                      onChange={(ev) =>
                        mudar({
                          nutricao: {
                            ...n,
                            emails: n.emails.map((x, i) =>
                              i === selecionado ? { ...x, dias: Number(ev.target.value) } : x,
                            ),
                          },
                        })
                      }
                    />
                  </Campo>
                )}
              </div>
              <ConteudoDoEmail
                valor={e}
                onChange={(patch) =>
                  mudar({
                    nutricao: {
                      ...n,
                      emails: n.emails.map((x, i) =>
                        i === selecionado
                          ? { ...x, ...patch, preheader: patch.preheader ?? x.preheader }
                          : x,
                      ),
                    },
                  })
                }
              />
              <PreviaDoEmail
                email={{
                  ...e,
                  remetente_nome: plano.remetente_nome,
                  remetente_email: plano.remetente_email,
                }}
              />
              {n.emails.length > 2 && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    mudar({
                      nutricao: { ...n, emails: n.emails.filter((_, i) => i !== selecionado) },
                    });
                    setSelecionado(0);
                  }}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Remover e-mail
                </Button>
              )}
            </>
          )}
        </>
      )}
    </fieldset>
  );
}
