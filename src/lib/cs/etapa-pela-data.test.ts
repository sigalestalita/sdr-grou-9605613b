import { describe, expect, it } from "vitest";
import {
  etapaPelaData,
  inicioDaEtapa,
  inicioDaLicenca,
  itemForaDoCs,
  soComprouForaDoCs,
} from "./etapa-pela-data";

describe("inicioDaLicenca", () => {
  it("a sinaleira vem primeiro: vencimento dos créditos menos 12 meses", () => {
    expect(
      inicioDaLicenca({
        expCreditos: "2027-11-05",
        ultimaVenda: "2026-12-01",
        inicioContrato: "2020-01-01",
      }),
    ).toEqual({ inicio: "2026-11-05", fonte: "sinaleira" });
  });

  it("2100 na planilha é sem prazo: cai para a última venda", () => {
    expect(
      inicioDaLicenca({ expCreditos: "2100-01-01", ultimaVenda: "2026-09-18T15:00:00Z" }),
    ).toEqual({ inicio: "2026-09-18", fonte: "venda" });
  });

  it("sem sinaleira e sem venda, vale a data da ficha (renovação antes do início)", () => {
    expect(inicioDaLicenca({ renovacao: "2027-03-10", inicioContrato: "2019-05-01" })).toEqual({
      inicio: "2026-03-10",
      fonte: "ficha",
    });
    expect(inicioDaLicenca({ inicioContrato: "2026-10-01" })).toEqual({
      inicio: "2026-10-01",
      fonte: "ficha",
    });
  });

  it("sem nenhuma data, não inventa", () => {
    expect(inicioDaLicenca({})).toBeNull();
    expect(inicioDaLicenca({ expCreditos: "", ultimaVenda: null })).toBeNull();
  });
});

describe("etapaPelaData", () => {
  const hoje = "2026-12-16";
  it("até 60 dias é onboarding, até 304 é ativação, depois é renovação", () => {
    expect(etapaPelaData("2026-12-01", hoje)).toBe("onboarding");
    expect(etapaPelaData("2026-10-17", hoje)).toBe("onboarding"); // 60 dias
    expect(etapaPelaData("2026-10-16", hoje)).toBe("ativacao"); // 61 dias
    expect(etapaPelaData("2026-02-16", hoje)).toBe("ativacao"); // 303 dias
    expect(etapaPelaData("2026-02-14", hoje)).toBe("renovacao"); // 305 dias
    expect(etapaPelaData("2023-06-09", hoje)).toBe("renovacao");
  });

  it("sem data não vira onboarding", () => {
    expect(etapaPelaData(null, hoje)).toBe("sem_data");
    expect(etapaPelaData("", hoje)).toBe("sem_data");
  });
});

describe("quem só comprou DG, QR ou capacitação/certificação", () => {
  it("reconhece os itens do catálogo", () => {
    for (const nome of [
      "DG CRÉDITOS (1 A 1.000)",
      "DG AVULSO",
      "CRÉDITO QR",
      "QR CRÉDITOS (11 A 50)",
      "CAPACITAÇÃO PDA - ONLINE",
      "CAPACITAÇÃO DG - GROU ACADEMY",
      "WS CERTIFICAÇÃO PDA IN COMPANY - ATÉ 10 PESSOAS",
      "Certificação PDA",
    ])
      expect(itemForaDoCs(nome)).toBe(true);
    for (const nome of [
      "Licença PDA 15",
      "PDA AVULSO",
      "LICENÇA PRATA (15 créditos)",
      "Pacote Adic. 10 PDA - Licença Prata (15)",
      "DEVOLUTIVA FB 360 1H30",
    ])
      expect(itemForaDoCs(nome)).toBe(false);
  });

  it("fica fora só quando toda venda é desses itens", () => {
    expect(soComprouForaDoCs([["DG CRÉDITOS (1 A 1.000)"], ["CAPACITAÇÃO PDA - ONLINE"]])).toBe(
      true,
    );
    // Comprou licença em alguma venda: é cliente do CS.
    expect(soComprouForaDoCs([["DG AVULSO"], ["Licença PDA 15", "CAPACITAÇÃO PDA - 9H"]])).toBe(
      false,
    );
  });

  it("sem venda, ou venda sem item registrado, continua no quadro", () => {
    expect(soComprouForaDoCs([])).toBe(false);
    expect(soComprouForaDoCs([["DG AVULSO"], []])).toBe(false);
  });
});

describe("inicioDaEtapa", () => {
  it("dá o dia em que a etapa começou pela régua", () => {
    expect(inicioDaEtapa("2026-01-01", "onboarding")).toBe("2026-01-01");
    expect(inicioDaEtapa("2026-01-01", "ativacao")).toBe("2026-03-03");
    expect(inicioDaEtapa("2026-01-01", "renovacao")).toBe("2026-11-02");
  });

  it("bate com a virada da etapa", () => {
    expect(etapaPelaData("2026-01-01", "2026-03-02")).toBe("onboarding");
    expect(etapaPelaData("2026-01-01", "2026-03-03")).toBe("ativacao");
    expect(etapaPelaData("2026-01-01", "2026-11-01")).toBe("ativacao");
    expect(etapaPelaData("2026-01-01", "2026-11-02")).toBe("renovacao");
  });

  it("sem data não tem dia de entrada", () => {
    expect(inicioDaEtapa(null, "sem_data")).toBeNull();
    expect(inicioDaEtapa("2026-01-01", "sem_data")).toBeNull();
  });
});
