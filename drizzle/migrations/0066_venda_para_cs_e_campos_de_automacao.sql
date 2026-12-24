CREATE OR REPLACE FUNCTION public.venda_para_cs(_deal uuid)
RETURNS text LANGUAGE sql STABLE SET search_path TO 'public' AS $fn$
  SELECT CASE WHEN coalesce(p.slug, '') !~ '^(up-sell|cross-sell)|recompra'
    AND coalesce(trim(d.tipo_venda), '') <> ''
    AND lower(d.tipo_venda) !~ '^(up.?sell|cross|recompra)'
    AND EXISTS (
      SELECT 1 FROM (
        SELECT i.nome AS n FROM deal_products i WHERE i.deal_id = d.id
        UNION ALL
        SELECT regexp_replace(trim(s), '^\d+\s*[×x]\s*', '') FROM unnest(string_to_array(d.produtos_texto, ', ')) s
         WHERE NOT EXISTS (SELECT 1 FROM deal_products i WHERE i.deal_id = d.id)
      ) x
      WHERE lower(translate(trim(x.n), 'çÇéÉ', 'cCeE')) ~ '^(licenca|promo partner|partner |plano bronze|diamante|safira|esmeralda|(dg|qr) creditos?|creditos? (dg|qr))'
    ) THEN 'sim' ELSE 'nao' END
  FROM deals d LEFT JOIN pipelines p ON p.id = d.pipeline_id WHERE d.id = _deal
$fn$;

DO $do$
DECLARE def text := pg_get_functiondef('public.automacao_expr(text,text)'::regprocedure); novo text;
BEGIN
  novo := replace(def, $a$      WHEN 'produtos_texto' THEN expr := 't.produtos_texto'; tipo := 'texto';$a$,
    $a$      WHEN 'produtos_texto' THEN expr := 't.produtos_texto'; tipo := 'texto';
      WHEN 'venda_para_cs' THEN expr := 'public.venda_para_cs(t.id)'; tipo := 'lista';$a$);
  novo := replace(novo, $a$    WHEN 'empresa.cidade' THEN$a$,
    $a$    WHEN 'empresa.tipo_lead' THEN expr := format('(SELECT x.tipo_lead::text FROM companies x WHERE x.id = %s)', emp); tipo := 'lista';
    WHEN 'empresa.cidade' THEN$a$);
  IF novo NOT LIKE '%venda_para_cs%' OR novo NOT LIKE '%empresa.tipo_lead%' THEN RAISE EXCEPTION 'automacao_expr mudou'; END IF;
  EXECUTE novo;
END $do$;