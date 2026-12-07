import { describe, expect, it } from "vitest";
import {
  diaEmSaoPaulo,
  diasUteisEntre,
  ehDiaUtil,
  feriadosDoAno,
  feriadosNacionais,
  pascoa,
  somarDiasUteis,
} from "./dias-uteis";

describe("dias úteis", () => {
  it("pula sábado e domingo", () => {
    expect(ehDiaUtil("2026-12-04")).toBe(true);
    expect(ehDiaUtil("2026-12-05")).toBe(false);
    expect(ehDiaUtil("2026-12-06")).toBe(false);
    expect(somarDiasUteis("2026-12-04", 1)).toBe("2026-12-07");
    expect(somarDiasUteis("2026-12-04", 3)).toBe("2026-12-09");
    expect(diasUteisEntre("2026-12-04", "2026-12-07")).toBe(1);
    expect(diasUteisEntre("2026-12-04", "2026-12-06")).toBe(0);
  });

  it("pula 20/11 e 25/12 quando caem no meio", () => {
    expect(ehDiaUtil("2026-11-20")).toBe(false);
    expect(somarDiasUteis("2026-11-19", 1)).toBe("2026-11-23");
    expect(diasUteisEntre("2026-11-19", "2026-11-23")).toBe(1);
    expect(diasUteisEntre("2026-11-19", "2026-11-20")).toBe(0);

    expect(ehDiaUtil("2026-12-25")).toBe(false);
    expect(somarDiasUteis("2026-12-24", 1)).toBe("2026-12-28");
    expect(diasUteisEntre("2026-12-22", "2026-12-30")).toBe(5);
    expect(diasUteisEntre("2026-12-22", "2026-12-29")).toBe(4);
  });

  it("calcula a Páscoa e os móveis de 2026 e 2027", () => {
    expect(pascoa(2026)).toBe("2026-04-05");
    expect(pascoa(2027)).toBe("2027-03-28");

    const y2026 = feriadosDoAno(2026).map((f) => f.data);
    expect(y2026).toEqual(
      expect.arrayContaining(["2026-02-16", "2026-02-17", "2026-04-03", "2026-06-04"]),
    );
    const y2027 = feriadosDoAno(2027).map((f) => f.data);
    expect(y2027).toEqual(
      expect.arrayContaining(["2027-02-08", "2027-02-09", "2027-03-26", "2027-05-27"]),
    );

    const semFacultativo = feriadosDoAno(2026, false).map((f) => f.data);
    expect(semFacultativo).toContain("2026-04-03");
    expect(semFacultativo).not.toContain("2026-02-16");
    expect(semFacultativo).not.toContain("2026-02-17");
    expect(semFacultativo).not.toContain("2026-06-04");
  });

  it("vira o dia em America/Sao_Paulo, não em UTC", () => {
    expect(diaEmSaoPaulo(new Date("2026-12-07T02:00:00Z"))).toBe("2026-12-06");
    expect(diaEmSaoPaulo(new Date("2026-12-07T03:00:00Z"))).toBe("2026-12-07");
  });

  it("a lista de 2026 e 2027 é a mesma que a agenda já usava", () => {
    expect(feriadosNacionais(2026, 2027).map((f) => `${f.data} ${f.nome}`)).toEqual([
      "2026-01-01 Confraternização Universal",
      "2026-02-16 Carnaval",
      "2026-02-17 Carnaval",
      "2026-04-03 Sexta-feira Santa",
      "2026-04-21 Tiradentes",
      "2026-05-01 Dia do Trabalho",
      "2026-06-04 Corpus Christi",
      "2026-09-07 Independência",
      "2026-10-12 Nossa Senhora Aparecida",
      "2026-11-02 Finados",
      "2026-11-15 Proclamação da República",
      "2026-11-20 Consciência Negra",
      "2026-12-25 Natal",
      "2027-01-01 Confraternização Universal",
      "2027-02-08 Carnaval",
      "2027-02-09 Carnaval",
      "2027-03-26 Sexta-feira Santa",
      "2027-04-21 Tiradentes",
      "2027-05-01 Dia do Trabalho",
      "2027-05-27 Corpus Christi",
      "2027-09-07 Independência",
      "2027-10-12 Nossa Senhora Aparecida",
      "2027-11-02 Finados",
      "2027-11-15 Proclamação da República",
      "2027-11-20 Consciência Negra",
      "2027-12-25 Natal",
    ]);
  });
});
