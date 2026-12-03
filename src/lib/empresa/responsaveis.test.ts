import { describe, expect, it } from "vitest";
import { completarResponsaveis } from "./responsaveis";

const MARI = "mari";
describe("completarResponsaveis", () => {
  it("empresa nascida do lead herda o SDR e, se consultoria, a dona", () => {
    const r = completarResponsaveis(
      [{ id: "aura", sdr_user_id: null, owner_user_id: null, tipo_lead: "consultoria" }],
      [
        {
          company_id: "aura",
          assigned_to: MARI,
          lead_type: "consultoria",
          updated_at: "2026-12-01",
        },
      ],
      MARI,
    );
    expect(r).toEqual([{ id: "aura", sdr_user_id: MARI, owner_user_id: MARI }]);
  });
  it("nunca troca quem já está preenchido", () => {
    const r = completarResponsaveis(
      [{ id: "x", sdr_user_id: "lis", owner_user_id: "tais", tipo_lead: "consultoria" }],
      [{ company_id: "x", assigned_to: MARI, lead_type: "consultoria", updated_at: "2026-12-01" }],
      MARI,
    );
    expect(r).toEqual([]);
  });
  it("empresa (não consultoria) ganha só o SDR, do lead mais recente", () => {
    const r = completarResponsaveis(
      [{ id: "e", sdr_user_id: null, owner_user_id: null, tipo_lead: "empresa" }],
      [
        { company_id: "e", assigned_to: "lis", lead_type: "empresa", updated_at: "2026-11-01" },
        { company_id: "e", assigned_to: "cami", lead_type: "empresa", updated_at: "2026-12-01" },
        { company_id: "e", assigned_to: null, lead_type: "empresa", updated_at: "2026-12-02" },
      ],
      MARI,
    );
    expect(r).toEqual([{ id: "e", sdr_user_id: "cami" }]);
  });
});
