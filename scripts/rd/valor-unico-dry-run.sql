-- Somente leitura. Mostra o que muda se o Compass passar a gravar o valor
-- único do RD (amount_unique), inclusive zero, no lugar do total, da
-- recorrência, do ADM ou do [backup] Valor.
--
-- Não altera nada. Rode no banco de produção só como SELECT.

-- 1) Negócios já no Compass cujo amount difere do valor único.
SELECT
  d.id,
  d.rd_deal_id,
  d.nome,
  d.status,
  d.amount::numeric AS valor_compass,
  COALESCE(NULLIF(r.raw->>'amount_unique', '')::numeric, 0) AS valor_unico,
  (d.amount::numeric - COALESCE(NULLIF(r.raw->>'amount_unique', '')::numeric, 0)) AS delta,
  d.provenance->>'amount' AS marca_do_valor,
  d.arquivado_em IS NOT NULL AS arquivado,
  (COALESCE(d.ordem_compra_em, d.closed_at) AT TIME ZONE 'America/Sao_Paulo')::date AS dia_ganho,
  d.rd_pipeline
FROM deals d
JOIN rd_deals r ON r.rd_id = d.rd_deal_id
WHERE d.absorvido_por IS NULL
  AND d.amount IS DISTINCT FROM COALESCE(NULLIF(r.raw->>'amount_unique', '')::numeric, 0)
ORDER BY
  (COALESCE(d.ordem_compra_em, d.closed_at) AT TIME ZONE 'America/Sao_Paulo')::date NULLS LAST,
  abs(d.amount::numeric - COALESCE(NULLIF(r.raw->>'amount_unique', '')::numeric, 0)) DESC;

-- 2) Ganho do funil Alianças que ainda não é negócio no Compass.
SELECT r.rd_id, r.name, r.status, r.amount AS espelho,
       NULLIF(r.raw->>'amount_unique', '')::numeric AS valor_unico,
       (r.raw->>'closed_at') AS fechado_em
FROM rd_deals r
WHERE r.pipeline ILIKE '%alian%'
  AND r.status = 'won'
  AND COALESCE(NULLIF(r.raw->>'amount_unique', '')::numeric, 0) <> 0
  AND NOT EXISTS (SELECT 1 FROM deals d WHERE d.rd_deal_id = r.rd_id AND d.absorvido_por IS NULL);
