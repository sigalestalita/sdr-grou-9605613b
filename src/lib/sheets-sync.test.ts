import { describe, expect, it } from "vitest";
import { rowToLead } from "./sheets-sync.server";

const ABA_2027 = 2;
const linha = (leadId: string) => [
  "2026-12-28T10:06:49.000Z",
  "Empresas",
  "Ana",
  "Teste",
  "5547999990000",
  "ana@exemplo.com.br",
  "Empresa Exemplo",
  "Gerente ou coordenador(a)",
  "Contratar e promover com mais acerto",
  "campanha_a",
  "conjunto_a",
  "anuncio_a",
  "111",
  "222",
  "333",
  "444",
  leadId,
];

describe("aba 2027_entrada_empresas", () => {
  it("lê as colunas na ordem da aba", () => {
    const r = rowToLead(linha("2360831521361018"), ABA_2027, 0);
    expect(r).toMatchObject({
      meta_lead_id: "2360831521361018",
      source: "meta_ads",
      payload: {
        name: "Ana Teste",
        email: "ana@exemplo.com.br",
        phone: "+5547999990000",
        company_name: "Empresa Exemplo",
        position: "Gerente ou coordenador(a)",
        company_size: null,
        company_segment: null,
        probable_pain: "Contratar e promover com mais acerto",
        campaign: "campanha_a",
        ad_name: "anuncio_a",
        form_name: "444",
        submitted_at: "2026-12-28T10:06:49.000Z",
        form_payload: { lead_type: "Empresas", sheet_tab: "2027_entrada_empresas" },
      },
    });
  });

  it("não usa Lead_ID arredondado pelo Sheets como chave", () => {
    expect(rowToLead(linha("4.30054E+15"), ABA_2027, 0)?.meta_lead_id).toBe(
      "2027_entrada_empresas:ana@exemplo.com.br",
    );
  });
});
