-- Dono da carteira comercial por regra (Configurações CS → Roteamento → "Dono da carteira comercial").
-- Venda ganha → se a conta ainda não tem dono na Gestão da Carteira Comercial, escolhe pelas regras
-- (na ordem; dono fixo ou rodízio) e, se nenhuma bater, pelo padrão (quem vendeu, ou deixa sem dono).
-- Aplicada pelo painel do banco em 02/12/2026; este arquivo é o registro.

CREATE OR REPLACE FUNCTION public.carteira_definir_dono(_deal_id uuid, _origem text DEFAULT 'gatilho')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  cfg jsonb; ct jsonb; d record; c record; v_pipe uuid; v_card record;
  rg jsonb; ri int; rpool uuid[]; rcur int; escolhido uuid; motivo text; vendedor uuid;
BEGIN
  SELECT value INTO cfg FROM cs_settings WHERE key = 'routing' FOR UPDATE;
  ct := coalesce(cfg->'carteira', '{}'::jsonb);
  IF NOT coalesce((ct->>'ativo')::boolean, false) THEN RETURN jsonb_build_object('acao', 'desligado'); END IF;

  SELECT * INTO d FROM deals WHERE id = _deal_id;
  IF d.id IS NULL OR d.status <> 'won' OR d.company_id IS NULL OR coalesce(d.exemplo, false) OR coalesce(d.amount, 0) <= 0 THEN
    RETURN jsonb_build_object('acao', 'ignorado', 'motivo', 'sem empresa, não ganho ou sem valor');
  END IF;
  IF _origem = 'gatilho' AND coalesce(d.closed_at, now()) < now() - interval '30 days' THEN
    RETURN jsonb_build_object('acao', 'ignorado', 'motivo', 'venda antiga');
  END IF;
  SELECT * INTO c FROM companies WHERE id = d.company_id;
  SELECT id INTO v_pipe FROM pipelines WHERE slug = 'gestao-carteira-comercial';
  SELECT * INTO v_card FROM company_funis WHERE company_id = d.company_id AND pipeline_id = v_pipe;

  -- Conta que já tem dono fica com ele (upsell, cross-sell, recompra).
  IF v_card.owner_user_id IS NOT NULL THEN
    RETURN jsonb_build_object('acao', 'mantido', 'dono', v_card.owner_user_id);
  END IF;

  FOR rg, ri IN SELECT x.r, x.i - 1 FROM jsonb_array_elements(coalesce(ct->'regras', '[]'::jsonb)) WITH ORDINALITY AS x(r, i) LOOP
    CONTINUE WHEN coalesce(jsonb_array_length(rg->'condicoes'), 0) = 0 OR coalesce((rg->>'ativa')::boolean, true) = false;
    CONTINUE WHEN coalesce(rg->>'modo', '') <> 'nenhum' AND nullif(rg->>'cs', '') IS NULL AND coalesce(jsonb_array_length(rg->'rodizio'), 0) = 0;
    IF EXISTS (SELECT 1 FROM public.automacao_filtrar('negocio', rg->'condicoes', ARRAY[d.id::text])) THEN
      -- Regra "Fica sem dono": a gestão define (não cai no padrão "quem vendeu").
      IF rg->>'modo' = 'nenhum' THEN
        motivo := 'regra: ' || coalesce(nullif(rg->>'nome', ''), 'sem nome') || ' (sem dono: gestão define)';
        EXIT;
      END IF;
      IF coalesce(jsonb_array_length(rg->'rodizio'), 0) > 0 THEN
        rpool := ARRAY(SELECT u::uuid FROM jsonb_array_elements_text(rg->'rodizio') WITH ORDINALITY AS y(u, k) ORDER BY k);
        rcur := coalesce((rg->>'cursor')::int, 0);
        escolhido := rpool[(rcur % array_length(rpool, 1)) + 1];
        UPDATE cs_settings SET value = jsonb_set(value, ARRAY['carteira','regras', ri::text, 'cursor'], to_jsonb((rcur + 1) % array_length(rpool, 1))), updated_at = now() WHERE key = 'routing';
        motivo := 'regra: ' || coalesce(nullif(rg->>'nome', ''), 'sem nome') || ' (rodízio)';
      ELSE
        escolhido := (rg->>'cs')::uuid; motivo := 'regra: ' || coalesce(nullif(rg->>'nome', ''), 'sem nome');
      END IF;
      EXIT;
    END IF;
  END LOOP;

  IF escolhido IS NULL AND motivo IS NULL AND coalesce(ct->>'padrao', 'vendedor') = 'vendedor' THEN
    vendedor := coalesce(d.executivo_user_id, d.owner_user_id);
    -- SDR não é vendedor (o lead dela vira agenda, não venda): aí a gestão define.
    IF vendedor IS NOT NULL AND NOT (
         EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = vendedor AND ur.role::text = 'sdr')
         AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = vendedor AND ur.role::text IN ('executivo','gestao','super_admin'))) THEN
      escolhido := vendedor; motivo := 'quem vendeu';
    END IF;
  END IF;
  IF escolhido IS NULL THEN
    motivo := coalesce(motivo, 'nenhuma regra bateu: gestão define');
  ELSE
    INSERT INTO company_funis (company_id, pipeline_id, stage_id, owner_user_id)
    SELECT d.company_id, v_pipe, (SELECT id FROM pipeline_stages WHERE pipeline_id = v_pipe AND kind = 'open' ORDER BY ordem LIMIT 1), escolhido
    WHERE v_pipe IS NOT NULL
    ON CONFLICT (company_id, pipeline_id) DO UPDATE SET owner_user_id = coalesce(company_funis.owner_user_id, EXCLUDED.owner_user_id), updated_at = now();
    UPDATE companies SET owner_user_id = escolhido,
           provenance = coalesce(provenance, '{}'::jsonb) || '{"owner_user_id":"manual"}'::jsonb, updated_at = now()
     WHERE id = d.company_id AND (owner_user_id IS NULL OR owner_user_id IN (SELECT ur.user_id FROM user_roles ur WHERE ur.role::text = 'sdr')
       AND owner_user_id NOT IN (SELECT ur.user_id FROM user_roles ur WHERE ur.role::text IN ('executivo','gestao','super_admin')));
    UPDATE cs_clients SET comercial_responsavel_id = escolhido, updated_at = now()
     WHERE company_id = d.company_id AND mesclado_em IS NULL AND comercial_responsavel_id IS NULL;
    INSERT INTO notificacoes (user_id, tipo, titulo, corpo, link, deal_id)
    SELECT DISTINCT u, 'carteira', left('Conta na sua carteira: ' || c.nome, 200),
           left('Venda ganha. Dono da carteira: ' || coalesce((SELECT full_name FROM profiles WHERE id = escolhido), '—') || ' (' || motivo || ').', 2000),
           '/carteira-comercial', d.id
      FROM unnest(array_remove(ARRAY[escolhido] || CASE WHEN coalesce((ct->>'avisar_gestao')::boolean, true) THEN ARRAY(SELECT public.ids_da_gestao()) ELSE '{}'::uuid[] END, NULL)) u
     WHERE EXISTS (SELECT 1 FROM auth.users au WHERE au.id = u);
  END IF;

  INSERT INTO integration_logs (provider, action, status, detail)
  VALUES ('compass', 'carteira_dono', CASE WHEN escolhido IS NULL THEN 'partial' ELSE 'ok' END,
          jsonb_build_object('deal_id', d.id, 'empresa', c.nome, 'dono', escolhido, 'regra', motivo, 'origem', _origem));
  RETURN jsonb_build_object('acao', CASE WHEN escolhido IS NULL THEN 'sem_dono' ELSE 'definido' END, 'dono', escolhido, 'regra', motivo);
END $$;
REVOKE EXECUTE ON FUNCTION public.carteira_definir_dono(uuid, text) FROM PUBLIC, anon, authenticated;

-- O gatilho da venda ganha define primeiro o dono da carteira e depois o CS.
CREATE OR REPLACE FUNCTION public.deals_envia_para_cs()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.status = 'won' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'won') THEN
    BEGIN
      PERFORM public.carteira_definir_dono(NEW.id, 'gatilho');
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO integration_logs (provider, action, status, detail)
      VALUES ('compass', 'carteira_dono', 'error', jsonb_build_object('deal_id', NEW.id, 'erro', SQLERRM));
    END;
    BEGIN
      PERFORM public.cs_enviar_cliente_ganho(NEW.id, 'gatilho');
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO integration_logs (provider, action, status, detail)
      VALUES ('compass', 'cliente_novo_cs', 'error', jsonb_build_object('deal_id', NEW.id, 'erro', SQLERRM));
    END;
  END IF;
  RETURN NULL;
END $$;
