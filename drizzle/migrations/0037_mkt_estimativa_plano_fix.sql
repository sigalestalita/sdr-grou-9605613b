CREATE OR REPLACE FUNCTION public.mkt_estimativa_plano(_publicos jsonb, _pecas jsonb) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public AS $$
DECLARE pub jsonb; res jsonb := '{}'; base_n integer; v jsonb; tot jsonb;
BEGIN
 IF current_user NOT IN ('postgres','service_role','supabase_admin') THEN RAISE EXCEPTION 'sem permissão'; END IF;
 CREATE TEMP TABLE IF NOT EXISTS _mkt_est(chave text, lead_id uuid, email text) ON COMMIT DROP;
 DELETE FROM _mkt_est WHERE true;
 FOR pub IN SELECT * FROM jsonb_array_elements(coalesce(_publicos,'[]')) LOOP
  INSERT INTO _mkt_est SELECT pub->>'chave', s.lead_id, s.email FROM public.email_segmento_leads(pub->'regras', NULL) s;
  SELECT count(*) INTO base_n FROM public.email_segmento_base(pub->'regras', NULL);
  SELECT jsonb_build_object(
   'contatos', count(DISTINCT t.email),
   'base_sem_exclusoes', base_n,
   'exclusoes', greatest(base_n - count(DISTINCT t.email), 0),
   'internos', count(DISTINCT t.email) FILTER (WHERE t.email ILIKE '%@grougp.com.br'),
   'empresas', count(DISTINCT coalesce(l.company_id::text, lower(nullif(trim(l.company_name),'')))),
   'whatsapp', count(DISTINCT coalesce(l.phone_key, l.id::text)) FILTER (WHERE length(regexp_replace(coalesce(l.phone,''),'\D','','g')) BETWEEN 10 AND 13),
   'por_tipo', coalesce((SELECT jsonb_object_agg(k, n) FROM (SELECT coalesce(l2.lead_type::text,'sem_tipo') k, count(DISTINCT t2.email) n FROM _mkt_est t2 LEFT JOIN leads l2 ON l2.id=t2.lead_id WHERE t2.chave=pub->>'chave' GROUP BY 1) x), '{}'),
   'por_porte', coalesce((SELECT jsonb_object_agg(k, n) FROM (SELECT coalesce(nullif(c2.porte,''),'Sem porte') k, count(DISTINCT t2.email) n FROM _mkt_est t2 LEFT JOIN leads l2 ON l2.id=t2.lead_id LEFT JOIN companies c2 ON c2.id=l2.company_id WHERE t2.chave=pub->>'chave' GROUP BY 1) x), '{}'))
  INTO v FROM _mkt_est t LEFT JOIN leads l ON l.id=t.lead_id WHERE t.chave=pub->>'chave';
  res := res || jsonb_build_object(pub->>'chave', v);
 END LOOP;
 WITH pecas AS (SELECT x->>'chave' peca, x->>'publico' pub FROM jsonb_array_elements(coalesce(_pecas,'[]')) x),
  quem AS (SELECT t.email, count(DISTINCT p.peca) n FROM pecas p JOIN _mkt_est t ON t.chave=p.pub GROUP BY t.email)
 SELECT jsonb_build_object('unicos', count(*), 'mais_de_uma', count(*) FILTER (WHERE n > 1)) INTO tot FROM quem;
 RETURN jsonb_build_object('publicos', res, 'campanha', tot);
END $$;
REVOKE ALL ON FUNCTION public.mkt_estimativa_plano(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_estimativa_plano(jsonb, jsonb) TO service_role;