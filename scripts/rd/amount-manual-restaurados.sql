-- Negócios abertos ou perdidos cujo valor no Compass não é o valor único
-- do RD. São os 215 restaurados do backup depois da carga do amount_unique.
-- Somente leitura.

SELECT
  d.status,
  COALESCE(d.provenance->>'amount', '(sem marca)') AS marca,
  count(*) AS n
FROM deals d
JOIN rd_deals r ON r.rd_id = d.rd_deal_id
WHERE d.status IN ('open', 'lost')
  AND d.amount IS DISTINCT FROM COALESCE(NULLIF(r.raw->>'amount_unique', '')::numeric, 0)
GROUP BY 1, 2
ORDER BY 1, 2;

-- Lista, para conferir os ids.
SELECT
  d.id,
  d.nome,
  d.status,
  d.amount::numeric AS valor_compass,
  COALESCE(NULLIF(r.raw->>'amount_unique', '')::numeric, 0) AS valor_unico,
  d.provenance->>'amount' AS marca
FROM deals d
JOIN rd_deals r ON r.rd_id = d.rd_deal_id
WHERE d.status IN ('open', 'lost')
  AND d.amount IS DISTINCT FROM COALESCE(NULLIF(r.raw->>'amount_unique', '')::numeric, 0)
ORDER BY d.status, d.nome;

-- NÃO EXECUTAR. Marca esses negócios como amount manual para a releitura
-- não trocar o valor de novo. Só depois do backup.
-- UPDATE deals d
-- SET provenance = jsonb_set(
--   COALESCE(d.provenance, '{}'::jsonb),
--   '{amount}',
--   '"manual"',
--   true
-- )
-- FROM rd_deals r
-- WHERE r.rd_id = d.rd_deal_id
--   AND d.status IN ('open', 'lost')
--   AND d.amount IS DISTINCT FROM COALESCE(NULLIF(r.raw->>'amount_unique', '')::numeric, 0);
