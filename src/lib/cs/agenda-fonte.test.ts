import { describe, expect, it } from "vitest";
import {
  fonteDaSincronizacao,
  gravarEventoDoIcal,
  ocultarOcupadoNaAgenda,
  ocupadoSolto,
  tituloDeOcupado,
} from "./agenda-fonte";

const solto = {
  name: "Busy",
  event_uri: "google:1:2026-12-01T12:00:00.000Z",
  raw: {},
  client_uid: null,
  contact_id: null,
  company_id: null,
  crm_contact_id: null,
};

describe("fonteDaSincronizacao", () => {
  it("delegação que deu certo é a única fonte", () => {
    expect(fonteDaSincronizacao({ delegacao: "ok", oauth: "ok", temIcal: true })).toEqual({
      fonte: "delegacao",
      reserva: false,
    });
  });

  it("erro da delegação cai para a conta da pessoa e, sem ela, para o iCal", () => {
    expect(fonteDaSincronizacao({ delegacao: "erro", oauth: "ok", temIcal: true })).toEqual({
      fonte: "oauth",
      reserva: true,
    });
    expect(fonteDaSincronizacao({ delegacao: "erro", oauth: "erro", temIcal: true })).toEqual({
      fonte: "ics",
      reserva: true,
    });
    expect(fonteDaSincronizacao({ delegacao: "erro", oauth: "ausente", temIcal: true })).toEqual({
      fonte: "ics",
      reserva: true,
    });
    expect(fonteDaSincronizacao({ delegacao: "erro", oauth: "ausente", temIcal: false })).toEqual({
      fonte: "nenhuma",
      reserva: false,
    });
  });

  it("sem a chave, a conta da pessoa ou o iCal valem direto", () => {
    expect(fonteDaSincronizacao({ delegacao: "nao_tentada", oauth: "ok", temIcal: true })).toEqual({
      fonte: "oauth",
      reserva: false,
    });
    expect(
      fonteDaSincronizacao({ delegacao: "nao_tentada", oauth: "ausente", temIcal: true }),
    ).toEqual({ fonte: "ics", reserva: false });
  });
});

describe("placeholders Busy", () => {
  it("reconhece Busy e Ocupado", () => {
    expect(tituloDeOcupado("Busy")).toBe(true);
    expect(tituloDeOcupado(" ocupado ")).toBe(true);
    expect(tituloDeOcupado("Reunião")).toBe(false);
    expect(tituloDeOcupado(null)).toBe(false);
  });

  it("não grava Busy do iCal quando já existe fonte melhor, nem cobre evento da API", () => {
    const ev = { name: "Busy", event_uri: "a" };
    expect(gravarEventoDoIcal(ev, { temFonteMelhor: true, existenteVeioDaApi: false })).toBe(false);
    expect(gravarEventoDoIcal(ev, { temFonteMelhor: false, existenteVeioDaApi: true })).toBe(false);
    expect(gravarEventoDoIcal(ev, { temFonteMelhor: false, existenteVeioDaApi: false })).toBe(true);
    expect(
      gravarEventoDoIcal(
        { name: "Onboarding", event_uri: "a" },
        { temFonteMelhor: true, existenteVeioDaApi: false },
      ),
    ).toBe(true);
  });

  it("só apaga Busy solto que a fonte nova não trouxe", () => {
    expect(ocupadoSolto(solto, new Set())).toBe(true);
    expect(ocupadoSolto(solto, new Set([solto.event_uri]))).toBe(false);
    expect(ocupadoSolto({ ...solto, client_uid: "c" }, new Set())).toBe(false);
    expect(ocupadoSolto({ ...solto, raw: { fonte: "api" } }, new Set())).toBe(false);
    expect(ocupadoSolto({ ...solto, name: "1:1 com a Ana" }, new Set())).toBe(false);
  });

  it("esconde Busy na agenda só de quem já tem fonte melhor e sem vínculo", () => {
    expect(ocultarOcupadoNaAgenda(solto, true)).toBe(true);
    expect(ocultarOcupadoNaAgenda(solto, false)).toBe(false);
    expect(ocultarOcupadoNaAgenda({ ...solto, company_id: "e" }, true)).toBe(false);
    expect(ocultarOcupadoNaAgenda({ ...solto, raw: { fonte: "api" } }, true)).toBe(false);
  });
});
