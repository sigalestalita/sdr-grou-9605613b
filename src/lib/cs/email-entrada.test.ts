import { describe, expect, it } from "vitest";
import {
  ehEmailDeLista,
  emailEhRuido,
  ehEnderecoInterno,
  htmlVazio,
  lerConvite,
  quandoDoConvite,
  textoDoConvite,
} from "./email-entrada";

const OUTLOOK = [
  "BEGIN:VCALENDAR",
  "METHOD:REQUEST",
  "PRODID:Microsoft Exchange Server 2010",
  "BEGIN:VTIMEZONE",
  "TZID:E. South America Standard Time",
  "BEGIN:STANDARD",
  "DTSTART:16010101T000000",
  "END:STANDARD",
  "END:VTIMEZONE",
  "BEGIN:VEVENT",
  'ORGANIZER;CN="Fernanda Fuhrmeister | Grou":mailto:fernanda@grougp.com.br',
  "ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=Talita Sigales:mailto:talita",
  " .sigales@grougp.com.br",
  "ATTENDEE;PARTSTAT=ACCEPTED;CN=daniel@coragon.com.br:mailto:daniel@coragon.com.br",
  "DESCRIPTION;LANGUAGE=pt-BR:Pauta: números de novembro\\nE próximos passos\\, Lumi",
  "SUMMARY;LANGUAGE=pt-BR:Atualizado: Agenda Sócios Lumi",
  "DTSTART;TZID=E. South America Standard Time:20261202T100000",
  "DTEND;TZID=E. South America Standard Time:20261202T113000",
  "LOCATION;LANGUAGE=pt-BR:Microsoft Teams",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("lerConvite", () => {
  it("lê título, horário de Brasília, local, organizador e participantes (linhas dobradas)", () => {
    const c = lerConvite(OUTLOOK)!;
    expect(c.metodo).toBe("REQUEST");
    expect(c.titulo).toBe("Atualizado: Agenda Sócios Lumi");
    expect(c.inicio).toBe("2026-12-02T10:00:00-03:00");
    expect(c.fim).toBe("2026-12-02T11:30:00-03:00");
    expect(c.local).toBe("Microsoft Teams");
    expect(c.organizador).toBe("Fernanda Fuhrmeister | Grou");
    expect(c.participantes.map((p) => p.email)).toEqual([
      "talita.sigales@grougp.com.br",
      "daniel@coragon.com.br",
    ]);
    expect(c.participantes[1].resposta).toBe("ACCEPTED");
    expect(c.descricao).toBe("Pauta: números de novembro\nE próximos passos, Lumi");
  });

  it("UTC, dia inteiro e cancelamento", () => {
    const utc = lerConvite(
      "BEGIN:VCALENDAR\nMETHOD:CANCEL\nBEGIN:VEVENT\nSUMMARY:X\nDTSTART:20261202T130000Z\nEND:VEVENT\nEND:VCALENDAR",
    )!;
    expect(utc.inicio).toBe("2026-12-02T13:00:00Z");
    expect(utc.metodo).toBe("CANCEL");
    const dia = lerConvite(
      "BEGIN:VEVENT\nSUMMARY:Férias\nDTSTART;VALUE=DATE:20261224\nEND:VEVENT",
    )!;
    expect(dia.diaInteiro).toBe(true);
    expect(quandoDoConvite(dia)).toBe("24/12/2026 (dia inteiro)");
    expect(textoDoConvite(utc)).toContain("Reunião cancelada: X");
  });

  it("sem evento → null", () => {
    expect(lerConvite("")).toBeNull();
    expect(lerConvite("BEGIN:VCALENDAR\nEND:VCALENDAR")).toBeNull();
  });

  it("texto do convite traz quando e respostas", () => {
    const t = textoDoConvite(lerConvite(OUTLOOK)!);
    expect(t).toContain("Quando: ");
    expect(t).toContain("10:00");
    expect(t).toContain("11:30");
    expect(t).toContain("daniel@coragon.com.br (aceitou)");
  });
});

describe("vínculo com cliente", () => {
  it("endereço da Grou é interno", () => {
    expect(ehEnderecoInterno("Fernanda@GrouGP.com.br")).toBe(true);
    expect(ehEnderecoInterno("ana@cliente.com.br")).toBe(false);
    expect(ehEnderecoInterno(null)).toBe(false);
  });
  it("newsletter é e-mail de lista", () => {
    expect(ehEmailDeLista({ listUnsubscribe: "<mailto:x@y>" })).toBe(true);
    expect(ehEmailDeLista({ precedence: "bulk" })).toBe(true);
    expect(ehEmailDeLista({ listUnsubscribe: "", precedence: "" })).toBe(false);
  });
});

describe("emailEhRuido", () => {
  it("resposta automática e caixa desativada são ruído", () => {
    expect(emailEhRuido({ subject: "Resposta automática: Seu presente de Natal" })).toBe(
      "automatico",
    );
    expect(emailEhRuido({ subject: "Automatic reply: Tabela 2026" })).toBe("automatico");
    expect(emailEhRuido({ subject: "[EXTERNAL] Out of Office" })).toBe("automatico");
    expect(emailEhRuido({ subject: "Delivery Status Notification (Delay)" })).toBe("automatico");
  });
  it("remetente de disparo é ruído", () => {
    expect(emailEhRuido({ from: "noreply.autoresponder.br_02@kaefer.com", subject: "x" })).toBe(
      "disparo",
    );
    expect(emailEhRuido({ from: "mailer-daemon@googlemail.com" })).toBe("disparo");
    expect(emailEhRuido({ from: "comunicacao@amchambrasil.com.br" })).toBe("disparo");
  });
  it("divulgação com descadastro é ruído; resposta que cita o descadastro não", () => {
    const html = "<p>Para não receber mais, clique em descadastrar</p>";
    expect(
      emailEhRuido({ from: "atendimento.online@pucrs.br", subject: "Conheça o segredo", html }),
    ).toBe("divulgacao");
    expect(emailEhRuido({ from: "ana@guarida.com.br", subject: "RE: Tabela 2026", html })).toBe(
      null,
    );
  });
  it("conversa normal não é ruído", () => {
    expect(
      emailEhRuido({
        from: "rafael.guerra@3tentos.com.br",
        subject: "Re: Kickoff PDA",
        text: "ok",
      }),
    ).toBe(null);
  });
});

describe("htmlVazio", () => {
  it("só quebra de linha ou tags vazias é vazio", () => {
    expect(htmlVazio("\n")).toBe(true);
    expect(htmlVazio("<div><br></div>&nbsp;")).toBe(true);
    expect(htmlVazio("<p>oi</p>")).toBe(false);
    expect(htmlVazio('<img src="x">')).toBe(false);
  });
});
