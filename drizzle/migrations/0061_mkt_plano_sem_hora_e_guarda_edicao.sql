CREATE OR REPLACE FUNCTION public.mkt_plano_sem_hora(_p jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public AS $f$
  SELECT CASE WHEN jsonb_typeof(_p->'regua') = 'array'
    THEN jsonb_set(_p, '{regua}', COALESCE((SELECT jsonb_agg(t.r - 'hora' ORDER BY t.o) FROM jsonb_array_elements(_p->'regua') WITH ORDINALITY AS t(r, o)), '[]'::jsonb))
    ELSE _p END
$f$;

CREATE OR REPLACE FUNCTION public.mkt_guarda_edicao() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $f$ BEGIN
IF auth.uid() IS NOT NULL THEN
 IF NEW.criado_por IS DISTINCT FROM OLD.criado_por THEN RAISE EXCEPTION 'Autoria não pode ser alterada'; END IF;
 IF TG_TABLE_NAME='mkt_argumentos' THEN
  IF (NEW.texto,NEW.titulo,NEW.tipo,NEW.fonte,NEW.valido_ate,NEW.produto_id,NEW.turma_id) IS DISTINCT FROM (OLD.texto,OLD.titulo,OLD.tipo,OLD.fonte,OLD.valido_ate,OLD.produto_id,OLD.turma_id) THEN NEW.aprovado=false; END IF;
  IF NOT public.is_manager(auth.uid()) AND (NEW.aprovado OR NEW.arquivado IS DISTINCT FROM OLD.arquivado) THEN RAISE EXCEPTION 'Só gestão aprova ou arquiva argumentos'; END IF;
 ELSE
  IF NOT public.is_manager(auth.uid()) AND ((NEW.aprovado_por,NEW.aprovado_em,NEW.publicado_em,NEW.criados) IS DISTINCT FROM (OLD.aprovado_por,OLD.aprovado_em,OLD.publicado_em,OLD.criados) OR NEW.status NOT IN ('rascunho','em_revisao')) THEN RAISE EXCEPTION 'Só gestão aprova ou publica planos'; END IF;
  IF (NEW.nome,NEW.origem,NEW.solicitante,NEW.briefing_texto,NEW.briefing,NEW.perguntas,public.mkt_plano_sem_hora(NEW.plano),NEW.inicio,NEW.fim) IS DISTINCT FROM (OLD.nome,OLD.origem,OLD.solicitante,OLD.briefing_texto,OLD.briefing,OLD.perguntas,public.mkt_plano_sem_hora(OLD.plano),OLD.inicio,OLD.fim) THEN NEW.status='rascunho'; NEW.aprovado_por=NULL; NEW.aprovado_em=NULL; END IF;
 END IF;
END IF;
NEW.updated_at=clock_timestamp(); RETURN NEW; END $f$;