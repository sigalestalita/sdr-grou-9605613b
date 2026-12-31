import { describe, expect, it } from "vitest";
import {
  executivosDaAgenda,
  executivosDeNegocio,
  filtrarExecutivosDaAgenda,
} from "./executivos-da-agenda";

describe("filtrarExecutivosDaAgenda", () => {
  it("sem lista configurada, vale o papel executivo", () => {
    expect(filtrarExecutivosDaAgenda(["a", "b"], undefined)).toEqual(["a", "b"]);
    expect(filtrarExecutivosDaAgenda(["a", "b"], [])).toEqual(["a", "b"]);
  });

  it("com lista, só quem está nela e tem o papel", () => {
    expect(filtrarExecutivosDaAgenda(["a", "b", "c"], ["c", "a", "x", 3])).toEqual(["c", "a"]);
  });
});

/** Banco de mentira: só o que as duas listas leem. */
function banco(settings: Record<string, unknown>) {
  return {
    from: (tabela: string) => ({
      select: () => ({
        eq: (_coluna: string, valor: string) =>
          tabela === "app_settings"
            ? {
                maybeSingle: async () => ({
                  data: valor in settings ? { value: settings[valor] } : null,
                }),
              }
            : Promise.resolve({ data: ["a", "b", "vende"].map((user_id) => ({ user_id })) }),
      }),
    }),
  };
}

describe("executivo do negócio", () => {
  it("quem vende e não recebe agenda aparece no negócio, não na agenda", async () => {
    const db = banco({
      sdr_agenda_executivos: { ids: ["a", "b"] },
      executivos_de_negocio: { ids: ["a", "b", "vende"] },
    });
    expect(await executivosDeNegocio(db)).toEqual(["a", "b", "vende"]);
    expect(await executivosDaAgenda(db)).toEqual(["a", "b"]);
  });

  it("sem lista própria, vale a da agenda", async () => {
    const db = banco({ sdr_agenda_executivos: { ids: ["a"] } });
    expect(await executivosDeNegocio(db)).toEqual(["a"]);
  });
});
