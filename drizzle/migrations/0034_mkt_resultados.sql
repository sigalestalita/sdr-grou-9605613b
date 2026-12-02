CREATE TABLE public.email_cliques (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  envio_id uuid NOT NULL REFERENCES public.email_envios(id) ON DELETE CASCADE,
  campanha_id uuid,
  url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.email_cliques TO service_role;
ALTER TABLE public.email_cliques ENABLE ROW LEVEL SECURITY;
CREATE INDEX email_cliques_campanha ON public.email_cliques (campanha_id, url);
CREATE INDEX IF NOT EXISTS cs_emails_from_lower ON public.cs_emails (lower(from_email), received_at) WHERE direction = 'inbound';
CREATE INDEX IF NOT EXISTS email_envios_campanha_idx ON public.email_envios (campanha_id);

ALTER TABLE public.mkt_planos ADD COLUMN resultados jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.mkt_argumentos DROP CONSTRAINT mkt_argumentos_tipo_check;
ALTER TABLE public.mkt_argumentos ADD CONSTRAINT mkt_argumentos_tipo_check CHECK (tipo = ANY (ARRAY['produto','prova','objecao','regra_texto','regra_lgpd','cta','sazonal','aprendizado']));

CREATE OR REPLACE FUNCTION public.mkt_pode_ver_resultados() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid()) OR EXISTS (SELECT 1 FROM public.user_teams WHERE user_id = auth.uid()))
$$;

