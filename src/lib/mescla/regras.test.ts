import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CAMPOS_CONTATO,
  CAMPOS_EMPRESA,
  CAMPOS_NEGOCIO,
  destinoDoRd,
  empresaPodeEntrarNaMescla,
  linhasDaPrevia,
  paiDepoisDaMescla,
  planoDoRd,
  podeMesclarRegistro,
  reapontarRelacoes,
  textoDaMescla,
  unificarRegistros,
  unirListas,
  valorVazio,
  type Campo,
} from "./regras";

const PRINCIPAL = "11111111-1111-4111-8111-111111111111";
const SECUNDARIO = "22222222-2222-4222-8222-222222222222";
const OUTRO = "33333333-3333-4333-8333-333333333333";
const MAE = "44444444-4444-4444-8444-444444444444";

const CAMPOS: Campo[] = [
  { nome: "nome", rotulo: "Nome", tipo: "texto" },
  { nome: "email", rotulo: "E-mail", tipo: "texto" },
  { nome: "cargo", rotulo: "Cargo", tipo: "texto" },
  { nome: "amount", rotulo: "Valor", tipo: "dinheiro" },
  { nome: "parcelas", rotulo: "Parcelas", tipo: "numero" },
  { nome: "vezes_congelado", rotulo: "Vezes congelado", tipo: "zero_vazio" },
  { nome: "company_id", rotulo: "Empresa", tipo: "id" },
  { nome: "analista_pda", rotulo: "Analista PDA", tipo: "ou" },
  { nome: "iss_categoria_especial", rotulo: "ISS", tipo: "booleano" },
  { nome: "emails", rotulo: "E-mails", tipo: "lista" },
  { nome: "parent_company_id", rotulo: "Empresa-mãe", tipo: "id" },
  { nome: "congelado_ate", rotulo: "Congelado até", tipo: "data", grupo: "congelado", lider: true },
  { nome: "congelado_motivo", rotulo: "Motivo", tipo: "texto", grupo: "congelado" },
];

