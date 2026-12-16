CREATE OR REPLACE FUNCTION public.company_funis_guarda()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_gestao boolean := v_uid IS NULL OR public.is_manager(v_uid);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.pipelines WHERE id = NEW.pipeline_id AND tipo = 'conta') THEN
    RAISE EXCEPTION 'Funil não é de conta';
  END IF;
  IF NEW.stage_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.pipeline_stages
                      WHERE id = NEW.stage_id AND pipeline_id = NEW.pipeline_id) THEN
    RAISE EXCEPTION 'Etapa não pertence ao funil';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NOT v_gestao THEN NEW.owner_user_id := NULL; END IF;
    NEW.created_by := COALESCE(NEW.created_by, v_uid);
    NEW.stage_entered_at := now();
  ELSE
    IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id AND NOT v_gestao THEN
      RAISE EXCEPTION 'O dono da conta é definido pela gestão';
    END IF;
    -- A empresa do card só muda na mescla de empresas (gestão ou servidor).
    IF NEW.pipeline_id <> OLD.pipeline_id OR (NEW.company_id <> OLD.company_id AND NOT v_gestao) THEN
      RAISE EXCEPTION 'Card de conta não troca de empresa nem de funil';
    END IF;
    IF NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
      NEW.stage_entered_at := now();
    END IF;
  END IF;
  RETURN NEW;
END $function$;