CREATE OR REPLACE FUNCTION public.mkt_resultados_email(_ids uuid[])
RETURNS TABLE(campanha_id uuid, nome text, assunto text, status text, iniciada_em timestamptz, enviados bigint, falhas bigint, aberturas bigint, cliques bigint, descadastros bigint, respostas bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.mkt_pode_ver_resultados() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  RETURN QUERY
  SELECT c.id, c.nome, c.assunto, c.status, c.iniciada_em,
    count(e.id) FILTER (WHERE e.status = 'enviado'),
    count(e.id) FILTER (WHERE e.status = 'falhou'),
    count(e.id) FILTER (WHERE e.status = 'enviado' AND e.aberto_em IS NOT NULL),
    count(e.id) FILTER (WHERE e.status = 'enviado' AND e.clicado_em IS NOT NULL),
    count(e.id) FILTER (WHERE e.descadastrou_em IS NOT NULL),
    count(e.id) FILTER (WHERE e.status = 'enviado' AND EXISTS (
      SELECT 1 FROM public.cs_emails r WHERE r.direction = 'inbound' AND lower(r.from_email) = lower(e.email)
        AND r.received_at > e.enviado_em AND r.received_at < e.enviado_em + interval '30 days'))
  FROM public.email_campanhas c LEFT JOIN public.email_envios e ON e.campanha_id = c.id
  WHERE c.id = ANY(_ids)
  GROUP BY c.id;
END $$;

CREATE OR REPLACE FUNCTION public.mkt_cliques_por_link(_ids uuid[])
RETURNS TABLE(campanha_id uuid, url text, cliques bigint, unicos bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.mkt_pode_ver_resultados() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  RETURN QUERY SELECT k.campanha_id, k.url, count(*), count(DISTINCT k.envio_id)
  FROM public.email_cliques k WHERE k.campanha_id = ANY(_ids) GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 200;
END $$;

CREATE OR REPLACE FUNCTION public.mkt_resultados_whatsapp(_ids uuid[])
RETURNS TABLE(campanha_id uuid, nome text, status text, enviados bigint, falhas bigint, entregues bigint, lidos bigint, respostas bigint, botoes jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.mkt_pode_ver_resultados() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  RETURN QUERY
  WITH m AS (
    SELECT cm.campaign_id, cm.lead_id, cm.status, cm.sent_at, wm.delivered_at, wm.read_at
    FROM public.whatsapp_campaign_messages cm LEFT JOIN public.whatsapp_messages wm ON wm.id = cm.message_id
    WHERE cm.campaign_id = ANY(_ids)
  ), resp AS (
    SELECT DISTINCT ON (m.campaign_id, r.id) m.campaign_id, m.lead_id, r.body
    FROM m JOIN public.whatsapp_messages r ON r.lead_id = m.lead_id AND r.sender_type = 'lead'
      AND r.created_at > m.sent_at AND r.created_at < m.sent_at + interval '30 days'
    WHERE m.status = 'sent'
  )
  SELECT c.id, c.name, c.status,
    (SELECT count(*) FROM m WHERE m.campaign_id = c.id AND m.status = 'sent'),
    (SELECT count(*) FROM m WHERE m.campaign_id = c.id AND m.status = 'failed'),
    (SELECT count(*) FROM m WHERE m.campaign_id = c.id AND (m.delivered_at IS NOT NULL OR m.read_at IS NOT NULL)),
    (SELECT count(*) FROM m WHERE m.campaign_id = c.id AND m.read_at IS NOT NULL),
    (SELECT count(DISTINCT resp.lead_id) FROM resp WHERE resp.campaign_id = c.id),
    COALESCE((SELECT jsonb_object_agg(b.texto, b.qtd) FROM (
      SELECT bt->>'text' AS texto, (SELECT count(DISTINCT resp.lead_id) FROM resp WHERE resp.campaign_id = c.id AND lower(trim(resp.body)) = lower(trim(bt->>'text'))) AS qtd
      FROM public.whatsapp_templates t, jsonb_array_elements(COALESCE(t.buttons, '[]'::jsonb)) bt
      WHERE t.id = c.template_id AND bt->>'text' IS NOT NULL) b), '{}'::jsonb)
  FROM public.whatsapp_campaigns c WHERE c.id = ANY(_ids);
END $$;

CREATE OR REPLACE FUNCTION public.mkt_janela_plano(_plano uuid, OUT ini timestamptz, OUT fim timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH envios AS (
    SELECT e.enviado_em AS t FROM public.email_envios e JOIN public.email_campanhas c ON c.id = e.campanha_id WHERE c.plano_id = _plano AND e.status = 'enviado'
    UNION ALL
    SELECT cm.sent_at FROM public.whatsapp_campaign_messages cm JOIN public.whatsapp_campaigns w ON w.id = cm.campaign_id WHERE w.plano_id = _plano AND cm.status = 'sent'
  )
  SELECT min(t), greatest(max(t), (SELECT (p.fim + 1)::timestamptz FROM public.mkt_planos p WHERE p.id = _plano)) + interval '30 days' FROM envios
$$;

CREATE OR REPLACE FUNCTION public.mkt_linha_do_tempo(_emails uuid[], _whats uuid[])
RETURNS TABLE(dia date, envios bigint, aberturas bigint, cliques bigint, respostas bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.mkt_pode_ver_resultados() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  RETURN QUERY
  WITH ev AS (
    SELECT (e.enviado_em AT TIME ZONE 'America/Sao_Paulo')::date d, 'envio' k FROM public.email_envios e WHERE e.campanha_id = ANY(_emails) AND e.status = 'enviado'
    UNION ALL SELECT (e.aberto_em AT TIME ZONE 'America/Sao_Paulo')::date, 'abertura' FROM public.email_envios e WHERE e.campanha_id = ANY(_emails) AND e.aberto_em IS NOT NULL
    UNION ALL SELECT (e.clicado_em AT TIME ZONE 'America/Sao_Paulo')::date, 'clique' FROM public.email_envios e WHERE e.campanha_id = ANY(_emails) AND e.clicado_em IS NOT NULL
    UNION ALL SELECT (min(r.received_at) AT TIME ZONE 'America/Sao_Paulo')::date, 'resposta' FROM public.email_envios e JOIN public.cs_emails r ON r.direction = 'inbound' AND lower(r.from_email) = lower(e.email) AND r.received_at > e.enviado_em AND r.received_at < e.enviado_em + interval '30 days' WHERE e.campanha_id = ANY(_emails) AND e.status = 'enviado' GROUP BY e.id
    UNION ALL SELECT (cm.sent_at AT TIME ZONE 'America/Sao_Paulo')::date, 'envio' FROM public.whatsapp_campaign_messages cm WHERE cm.campaign_id = ANY(_whats) AND cm.status = 'sent'
    UNION ALL SELECT (min(r.created_at) AT TIME ZONE 'America/Sao_Paulo')::date, 'resposta' FROM public.whatsapp_campaign_messages cm JOIN public.whatsapp_messages r ON r.lead_id = cm.lead_id AND r.sender_type = 'lead' AND r.created_at > cm.sent_at AND r.created_at < cm.sent_at + interval '30 days' WHERE cm.campaign_id = ANY(_whats) AND cm.status = 'sent' GROUP BY cm.id
  )
  SELECT ev.d, count(*) FILTER (WHERE k = 'envio'), count(*) FILTER (WHERE k = 'abertura'), count(*) FILTER (WHERE k = 'clique'), count(*) FILTER (WHERE k = 'resposta')
  FROM ev WHERE ev.d IS NOT NULL GROUP BY ev.d ORDER BY ev.d;
END $$;

CREATE OR REPLACE FUNCTION public.mkt_funil_plano(_plano uuid, _limite integer DEFAULT 20, _offset integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE j record; r jsonb;
BEGIN
  IF NOT public.mkt_pode_ver_resultados() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  SELECT * INTO j FROM public.mkt_janela_plano(_plano);
  IF j.ini IS NULL THEN RETURN jsonb_build_object('ini', NULL, 'fim', NULL, 'totais', '{}'::jsonb, 'empresas', '[]'::jsonb, 'total_empresas', 0); END IF;
  WITH pessoas AS (
    SELECT lower(e.email) email, NULL::uuid lead_id, CASE WHEN e.clicado_em IS NOT NULL THEN 'clicou' ELSE 'respondeu' END como
    FROM public.email_envios e JOIN public.email_campanhas c ON c.id = e.campanha_id
    WHERE c.plano_id = _plano AND e.status = 'enviado' AND (e.clicado_em IS NOT NULL OR EXISTS (
      SELECT 1 FROM public.cs_emails x WHERE x.direction = 'inbound' AND lower(x.from_email) = lower(e.email) AND x.received_at > e.enviado_em AND x.received_at < j.fim))
    UNION
    SELECT NULL, cm.lead_id, 'respondeu_whatsapp' FROM public.whatsapp_campaign_messages cm JOIN public.whatsapp_campaigns w ON w.id = cm.campaign_id
    WHERE w.plano_id = _plano AND cm.status = 'sent' AND EXISTS (SELECT 1 FROM public.whatsapp_messages x WHERE x.lead_id = cm.lead_id AND x.sender_type = 'lead' AND x.created_at > cm.sent_at AND x.created_at < j.fim)
  ), emp AS (
    SELECT DISTINCT ON (company_id, como) company_id, como FROM (
      SELECT ct.company_id, p.como FROM pessoas p JOIN public.contacts ct ON p.email IS NOT NULL AND lower(ct.email) = p.email
      UNION ALL SELECT l.company_id, p.como FROM pessoas p JOIN public.leads l ON (p.email IS NOT NULL AND lower(l.email) = p.email) OR l.id = p.lead_id
    ) z WHERE company_id IS NOT NULL
  ), linhas AS (
    SELECT co.id, co.nome, co.uid, array_agg(DISTINCT emp.como) comos,
      (SELECT count(*) FROM public.leads l WHERE l.company_id = co.id AND l.created_at BETWEEN j.ini AND j.fim) leads,
      (SELECT count(*) FROM public.deals d WHERE d.company_id = co.id AND (d.created_at BETWEEN j.ini AND j.fim OR d.updated_at BETWEEN j.ini AND j.fim)) negocios,
      (SELECT count(*) FROM public.deals d WHERE d.company_id = co.id AND d.reuniao_em BETWEEN j.ini AND j.fim) reunioes,
      (SELECT count(*) FROM public.propostas pr JOIN public.deals d ON d.id = pr.deal_id WHERE d.company_id = co.id AND pr.created_at BETWEEN j.ini AND j.fim) propostas,
      (SELECT count(*) FROM public.deals d WHERE d.company_id = co.id AND d.status = 'won' AND public.deal_data_ganho(d) BETWEEN j.ini AND j.fim) ganhos,
      (SELECT COALESCE(sum(d.amount), 0) FROM public.deals d WHERE d.company_id = co.id AND d.status = 'won' AND public.deal_data_ganho(d) BETWEEN j.ini AND j.fim) valor
    FROM emp JOIN public.companies co ON co.id = emp.company_id GROUP BY co.id
  )
  SELECT jsonb_build_object('ini', j.ini, 'fim', j.fim,
    'totais', jsonb_build_object('empresas', count(*), 'leads', COALESCE(sum(leads), 0), 'negocios', COALESCE(sum(negocios), 0), 'reunioes', COALESCE(sum(reunioes), 0), 'propostas', COALESCE(sum(propostas), 0), 'ganhos', COALESCE(sum(ganhos), 0), 'valor', COALESCE(sum(valor), 0),
      'empresas_com_negocio', count(*) FILTER (WHERE negocios > 0)),
    'total_empresas', count(*),
    'empresas', COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT * FROM linhas ORDER BY valor DESC, negocios DESC, nome LIMIT least(greatest(_limite, 1), 100) OFFSET greatest(_offset, 0)) x), '[]'::jsonb))
  INTO r FROM linhas;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.mkt_resumo_planos()
RETURNS TABLE(plano_id uuid, enviados bigint, aberturas bigint, cliques bigint, respostas bigint, negocios bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE p record; e record; w bigint; f jsonb;
BEGIN
  IF NOT public.mkt_pode_ver_resultados() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  FOR p IN SELECT id FROM public.mkt_planos WHERE status = 'publicado' LOOP
    SELECT COALESCE(sum(x.enviados), 0) s, COALESCE(sum(x.aberturas), 0) a, COALESCE(sum(x.cliques), 0) c, COALESCE(sum(x.respostas), 0) r INTO e
    FROM public.mkt_resultados_email(ARRAY(SELECT id FROM public.email_campanhas WHERE email_campanhas.plano_id = p.id)) x;
    SELECT COALESCE(sum(x.respostas), 0) + 0 INTO w FROM public.mkt_resultados_whatsapp(ARRAY(SELECT id FROM public.whatsapp_campaigns WHERE whatsapp_campaigns.plano_id = p.id)) x;
    f := public.mkt_funil_plano(p.id, 1, 0);
    plano_id := p.id; enviados := e.s; aberturas := e.a; cliques := e.c; respostas := e.r + w;
    negocios := COALESCE((f->'totais'->>'negocios')::bigint, 0);
    RETURN NEXT;
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.mkt_resultados_email(uuid[]), public.mkt_cliques_por_link(uuid[]), public.mkt_resultados_whatsapp(uuid[]), public.mkt_janela_plano(uuid), public.mkt_linha_do_tempo(uuid[], uuid[]), public.mkt_funil_plano(uuid, integer, integer), public.mkt_resumo_planos(), public.mkt_pode_ver_resultados() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_resultados_email(uuid[]), public.mkt_cliques_por_link(uuid[]), public.mkt_resultados_whatsapp(uuid[]), public.mkt_linha_do_tempo(uuid[], uuid[]), public.mkt_funil_plano(uuid, integer, integer), public.mkt_resumo_planos(), public.mkt_pode_ver_resultados() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mkt_janela_plano(uuid) TO service_role;