describe("unificação de campos", () => {
  it("o que está preenchido no principal prevalece", () => {
    const { resultado, preenchidos } = unificarRegistros(
      { email: "a@grou.com", cargo: "Diretora", amount: 1500 },
      [{ campos: { email: "b@grou.com", cargo: "Analista", amount: 90 } }],
      CAMPOS,
    );
    expect(resultado.email).toBe("a@grou.com");
    expect(resultado.cargo).toBe("Diretora");
    expect(resultado.amount).toBe(1500);
    expect(preenchidos).not.toContain("email");
    expect(preenchidos).not.toContain("amount");
  });

  it("campo vazio do principal recebe o do secundário", () => {
    const { resultado, preenchidos } = unificarRegistros(
      { email: "  ", cargo: null, company_id: null },
      [{ id: SECUNDARIO, campos: { email: "b@grou.com", cargo: "Analista", company_id: OUTRO } }],
      CAMPOS,
    );
    expect(resultado.email).toBe("b@grou.com");
    expect(resultado.cargo).toBe("Analista");
    expect(resultado.company_id).toBe(OUTRO);
    expect(preenchidos).toEqual(expect.arrayContaining(["email", "cargo", "company_id"]));
  });

  it("espaço em branco conta como vazio e zero de dinheiro também", () => {
    expect(valorVazio("   ", "texto")).toBe(true);
    expect(valorVazio(0, "dinheiro")).toBe(true);
    expect(valorVazio(0, "numero")).toBe(false);
    expect(valorVazio(null, "numero")).toBe(true);
    const { resultado } = unificarRegistros(
      { amount: 0, parcelas: 0, vezes_congelado: 0 },
      [{ campos: { amount: 3200, parcelas: 4, vezes_congelado: 2 } }],
      CAMPOS,
    );
    expect(resultado.amount).toBe(3200);
    expect(resultado.parcelas).toBe(0);
    expect(resultado.vezes_congelado).toBe(2);
  });

  it("o segundo secundário só preenche o que ainda ficou vazio", () => {
    const { resultado } = unificarRegistros(
      { email: null, cargo: null },
      [
        { campos: { email: "primeiro@grou.com", cargo: "" } },
        { campos: { email: "segundo@grou.com", cargo: "RH" } },
      ],
      CAMPOS,
    );
    expect(resultado.email).toBe("primeiro@grou.com");
    expect(resultado.cargo).toBe("RH");
  });

  it("lista junta os dois, sem repetir, com a grafia do principal", () => {
    expect(unirListas(["Ana@Grou.com", ""], ["ana@grou.com", "bia@grou.com"])).toEqual([
      "Ana@Grou.com",
      "bia@grou.com",
    ]);
    const { resultado, preenchidos } = unificarRegistros(
      { emails: ["Ana@Grou.com"] },
      [{ campos: { emails: ["ana@grou.com", "bia@grou.com"] } }],
      CAMPOS,
    );
    expect(resultado.emails).toEqual(["Ana@Grou.com", "bia@grou.com"]);
    expect(preenchidos).toContain("emails");
  });

  it("analista PDA liga se qualquer lado tiver; falso explícito de ISS não é vazio", () => {
    const { resultado } = unificarRegistros(
      { analista_pda: false, iss_categoria_especial: false },
      [{ campos: { analista_pda: true, iss_categoria_especial: true } }],
      CAMPOS,
    );
    expect(resultado.analista_pda).toBe(true);
    expect(resultado.iss_categoria_especial).toBe(false);
  });

  it("ISS vazio herda o valor do secundário", () => {
    const { resultado } = unificarRegistros(
      { iss_categoria_especial: null },
      [{ campos: { iss_categoria_especial: true } }],
      CAMPOS,
    );
    expect(resultado.iss_categoria_especial).toBe(true);
  });

  it("grupo de congelamento só entra inteiro, e só se o principal não tiver data", () => {
    const cheio = unificarRegistros(
      { congelado_ate: "2026-12-01", congelado_motivo: "esperando" },
      [{ campos: { congelado_ate: "2027-01-01", congelado_motivo: "outro" } }],
      CAMPOS,
    );
    expect(cheio.resultado.congelado_ate).toBe("2026-12-01");
    expect(cheio.resultado.congelado_motivo).toBe("esperando");

    const vazio = unificarRegistros(
      { congelado_ate: null, congelado_motivo: null },
      [{ campos: { congelado_ate: "2027-01-01", congelado_motivo: "férias" } }],
      CAMPOS,
    );
    expect(vazio.resultado.congelado_ate).toBe("2027-01-01");
    expect(vazio.resultado.congelado_motivo).toBe("férias");
    expect(vazio.preenchidos).toEqual(
      expect.arrayContaining(["congelado_ate", "congelado_motivo"]),
    );
  });

  it("empresa-mãe do principal vence, e não aponta para o registro que sai", () => {
    expect(paiDepoisDaMescla(MAE, OUTRO, PRINCIPAL, SECUNDARIO)).toBe(MAE);
    expect(paiDepoisDaMescla(null, MAE, PRINCIPAL, SECUNDARIO)).toBe(MAE);
    expect(paiDepoisDaMescla(SECUNDARIO, MAE, PRINCIPAL, SECUNDARIO)).toBe(MAE);
    expect(paiDepoisDaMescla(SECUNDARIO, PRINCIPAL, PRINCIPAL, SECUNDARIO)).toBeNull();
    expect(paiDepoisDaMescla(PRINCIPAL, MAE, PRINCIPAL, SECUNDARIO)).toBe(MAE);

    const { resultado } = unificarRegistros(
      { parent_company_id: SECUNDARIO },
      [{ id: SECUNDARIO, campos: { parent_company_id: MAE } }],
      CAMPOS,
      PRINCIPAL,
    );
    expect(resultado.parent_company_id).toBe(MAE);
  });

  it("a prévia mostra o que muda e o que fica", () => {
    const principal = { email: "a@grou.com", cargo: null };
    const secundario = { email: "b@grou.com", cargo: "Analista" };
    const { resultado } = unificarRegistros(principal, [{ campos: secundario }], CAMPOS);
    const linhas = linhasDaPrevia(principal, [secundario], resultado, CAMPOS);
    const email = linhas.find((l) => l.campo === "email");
    const cargo = linhas.find((l) => l.campo === "cargo");
    expect(email).toMatchObject({
      principal: "a@grou.com",
      secundarios: ["b@grou.com"],
      resultado: "a@grou.com",
      mudou: false,
    });
    expect(cargo).toMatchObject({
      principal: "—",
      resultado: "Analista",
      mudou: true,
    });
  });
});

