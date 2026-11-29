import { describe, expect, it } from "vitest";
import { lerConteudo } from "./meta-cloud-provider.server";

const base = { id: "wamid.X", from: "5551999", timestamp: "1795800000" };
const ler = (m: Record<string, unknown>) => lerConteudo({ ...base, ...m } as never);

describe("lerConteudo: tipos além de texto e mídia", () => {
  it("figurinha vira imagem", () => {
    const r = ler({ type: "sticker", sticker: { id: "46", mime_type: "image/webp" } });
    expect(r.type).toBe("image");
    expect(r.mediaId).toBe("46");
    expect(r.extra).toEqual({ figurinha: true });
  });
  it("reação vira ação no balão original", () => {
    const r = ler({ type: "reaction", reaction: { message_id: "wamid.A", emoji: "👍" } });
    expect(r.acao).toEqual({ tipo: "reacao", alvo: "wamid.A", emoji: "👍" });
  });
  it("tirar a reação vem com emoji vazio", () => {
    const r = ler({ type: "reaction", reaction: { message_id: "wamid.A", emoji: "" } });
    expect(r.acao).toEqual({ tipo: "reacao", alvo: "wamid.A", emoji: "" });
  });
  it("contato compartilhado vira texto legível e guarda os dados", () => {
    const r = ler({
      type: "contacts",
      contacts: [
        {
          name: { formatted_name: "Amanda Souza" },
          phones: [{ phone: "+55 51 99999-0000", wa_id: "5551999990000" }],
          org: { company: "Suzano" },
        },
      ],
    });
    expect(r.body).toBe("👤 Amanda Souza · Suzano · +55 51 99999-0000");
    expect((r.extra as { contatos: unknown[] }).contatos).toHaveLength(1);
  });
  it("localização vira texto com link do mapa", () => {
    const r = ler({ type: "location", location: { latitude: -30, longitude: -51, name: "Grou" } });
    expect(r.body).toContain("📍 Localização");
    expect(r.body).toContain("https://www.google.com/maps?q=-30,-51");
  });
  it("edição troca o texto do original", () => {
    const r = ler({
      type: "edit",
      edit: { original_message_id: "wamid.B", message: { text: { body: "texto novo" } } },
    });
    expect(r.acao).toEqual({ tipo: "edicao", alvo: "wamid.B", novoTexto: "texto novo" });
  });
  it("apagar para todos marca o original", () => {
    const r = ler({ type: "revoke", revoke: { original_message_id: "wamid.C" } });
    expect(r.acao).toEqual({ tipo: "apagada", alvo: "wamid.C" });
  });
  it("resposta de botão vira o texto do botão", () => {
    expect(ler({ type: "button", button: { text: "Quero saber mais" } }).body).toBe(
      "Quero saber mais",
    );
    expect(ler({ type: "interactive", interactive: { button_reply: { title: "Sim" } } }).body).toBe(
      "Sim",
    );
  });
  it("mídia do histórico e tipos que a Meta não repassa têm texto claro", () => {
    expect(ler({ type: "media_placeholder" }).body).toContain("Mídia do histórico");
    expect(ler({ type: "unsupported" }).body).toContain("não repassa");
  });
  it("tipo desconhecido guarda o corpo cru", () => {
    const r = ler({ type: "poll_vote", poll: { x: 1 } });
    expect(r.body).toBe("[poll_vote]");
    expect(r.extra).toHaveProperty("bruto");
  });
});
