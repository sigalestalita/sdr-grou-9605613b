CREATE FUNCTION public.mkt_publicar_plano(_id uuid,_versao timestamptz,_registros jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE p public.mkt_planos; item jsonb; mapas jsonb; sid uuid; cid uuid; origem uuid; pulados jsonb='[]';
BEGIN
 IF NOT public.is_manager(auth.uid()) THEN RAISE EXCEPTION 'Só gestão publica'; END IF;
 SELECT * INTO p FROM public.mkt_planos WHERE id=_id FOR UPDATE;
 IF p.id IS NULL OR p.status NOT IN ('aprovado','publicado') THEN RAISE EXCEPTION 'Aprovar o plano antes de publicar'; END IF;
 IF p.updated_at<>_versao THEN RAISE EXCEPTION 'O plano mudou. Atualize a página'; END IF;
 mapas=p.criados;
 FOR item IN SELECT value FROM jsonb_array_elements(_registros->'segmentos') LOOP
  sid=(mapas->'segmentos'->>(item->>'chave'))::uuid;
  IF sid IS NULL THEN
   INSERT INTO public.email_segmentos(nome,descricao,regras,plano_id) VALUES(item->>'nome',item->>'descricao',item->'regras',_id) RETURNING id INTO sid;
  ELSE
   PERFORM 1 FROM public.email_segmentos WHERE id=sid AND plano_id=_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Segmentação vinculada não encontrada'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.email_campanhas WHERE segmento_id=sid AND status<>'rascunho') THEN
    UPDATE public.email_segmentos SET nome=item->>'nome',descricao=item->>'descricao',regras=item->'regras',updated_at=now() WHERE id=sid AND plano_id=_id;
   ELSE pulados=pulados||jsonb_build_array(jsonb_build_object('tipo','segmento','id',sid)); END IF;
  END IF;
  mapas=jsonb_set(mapas,ARRAY['segmentos',item->>'chave'],to_jsonb(sid::text),true);
 END LOOP;
 FOR item IN SELECT value FROM jsonb_array_elements(_registros->'campanhas') LOOP
  cid=(mapas->'campanhas'->>(item->>'chave'))::uuid;
  sid=(mapas->'segmentos'->>(item->>'publico'))::uuid;
  origem=(mapas->'campanhas'->>(item->>'origem'))::uuid;
  IF item->>'origem' IS NOT NULL AND origem IS NULL THEN RAISE EXCEPTION 'Campanha de origem não encontrada'; END IF;
  IF cid IS NULL THEN
   INSERT INTO public.email_campanhas(nome,segmento_id,assunto,preheader,corpo,formato,imagem_topo,remetente_nome,remetente_email,responder_para,status,agendada_para,origem_campanha_id,reengajar,plano_id) VALUES(item->>'nome',sid,item->>'assunto',item->>'preheader',item->>'corpo',item->>'formato',item->>'imagem_topo',item->>'remetente_nome',item->>'remetente_email',item->>'responder_para','rascunho',NULL,origem,item->>'reengajar',_id) RETURNING id INTO cid;
  ELSE
   PERFORM 1 FROM public.email_campanhas WHERE id=cid AND plano_id=_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Campanha vinculada não encontrada'; END IF;
   UPDATE public.email_campanhas SET nome=item->>'nome',segmento_id=sid,assunto=item->>'assunto',preheader=item->>'preheader',corpo=item->>'corpo',formato=item->>'formato',imagem_topo=item->>'imagem_topo',remetente_nome=item->>'remetente_nome',remetente_email=item->>'remetente_email',responder_para=item->>'responder_para',origem_campanha_id=origem,reengajar=item->>'reengajar',updated_at=now() WHERE id=cid AND plano_id=_id AND status='rascunho';
   IF NOT FOUND THEN pulados=pulados||jsonb_build_array(jsonb_build_object('tipo','campanha','id',cid)); END IF;
  END IF;
  mapas=jsonb_set(mapas,ARRAY['campanhas',item->>'chave'],to_jsonb(cid::text),true);
 END LOOP;
 UPDATE public.mkt_planos SET criados=mapas,status='publicado',publicado_em=coalesce(publicado_em,now()) WHERE id=_id;
 RETURN jsonb_build_object('criados',mapas,'pulados',pulados);
END $$;
REVOKE ALL ON FUNCTION public.mkt_publicar_plano(uuid,timestamptz,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mkt_publicar_plano(uuid,timestamptz,jsonb) TO authenticated,service_role;