describe("reapontamento", () => {
  it("move o que aponta para o secundário e deixa o resto quieto", () => {
    const r = reapontarRelacoes(
      [
        { tabela: "deal_products", id: "p1", apontaPara: SECUNDARIO, chave: "" },
        { tabela: "deal_products", id: "p2", apontaPara: PRINCIPAL, chave: "" },
        { tabela: "propostas", id: "pr", apontaPara: OUTRO, chave: "" },
      ],
      PRINCIPAL,
      SECUNDARIO,
    );
    expect(r.movidas).toBe(1);
    expect(r.descartadas).toBe(0);
    expect(r.porTabela).toEqual({ deal_products: 1 });
    expect(r.linhas.map((l) => [l.id, l.apontaPara])).toEqual([
      ["p1", PRINCIPAL],
      ["p2", PRINCIPAL],
      ["pr", OUTRO],
    ]);
  });

  it("não duplica vínculo que o principal já tem", () => {
    const r = reapontarRelacoes(
      [
        { tabela: "company_contacts", id: "a", apontaPara: PRINCIPAL, chave: "contato-1" },
        { tabela: "company_contacts", id: "b", apontaPara: SECUNDARIO, chave: "contato-1" },
        { tabela: "company_contacts", id: "c", apontaPara: SECUNDARIO, chave: "contato-2" },
      ],
      PRINCIPAL,
      SECUNDARIO,
    );
    expect(r.movidas).toBe(1);
    expect(r.descartadas).toBe(1);
    expect(r.linhas.map((l) => l.id)).toEqual(["a", "c"]);
    expect(r.linhas.find((l) => l.id === "c")?.apontaPara).toBe(PRINCIPAL);
  });

  it("duas linhas do secundário com a mesma chave: só a primeira chega", () => {
    const r = reapontarRelacoes(
      [
        { tabela: "deal_contacts", id: "1", apontaPara: SECUNDARIO, chave: "negocio-9" },
        { tabela: "deal_contacts", id: "2", apontaPara: SECUNDARIO, chave: "negocio-9" },
      ],
      PRINCIPAL,
      SECUNDARIO,
    );
    expect(r.movidas).toBe(1);
    expect(r.descartadas).toBe(1);
    expect(r.linhas).toEqual([
      { tabela: "deal_contacts", id: "1", apontaPara: PRINCIPAL, chave: "negocio-9" },
    ]);
  });

  it("itens de linha sem chave única vão todos, mesmo repetidos", () => {
    const r = reapontarRelacoes(
      [
        { tabela: "deal_products", id: "1", apontaPara: SECUNDARIO, chave: "" },
        { tabela: "deal_products", id: "2", apontaPara: SECUNDARIO, chave: "" },
        { tabela: "deal_activities", id: "3", apontaPara: SECUNDARIO, chave: "" },
      ],
      PRINCIPAL,
      SECUNDARIO,
    );
    expect(r.movidas).toBe(3);
    expect(r.descartadas).toBe(0);
    expect(r.linhas.every((l) => l.apontaPara === PRINCIPAL)).toBe(true);
  });
});

