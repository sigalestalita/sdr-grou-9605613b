ALTER TABLE public.automacoes ADD COLUMN IF NOT EXISTS plano_id uuid REFERENCES public.mkt_planos(id) ON DELETE SET NULL;
ALTER TABLE public.whatsapp_templates ADD COLUMN IF NOT EXISTS plano_id uuid REFERENCES public.mkt_planos(id) ON DELETE SET NULL;
ALTER TABLE public.whatsapp_campaigns ADD COLUMN IF NOT EXISTS plano_id uuid REFERENCES public.mkt_planos(id) ON DELETE SET NULL;
CREATE TABLE public.mkt_plano_comentarios(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), plano_id uuid NOT NULL REFERENCES public.mkt_planos(id) ON DELETE CASCADE, peca_chave text, autor uuid NOT NULL DEFAULT auth.uid(), texto text NOT NULL CHECK(length(trim(texto)) BETWEEN 1 AND 5000), resolvido boolean NOT NULL DEFAULT false, bloqueante boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE ON public.mkt_plano_comentarios TO authenticated;
GRANT ALL ON public.mkt_plano_comentarios TO service_role;
ALTER TABLE public.mkt_plano_comentarios ENABLE ROW LEVEL SECURITY;
CREATE POLICY mkt_comentarios_ler ON public.mkt_plano_comentarios FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.mkt_planos p WHERE p.id=plano_id));
CREATE POLICY mkt_comentarios_criar ON public.mkt_plano_comentarios FOR INSERT TO authenticated WITH CHECK(autor=auth.uid() AND EXISTS(SELECT 1 FROM public.mkt_planos p WHERE p.id=plano_id));
CREATE POLICY mkt_comentarios_editar ON public.mkt_plano_comentarios FOR UPDATE TO authenticated USING(EXISTS(SELECT 1 FROM public.mkt_planos p WHERE p.id=plano_id)) WITH CHECK(EXISTS(SELECT 1 FROM public.mkt_planos p WHERE p.id=plano_id));
CREATE INDEX ON public.mkt_plano_comentarios(plano_id,resolvido);
CREATE FUNCTION public.mkt_comentario_guarda() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 PERFORM 1 FROM public.mkt_planos WHERE id=NEW.plano_id FOR UPDATE;
 IF TG_OP='UPDATE' THEN
  IF (NEW.autor,NEW.plano_id,NEW.peca_chave,NEW.created_at) IS DISTINCT FROM (OLD.autor,OLD.plano_id,OLD.peca_chave,OLD.created_at) THEN RAISE EXCEPTION 'Autoria e vínculo não podem mudar'; END IF;
  IF NEW.texto IS DISTINCT FROM OLD.texto AND auth.uid()<>OLD.autor AND NOT public.is_manager(auth.uid()) THEN RAISE EXCEPTION 'Só o autor ou gestão edita o texto'; END IF;
 END IF;
 NEW.updated_at=clock_timestamp();
 IF NEW.bloqueante AND NOT NEW.resolvido THEN UPDATE public.mkt_planos SET status='em_revisao',aprovado_por=NULL,aprovado_em=NULL WHERE id=NEW.plano_id AND status IN ('aprovado','publicado'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER mkt_comentario_guarda BEFORE INSERT OR UPDATE ON public.mkt_plano_comentarios FOR EACH ROW EXECUTE FUNCTION public.mkt_comentario_guarda();
CREATE FUNCTION public.mkt_revisao_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF NEW.status='aprovado' AND OLD.status NOT IN ('em_revisao','aprovado','publicado') THEN RAISE EXCEPTION 'Enviar para revisão antes de aprovar'; END IF;
 IF NEW.status IN ('aprovado','publicado') AND EXISTS(SELECT 1 FROM public.mkt_plano_comentarios WHERE plano_id=NEW.id AND bloqueante AND NOT resolvido) THEN RAISE EXCEPTION 'Resolver comentários bloqueantes antes de aprovar'; END IF;
 IF OLD.status IS DISTINCT FROM NEW.status AND auth.uid() IS NOT NULL THEN
  IF NEW.status='em_revisao' THEN PERFORM public.notificar_usuarios(ARRAY(SELECT public.ids_da_gestao()),'mencao','Plano para revisão',NEW.nome,'/marketing/gerador/'||NEW.id,NULL);
  ELSIF NEW.status IN ('aprovado','rascunho') AND OLD.status='em_revisao' THEN PERFORM public.notificar_usuarios(ARRAY[NEW.criado_por],'mencao',CASE WHEN NEW.status='aprovado' THEN 'Plano aprovado' ELSE 'Plano devolvido' END,NEW.nome,'/marketing/gerador/'||NEW.id,NULL); END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER mkt_planos_zz_revisao BEFORE UPDATE ON public.mkt_planos FOR EACH ROW EXECUTE FUNCTION public.mkt_revisao_guarda();
NOTIFY pgrst,'reload schema';