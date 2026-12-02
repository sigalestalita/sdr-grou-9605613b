CREATE FUNCTION public.mkt_devolver_plano(_id uuid,_versao timestamptz,_texto text) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE p public.mkt_planos; BEGIN
 IF NOT public.is_manager(auth.uid()) THEN RAISE EXCEPTION 'Só gestão devolve o plano'; END IF;
 SELECT * INTO p FROM public.mkt_planos WHERE id=_id FOR UPDATE;
 IF p.id IS NULL OR p.status<>'em_revisao' OR p.updated_at<>_versao THEN RAISE EXCEPTION 'Plano mudou ou não está em revisão'; END IF;
 IF length(trim(_texto)) NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'Comente o motivo da devolução'; END IF;
 INSERT INTO public.mkt_plano_comentarios(plano_id,autor,texto) VALUES(_id,auth.uid(),_texto);
 UPDATE public.mkt_planos SET status='rascunho',aprovado_por=NULL,aprovado_em=NULL WHERE id=_id;
 RETURN jsonb_build_object('id',_id,'status','rascunho'); END $$;
REVOKE ALL ON FUNCTION public.mkt_devolver_plano(uuid,timestamptz,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mkt_devolver_plano(uuid,timestamptz,text) TO authenticated,service_role;
CREATE FUNCTION public.email_contar_abertura(_token text) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$ UPDATE public.email_envios SET aberturas=coalesce(aberturas,0)+1,aberto_em=coalesce(aberto_em,now()) WHERE token=_token AND _token ~ '^[a-f0-9]{32}$'; $$;
REVOKE ALL ON FUNCTION public.email_contar_abertura(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.email_contar_abertura(text) TO service_role;
NOTIFY pgrst,'reload schema';