import { describe, expect, it } from "vitest";
import { linkedinValido } from "./negocio-contatos.functions";

describe("linkedinValido", () => {
  it("aceita só linkedin.com e normaliza", () => {
    expect(linkedinValido("linkedin.com/in/fulana/")).toBe("https://linkedin.com/in/fulana");
    expect(linkedinValido("https://br.linkedin.com/in/fulana?x=1")).toBe(
      "https://br.linkedin.com/in/fulana",
    );
    expect(linkedinValido("https://evil.com/linkedin.com")).toBeNull();
    expect(linkedinValido("")).toBeNull();
  });
});
