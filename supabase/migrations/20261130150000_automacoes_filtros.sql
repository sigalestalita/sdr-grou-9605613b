-- Automações: filtro por qualquer campo (lead, empresa, negócio, e-mail,
-- WhatsApp, formulários) com datas, e o gatilho "público" (quem se encaixa no
-- filtro entra, inclusive registros antigos).
--
-- O filtro roda no banco: automacao_expr traduz cada campo (lista fechada,
-- igual ao catálogo CAMPOS de src/lib/automacoes/modelo.ts) numa expressão
-- SQL; automacao_filtrar monta o WHERE com os valores sempre como literais
-- (format %L). Campo fora da lista dá erro. Mudou um campo? Mude nos dois.

CREATE INDEX IF NOT EXISTS email_envios_email_lower ON public.email_envios (lower(email));

/** Expressão SQL e tipo de um campo, com t = a tabela da entidade. */
CREATE OR REPLACE FUNCTION public.automacao_expr(_entidade text, _campo text, OUT expr text, OUT tipo text)
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  emp text;   -- id da empresa do registro
  mail text;  -- e-mail do registro
  lid text;   -- leads do registro (condição sobre l)
BEGIN
  emp := CASE _entidade
    WHEN 'lead' THEN 't.company_id'
    WHEN 'negocio' THEN 't.company_id'
    WHEN 'cliente' THEN 't.company_id'
    WHEN 'ticket' THEN '(SELECT k.company_id FROM cs_clients k WHERE k.client_uid = t.client_uid LIMIT 1)'
  END;
  mail := CASE _entidade
    WHEN 'lead' THEN 'lower(t.email)'
    WHEN 'negocio' THEN '(SELECT lower(c.email) FROM contacts c WHERE c.id = t.contact_id)'
    ELSE 'NULL'
  END;
  lid := CASE _entidade
    WHEN 'lead' THEN 'l.id = t.id'
    WHEN 'negocio' THEN 'l.deal_id = t.id'
    WHEN 'cliente' THEN 'l.company_id = t.company_id'
    ELSE 'false'
  END;

  -- Empresa e sinais valem para todas as entidades.
  CASE _campo
    WHEN 'empresa.nome' THEN expr := format('(SELECT x.nome FROM companies x WHERE x.id = %s)', emp); tipo := 'texto';
    WHEN 'empresa.segmento' THEN expr := format('(SELECT x.segmento FROM companies x WHERE x.id = %s)', emp); tipo := 'texto';
    WHEN 'empresa.porte' THEN expr := format('(SELECT x.porte FROM companies x WHERE x.id = %s)', emp); tipo := 'texto';
    WHEN 'empresa.num_funcionarios' THEN expr := format('(SELECT x.num_funcionarios FROM companies x WHERE x.id = %s)', emp); tipo := 'numero';
    WHEN 'empresa.cidade' THEN expr := format('(SELECT x.cidade FROM companies x WHERE x.id = %s)', emp); tipo := 'texto';
    WHEN 'empresa.estado' THEN expr := format('(SELECT x.estado FROM companies x WHERE x.id = %s)', emp); tipo := 'texto';
    WHEN 'empresa.fonte_original' THEN expr := format('(SELECT x.fonte_original FROM companies x WHERE x.id = %s)', emp); tipo := 'texto';
    -- Sinais: o EXISTS recebe depois o filtro de período (coluna PERIODO) e de referência (REF).
    WHEN 'empresa.cliente' THEN
      expr := format('EXISTS (SELECT 1 FROM cs_clients k WHERE k.company_id = %s AND k.ativo AND k.mesclado_em IS NULL /*P:k.created_at*/)', emp); tipo := 'sinal';
    WHEN 'empresa.comprou' THEN
      expr := format('EXISTS (SELECT 1 FROM deals d WHERE d.company_id = %s AND d.status = ''won'' AND coalesce(d.amount,0) > 0 /*P:coalesce(d.closed_at_original::timestamptz, d.closed_at)*/)', emp); tipo := 'sinal';
    WHEN 'email.recebeu' THEN
      expr := format('EXISTS (SELECT 1 FROM email_envios e WHERE lower(e.email) = %s AND e.status = ''enviado'' /*R:e.campanha_id*/ /*P:e.enviado_em*/)', mail); tipo := 'sinal';
    WHEN 'email.abriu' THEN
      expr := format('EXISTS (SELECT 1 FROM email_envios e WHERE lower(e.email) = %s AND e.aberto_em IS NOT NULL /*R:e.campanha_id*/ /*P:e.aberto_em*/)', mail); tipo := 'sinal';
    WHEN 'email.clicou' THEN
      expr := format('EXISTS (SELECT 1 FROM email_envios e WHERE lower(e.email) = %s AND e.clicado_em IS NOT NULL /*R:e.campanha_id*/ /*P:e.clicado_em*/)', mail); tipo := 'sinal';
    WHEN 'email.descadastrou' THEN
      expr := format('EXISTS (SELECT 1 FROM email_descadastros e WHERE lower(e.email) = %s /*P:e.created_at*/)', mail); tipo := 'sinal';
    WHEN 'whatsapp.respondeu' THEN
      expr := format('EXISTS (SELECT 1 FROM leads l JOIN whatsapp_messages m ON m.lead_id = l.id WHERE %s AND m.sender_type = ''lead'' /*P:m.created_at*/)', lid); tipo := 'sinal';
    WHEN 'whatsapp.recebeu' THEN
      expr := format('EXISTS (SELECT 1 FROM leads l JOIN whatsapp_messages m ON m.lead_id = l.id WHERE %s AND m.sender_type <> ''lead'' /*P:m.created_at*/)', lid); tipo := 'sinal';
    WHEN 'formulario.converteu' THEN
      expr := format('EXISTS (SELECT 1 FROM leads l JOIN mkt_conversoes c ON c.lead_id = l.id WHERE %s /*R:c.ativo_id*/ /*P:c.created_at*/)', lid); tipo := 'sinal';
    ELSE NULL;
  END CASE;
  IF expr IS NOT NULL THEN RETURN; END IF;

  IF _entidade = 'lead' THEN
    CASE _campo
      WHEN 'name' THEN expr := 't.name'; tipo := 'texto';
      WHEN 'email' THEN expr := 't.email'; tipo := 'texto';
      WHEN 'phone' THEN expr := 't.phone'; tipo := 'texto';
      WHEN 'company_name' THEN expr := 't.company_name'; tipo := 'texto';
      WHEN 'lead_type' THEN expr := 't.lead_type'; tipo := 'lista';
      WHEN 'company_size' THEN expr := 't.company_size'; tipo := 'texto';
      WHEN 'company_segment' THEN expr := 't.company_segment'; tipo := 'texto';
      WHEN 'position' THEN expr := 't.position'; tipo := 'texto';
      WHEN 'priority' THEN expr := 't.priority::text'; tipo := 'lista';
      WHEN 'source' THEN expr := 't.source'; tipo := 'texto';
      WHEN 'channel' THEN expr := 't.channel'; tipo := 'texto';
      WHEN 'campaign' THEN expr := 't.campaign'; tipo := 'texto';
      WHEN 'ad_name' THEN expr := 't.ad_name'; tipo := 'texto';
      WHEN 'form_name' THEN expr := 't.form_name'; tipo := 'texto';
      WHEN 'assigned_to' THEN expr := 't.assigned_to::text'; tipo := 'pessoa';
      WHEN 'executivo_id' THEN expr := 't.executivo_id::text'; tipo := 'pessoa';
      WHEN 'stage_id' THEN expr := 't.stage_id::text'; tipo := 'etapa';
      WHEN 'lost_reason' THEN expr := 't.lost_reason'; tipo := 'texto';
      WHEN 'score' THEN expr := 't.score'; tipo := 'numero';
      WHEN 'cadence_status' THEN expr := 't.cadence_status'; tipo := 'texto';
      WHEN 'created_at' THEN expr := 't.created_at'; tipo := 'data';
      WHEN 'converted_at' THEN expr := 't.converted_at'; tipo := 'data';
      WHEN 'first_approach_at' THEN expr := 't.first_approach_at'; tipo := 'data';
      WHEN 'meeting_at' THEN expr := 't.meeting_at'; tipo := 'data';
      WHEN 'meeting_booked_at' THEN expr := 't.meeting_booked_at'; tipo := 'data';
      WHEN 'last_touch_at' THEN expr := 't.last_touch_at'; tipo := 'data';
      ELSE NULL;
    END CASE;
  ELSIF _entidade = 'negocio' THEN
    CASE _campo
      WHEN 'nome' THEN expr := 't.nome'; tipo := 'texto';
      WHEN 'status' THEN expr := 't.status'; tipo := 'lista';
      WHEN 'amount' THEN expr := 't.amount'; tipo := 'numero';
      WHEN 'pipeline_id' THEN expr := 't.pipeline_id::text'; tipo := 'funil';
      WHEN 'stage_id' THEN expr := 't.stage_id::text'; tipo := 'etapa';
      WHEN 'temperatura' THEN expr := 't.temperatura'; tipo := 'lista';
      WHEN 'fonte' THEN expr := 't.fonte'; tipo := 'texto';
      WHEN 'campanha' THEN expr := 't.campanha'; tipo := 'texto';
      WHEN 'tipo_venda' THEN expr := 't.tipo_venda'; tipo := 'lista';
      WHEN 'categoria_venda' THEN expr := 't.categoria_venda'; tipo := 'texto';
      WHEN 'produtos_texto' THEN expr := 't.produtos_texto'; tipo := 'texto';
      WHEN 'lost_reason' THEN expr := 't.lost_reason'; tipo := 'texto';
      WHEN 'executivo_user_id' THEN expr := 't.executivo_user_id::text'; tipo := 'pessoa';
      WHEN 'owner_user_id' THEN expr := 't.owner_user_id::text'; tipo := 'pessoa';
      WHEN 'vendido_por' THEN expr := 'coalesce(t.executivo_user_id, t.owner_user_id)::text'; tipo := 'pessoa';
      WHEN 'sdr_user_id' THEN expr := 't.sdr_user_id::text'; tipo := 'pessoa';
      WHEN 'created_at' THEN expr := 'coalesce(t.created_at_original::timestamptz, t.created_at)'; tipo := 'data';
      WHEN 'closed_at' THEN expr := 'coalesce(t.closed_at_original::timestamptz, t.closed_at)'; tipo := 'data';
      WHEN 'reuniao_em' THEN expr := 't.reuniao_em'; tipo := 'data';
      WHEN 'proposta_aceita_em' THEN expr := 't.proposta_aceita_em'; tipo := 'data';
      WHEN 'faturado_em' THEN expr := 't.faturado_em'; tipo := 'data';
      ELSE NULL;
    END CASE;
  ELSIF _entidade = 'cliente' THEN
    CASE _campo
      WHEN 'nome_empresa' THEN expr := 't.nome_empresa'; tipo := 'texto';
      WHEN 'tipo_servico' THEN expr := 't.tipo_servico'; tipo := 'texto';
      WHEN 'journey_stage' THEN expr := 't.journey_stage::text'; tipo := 'texto';
      WHEN 'current_signal' THEN expr := 't.current_signal::text'; tipo := 'lista';
      WHEN 'health_score' THEN expr := 't.health_score'; tipo := 'numero';
      WHEN 'aporte_valor' THEN expr := 't.aporte_valor'; tipo := 'numero';
      WHEN 'porte' THEN expr := 't.porte'; tipo := 'texto';
      WHEN 'setor' THEN expr := 't.setor'; tipo := 'texto';
      WHEN 'cs_responsavel_id' THEN expr := 't.cs_responsavel_id::text'; tipo := 'pessoa';
      WHEN 'comercial_responsavel_id' THEN expr := 't.comercial_responsavel_id::text'; tipo := 'pessoa';
      WHEN 'ativo' THEN expr := 'CASE WHEN t.ativo THEN ''sim'' ELSE ''nao'' END'; tipo := 'lista';
      WHEN 'data_renovacao' THEN expr := 't.data_renovacao::timestamptz'; tipo := 'data';
      WHEN 'data_inicio_contrato' THEN expr := 't.data_inicio_contrato::timestamptz'; tipo := 'data';
      WHEN 'last_contact_at' THEN expr := 't.last_contact_at'; tipo := 'data';
      WHEN 'created_at' THEN expr := 't.created_at'; tipo := 'data';
      ELSE NULL;
    END CASE;
  ELSIF _entidade = 'ticket' THEN
    CASE _campo
      WHEN 'titulo' THEN expr := 't.titulo'; tipo := 'texto';
      WHEN 'prioridade' THEN expr := 't.prioridade'; tipo := 'lista';
      WHEN 'categoria' THEN expr := 't.categoria'; tipo := 'texto';
      WHEN 'status' THEN expr := 't.status'; tipo := 'texto';
      WHEN 'canal' THEN expr := 't.canal'; tipo := 'texto';
      WHEN 'responsavel_id' THEN expr := 't.responsavel_id::text'; tipo := 'pessoa';
      WHEN 'created_at' THEN expr := 't.created_at'; tipo := 'data';
      WHEN 'resolvido_em' THEN expr := 't.resolvido_em'; tipo := 'data';
      ELSE NULL;
    END CASE;
  END IF;
