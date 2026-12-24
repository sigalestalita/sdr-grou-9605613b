DO $patch$
DECLARE f text; n text;
BEGIN
  -- 1) Dono da carteira: avisa quando falta o porte e leva o novo dono para a ficha do CS.
  f := pg_get_functiondef('public.carteira_definir_dono(uuid,text)'::regprocedure);
  n := replace(f, 'motivo text; vendedor uuid;', 'motivo text; vendedor uuid; sem_porte text;');
  IF n = f THEN RAISE EXCEPTION 'trecho 1 não encontrado'; END IF; f := n;
  n := replace(f, $a$escolhido := vendedor; motivo := 'quem vendeu';$a$, $b$escolhido := vendedor; motivo := 'quem vendeu';
      -- Empresa sem porte: a regra que olha o porte não tem como bater. Avisa para conferir.
      IF nullif(trim(c.porte), '') IS NULL THEN
        SELECT coalesce(nullif(x.r->>'nome', ''), 'sem nome') INTO sem_porte
          FROM jsonb_array_elements(coalesce(ct->'regras', '[]'::jsonb)) WITH ORDINALITY AS x(r, i)
         WHERE coalesce((x.r->>'ativa')::boolean, true)
           AND EXISTS (SELECT 1 FROM jsonb_array_elements(x.r->'condicoes') k WHERE k->>'campo' = 'empresa.porte')
           AND EXISTS (SELECT 1 FROM public.automacao_filtrar('negocio',
                 (SELECT coalesce(jsonb_agg(k), '[]'::jsonb) FROM jsonb_array_elements(x.r->'condicoes') k WHERE k->>'campo' <> 'empresa.porte'),
                 ARRAY[d.id::text]))
         ORDER BY x.i LIMIT 1;
        IF sem_porte IS NOT NULL THEN
          motivo := 'quem vendeu; empresa sem porte: preencha e confira o dono pela regra ' || sem_porte;
        END IF;
      END IF;$b$);
  IF n = f THEN RAISE EXCEPTION 'trecho 2 não encontrado'; END IF; f := n;
  n := replace(f, 'AND mesclado_em IS NULL AND comercial_responsavel_id IS NULL;', $b$AND mesclado_em IS NULL
       AND (comercial_responsavel_id IS NULL
            OR (motivo LIKE 'regra:%' AND comercial_responsavel_id = coalesce(d.executivo_user_id, d.owner_user_id)));$b$);
  IF n = f THEN RAISE EXCEPTION 'trecho 3 não encontrado'; END IF; f := n;
  n := replace(f, $a$left('Conta na sua carteira: ' || c.nome, 200)$a$, $b$left(CASE WHEN sem_porte IS NULL THEN 'Conta na sua carteira: ' ELSE 'Preencha o porte: ' END || c.nome, 200)$b$);
  IF n = f THEN RAISE EXCEPTION 'trecho 4 não encontrado'; END IF;
  EXECUTE n;

  -- 2) CS: modo "carteira" = a mesma pessoa que ficou com a carteira comercial
  --    (se a regra tem lista em "rodizio", só vale quando o dono está nela).
  f := pg_get_functiondef('public.cs_enviar_cliente_ganho(uuid,text)'::regprocedure);
  n := replace(f, $a$coalesce(rg->>'modo', '') <> 'nenhum' AND$a$, $b$coalesce(rg->>'modo', '') NOT IN ('nenhum', 'carteira') AND$b$);
  IF n = f THEN RAISE EXCEPTION 'trecho 5 não encontrado'; END IF; f := n;
  n := replace(f, $a$        IF coalesce(jsonb_array_length(rg->'rodizio'), 0) > 0 THEN
          rpool$a$, $b$        IF rg->>'modo' = 'carteira' THEN
          SELECT cf.owner_user_id INTO escolhido
            FROM company_funis cf JOIN pipelines p ON p.id = cf.pipeline_id
           WHERE p.slug = 'gestao-carteira-comercial' AND cf.company_id = d.company_id;
          IF escolhido IS NULL OR (coalesce(jsonb_array_length(rg->'rodizio'), 0) > 0 AND NOT (rg->'rodizio') ? escolhido::text) THEN
            escolhido := NULL;
            CONTINUE;
          END IF;
          da_carteira := escolhido;
          motivo := 'regra: ' || coalesce(nullif(rg->>'nome', ''), 'sem nome') || ' (mesma pessoa da carteira)';
        ELSIF coalesce(jsonb_array_length(rg->'rodizio'), 0) > 0 THEN
          rpool$b$);
  IF n = f THEN RAISE EXCEPTION 'trecho 6 não encontrado'; END IF; f := n;
  n := replace(f, 'manter text[]; tipos text[];', 'manter text[]; tipos text[]; da_carteira uuid;');
  IF n = f THEN RAISE EXCEPTION 'trecho 7 não encontrado'; END IF; f := n;
  n := replace(f, 'coalesce(d.executivo_user_id, d.owner_user_id), escolhido,', 'coalesce(da_carteira, d.executivo_user_id, d.owner_user_id), escolhido,');
  IF n = f THEN RAISE EXCEPTION 'trecho 8 não encontrado'; END IF;
  EXECUTE n;
END $patch$;