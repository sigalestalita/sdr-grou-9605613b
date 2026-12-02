-- Cliente novo para o CS: venda ganha (no Compass ou vinda do RD) cria/ativa a ficha do CS
-- e escolhe o CS pela regra de Configurações CS → Roteamento (cs_settings.routing.novo_cliente).
-- Aplicada pelo painel do banco em 02/12/2026; este arquivo é o registro.
-- Também: campo "vendido_por" (coalesce(executivo_user_id, owner_user_id)) em automacao_expr('negocio').

CREATE OR REPLACE FUNCTION public.cs_enviar_cliente_ganho(_deal_id uuid, _origem text DEFAULT 'gatilho')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  cfg jsonb; nc jsonb; d record; c record; f record;
  tv text; consultoria boolean; regra text; pool uuid[]; escolhido uuid; motivo text;
  cursor_ int; rg jsonb; ri int; rpool uuid[]; rcur int; etapa text; uid text; acao text; manter text[]; tipos text[];
BEGIN
  SELECT value INTO cfg FROM cs_settings WHERE key = 'routing' FOR UPDATE;
  nc := coalesce(cfg->'novo_cliente', '{}'::jsonb);
  IF NOT coalesce((nc->>'ativo')::boolean, false) THEN
    RETURN jsonb_build_object('acao', 'desligado');
  END IF;

  SELECT * INTO d FROM deals WHERE id = _deal_id;
  IF d.id IS NULL OR d.status <> 'won' OR d.company_id IS NULL OR coalesce(d.exemplo, false) THEN
    RETURN jsonb_build_object('acao', 'ignorado', 'motivo', 'negócio sem empresa ou não ganho');
  END IF;
  IF coalesce(d.amount, 0) <= coalesce((nc->>'valor_minimo')::numeric, 0) THEN
    RETURN jsonb_build_object('acao', 'ignorado', 'motivo', 'valor abaixo do mínimo');
  END IF;
  IF _origem = 'gatilho' AND coalesce(d.closed_at, now()) < now() - make_interval(days => coalesce((nc->>'janela_dias')::int, 30)) THEN
    RETURN jsonb_build_object('acao', 'ignorado', 'motivo', 'venda antiga');
  END IF;

  tv := lower(coalesce(nullif(trim(d.tipo_venda), ''), 'novos'));
  tipos := ARRAY(SELECT lower(jsonb_array_elements_text(coalesce(nc->'tipos_venda', '["novos","indicacao","novos_consultoria","self_guru"]'::jsonb))));
  manter := ARRAY(SELECT lower(jsonb_array_elements_text(coalesce(nc->'manter_cs_em', '["upsell","cross_sell","recompra"]'::jsonb))));
  IF NOT (tv = ANY(tipos) OR tv = ANY(manter)) THEN
    RETURN jsonb_build_object('acao', 'ignorado', 'motivo', 'tipo de venda fora da regra: ' || tv);
  END IF;

  SELECT * INTO c FROM companies WHERE id = d.company_id;
  SELECT * INTO f FROM cs_clients
   WHERE company_id = d.company_id AND mesclado_em IS NULL
   ORDER BY ativo DESC, created_at LIMIT 1;
  consultoria := coalesce(c.tipo_lead::text, '') = 'consultoria' OR tv LIKE '%consultoria%';
  etapa := coalesce(nullif(nc->>'etapa_inicial', ''), 'onboarding');

  -- Já tem CS: mantém (upsell, cross-sell, recompra ou ficha ativa com responsável).
  IF f.id IS NOT NULL AND f.cs_responsavel_id IS NOT NULL AND (tv = ANY(manter) OR f.ativo) THEN
    IF NOT f.ativo THEN
      UPDATE cs_clients SET ativo = true, journey_stage = etapa::cs_journey_stage, stage_entered_at = now(), updated_at = now() WHERE id = f.id;
    END IF;
    escolhido := f.cs_responsavel_id;
    motivo := CASE WHEN tv = ANY(manter) THEN 'mantém o CS atual (' || tv || ')' ELSE 'cliente já tem CS' END;
    acao := CASE WHEN f.ativo THEN 'mantido' ELSE 'reativado' END;
  ELSE
    regra := coalesce(nullif(nc->>'regra', ''), 'rodizio');
    -- Regras por campo (Configurações CS → Roteamento), na ordem: a primeira que bate escolhe o CS.
    FOR rg, ri IN SELECT x.r, x.i - 1 FROM jsonb_array_elements(coalesce(nc->'regras', '[]'::jsonb)) WITH ORDINALITY AS x(r, i) LOOP
      CONTINUE WHEN coalesce(jsonb_array_length(rg->'condicoes'), 0) = 0 OR coalesce((rg->>'ativa')::boolean, true) = false;
      CONTINUE WHEN coalesce(rg->>'modo', '') <> 'nenhum' AND nullif(rg->>'cs', '') IS NULL AND coalesce(jsonb_array_length(rg->'rodizio'), 0) = 0;
      IF EXISTS (SELECT 1 FROM public.automacao_filtrar('negocio', rg->'condicoes', ARRAY[d.id::text])) THEN
        -- Regra "Não vai para o CS": a venda que bate não cria ficha (ex.: venda sem Licença PDA).
        IF rg->>'modo' = 'nenhum' THEN
          motivo := 'regra: ' || coalesce(nullif(rg->>'nome', ''), 'sem nome') || ' (não vai para o CS)';
          INSERT INTO integration_logs (provider, action, status, detail)
          VALUES ('compass', 'cliente_novo_cs', 'ok',
                  jsonb_build_object('deal_id', d.id, 'empresa', c.nome, 'tipo_venda', tv, 'valor', d.amount,
                                     'regra', motivo, 'acao', 'ignorado', 'origem', _origem));
          RETURN jsonb_build_object('acao', 'ignorado', 'motivo', motivo);
        END IF;
        IF coalesce(jsonb_array_length(rg->'rodizio'), 0) > 0 THEN
          -- Rodízio entre os CS da regra, com a vez guardada na própria regra.
          rpool := ARRAY(SELECT u::uuid FROM jsonb_array_elements_text(rg->'rodizio') WITH ORDINALITY AS y(u, k)
                   WHERE NOT (coalesce((nc->>'pular_ausentes')::boolean, true) AND public.cs_ausente_hoje(u::uuid)) ORDER BY k);
          IF coalesce(array_length(rpool, 1), 0) = 0 THEN CONTINUE; END IF;
          rcur := coalesce((rg->>'cursor')::int, 0);
          escolhido := rpool[(rcur % array_length(rpool, 1)) + 1];
          UPDATE cs_settings SET value = jsonb_set(value, ARRAY['novo_cliente','regras', ri::text, 'cursor'], to_jsonb((rcur + 1) % array_length(rpool, 1))), updated_at = now() WHERE key = 'routing';
          motivo := 'regra: ' || coalesce(nullif(rg->>'nome', ''), 'sem nome') || ' (rodízio)';
        ELSE
          escolhido := (rg->>'cs')::uuid; motivo := 'regra: ' || coalesce(nullif(rg->>'nome', ''), 'sem nome');
        END IF;
        EXIT;
      END IF;
    END LOOP;
    IF escolhido IS NOT NULL THEN
      NULL;
    ELSIF consultoria AND nullif(cfg->>'consultoria_cs', '') IS NOT NULL THEN
      escolhido := (cfg->>'consultoria_cs')::uuid; motivo := 'consultoria';
    ELSIF regra = 'fixo' AND nullif(nc->>'cs_fixo', '') IS NOT NULL THEN
      escolhido := (nc->>'cs_fixo')::uuid; motivo := 'CS fixo';
    ELSE
      -- Pool da roleta, sem quem está ausente hoje (férias/folga) quando configurado.
      pool := ARRAY(
        SELECT u::uuid FROM jsonb_array_elements_text(coalesce(cfg->'cs_round_robin', '[]'::jsonb)) WITH ORDINALITY AS x(u, i)
         WHERE EXISTS (SELECT 1 FROM profiles p WHERE p.id = u::uuid)
           AND NOT (coalesce((nc->>'pular_ausentes')::boolean, true) AND public.cs_ausente_hoje(u::uuid))
         ORDER BY i);
      IF coalesce(array_length(pool, 1), 0) = 0 THEN
        motivo := 'roleta vazia (configure em Configurações CS → Roteamento)';
      ELSIF regra = 'menor_carteira' THEN
        SELECT u INTO escolhido FROM unnest(pool) WITH ORDINALITY AS p(u, i)
         ORDER BY (SELECT count(*) FROM cs_clients x WHERE x.cs_responsavel_id = p.u AND x.ativo AND x.mesclado_em IS NULL), i
         LIMIT 1;
        motivo := 'menor carteira';
      ELSE
        cursor_ := coalesce((cfg->>'rr_cursor')::int, 0);
        escolhido := pool[(cursor_ % array_length(pool, 1)) + 1];
        UPDATE cs_settings SET value = jsonb_set(value, '{rr_cursor}', to_jsonb((cursor_ + 1) % array_length(pool, 1))), updated_at = now()
         WHERE key = 'routing';
        motivo := 'rodízio';
      END IF;
    END IF;

    IF f.id IS NULL THEN
      uid := c.uid;
      INSERT INTO cs_clients (client_uid, nome_empresa, company_id, tipo_lead, cnpj, site_url,
                              comercial_responsavel_id, cs_responsavel_id, journey_stage, stage_entered_at,
                              ativo, origem, provenance)
      VALUES (uid, c.nome, c.id, coalesce(c.tipo_lead, 'empresa'), c.cnpj, c.site_url,
              coalesce(d.executivo_user_id, d.owner_user_id), escolhido, etapa::cs_journey_stage, now(),
              true, (CASE WHEN tv = 'indicacao' THEN 'indicacao' ELSE 'marketing' END)::cs_origin,
              jsonb_build_object('cs_responsavel_id', 'roteamento'))
      ON CONFLICT (client_uid) DO NOTHING;
      acao := 'criado';
    ELSE
      uid := f.client_uid;
      UPDATE cs_clients SET
        ativo = true,
        cs_responsavel_id = CASE WHEN ativo THEN coalesce(cs_responsavel_id, escolhido) ELSE coalesce(escolhido, cs_responsavel_id) END,
        comercial_responsavel_id = coalesce(comercial_responsavel_id, d.executivo_user_id, d.owner_user_id),
        journey_stage = CASE WHEN ativo THEN journey_stage ELSE etapa::cs_journey_stage END,
        stage_entered_at = CASE WHEN ativo THEN stage_entered_at ELSE now() END,
        provenance = coalesce(provenance, '{}'::jsonb) || CASE WHEN cs_responsavel_id IS NULL OR NOT ativo THEN jsonb_build_object('cs_responsavel_id', 'roteamento') ELSE '{}'::jsonb END,
        updated_at = now()
      WHERE id = f.id;
      acao := CASE WHEN f.ativo THEN 'cs_definido' ELSE 'reativado' END;
    END IF;
  END IF;

  uid := coalesce(uid, f.client_uid, c.uid);
  INSERT INTO cs_timeline_events (client_uid, event_type, title, description, occurred_at, metadata)
  SELECT uid, 'cliente_novo', 'Cliente enviado ao CS',
         'Venda ganha (' || tv || ', ' || to_char(coalesce(d.amount, 0), 'FM999G999G990D00') || '). ' ||
         coalesce('CS: ' || (SELECT full_name FROM profiles WHERE id = escolhido) || ' — ', 'Sem CS definido — ') || motivo || '.',
         now(), jsonb_build_object('deal_id', d.id, 'regra', motivo, 'cs', escolhido, 'acao', acao)
   WHERE EXISTS (SELECT 1 FROM cs_clients WHERE client_uid = uid);

  IF acao <> 'mantido' THEN
    INSERT INTO notificacoes (user_id, tipo, titulo, corpo, link, deal_id)
    SELECT DISTINCT u, 'carteira', left('Cliente novo no CS: ' || c.nome, 200),
           left(coalesce('Responsável: ' || (SELECT full_name FROM profiles WHERE id = escolhido), 'Sem CS definido') || ' (' || motivo || ').', 2000),
           '/empresas/' || uid, d.id
      FROM unnest(array_remove(
             ARRAY[escolhido] || CASE WHEN coalesce((nc->>'avisar_gestao')::boolean, true) THEN ARRAY(SELECT public.ids_da_gestao()) ELSE '{}'::uuid[] END,
             NULL)) u
     WHERE EXISTS (SELECT 1 FROM auth.users au WHERE au.id = u);
  END IF;

  INSERT INTO integration_logs (provider, action, status, detail)
  VALUES ('compass', 'cliente_novo_cs', CASE WHEN escolhido IS NULL THEN 'partial' ELSE 'ok' END,
          jsonb_build_object('deal_id', d.id, 'empresa', c.nome, 'client_uid', uid, 'tipo_venda', tv,
                             'valor', d.amount, 'cs', escolhido, 'regra', motivo, 'acao', acao, 'origem', _origem));
  RETURN jsonb_build_object('acao', acao, 'cs', escolhido, 'regra', motivo, 'client_uid', uid);