END $$;

/** Uma condição {campo, op, valor, de, ate, dias, ref} → trecho de WHERE. */
CREATE OR REPLACE FUNCTION public.automacao_condicao_sql(_entidade text, _c jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  e text; tp text;
  op text := _c->>'op';
  v text := _c->>'valor';
  de text := nullif(_c->>'de', '');
  ate text := nullif(_c->>'ate', '');
  dias int := nullif(_c->>'dias', '')::int;
  ref text := nullif(_c->>'ref', '');
  lista text[];
  periodo text;
  dt text;
BEGIN
  -- A referência é sempre um id (campanha, formulário); o resto é ignorado.
  IF ref IS NOT NULL AND ref !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN ref := NULL; END IF;
  SELECT x.expr, x.tipo INTO e, tp FROM automacao_expr(_entidade, _c->>'campo') x;
  IF e IS NULL THEN RAISE EXCEPTION 'Campo desconhecido: %', _c->>'campo'; END IF;

  IF tp = 'sinal' THEN
    -- Período do sinal (de/até em dias de Brasília, ou últimos N dias) e referência.
    dt := substring(e from '/\*P:(.*?)\*/');
    periodo := '';
    IF dt IS NOT NULL THEN
      IF de IS NOT NULL THEN periodo := periodo || format(' AND (%s AT TIME ZONE ''America/Sao_Paulo'')::date >= %L::date', dt, de); END IF;
      IF ate IS NOT NULL THEN periodo := periodo || format(' AND (%s AT TIME ZONE ''America/Sao_Paulo'')::date <= %L::date', dt, ate); END IF;
      IF dias IS NOT NULL THEN periodo := periodo || format(' AND %s >= now() - make_interval(days => %s)', dt, dias); END IF;
    END IF;
    e := regexp_replace(e, '/\*P:.*?\*/', periodo);
    IF ref IS NOT NULL AND e ~ '/\*R:' THEN
      e := regexp_replace(e, '/\*R:(.*?)\*/', format(' AND \1::text = %L', ref));
    ELSE
      e := regexp_replace(e, '/\*R:.*?\*/', '');
    END IF;
    RETURN CASE WHEN op = 'nao_aconteceu' THEN 'NOT ' || e ELSE e END;
  END IF;

  IF op = 'vazio' THEN RETURN format('nullif(trim((%s)::text), '''') IS NULL', e); END IF;
  IF op = 'preenchido' THEN RETURN format('nullif(trim((%s)::text), '''') IS NOT NULL', e); END IF;

  IF tp = 'data' THEN
    dt := format('((%s) AT TIME ZONE ''America/Sao_Paulo'')::date', e);
    RETURN CASE op
      WHEN 'entre' THEN format('(%s >= coalesce(%L::date, ''-infinity''::date) AND %s <= coalesce(%L::date, ''infinity''::date))', dt, de, dt, ate)
      WHEN 'ultimos_dias' THEN format('((%s) >= now() - make_interval(days => %s) AND (%s) <= now())', e, coalesce(dias, 0), e)
      WHEN 'proximos_dias' THEN format('((%s) >= now() AND (%s) <= now() + make_interval(days => %s))', e, e, coalesce(dias, 0))
      WHEN 'antes' THEN format('%s < %L::date', dt, v)
      WHEN 'depois' THEN format('%s > %L::date', dt, v)
      WHEN 'igual' THEN format('%s = %L::date', dt, v)
      ELSE 'false' END;
  END IF;

  IF tp = 'numero' THEN
    RETURN CASE op
      WHEN 'igual' THEN format('(%s)::numeric = %L::numeric', e, v)
      WHEN 'diferente' THEN format('(%s)::numeric IS DISTINCT FROM %L::numeric', e, v)
      WHEN 'maior' THEN format('(%s)::numeric > %L::numeric', e, v)
      WHEN 'menor' THEN format('(%s)::numeric < %L::numeric', e, v)
      WHEN 'entre' THEN format('((%s)::numeric >= coalesce(%L::numeric, ''-infinity''::numeric) AND (%s)::numeric <= coalesce(%L::numeric, ''infinity''::numeric))', e, de, e, ate)
      ELSE 'false' END;
  END IF;

  -- texto, lista, pessoa, etapa, funil
  IF op = 'em' THEN
    lista := CASE WHEN jsonb_typeof(_c->'valor') = 'array'
      THEN ARRAY(SELECT lower(trim(x)) FROM jsonb_array_elements_text(_c->'valor') x)
      ELSE ARRAY(SELECT lower(trim(x)) FROM unnest(string_to_array(coalesce(v, ''), ',')) x) END;
    RETURN format('lower(trim((%s)::text)) = ANY(%L::text[])', e, lista);
  END IF;
  RETURN CASE op
    WHEN 'igual' THEN format('lower(trim((%s)::text)) = lower(trim(%L))', e, v)
    WHEN 'diferente' THEN format('coalesce(lower(trim((%s)::text)), '''') <> lower(trim(%L))', e, v)
    WHEN 'contem' THEN format('(%s)::text ILIKE %L', e, '%' || replace(replace(coalesce(v, ''), '%', '\%'), '_', '\_') || '%')
    WHEN 'maior' THEN format('(%s)::text > %L', e, v)
    WHEN 'menor' THEN format('(%s)::text < %L', e, v)
    ELSE 'false' END;
END $$;

/**
 * Ids (texto) dos registros da entidade que passam em todas as condições.
 * _ids restringe a uma lista; _automacao tira quem já entrou nela pelo
 * gatilho "público" (chave 'publico').
 */
CREATE OR REPLACE FUNCTION public.automacao_filtrar(
  _entidade text, _condicoes jsonb, _ids text[] DEFAULT NULL,
  _automacao uuid DEFAULT NULL, _limite int DEFAULT 1000
) RETURNS SETOF text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  base text; idexpr text; onde text := 'true'; c jsonb;
BEGIN
  CASE _entidade
    WHEN 'lead' THEN base := 'leads t'; idexpr := 't.id::text'; onde := 'coalesce(t.exemplo, false) = false';
    WHEN 'negocio' THEN base := 'deals t'; idexpr := 't.id::text'; onde := 'coalesce(t.exemplo, false) = false';
    WHEN 'cliente' THEN base := 'cs_clients t'; idexpr := 't.client_uid'; onde := 't.mesclado_em IS NULL AND coalesce(t.exemplo, false) = false';
    WHEN 'ticket' THEN base := 'cs_tickets t'; idexpr := 't.id::text';
    ELSE RAISE EXCEPTION 'Entidade desconhecida: %', _entidade;
  END CASE;
  FOR c IN SELECT * FROM jsonb_array_elements(coalesce(_condicoes, '[]'::jsonb)) LOOP
    onde := onde || ' AND (' || automacao_condicao_sql(_entidade, c) || ')';
  END LOOP;
  IF _ids IS NOT NULL THEN onde := onde || format(' AND %s = ANY(%L::text[])', idexpr, _ids); END IF;
  IF _automacao IS NOT NULL THEN
    onde := onde || format(' AND NOT EXISTS (SELECT 1 FROM automacao_execucoes x WHERE x.automacao_id = %L AND x.registro_id = %s AND x.chave = ''publico'')', _automacao, idexpr);
  END IF;
  RETURN QUERY EXECUTE format('SELECT %s FROM %s WHERE %s LIMIT %s', idexpr, base, onde, greatest(1, least(_limite, 20000)));
END $$;
REVOKE EXECUTE ON FUNCTION public.automacao_filtrar(text, jsonb, text[], uuid, int) FROM PUBLIC, anon, authenticated;

/** Quantos registros passam no filtro agora (a tela mostra antes de ligar). Só gestão. */
CREATE OR REPLACE FUNCTION public.automacao_contar_publico(_entidade text, _condicoes jsonb)
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE n bigint;
BEGIN
  IF NOT is_manager(auth.uid()) THEN RAISE EXCEPTION 'Só a gestão'; END IF;
  SELECT count(*) INTO n FROM automacao_filtrar(_entidade, _condicoes, NULL, NULL, 20000);
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.automacao_contar_publico(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.automacao_contar_publico(text, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
