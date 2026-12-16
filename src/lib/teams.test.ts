import { describe, expect, it } from "vitest";
import { canOpenPath } from "./teams";

const executivo = { teams: [] as string[], roles: ["executivo"], canAccessAll: false };
const semNada = { teams: [] as string[], roles: [] as string[], canAccessAll: false };

describe("canOpenPath", () => {
  it("executivo fora do CS abre a própria caixa de e-mail", () => {
    expect(canOpenPath("/cs-emails", executivo)).toBe(true);
  });

  it("executivo fora do CS não abre as telas do CS", () => {
    expect(canOpenPath("/cs-kanban", executivo)).toBe(false);
    expect(canOpenPath("/cs-tickets", executivo)).toBe(false);
    expect(canOpenPath("/cs-agenda", executivo)).toBe(false);
    expect(canOpenPath("/faturamento", executivo)).toBe(false);
  });

  it("executivo mantém a agenda comercial e o WhatsApp", () => {
    expect(canOpenPath("/comercial-agenda", executivo)).toBe(true);
    expect(canOpenPath("/whatsapp", executivo)).toBe(true);
  });

  it("quem não tem time nem papel não abre a caixa de e-mail", () => {
    expect(canOpenPath("/cs-emails", semNada)).toBe(false);
  });
});
