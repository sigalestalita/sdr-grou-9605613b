import { expect, it } from "vitest";
import { esquemaDoPlanoIa } from "./schema-ia";

it("exige todas as propriedades e rejeita propriedades extras em cada objeto do plano", () => {
  let objetos = 0;
  const conferir = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(conferir);
      return;
    }
    if (!value || typeof value !== "object") return;
    const campos = Object.fromEntries(Object.entries(value));
    if (campos["type"] === "object") {
      objetos++;
      expect(campos["additionalProperties"]).toBe(false);
      expect(campos["required"]).toEqual(Object.keys(campos["properties"] as object));
    }
    Object.values(campos).forEach(conferir);
  };
  conferir(esquemaDoPlanoIa());
  expect(objetos).toBeGreaterThan(5);
});

it("omite uri, recusado pela API, mantendo validação de URLs na saída Zod", () => {
  expect(JSON.stringify(esquemaDoPlanoIa())).not.toContain('"format":"uri"');
});