END $$;
REVOKE EXECUTE ON FUNCTION public.cs_enviar_cliente_ganho(uuid, text) FROM PUBLIC, anon, authenticated;

-- Gatilho: quando o negócio vira ganho (tela, assistente, RD). Nunca impede a gravação do negócio.
CREATE OR REPLACE FUNCTION public.deals_envia_para_cs()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.status = 'won' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'won') THEN
    BEGIN
      PERFORM public.cs_enviar_cliente_ganho(NEW.id, 'gatilho');
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO integration_logs (provider, action, status, detail)
      VALUES ('compass', 'cliente_novo_cs', 'error', jsonb_build_object('deal_id', NEW.id, 'erro', SQLERRM));
    END;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS deals_envia_para_cs ON public.deals;
CREATE TRIGGER deals_envia_para_cs AFTER INSERT OR UPDATE OF status ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.deals_envia_para_cs();

-- Vendas ganhas que ficaram sem ficha no CS (gestão aplica a regra de agora a elas).
CREATE OR REPLACE FUNCTION public.cs_enviar_ganhos_pendentes(_dias int DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; res jsonb; n int := 0; itens jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_manager(auth.uid()) AND coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Só a gestão';
  END IF;
  FOR r IN
    SELECT DISTINCT ON (d.company_id) d.id
      FROM deals d
     WHERE d.status = 'won' AND d.company_id IS NOT NULL AND NOT coalesce(d.exemplo, false)
       AND d.closed_at >= now() - make_interval(days => _dias)
       AND NOT EXISTS (SELECT 1 FROM cs_clients x WHERE x.company_id = d.company_id AND x.ativo AND x.cs_responsavel_id IS NOT NULL)
     ORDER BY d.company_id, d.closed_at DESC
  LOOP
    res := public.cs_enviar_cliente_ganho(r.id, 'pendentes');
    IF res->>'acao' NOT IN ('ignorado', 'desligado') THEN n := n + 1; END IF;
    itens := itens || jsonb_build_array(res);
  END LOOP;
  RETURN jsonb_build_object('enviados', n, 'itens', itens);
END $$;
REVOKE EXECUTE ON FUNCTION public.cs_enviar_ganhos_pendentes(int) FROM PUBLIC, anon;
