-- Rollback das metas da SDR e da qualificação da reunião
-- (20261206180000_sdr_metas_qualificacao.sql).
-- Não rode isto junto com a migration. Apaga a temperatura, o resultado da
-- reunião, as metas e devolve o carimbo de "marcada em" ao que era antes.

DROP TRIGGER IF EXISTS leads_guarda_qualificacao ON public.leads;
DROP FUNCTION IF EXISTS public.leads_guarda_qualificacao();

ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_meeting_temperatura_fk;
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_meeting_temperatura_se_realizada;
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_meeting_resultado_chk;

ALTER TABLE public.leads DROP COLUMN IF EXISTS meeting_qualificada_por;
ALTER TABLE public.leads DROP COLUMN IF EXISTS meeting_realizada_em;
ALTER TABLE public.leads DROP COLUMN IF EXISTS meeting_temperatura;
ALTER TABLE public.leads DROP COLUMN IF EXISTS meeting_resultado;

DROP INDEX IF EXISTS public.leads_meeting_booked_sdr_idx;
DROP INDEX IF EXISTS public.leads_meeting_at_idx;

-- O carimbo de quando a agenda foi marcada, como estava antes desta migration.
CREATE OR REPLACE FUNCTION public.leads_stamp_meeting_booked()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.meeting_at IS NOT NULL AND NEW.meeting_at IS DISTINCT FROM OLD.meeting_at THEN
    NEW.meeting_booked_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS "sdr_metas_read" ON public.sdr_metas;
DROP POLICY IF EXISTS "sdr_metas_write" ON public.sdr_metas;
DROP TABLE IF EXISTS public.sdr_metas;

DROP POLICY IF EXISTS "sdr_temperaturas_read" ON public.sdr_temperaturas;
DROP POLICY IF EXISTS "sdr_temperaturas_write" ON public.sdr_temperaturas;
DROP TABLE IF EXISTS public.sdr_temperaturas;
