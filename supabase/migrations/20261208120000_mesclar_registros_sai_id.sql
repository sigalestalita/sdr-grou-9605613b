-- mesclar_registros falhava em toda mescla com "column reference sai_id is ambiguous":
-- o UPDATE em registros_mesclados (que tem coluna sai_id) usa a variável sai_id do laço.
-- Diz ao PL/pgSQL para preferir a variável nesses conflitos, sem reescrever a função.
DO $$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('public.mesclar_registros(text,uuid,uuid[])'::regprocedure);
  IF position('#variable_conflict' in d) = 0 THEN
    d := regexp_replace(d, 'AS \$function\$', E'AS $function$\n#variable_conflict use_variable', '');
    EXECUTE d;
  END IF;
END $$;
