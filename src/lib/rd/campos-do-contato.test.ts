import { describe, expect, it } from "vitest";
import { customFields } from "./rd-transform.server";

describe("campos customizados do contato do RD", () => {
  it("acha o rótulo pelo código quando o RD manda só custom_field_id", () => {
    const cf = customFields({
      contact_custom_fields: [
        { custom_field_id: "69177c42e84cc40013e695d8", value: "Gerente/Coordenador" },
        { custom_field_id: "69177c919db0fd0013e65d56", value: "Recursos Humanos" },
        { custom_field_id: "69176b9472a3d9002556dc6a", value: "​Suspect" },
        { custom_field_id: "codigo-desconhecido", value: "x" },
      ],
    });
    expect(cf["[Grou] Cargo"]).toBe("Gerente/Coordenador");
    expect(cf["[Grou] Departamento"]).toBe("Recursos Humanos");
    expect(cf["[Grou] Fase do Ciclo de Vida"]).toBe("Suspect");
    expect(Object.keys(cf)).toHaveLength(3);
  });

  it("continua usando o rótulo quando ele vem", () => {
    const cf = customFields({
      deal_custom_fields: [{ custom_field: { label: "[C] Motivo da venda" }, value: "Dor" }],
    });
    expect(cf["[C] Motivo da venda"]).toBe("Dor");
  });
});
