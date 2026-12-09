-- Condição com vários valores ("a||b||c"): contém/é/começa com valem se bater
-- em QUALQUER um; não contém/não é valem se não bater em NENHUM.
CREATE OR REPLACE FUNCTION public.email_condicao_ok(v text, op text, alvo text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT CASE
    WHEN position('||' in coalesce(alvo, '')) > 0 AND op IN ('contem', 'igual', 'comeca') THEN
      EXISTS (SELECT 1 FROM unnest(string_to_array(alvo, '||')) a
              WHERE trim(a) <> '' AND public.email_condicao_ok(v, op, trim(a)))
    WHEN position('||' in coalesce(alvo, '')) > 0 AND op IN ('nao_contem', 'diferente') THEN
      NOT EXISTS (SELECT 1 FROM unnest(string_to_array(alvo, '||')) a
                  WHERE trim(a) <> '' AND NOT public.email_condicao_ok(v, op, trim(a)))
    ELSE coalesce(CASE op
      WHEN 'vazio' THEN coalesce(trim(v), '') = ''
      WHEN 'preenchido' THEN coalesce(trim(v), '') <> ''
      WHEN 'contem' THEN v ILIKE '%' || alvo || '%'
      WHEN 'nao_contem' THEN coalesce(v, '') NOT ILIKE '%' || alvo || '%'
      WHEN 'igual' THEN lower(trim(v)) = lower(trim(alvo))
      WHEN 'diferente' THEN coalesce(lower(trim(v)), '') <> lower(trim(alvo))
      WHEN 'comeca' THEN v ILIKE alvo || '%'
      WHEN 'maior_igual' THEN trim(v) ~ '^-?[0-9]+([.,][0-9]+)?$' AND trim(alvo) ~ '^-?[0-9]+([.,][0-9]+)?$'
        AND replace(trim(v), ',', '.')::numeric >= replace(trim(alvo), ',', '.')::numeric
      WHEN 'menor_igual' THEN trim(v) ~ '^-?[0-9]+([.,][0-9]+)?$' AND trim(alvo) ~ '^-?[0-9]+([.,][0-9]+)?$'
        AND replace(trim(v), ',', '.')::numeric <= replace(trim(alvo), ',', '.')::numeric
    END, false)
  END
$function$;