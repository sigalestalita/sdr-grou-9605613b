-- Números de gente (sem robôs) nos resultados de e-mail e relatório compartilhável por campanha.
--
-- Robôs: filtros de segurança dos e-mails corporativos (Microsoft Safe Links, Mimecast, Proofpoint)
-- abrem o e-mail e clicam em todos os links segundos depois da entrega. Na campanha do Lumi de
-- 02/12, 196 das 210 primeiras aberturas e 149 dos 157 cliques vieram até 60 s depois do envio.
-- Regra: abertura ou clique até 60 s depois de enviado_em não conta; clique em links diferentes
-- com menos de 5 s entre eles também não. Os números brutos continuam guardados e visíveis.

-- A última abertura passa a ser registrada (a primeira costuma ser a do robô).
CREATE OR REPLACE FUNCTION public.email_contar_abertura(_token text)
RETURNS void LANGUAGE sql SET search_path TO 'public' AS $$
  UPDATE public.email_envios
     SET aberturas = coalesce(aberturas, 0) + 1,
         aberto_em = coalesce(aberto_em, now()),
         ultima_abertura_em = now()
   WHERE token = _token AND _token ~ '^[a-f0-9]{32}$';
$$;

CREATE INDEX IF NOT EXISTS email_cliques_envio ON public.email_cliques (envio_id, created_at);

-- Primeiro clique de gente: pelos cliques registrados (desde 02/12) ou, antes disso, pelo clicado_em.
CREATE OR REPLACE FUNCTION public.mkt_primeiro_clique_humano(_envio uuid, _enviado timestamptz, _clicado timestamptz)
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE
    WHEN _enviado IS NULL OR _clicado IS NULL THEN NULL
    WHEN EXISTS (SELECT 1 FROM public.email_cliques k WHERE k.envio_id = _envio) THEN (
      SELECT min(k.created_at) FROM public.email_cliques k
       WHERE k.envio_id = _envio
         AND k.created_at > _enviado + interval '60 seconds'
         AND NOT EXISTS (
           SELECT 1 FROM public.email_cliques k2
            WHERE k2.envio_id = _envio AND k2.url <> k.url
              AND abs(extract(epoch FROM k2.created_at - k.created_at)) < 5))
    WHEN _clicado > _enviado + interval '60 seconds' THEN _clicado
    ELSE NULL
  END
$$;

CREATE OR REPLACE FUNCTION public.mkt_primeira_abertura_humana(_envio uuid, _enviado timestamptz, _aberto timestamptz, _ultima timestamptz, _clicado timestamptz)
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN _enviado IS NULL THEN NULL ELSE least(
    CASE WHEN _aberto > _enviado + interval '60 seconds' THEN _aberto END,
    CASE WHEN _ultima > _enviado + interval '60 seconds' THEN _ultima END,
    public.mkt_primeiro_clique_humano(_envio, _enviado, _clicado)) END
$$;

-- O relatório público lê pelo service role (sem usuário logado).
CREATE OR REPLACE FUNCTION public.mkt_pode_ver_resultados() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(auth.role() = 'service_role', false)
      OR (auth.uid() IS NOT NULL AND (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid())
          OR EXISTS (SELECT 1 FROM public.user_teams WHERE user_id = auth.uid())))
$$;

