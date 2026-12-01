import { describe, expect, it } from "vitest";
import {
  classificarEvento,
  descricaoEmTexto,
  erroDoGoogle,
  eventoDaApi,
  TITULO_PARTICULAR,
} from "./evento-da-agenda";

const reuniao = {
  id: "abc_20261202T130000Z",
  iCalUID: "abc@google.com",
  status: "confirmed",
  summary: "Onboarding PDA · Cobra",
  description: "Pauta:<br>1. Acessos<br>2. Analistas &amp; relatórios",
  location: "Sala 2",
  hangoutLink: "https://meet.google.com/xyz",
  htmlLink: "https://www.google.com/calendar/event?eid=1",
  start: { dateTime: "2026-12-02T10:00:00-03:00" },
  end: { dateTime: "2026-12-02T11:00:00-03:00" },
  organizer: { email: "Isac@grougp.com.br", displayName: "Isac" },
  attendees: [
    { email: "isac@grougp.com.br", self: true, responseStatus: "accepted" },
    { email: "Juliana@Cobra.com.br", displayName: "Juliana", responseStatus: "needsAction" },
    { email: "sala2@resource.calendar.google.com", resource: true },
  ],
};

describe("eventoDaApi", () => {
  it("evento profissional traz título, descrição, organizador, convidados, Meet e id original", () => {
    const e = eventoDaApi(reuniao)!;
    expect(e.event_uri).toBe("google:abc@google.com:2026-12-02T13:00:00.000Z");
    expect(e.name).toBe("Onboarding PDA · Cobra");
    expect(e.description).toBe("Pauta:\n1. Acessos\n2. Analistas & relatórios");
    expect(e.organizer_email).toBe("isac@grougp.com.br");
    expect(e.meeting_url).toBe("https://meet.google.com/xyz");
    expect(e.attendees.map((a) => a.email)).toEqual(["isac@grougp.com.br", "juliana@cobra.com.br"]);
    expect(e.privado).toBe(false);
    expect(e.raw.google_id).toBe("abc_20261202T130000Z");
    expect(e.status).toBe("active");
  });

  it("particular/confidencial vira só horário ocupado, sem detalhes", () => {
    for (const visibility of ["private", "confidential"]) {
      const e = eventoDaApi({ ...reuniao, visibility })!;
      expect(e.privado).toBe(true);
      expect(e.name).toBe(TITULO_PARTICULAR);
      expect(e.description).toBeNull();
      expect(e.attendees).toEqual([]);
      expect(e.meeting_url).toBeNull();
      expect(e.location).toBeNull();
      expect(e.start_time).toBe("2026-12-02T13:00:00.000Z");
    }
    expect(classificarEvento({ id: "1", eventType: "outOfOffice" })).toBe("particular");
  });

  it("ignora local de trabalho, aniversário e convite recusado pela pessoa", () => {
    expect(eventoDaApi({ ...reuniao, eventType: "workingLocation" })).toBeNull();
    expect(eventoDaApi({ ...reuniao, eventType: "birthday" })).toBeNull();
    expect(
      eventoDaApi({
        ...reuniao,
        attendees: [{ email: "isac@grougp.com.br", self: true, responseStatus: "declined" }],
      }),
    ).toBeNull();
  });

  it("cancelado e recorrente mantêm o identificador do .ics", () => {
    const e = eventoDaApi({
      ...reuniao,
      status: "cancelled",
      recurringEventId: "abc",
      originalStartTime: { dateTime: "2026-12-01T10:00:00-03:00" },
    })!;
    expect(e.status).toBe("canceled");
    expect(e.event_uri).toBe("google:abc@google.com:2026-12-01T13:00:00.000Z");
  });
});

describe("descricaoEmTexto", () => {
  it("vazio vira null", () => {
    expect(descricaoEmTexto("<p></p>")).toBeNull();
    expect(descricaoEmTexto(undefined)).toBeNull();
  });
});

describe("erroDoGoogle", () => {
  it("explica as recusas comuns", () => {
    expect(
      erroDoGoogle("token", 401, { error: "unauthorized_client" }, "a@grougp.com.br"),
    ).toContain("Delegação em todo o domínio");
    expect(erroDoGoogle("token", 400, { error: "invalid_grant" }, "a@grougp.com.br")).toContain(
      "a@grougp.com.br",
    );
    expect(
      erroDoGoogle(
        "agenda",
        403,
        {
          error: {
            message: "Google Calendar API has not been used in project 1",
            errors: [{ reason: "accessNotConfigured" }],
          },
        },
        "a@grougp.com.br",
      ),
    ).toContain("desativada");
    expect(
      erroDoGoogle(
        "agenda",
        403,
        { error: { message: "Forbidden", errors: [{ reason: "forbidden" }] } },
        "a@x",
      ),
    ).toContain("403 forbidden");
  });
});
