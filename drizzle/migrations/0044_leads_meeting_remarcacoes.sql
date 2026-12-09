ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS meeting_remarcacoes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS meeting_remarcada_em timestamptz NULL;

CREATE OR REPLACE FUNCTION public.leads_stamp_meeting_booked()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.meeting_at IS NOT NULL AND NEW.meeting_at IS DISTINCT FROM OLD.meeting_at THEN
    IF OLD.meeting_booked_at IS NOT NULL
       AND COALESCE(OLD.meeting_resultado, '') IN ('', 'no_show', 'cancelada') THEN
      -- Mesma agenda (ainda não aconteceu, no-show ou cancelada): a data da
      -- primeira marcação fica; a remarcação é contada à parte.
      NEW.meeting_booked_at := OLD.meeting_booked_at;
      IF OLD.meeting_at IS NOT NULL THEN
        NEW.meeting_remarcacoes := COALESCE(OLD.meeting_remarcacoes, 0) + 1;
        NEW.meeting_remarcada_em := now();
        INSERT INTO public.lead_interactions (lead_id, author_id, type, content, metadata)
        VALUES (NEW.id, auth.uid(), 'remarcacao',
          'Agenda remarcada de ' || to_char(OLD.meeting_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI')
          || ' para ' || to_char(NEW.meeting_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI'),
          jsonb_build_object('de', OLD.meeting_at, 'para', NEW.meeting_at, 'resultado_anterior', OLD.meeting_resultado));
      END IF;
    ELSE
      -- Agenda nova (primeira, ou depois de uma reunião que aconteceu).
      NEW.meeting_booked_at := now();
      NEW.meeting_remarcacoes := 0;
      NEW.meeting_remarcada_em := NULL;
    END IF;
    IF NEW.meeting_resultado IS NOT DISTINCT FROM OLD.meeting_resultado
       AND NEW.meeting_temperatura IS NOT DISTINCT FROM OLD.meeting_temperatura THEN
      NEW.meeting_resultado := NULL;
      NEW.meeting_temperatura := NULL;
      NEW.meeting_realizada_em := NULL;
      NEW.meeting_qualificada_por := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;