-- aberturas/cliques passam a ser de gente; os brutos vêm ao lado.
DROP FUNCTION IF EXISTS public.mkt_resultados_email(uuid[]);
CREATE FUNCTION public.mkt_resultados_email(_ids uuid[])
RETURNS TABLE(campanha_id uuid, nome text, assunto text, status text, iniciada_em timestamptz, enviados bigint, falhas bigint, aberturas bigint, cliques bigint, descadastros bigint, respostas bigint, aberturas_brutas bigint, cliques_brutos bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.mkt_pode_ver_resultados() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  RETURN QUERY
  WITH e AS (
    SELECT x.*,
      public.mkt_primeira_abertura_humana(x.id, x.enviado_em, x.aberto_em, x.ultima_abertura_em, x.clicado_em) abre_h,
      public.mkt_primeiro_clique_humano(x.id, x.enviado_em, x.clicado_em) clica_h
    FROM public.email_envios x WHERE x.campanha_id = ANY(_ids)
  )
  SELECT c.id, c.nome, c.assunto, c.status, c.iniciada_em,
    count(e.id) FILTER (WHERE e.status = 'enviado'),
    count(e.id) FILTER (WHERE e.status = 'falhou'),
    count(e.id) FILTER (WHERE e.status = 'enviado' AND e.abre_h IS NOT NULL),
    count(e.id) FILTER (WHERE e.status = 'enviado' AND e.clica_h IS NOT NULL),
    count(e.id) FILTER (WHERE e.descadastrou_em IS NOT NULL),
    count(e.id) FILTER (WHERE e.status = 'enviado' AND EXISTS (
      SELECT 1 FROM public.cs_emails r WHERE r.direction = 'inbound' AND lower(r.from_email) = lower(e.email)
        AND r.received_at > e.enviado_em AND r.received_at < e.enviado_em + interval '30 days')),
    count(e.id) FILTER (WHERE e.status = 'enviado' AND e.aberto_em IS NOT NULL),
    count(e.id) FILTER (WHERE e.status = 'enviado' AND e.clicado_em IS NOT NULL)
  FROM public.email_campanhas c LEFT JOIN e ON e.campanha_id = c.id
  WHERE c.id = ANY(_ids)
  GROUP BY c.id;
END $$;

DROP FUNCTION IF EXISTS public.mkt_cliques_por_link(uuid[]);
CREATE FUNCTION public.mkt_cliques_por_link(_ids uuid[])
RETURNS TABLE(campanha_id uuid, url text, cliques bigint, unicos bigint, humanos bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.mkt_pode_ver_resultados() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  RETURN QUERY SELECT k.campanha_id, k.url, count(*), count(DISTINCT k.envio_id),
    count(DISTINCT k.envio_id) FILTER (WHERE k.created_at > e.enviado_em + interval '60 seconds'
      AND NOT EXISTS (SELECT 1 FROM public.email_cliques k2 WHERE k2.envio_id = k.envio_id AND k2.url <> k.url
        AND abs(extract(epoch FROM k2.created_at - k.created_at)) < 5))
  FROM public.email_cliques k JOIN public.email_envios e ON e.id = k.envio_id
  WHERE k.campanha_id = ANY(_ids) GROUP BY 1, 2 ORDER BY 5 DESC, 3 DESC LIMIT 200;
END $$;

CREATE OR REPLACE FUNCTION public.mkt_linha_do_tempo(_emails uuid[], _whats uuid[])
RETURNS TABLE(dia date, envios bigint, aberturas bigint, cliques bigint, respostas bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.mkt_pode_ver_resultados() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  RETURN QUERY
  WITH h AS (
    SELECT x.*,
      public.mkt_primeira_abertura_humana(x.id, x.enviado_em, x.aberto_em, x.ultima_abertura_em, x.clicado_em) abre_h,
      public.mkt_primeiro_clique_humano(x.id, x.enviado_em, x.clicado_em) clica_h
    FROM public.email_envios x WHERE x.campanha_id = ANY(_emails)
  ), ev AS (
    SELECT (h.enviado_em AT TIME ZONE 'America/Sao_Paulo')::date d, 'envio' k FROM h WHERE h.status = 'enviado'
    UNION ALL SELECT (h.abre_h AT TIME ZONE 'America/Sao_Paulo')::date, 'abertura' FROM h WHERE h.abre_h IS NOT NULL
    UNION ALL SELECT (h.clica_h AT TIME ZONE 'America/Sao_Paulo')::date, 'clique' FROM h WHERE h.clica_h IS NOT NULL
    UNION ALL SELECT (min(r.received_at) AT TIME ZONE 'America/Sao_Paulo')::date, 'resposta' FROM h JOIN public.cs_emails r ON r.direction = 'inbound' AND lower(r.from_email) = lower(h.email) AND r.received_at > h.enviado_em AND r.received_at < h.enviado_em + interval '30 days' WHERE h.status = 'enviado' GROUP BY h.id
    UNION ALL SELECT (cm.sent_at AT TIME ZONE 'America/Sao_Paulo')::date, 'envio' FROM public.whatsapp_campaign_messages cm WHERE cm.campaign_id = ANY(_whats) AND cm.status = 'sent'
    UNION ALL SELECT (min(r.created_at) AT TIME ZONE 'America/Sao_Paulo')::date, 'resposta' FROM public.whatsapp_campaign_messages cm JOIN public.whatsapp_messages r ON r.lead_id = cm.lead_id AND r.sender_type = 'lead' AND r.created_at > cm.sent_at AND r.created_at < cm.sent_at + interval '30 days' WHERE cm.campaign_id = ANY(_whats) AND cm.status = 'sent' GROUP BY cm.id
  )
  SELECT ev.d, count(*) FILTER (WHERE k = 'envio'), count(*) FILTER (WHERE k = 'abertura'), count(*) FILTER (WHERE k = 'clique'), count(*) FILTER (WHERE k = 'resposta')
  FROM ev WHERE ev.d IS NOT NULL GROUP BY ev.d ORDER BY ev.d;
END $$;

-- Primeiras 48 h hora a hora (para o relatório), só gente.
CREATE OR REPLACE FUNCTION public.mkt_linha_por_hora(_emails uuid[])
RETURNS TABLE(hora timestamptz, envios bigint, aberturas bigint, cliques bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.mkt_pode_ver_resultados() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  RETURN QUERY
  WITH h AS (
    SELECT x.enviado_em,
      public.mkt_primeira_abertura_humana(x.id, x.enviado_em, x.aberto_em, x.ultima_abertura_em, x.clicado_em) abre_h,
      public.mkt_primeiro_clique_humano(x.id, x.enviado_em, x.clicado_em) clica_h
    FROM public.email_envios x WHERE x.campanha_id = ANY(_emails) AND x.status = 'enviado'
  ), ini AS (SELECT min(enviado_em) t FROM h), ev AS (
    SELECT date_trunc('hour', h.enviado_em) t, 'envio' k FROM h
    UNION ALL SELECT date_trunc('hour', h.abre_h), 'abertura' FROM h WHERE h.abre_h IS NOT NULL
    UNION ALL SELECT date_trunc('hour', h.clica_h), 'clique' FROM h WHERE h.clica_h IS NOT NULL
  )
  SELECT ev.t, count(*) FILTER (WHERE k = 'envio'), count(*) FILTER (WHERE k = 'abertura'), count(*) FILTER (WHERE k = 'clique')
  FROM ev, ini WHERE ev.t < ini.t + interval '48 hours' GROUP BY ev.t ORDER BY ev.t;
END $$;

REVOKE ALL ON FUNCTION public.mkt_resultados_email(uuid[]), public.mkt_cliques_por_link(uuid[]), public.mkt_linha_do_tempo(uuid[], uuid[]), public.mkt_linha_por_hora(uuid[]), public.mkt_primeiro_clique_humano(uuid, timestamptz, timestamptz), public.mkt_primeira_abertura_humana(uuid, timestamptz, timestamptz, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_resultados_email(uuid[]), public.mkt_cliques_por_link(uuid[]), public.mkt_linha_do_tempo(uuid[], uuid[]), public.mkt_linha_por_hora(uuid[]), public.mkt_primeiro_clique_humano(uuid, timestamptz, timestamptz), public.mkt_primeira_abertura_humana(uuid, timestamptz, timestamptz, timestamptz, timestamptz) TO authenticated, service_role;

-- Links públicos de relatório (sem login). Token e senha só como hash; nada de dado pessoal no relatório.
CREATE TABLE IF NOT EXISTS public.relatorios_compartilhados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('campanha', 'plano', 'comparacao')),
  titulo text NOT NULL CHECK (char_length(titulo) BETWEEN 1 AND 160),
  plano_id uuid REFERENCES public.mkt_planos(id) ON DELETE CASCADE,
  email_ids uuid[] NOT NULL DEFAULT '{}',
  whatsapp_ids uuid[] NOT NULL DEFAULT '{}',
  marca text NOT NULL DEFAULT 'grou' CHECK (marca IN ('grou', 'lumi', 'neutra')),
  modo text NOT NULL DEFAULT 'ao_vivo' CHECK (modo IN ('ao_vivo', 'foto')),
  foto jsonb,
  foto_em timestamptz,
  token_hash text NOT NULL UNIQUE,
  senha_hash text,
  expira_em timestamptz,
  revogado_em timestamptz,
  acessos integer NOT NULL DEFAULT 0,
  ultimo_acesso_em timestamptz,
  criado_por uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cardinality(email_ids) + cardinality(whatsapp_ids) BETWEEN 1 AND 12)
);
GRANT ALL ON public.relatorios_compartilhados TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.relatorios_compartilhados TO authenticated;
ALTER TABLE public.relatorios_compartilhados ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS relatorios_compartilhados_ver ON public.relatorios_compartilhados;
CREATE POLICY relatorios_compartilhados_ver ON public.relatorios_compartilhados FOR SELECT TO authenticated
  USING (public.mkt_pode_ver_resultados());
DROP POLICY IF EXISTS relatorios_compartilhados_criar ON public.relatorios_compartilhados;
CREATE POLICY relatorios_compartilhados_criar ON public.relatorios_compartilhados FOR INSERT TO authenticated
  WITH CHECK (public.mkt_pode_ver_resultados() AND criado_por = auth.uid());
DROP POLICY IF EXISTS relatorios_compartilhados_alterar ON public.relatorios_compartilhados;
CREATE POLICY relatorios_compartilhados_alterar ON public.relatorios_compartilhados FOR UPDATE TO authenticated
  USING (criado_por = auth.uid() OR public.is_manager(auth.uid()))
  WITH CHECK (criado_por = auth.uid() OR public.is_manager(auth.uid()));
CREATE INDEX IF NOT EXISTS relatorios_compartilhados_emails ON public.relatorios_compartilhados USING gin (email_ids);
