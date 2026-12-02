ALTER TABLE public.email_envios ADD COLUMN ultima_abertura_em timestamptz;
CREATE FUNCTION public.email_ultima_abertura() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF NEW.aberturas>OLD.aberturas THEN NEW.ultima_abertura_em=clock_timestamp(); END IF; RETURN NEW; END $$;
CREATE TRIGGER email_ultima_abertura BEFORE UPDATE OF aberturas ON public.email_envios FOR EACH ROW EXECUTE FUNCTION public.email_ultima_abertura();
CREATE OR REPLACE FUNCTION public.mkt_comentario_guarda() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 PERFORM 1 FROM public.mkt_planos WHERE id=NEW.plano_id FOR UPDATE;
 IF TG_OP='UPDATE' THEN
  IF (NEW.autor,NEW.plano_id,NEW.peca_chave,NEW.created_at) IS DISTINCT FROM (OLD.autor,OLD.plano_id,OLD.peca_chave,OLD.created_at) THEN RAISE EXCEPTION 'Autoria e vínculo não podem mudar'; END IF;
  IF NEW.texto IS DISTINCT FROM OLD.texto AND auth.uid()<>OLD.autor AND NOT public.is_manager(auth.uid()) THEN RAISE EXCEPTION 'Só o autor ou gestão edita o texto'; END IF;
 END IF;
 NEW.updated_at=clock_timestamp();
 IF NEW.bloqueante AND NOT NEW.resolvido THEN UPDATE public.mkt_planos SET status='em_revisao' WHERE id=NEW.plano_id AND status IN ('aprovado','publicado'); END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION public.mkt_publicar_etapa2(_id uuid,_versao timestamptz,_registros jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE p public.mkt_planos; resultado jsonb; mapas jsonb; item jsonb; tid uuid; cid uuid; aid uuid; ref uuid; pulados jsonb; fonte public.whatsapp_templates; campanha public.whatsapp_campaigns; automacao public.automacoes;
BEGIN
 IF NOT public.is_manager(auth.uid()) THEN RAISE EXCEPTION 'Só gestão publica'; END IF;
 SELECT * INTO p FROM public.mkt_planos WHERE id=_id FOR UPDATE;
 IF p.id IS NULL OR p.updated_at<>_versao THEN RAISE EXCEPTION 'O plano mudou. Atualize a página'; END IF;
 IF EXISTS(SELECT 1 FROM public.mkt_plano_comentarios WHERE plano_id=_id AND bloqueante AND NOT resolvido) THEN RAISE EXCEPTION 'Resolver comentários bloqueantes'; END IF;
 resultado=public.mkt_publicar_plano(_id,_versao,_registros);
 mapas=resultado->'criados'; pulados=resultado->'pulados';
 mapas=mapas||jsonb_build_object('whatsapp',coalesce(mapas->'whatsapp','{}'),'automacoes',coalesce(mapas->'automacoes','{}'),'templates',coalesce(mapas->'templates','{}'),'pendencias',coalesce(_registros->'pendencias','[]'));
 FOR item IN SELECT value FROM jsonb_array_elements(coalesce(_registros->'whatsapp','[]')) LOOP
  IF coalesce(mapas->'referencias_whatsapp','[]') ? (item->>'chave') THEN CONTINUE; END IF;
  tid=(mapas->'templates'->>(item->>'chave'))::uuid;
  cid=(mapas->'whatsapp'->>(item->>'chave'))::uuid;
  IF tid IS NOT NULL THEN
   SELECT * INTO fonte FROM public.whatsapp_templates WHERE id=tid AND plano_id=_id FOR UPDATE;
   IF fonte.id IS NULL THEN RAISE EXCEPTION 'Modelo vinculado não encontrado'; END IF;
   IF fonte.status<>'draft' OR EXISTS(SELECT 1 FROM public.whatsapp_campaigns WHERE template_id=tid AND status<>'draft') THEN
    pulados=pulados||jsonb_build_array(jsonb_build_object('tipo','template','id',tid)); CONTINUE;
   END IF;
  END IF;
  IF cid IS NOT NULL THEN
   SELECT * INTO campanha FROM public.whatsapp_campaigns WHERE id=cid AND plano_id=_id FOR UPDATE;
   IF campanha.id IS NULL THEN RAISE EXCEPTION 'Campanha de WhatsApp não encontrada'; END IF;
   IF campanha.status<>'draft' THEN pulados=pulados||jsonb_build_array(jsonb_build_object('tipo','whatsapp','id',cid)); CONTINUE; END IF;
  END IF;
  IF tid IS NULL THEN
   INSERT INTO public.whatsapp_templates(name,provider_template_name,category,language,body,variables,header_type,header_text,footer_text,buttons,status,valido_ate,created_by,plano_id) VALUES(item->>'name',item->>'provider_template_name','marketing','pt_BR',item->>'body','[]',CASE WHEN item->>'header_text' IS NULL THEN NULL ELSE 'TEXT' END,item->>'header_text',item->>'footer_text',item->'buttons','draft',p.fim,auth.uid(),_id) RETURNING id INTO tid;
  ELSE
   UPDATE public.whatsapp_templates SET name=item->>'name',provider_template_name=item->>'provider_template_name',category='marketing',language='pt_BR',body=item->>'body',variables='[]',header_type=CASE WHEN item->>'header_text' IS NULL THEN NULL ELSE 'TEXT' END,header_text=item->>'header_text',footer_text=item->>'footer_text',buttons=item->'buttons',valido_ate=p.fim,updated_at=now() WHERE id=tid AND plano_id=_id AND status='draft';
  END IF;
  IF cid IS NULL THEN
   INSERT INTO public.whatsapp_campaigns(name,template_id,audience_filters,status,scheduled_at,created_by,plano_id) VALUES(item->>'name',tid,item->'audience_filters','draft',(item->>'scheduled_at')::timestamptz,auth.uid(),_id) RETURNING id INTO cid;
  ELSE
   UPDATE public.whatsapp_campaigns SET name=item->>'name',template_id=tid,audience_filters=item->'audience_filters',scheduled_at=(item->>'scheduled_at')::timestamptz,updated_at=now() WHERE id=cid AND plano_id=_id AND status='draft';
  END IF;
  mapas=jsonb_set(mapas,ARRAY['templates',item->>'chave'],to_jsonb(tid::text),true);
  mapas=jsonb_set(mapas,ARRAY['whatsapp',item->>'chave'],to_jsonb(cid::text),true);
 END LOOP;
 FOR item IN SELECT value FROM jsonb_array_elements(coalesce(_registros->'automacoes','[]')) LOOP
  aid=(mapas->'automacoes'->>(item->>'chave'))::uuid;
  ref=(mapas->'campanhas'->>(item->>'referencia'))::uuid;
  IF ref IS NULL THEN RAISE EXCEPTION 'E-mail de referência não encontrado'; END IF;
  IF aid IS NOT NULL THEN
   SELECT * INTO automacao FROM public.automacoes WHERE id=aid AND plano_id=_id FOR UPDATE;
   IF automacao.id IS NULL THEN RAISE EXCEPTION 'Automação vinculada não encontrada'; END IF;
   IF automacao.estado<>'desligada' OR EXISTS(SELECT 1 FROM public.automacao_execucoes WHERE automacao_id=aid) THEN pulados=pulados||jsonb_build_array(jsonb_build_object('tipo','automacao','id',aid)); CONTINUE; END IF;
  END IF;
  IF aid IS NULL THEN
   INSERT INTO public.automacoes(nome,descricao,estado,gatilho,condicoes,passos,limite_diario,criado_por,atualizado_por,plano_id) VALUES(item->>'nome',coalesce(item->>'descricao',''),'desligada',(item->'gatilho')||jsonb_build_object('campanha_id',ref),coalesce(item->'condicoes','[]'),item->'passos',100,auth.uid(),auth.uid(),_id) RETURNING id INTO aid;
  ELSE
   UPDATE public.automacoes SET nome=item->>'nome',descricao=coalesce(item->>'descricao',''),gatilho=(item->'gatilho')||jsonb_build_object('campanha_id',ref),condicoes=coalesce(item->'condicoes','[]'),passos=item->'passos',atualizado_por=auth.uid(),updated_at=now() WHERE id=aid AND plano_id=_id AND estado='desligada';
  END IF;
  mapas=jsonb_set(mapas,ARRAY['automacoes',item->>'chave'],to_jsonb(aid::text),true);
 END LOOP;
 UPDATE public.mkt_planos SET criados=mapas WHERE id=_id;
 RETURN jsonb_build_object('criados',mapas,'pulados',pulados);
END $$;
REVOKE ALL ON FUNCTION public.mkt_publicar_etapa2(uuid,timestamptz,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mkt_publicar_etapa2(uuid,timestamptz,jsonb) TO authenticated,service_role;
NOTIFY pgrst,'reload schema';