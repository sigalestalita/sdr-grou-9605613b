ALTER TABLE public.mkt_planos DROP CONSTRAINT mkt_planos_status_check;
ALTER TABLE public.mkt_planos ADD CONSTRAINT mkt_planos_status_check CHECK (status = ANY (ARRAY['rascunho','em_revisao','aprovado_solicitantes','aprovado','publicado','arquivado']));
DROP POLICY mkt_planos_editar ON public.mkt_planos;
CREATE POLICY mkt_planos_editar ON public.mkt_planos FOR UPDATE TO authenticated USING (public.is_manager(auth.uid()) OR status = ANY (ARRAY['rascunho','em_revisao','aprovado_solicitantes'])) WITH CHECK (public.is_manager(auth.uid()) OR status = ANY (ARRAY['rascunho','em_revisao','aprovado_solicitantes']));

CREATE TABLE public.mkt_plano_revisores(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 plano_id uuid NOT NULL REFERENCES public.mkt_planos(id) ON DELETE CASCADE,
 nome text NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 120),
 email text NOT NULL CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
 token_hash text NOT NULL UNIQUE,
 criado_por uuid NOT NULL,
 enviado_em timestamptz,
 ultimo_acesso_em timestamptz,
 status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovou','pediu_ajuste')),
 decidido_em timestamptz,
 revogado_em timestamptz,
 expira_em timestamptz NOT NULL,
 base_aprovada jsonb,
 ultimo_aviso_em timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT (id,plano_id,nome,email,criado_por,enviado_em,ultimo_acesso_em,status,decidido_em,revogado_em,expira_em,base_aprovada,ultimo_aviso_em,created_at,updated_at) ON public.mkt_plano_revisores TO authenticated;
GRANT ALL ON public.mkt_plano_revisores TO service_role;
ALTER TABLE public.mkt_plano_revisores ENABLE ROW LEVEL SECURITY;
CREATE POLICY mkt_revisores_ler ON public.mkt_plano_revisores FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.mkt_planos p WHERE p.id = plano_id));
CREATE INDEX ON public.mkt_plano_revisores(plano_id);

CREATE TABLE public.mkt_revisor_pecas(
 revisor_id uuid NOT NULL REFERENCES public.mkt_plano_revisores(id) ON DELETE CASCADE,
 peca_chave text NOT NULL,
 hash text NOT NULL,
 status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovou','pediu_ajuste')),
 decidido_em timestamptz,
 anterior jsonb,
 mudou_em timestamptz,
 PRIMARY KEY (revisor_id, peca_chave));
GRANT SELECT ON public.mkt_revisor_pecas TO authenticated;
GRANT ALL ON public.mkt_revisor_pecas TO service_role;
ALTER TABLE public.mkt_revisor_pecas ENABLE ROW LEVEL SECURITY;
CREATE POLICY mkt_revisor_pecas_ler ON public.mkt_revisor_pecas FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.mkt_plano_revisores r WHERE r.id = revisor_id));

CREATE TABLE public.mkt_revisor_eventos(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 plano_id uuid NOT NULL REFERENCES public.mkt_planos(id) ON DELETE CASCADE,
 revisor_id uuid REFERENCES public.mkt_plano_revisores(id) ON DELETE CASCADE,
 tipo text NOT NULL,
 peca_chave text,
 detalhe jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.mkt_revisor_eventos TO authenticated;
GRANT ALL ON public.mkt_revisor_eventos TO service_role;
ALTER TABLE public.mkt_revisor_eventos ENABLE ROW LEVEL SECURITY;
CREATE POLICY mkt_revisor_eventos_ler ON public.mkt_revisor_eventos FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.mkt_planos p WHERE p.id = plano_id));
CREATE INDEX ON public.mkt_revisor_eventos(plano_id, created_at);

ALTER TABLE public.mkt_plano_comentarios
 ADD COLUMN revisor_id uuid REFERENCES public.mkt_plano_revisores(id) ON DELETE SET NULL,
 ADD COLUMN trecho text CHECK (trecho IS NULL OR length(trecho) <= 2000),
 ADD COLUMN trecho_inicio integer,
 ADD COLUMN trecho_fim integer,
 ADD COLUMN origem text NOT NULL DEFAULT 'compass' CHECK (origem IN ('compass','link')),
 ADD COLUMN resposta_de uuid REFERENCES public.mkt_plano_comentarios(id) ON DELETE CASCADE,
 ADD COLUMN avisado_em timestamptz;

CREATE OR REPLACE FUNCTION public.mkt_revisao_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF NEW.status='aprovado' AND OLD.status NOT IN ('em_revisao','aprovado_solicitantes','aprovado','publicado') THEN RAISE EXCEPTION 'Enviar para revisão antes de aprovar'; END IF;
 IF NEW.status IN ('aprovado','publicado') AND EXISTS(SELECT 1 FROM public.mkt_plano_comentarios WHERE plano_id=NEW.id AND bloqueante AND NOT resolvido) THEN RAISE EXCEPTION 'Resolver comentários bloqueantes antes de aprovar'; END IF;
 IF OLD.status IS DISTINCT FROM NEW.status AND auth.uid() IS NOT NULL THEN
  IF NEW.status='em_revisao' THEN PERFORM public.notificar_usuarios(ARRAY(SELECT public.ids_da_gestao()),'mencao','Plano para revisão',NEW.nome,'/marketing/gerador/'||NEW.id,NULL);
  ELSIF NEW.status IN ('aprovado','rascunho') AND OLD.status IN ('em_revisao','aprovado_solicitantes') THEN PERFORM public.notificar_usuarios(ARRAY[NEW.criado_por],'mencao',CASE WHEN NEW.status='aprovado' THEN 'Plano aprovado' ELSE 'Plano devolvido' END,NEW.nome,'/marketing/gerador/'||NEW.id,NULL); END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.mkt_revisao_guarda() FROM PUBLIC, anon;

CREATE FUNCTION public.mkt_estimativa_plano(_publicos jsonb, _pecas jsonb) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public AS $$
DECLARE pub jsonb; res jsonb := '{}'; base_n integer; v jsonb; tot jsonb;
BEGIN
 IF current_user NOT IN ('postgres','service_role','supabase_admin') THEN RAISE EXCEPTION 'sem permissão'; END IF;
 CREATE TEMP TABLE IF NOT EXISTS _mkt_est(chave text, lead_id uuid, email text) ON COMMIT DROP;
 DELETE FROM _mkt_est;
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
NOTIFY pgrst, 'reload schema';