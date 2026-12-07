import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  new URL("../../../supabase/migrations/20261207120000_responsavel_contatos_e_historico.sql", import.meta.url),
  "utf8",
);

describe("migração de responsável", () => {
  it("só acrescenta: sem apagar tabela, coluna ou dado", () => {
    // O UPDATE dentro de trocar_responsavel roda quando alguém troca o dono,
    // não na migração. A checagem olha o que o arquivo aplica ao subir.
    const ddl = sql.slice(0, sql.indexOf("FUNCTION public.trocar_responsavel"));
    expect(sql).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(sql).not.toMatch(/\bDROP\s+COLUMN\b/i);
    expect(sql).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(sql).not.toMatch(/\bTRUNCATE\b/i);
    expect(ddl).not.toMatch(/\bUPDATE\s+public\./i);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS owner_user_id/);
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS public\.historico_responsaveis/);
  });

  it("não grava o nome original do RD", () => {
    const corpo = sql.slice(sql.indexOf("FUNCTION public.trocar_responsavel"));
    expect(corpo).not.toMatch(/owner_original\s*=/);
    expect(corpo).not.toMatch(/sdr_original\s*=/);
    expect(corpo).not.toMatch(/rd_owner\s*=/);
    expect(corpo).toMatch(/jsonb_build_object\(_campo, 'manual'\)/);
  });
});