describe("RD e permissão", () => {
  it("id do RD: principal vence; se só o secundário tem, o principal herda; se os dois diferem, o do secundário vira apelido", () => {
    expect(planoDoRd(null, null)).toEqual({ rdNoPrincipal: null, alias: null });
    expect(planoDoRd("aaa", null)).toEqual({ rdNoPrincipal: "aaa", alias: null });
    expect(planoDoRd(null, "bbb")).toEqual({ rdNoPrincipal: "bbb", alias: null });
    expect(planoDoRd("aaa", "aaa")).toEqual({ rdNoPrincipal: "aaa", alias: null });
    expect(planoDoRd("aaa", "bbb")).toEqual({ rdNoPrincipal: "aaa", alias: "bbb" });
    expect(planoDoRd("  ", "bbb")).toEqual({ rdNoPrincipal: "bbb", alias: null });
  });

  it("sincronização atualiza o vivo, não recria apelido e não mexe no arquivado", () => {
    const porRd = new Map([
      ["vivo", { id: PRINCIPAL, absorvidoPor: null }],
      ["arquivado", { id: SECUNDARIO, absorvidoPor: PRINCIPAL }],
    ]);
    const alias = new Map([["apelido", PRINCIPAL]]);
    expect(destinoDoRd({ rdId: "vivo", porRd, alias })).toEqual({
      acao: "atualizar",
      id: PRINCIPAL,
    });
    expect(destinoDoRd({ rdId: "arquivado", porRd, alias })).toEqual({
      acao: "ignorar",
      ficaId: PRINCIPAL,
    });
    expect(destinoDoRd({ rdId: "apelido", porRd, alias })).toEqual({
      acao: "ignorar",
      ficaId: PRINCIPAL,
    });
    expect(destinoDoRd({ rdId: "novo", porRd, alias })).toEqual({ acao: "criar" });
  });

  it("registro vivo ganha do apelido, para não desviar o id que o principal já usa", () => {
    const porRd = new Map([["aaa", { id: PRINCIPAL, absorvidoPor: null }]]);
    const alias = new Map([["aaa", SECUNDARIO]]);
    expect(destinoDoRd({ rdId: "aaa", porRd, alias })).toEqual({
      acao: "atualizar",
      id: PRINCIPAL,
    });
  });

  it("quem mescla é gestão, super admin ou administrativo", () => {
    expect(podeMesclarRegistro({ papeis: ["gestao"], times: [] })).toBe(true);
    expect(podeMesclarRegistro({ papeis: ["super_admin"], times: [] })).toBe(true);
    expect(podeMesclarRegistro({ papeis: [], times: ["administrativo"] })).toBe(true);
    expect(podeMesclarRegistro({ papeis: ["executivo"], times: ["comercial"] })).toBe(false);
    expect(podeMesclarRegistro({ papeis: [], times: ["cs"] })).toBe(false);
  });

  it("consultoria não entra na mescla de empresas", () => {
    expect(empresaPodeEntrarNaMescla("empresa")).toBe(true);
    expect(empresaPodeEntrarNaMescla(null)).toBe(true);
    expect(empresaPodeEntrarNaMescla("consultoria")).toBe(false);
  });
});

describe("histórico", () => {
  const base = {
    quem: "Talita Sigales",
    quandoTexto: "06/12/2026 às 19:01",
    entidade: "contato" as const,
    principal: { id: PRINCIPAL, nome: "Maria Souza" },
    secundario: { id: SECUNDARIO, nome: "Maria" },
  };

  it("no principal diz quem mesclou, quando e quais registros", () => {
    const texto = textoDaMescla({ ...base, lado: "principal" });
    expect(texto).toContain("Talita Sigales");
    expect(texto).toContain("06/12/2026 às 19:01");
    expect(texto).toContain("Maria Souza");
    expect(texto).toContain("Maria");
    expect(texto).toContain(PRINCIPAL);
    expect(texto).toContain(SECUNDARIO);
    expect(texto).toContain("O registro que ficou");
    expect(texto).toContain("O registro arquivado");
  });

  it("no secundário diz que foi arquivado e em qual registro", () => {
    const texto = textoDaMescla({ ...base, lado: "secundario" });
    expect(texto).toContain("Este registro foi arquivado");
    expect(texto).toContain("Talita Sigales");
    expect(texto).toContain("Maria Souza");
    expect(texto).toContain(PRINCIPAL);
    expect(texto).toContain("06/12/2026 às 19:01");
  });
});

describe("a migration usa as mesmas regras", () => {
  const sql = readFileSync(
    resolve("supabase/migrations/20261206120000_mesclar_registros.sql"),
    "utf8",
  );

  it("cada campo da unificação aparece no SQL", () => {
    for (const campo of [...CAMPOS_EMPRESA, ...CAMPOS_CONTATO, ...CAMPOS_NEGOCIO]) {
      expect(sql, campo.nome).toContain(campo.nome);
    }
  });

  it("arquiva, reaponte e guarda o apelido do RD", () => {
    expect(sql).toContain("absorvido_por");
    expect(sql).toContain("arquivado_em");
    expect(sql).toContain("registros_mesclados");
    expect(sql).toContain("sai_rd_id");
    expect(sql).toContain("empresas_mescladas");
    expect(sql).toContain("Este registro foi arquivado porque");
    expect(sql).toContain("O registro que ficou é");
    expect(sql).toContain("consultoria");
    expect(sql).toContain("pode_mesclar_registros");
  });
});
