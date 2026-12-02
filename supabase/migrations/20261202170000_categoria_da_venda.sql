-- "[C] Categoria da venda" do RD passa a ir para deals.categoria_venda (antes ia para cs_sales.category,
-- que ninguém lia). Necessário para as regras de roteamento que olham "Licença PDA".
-- Também: regra "Não vai para o CS" / "Fica sem dono" (modo 'nenhum') em cs_enviar_cliente_ganho e
-- carteira_definir_dono (ver os arquivos 20261202120000 e 20261202150000, já atualizados).
-- Aplicada pelo painel do banco em 02/12/2026; este arquivo é o registro.

-- Edição manual da categoria no Compass não é sobrescrita pela sincronização do RD.
DO $do$ DECLARE f text; BEGIN
  f := pg_get_functiondef('public.deals_marca_edicao_manual'::regproc);
  IF position('''categoria_venda''' in f) = 0 THEN
    f := replace(f, '''status_reuniao'',''temperatura'',''tipo_venda'',''trilha''',
                    '''status_reuniao'',''temperatura'',''tipo_venda'',''categoria_venda'',''trilha''');
    EXECUTE f;
  END IF;
END $do$;

-- Preenche a categoria dos negócios que vieram do RD (1.363 em 02/12/2026).
WITH c AS (
  SELECT r.rd_id,
         (SELECT string_agg(coalesce(x->>'name', x #>> '{}'), ', ')
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(f->'value') = 'array' THEN f->'value' ELSE '[]'::jsonb END) x) AS cat
    FROM rd_deals r CROSS JOIN LATERAL jsonb_array_elements(r.raw->'deal_custom_fields') f
   WHERE f->'custom_field'->>'label' = '[C] Categoria da venda')
UPDATE deals d SET categoria_venda = c.cat
  FROM c
 WHERE d.rd_deal_id = c.rd_id::text AND c.cat IS NOT NULL AND d.categoria_venda IS NULL;
