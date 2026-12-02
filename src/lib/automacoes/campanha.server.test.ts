import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { campanhaSemRetorno, responsaveisDaEmpresa } from "./campanha.server";
type Resposta = { data: unknown; error: { message: string } | null };
function banco(dados: Record<string, unknown>, erroTabela?: string) {
  const chamadas: Array<{ tabela: string; metodo: string; args: unknown[] }> = [];
  const fake = {
    from(tabela: string) {
      const resultado = (): Resposta => ({
        data: dados[tabela] ?? [],
        error: tabela === erroTabela ? { message: "Falha de leitura" } : null,
      });
      const q = {
        select(...args: unknown[]) {
          chamadas.push({ tabela, metodo: "select", args });
          return q;
        },
        eq(...args: unknown[]) {
          chamadas.push({ tabela, metodo: "eq", args });
          return q;
        },
        in(...args: unknown[]) {
          chamadas.push({ tabela, metodo: "in", args });
          return q;
        },
        is(...args: unknown[]) {
          chamadas.push({ tabela, metodo: "is", args });
          return q;
        },
        or(...args: unknown[]) {
          chamadas.push({ tabela, metodo: "or", args });
          return q;
        },
        gte(...args: unknown[]) {
          chamadas.push({ tabela, metodo: "gte", args });
          return q;
        },
        ilike(...args: unknown[]) {
          chamadas.push({ tabela, metodo: "ilike", args });
          return q;
        },
        limit(...args: unknown[]) {
          chamadas.push({ tabela, metodo: "limit", args });
          return Promise.resolve(resultado());
        },
        single() {
          return Promise.resolve(resultado());
        },
        then<T>(resolve: (r: Resposta) => T) {
          return Promise.resolve(resultado()).then(resolve);
        },
      };
      return q;
    },
  };
  return { db: fake as unknown as SupabaseClient<Database>, chamadas };
}
const desde = "2026-12-03T12:00:00Z";
const estado = { automacao_execucoes: { created_at: desde } };
describe("Nutrição confere os dados antes do envio", () => {
  it("continua sem respostas nem negócio", async () => {
    const { db } = banco(estado);
    expect(await campanhaSemRetorno(db, "exec", "lead", "cliente@exemplo.com", "empresa")).toBe(
      true,
    );
  });
  it("para após resposta de e-mail recebida no Compass", async () => {
    const { db, chamadas } = banco({ ...estado, cs_emails: [{ id: "resposta" }] });
    expect(await campanhaSemRetorno(db, "exec", "lead", "cliente@exemplo.com", "empresa")).toBe(
      false,
    );
    expect(chamadas).toContainEqual({
      tabela: "cs_emails",
      metodo: "gte",
      args: ["received_at", desde],
    });
    expect(chamadas).toContainEqual({
      tabela: "cs_emails",
      metodo: "eq",
      args: ["direction", "inbound"],
    });
  });
  it("para após resposta WhatsApp do contato", async () => {
    const { db, chamadas } = banco({
      ...estado,
      whatsapp_conversations: [{ id: "conversa" }],
      whatsapp_messages: [{ id: "resposta" }],
    });
    expect(await campanhaSemRetorno(db, "exec", "lead", "cliente@exemplo.com", "empresa")).toBe(
      false,
    );
    expect(chamadas).toContainEqual({
      tabela: "whatsapp_messages",
      metodo: "eq",
      args: ["sender_type", "lead"],
    });
    expect(chamadas).toContainEqual({
      tabela: "whatsapp_messages",
      metodo: "gte",
      args: ["created_at", desde],
    });
  });
  it("para por descadastro", async () => {
    const { db } = banco({ ...estado, email_descadastros: [{ id: "saiu" }] });
    expect(await campanhaSemRetorno(db, "exec", "lead", "cliente@exemplo.com", "empresa")).toBe(
      false,
    );
  });
  it("para quando a empresa tem negócio open", async () => {
    const { db } = banco({
      ...estado,
      deals: [{ id: "negocio", status: "open", deal_data_ganho: null }],
    });
    expect(await campanhaSemRetorno(db, "exec", "lead", "cliente@exemplo.com", "empresa")).toBe(
      false,
    );
  });
  it("para após compra nova won", async () => {
    const { db } = banco({
      ...estado,
      deals: [{ id: "negocio", status: "won", deal_data_ganho: "2026-12-04T12:00:00Z" }],
    });
    expect(await campanhaSemRetorno(db, "exec", "lead", "cliente@exemplo.com", "empresa")).toBe(
      false,
    );
  });
  it("erro de leitura impede seguir para enviar", async () => {
    const { db } = banco(estado, "cs_emails");
    await expect(
      campanhaSemRetorno(db, "exec", "lead", "cliente@exemplo.com", "empresa"),
    ).rejects.toThrow("Não foi possível conferir respostas");
  });
});
describe("Responsáveis da empresa, não do SDR", () => {
  it("usa CS e comercial da ficha ativa da empresa", async () => {
    const { db } = banco({
      cs_clients: [
        { client_uid: "ficha", cs_responsavel_id: "cs", comercial_responsavel_id: "comercial" },
      ],
      companies: { owner_user_id: "outro" },
    });
    expect(await responsaveisDaEmpresa(db, "empresa")).toEqual({
      cs: "cs",
      comercial: "comercial",
      clientUid: "ficha",
    });
  });
  it("sem ficha usa dono comercial da empresa", async () => {
    const { db } = banco({ companies: { owner_user_id: "comercial" } });
    expect(await responsaveisDaEmpresa(db, "empresa")).toEqual({
      cs: null,
      comercial: "comercial",
      clientUid: null,
    });
  });
  it("não escolhe CS arbitrário se há duas fichas ativas", async () => {
    const { db } = banco({
      cs_clients: [
        { client_uid: "a", cs_responsavel_id: "a" },
        { client_uid: "b", cs_responsavel_id: "b" },
      ],
      companies: { owner_user_id: "comercial" },
    });
    expect((await responsaveisDaEmpresa(db, "empresa")).cs).toBeNull();
  });
});
