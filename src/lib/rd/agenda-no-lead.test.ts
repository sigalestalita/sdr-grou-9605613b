import { describe, expect, it } from "vitest";
import { patchDoLead } from "./agenda-no-lead.server";

const agenda = {
  id: "d1",
  company_id: "c1",
  contact_id: "ct1",
  sdr_user_id: "lis",
  executivo_user_id: null,
  owner_user_id: "maicon",
  reuniao_em: "2026-12-08T18:00:00Z",
  agendado_em: null,
  created_at: "2026-12-07T17:16:40Z",
};

describe("agenda do RD no lead da SDR", () => {
  it("lead vazio: liga, executivo, reunião, marcação do RD e Agendado", () => {
    const r = patchDoLead(agenda, {
      id: "l1",
      deal_id: null,
      executivo_id: null,
      meeting_at: null,
      meeting_booked_at: null,
      stage_slug: "qualificacao",
    });
    expect(r.campos).toEqual({
      deal_id: "d1",
      executivo_id: "maicon",
      meeting_at: "2026-12-08T18:00:00Z",
    });
    expect(r.marcadaEm).toBe("2026-12-07T17:16:40Z");
    expect(r.irParaAgendado).toBe(true);
  });
  it("não passa por cima do que já está no lead nem tira de Desqualificado", () => {
    const r = patchDoLead(agenda, {
      id: "l1",
      deal_id: "d1",
      executivo_id: "outro",
      meeting_at: "2026-12-10T13:00:00Z",
      meeting_booked_at: "2026-12-05T10:00:00Z",
      stage_slug: "desqualificado",
    });
    expect(r.campos).toEqual({});
    expect(r.marcadaEm).toBeNull();
    expect(r.irParaAgendado).toBe(false);
  });
});
