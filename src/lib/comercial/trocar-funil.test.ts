import { describe, expect, it } from "vitest";
import { etapaNoNovoFunil, tipoDeVendaDoFunil } from "./trocar-funil";

const destino = [
  { id: "a", nome: "Selecionados", slug: "selecionados", ordem: 1, kind: "open" },
  { id: "b", nome: "Em tomada de decisão", slug: "tomada-decisao", ordem: 2, kind: "open" },
  { id: "w", nome: "Venda", slug: "venda", ordem: 3, kind: "won" },
  { id: "l", nome: "Perda", slug: "perda", ordem: 4, kind: "lost" },
];

describe("trocar o funil do negócio", () => {
  it("ganho vai para a etapa de venda; perdido, para a de perda", () => {
    expect(etapaNoNovoFunil("won", null, destino)?.id).toBe("w");
    expect(etapaNoNovoFunil("lost", null, destino)?.id).toBe("l");
  });
  it("aberto fica na etapa de mesmo nome, senão na primeira aberta", () => {
    expect(
      etapaNoNovoFunil("open", { nome: "Em tomada de decisao", slug: null }, destino)?.id,
    ).toBe("b");
    expect(etapaNoNovoFunil("open", { nome: "Fazer proposta", slug: null }, destino)?.id).toBe("a");
  });
  it("o tipo de venda acompanha o funil", () => {
    expect(tipoDeVendaDoFunil("UP SELL – Recompra", "novos")).toBe("upsell");
    expect(tipoDeVendaDoFunil("CROSS SELL – Cliente", "novos")).toBe("cross_sell");
    expect(tipoDeVendaDoFunil("Indicação", "novos")).toBe("indicacao");
    expect(tipoDeVendaDoFunil("Novos Negócios", "upsell")).toBe("novos");
    expect(tipoDeVendaDoFunil("Novos Negócios", "novos_consultoria")).toBe("novos_consultoria");
  });
});
